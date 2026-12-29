// Point-level outline checks (FontLab FontAudit, FontForge Find Problems), with the spot of each
// problem so the editor can mark it, and a fix for each kind where one is safe.
//
// Contours are the editor's: points { x, y, on, cubic? }; TrueType handles have no `cubic`.

import { livePieces } from './live';
import { explicitImplied, segmentsOf } from '../editorOps';
import { addExtrema, cleanUp } from './contourOps';
import { pointedTops, roundTop } from './extremeFaults';
import { leftOutContours } from './layerRuns';

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const lineDist = (p, a, b) => { const L = dist(a, b); return L < 1e-9 ? dist(p, a) : Math.abs((b.x - a.x) * (a.y - p.y) - (a.x - p.x) * (b.y - a.y)) / L; };
const angleOf = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
const deg = (r) => (r * 180) / Math.PI;

/** The kinds of outline problem, in the order the panel lists them. */
// How far a handle may be from the chord of a curve that is really a line: under a unit, and little
// for its length. A short piece of a round curve has handles as near, but a line there would show as a facet.
const flatBy = (a, b) => Math.min(0.75, dist(a, b) * 0.02);

/**
 * The curves of a contour that are really lines, as [{ a, b, inner }] (point numbers in `e`).
 * TrueType draws one long curve as several pieces that meet midway between handles. Each piece of a
 * gentle curve is nearly straight, so such a run is measured as a whole, from end to end.
 */
const flatCurves = (e, segs) => {
  const n = e.length;
  const midway = (i) => { const p = e[i]; const a = e[(i - 1 + n) % n]; const b = e[(i + 1) % n]; return p.on && !a.on && !b.on && Math.abs((a.x + b.x) / 2 - p.x) <= 0.51 && Math.abs((a.y + b.y) / 2 - p.y) <= 0.51; };
  const joins = (s, t) => s.kind === 'quad' && t.kind === 'quad' && midway(t.pts[0]);
  const m = segs.length;
  const first = segs.findIndex((s, i) => !joins(segs[(i - 1 + m) % m], s));
  if (first < 0) return []; // all one round
  const found = [];
  for (let k = 0; k < m;) {
    const run = [segs[(first + k) % m]];
    while (k + run.length < m && joins(run[run.length - 1], segs[(first + k + run.length) % m])) run.push(segs[(first + k + run.length) % m]);
    k += run.length;
    if (run[0].kind === 'line') continue;
    const a = run[0].pts[0]; const last = run[run.length - 1].pts; const b = last[last.length - 1];
    const inner = run.flatMap(s => s.pts.slice(1)).slice(0, -1);
    const [A, B] = [e[a], e[b]];
    if (dist(A, B) > 1 && inner.every(i => lineDist(e[i], A, B) < flatBy(A, B) && (e[i].x - A.x) * (B.x - e[i].x) + (e[i].y - A.y) * (B.y - e[i].y) >= 0)) found.push({ a, b, inner });
  }
  return found;
};

export const OUTLINE_CHECKS = [
  { id: 'extrema', label: 'Missing points at extremes', detail: 'A curve bulges past its end points without a point at the top, bottom or side. Hinting and some renderers need those points; adding them keeps the shape.', fix: 'Add points at extremes' },
  { id: 'close', label: 'Points too close together', detail: 'Two points less than 2 units apart, or a handle on top of its point. They make tiny bumps and waste space.', fix: 'Clean up the points' },
  { id: 'straight', label: 'Lines almost horizontal or vertical', detail: 'A line that leans by less than 2°, usually by accident. It shows as a step on screen.', fix: 'Straighten them' },
  { id: 'flat', label: 'Curves that are straight', detail: 'A curve whose handles lie on the line between its points. A line draws the same with fewer points.', fix: 'Make them lines' },
  { id: 'kink', label: 'Smooth points with a slight bend', detail: 'The handles on each side of a point almost line up but not quite (less than 3°), so the curve has a small kink.', fix: 'Line the handles up' },
  { id: 'pointed', label: 'Pointed tops', detail: 'A round curve that comes to a point at its top, bottom or side, because the handles there are very short.', fix: 'Round them' },
  { id: 'tiny', label: 'Contours too small to see', detail: 'A contour smaller than 3 units across, usually left over from editing.', fix: 'Remove them' },
  { id: 'many', label: 'Glyphs with very many points', detail: 'More than 400 points in one glyph makes the font bigger and slower to draw. Simplifying usually keeps the look.' },
];
export const OUTLINE_CHECK_IDS = OUTLINE_CHECKS.map(c => c.id);

const MANY = 400;

/**
 * A contour without points closer than 2 units and without handles on their own points; the same
 * contour when there is nothing to merge or too little would be left. A cubic handle on its point
 * is an ordinary way to draw a corner, and a curve needs both of its handles, so those stay.
 */
const mergeClose = (c) => {
  if (c.length < 4) return c;
  const e = explicitImplied(c);
  const keep = [];
  e.forEach((p, i) => {
    const prev = keep[keep.length - 1];
    if (prev && prev.on && p.on && dist(prev, p) < 2) return;
    if (!p.on && !p.cubic) { const a = e[(i - 1 + e.length) % e.length]; const b = e[(i + 1) % e.length]; if ((a.on && dist(a, p) < 0.5) || (b.on && dist(b, p) < 0.5)) return; }
    keep.push(p);
  });
  if (keep.length > 2 && keep[0].on && keep[keep.length - 1].on && dist(keep[0], keep[keep.length - 1]) < 2) keep.pop();
  return keep.length >= 3 && keep.length < e.length ? keep : c;
};

/**
 * Problems in one glyph's contours: [{ kind, x, y, ci }].
 * `off` is a Set of kinds not to look for.
 */
export const outlineProblems = (contours, off = null) => {
  const on = (k) => !off || !off.has(k);
  const out = [];
  let total = 0;
  contours.forEach((c, ci) => {
    total += c.length;
    if (c.length < 2) return;
    const e = explicitImplied(c);
    const n = e.length;
    // tiny contour
    if (on('tiny')) {
      const xs = e.map(p => p.x); const ys = e.map(p => p.y);
      const w = Math.max(...xs) - Math.min(...xs); const h = Math.max(...ys) - Math.min(...ys);
      if (Math.max(w, h) < 3) { out.push({ kind: 'tiny', x: e[0].x, y: e[0].y, ci }); return; }
    }
    // too close: consecutive on-curve points, or a handle on its own point
    if (on('close') && n > 3) {
      const spots = e.filter((p, i) => { const q = e[(i + 1) % n]; return !p.cubic && !q.cubic && dist(p, q) < (p.on && q.on ? 2 : 0.5); });
      if (spots.length && mergeClose(c) !== c) spots.forEach(p => out.push({ kind: 'close', x: p.x, y: p.y, ci }));
    }
    const segs = segmentsOf(e);
    if (on('flat')) flatCurves(e, segs).forEach(({ a, b }) => out.push({ kind: 'flat', x: (e[a].x + e[b].x) / 2, y: (e[a].y + e[b].y) / 2, ci }));
    segs.forEach((s) => {
      const P = s.pts.map(i => e[i]);
      if (s.kind === 'line') {
        if (!on('straight')) return;
        const dx = Math.abs(P[1].x - P[0].x); const dy = Math.abs(P[1].y - P[0].y);
        const len = Math.hypot(dx, dy);
        if (len < 8) return;
        const a = deg(Math.atan2(Math.min(dx, dy), Math.max(dx, dy)));
        if (a > 0 && a < 2 && Math.min(dx, dy) >= 1) out.push({ kind: 'straight', x: (P[0].x + P[1].x) / 2, y: (P[0].y + P[1].y) / 2, ci });
        return;
      }
      const ends = [P[0], P[P.length - 1]];
      // missing extrema: the curve goes past its end points by 2 units or more
      if (on('extrema')) {
        ['x', 'y'].forEach((k) => {
          const lo = Math.min(ends[0][k], ends[1][k]); const hi = Math.max(ends[0][k], ends[1][k]);
          let ext = null;
          if (s.kind === 'quad') {
            const d = P[0][k] - 2 * P[1][k] + P[2][k];
            if (Math.abs(d) > 1e-9) { const t = (P[0][k] - P[1][k]) / d; if (t > 0.02 && t < 0.98) ext = (1 - t) ** 2 * P[0][k] + 2 * (1 - t) * t * P[1][k] + t * t * P[2][k]; }
          } else if (Math.max(P[1][k], P[2][k]) > hi + 2 || Math.min(P[1][k], P[2][k]) < lo - 2) { // a curve stays within its handles
            for (let t = 0.02; t < 0.98; t += 0.02) {
              const v = (1 - t) ** 3 * P[0][k] + 3 * (1 - t) ** 2 * t * P[1][k] + 3 * (1 - t) * t * t * P[2][k] + t ** 3 * P[3][k];
              if (v > hi + 2 || v < lo - 2) { ext = v; break; }
            }
          }
          if (ext != null && (ext > hi + 2 || ext < lo - 2)) {
            const t = 0.5; const m = s.kind === 'quad'
              ? { x: 0.25 * P[0].x + 0.5 * P[1].x + 0.25 * P[2].x, y: 0.25 * P[0].y + 0.5 * P[1].y + 0.25 * P[2].y }
              : { x: (P[0].x + 3 * P[1].x + 3 * P[2].x + P[3].x) / 8, y: (P[0].y + 3 * P[1].y + 3 * P[2].y + P[3].y) / 8 };
            if (!out.some(o => o.kind === 'extrema' && o.ci === ci && o.x === m.x && o.y === m.y)) out.push({ kind: 'extrema', x: m.x, y: m.y, ci, t });
          }
        });
      }
    });
    // kink: an on-curve point with handles on both sides that almost line up
    if (on('kink')) {
      for (let i = 0; i < n; i++) {
        const p = e[i]; const a = e[(i - 1 + n) % n]; const b = e[(i + 1) % n];
        if (!p.on || a.on || b.on) continue;
        if (dist(a, p) < 12 || dist(b, p) < 12) continue;
        let d = Math.abs(deg(angleOf(a, p) - angleOf(p, b)));
        if (d > 180) d = 360 - d;
        // integer points can't line up exactly: allow what rounding explains
        const slack = deg(Math.atan(1 / Math.min(dist(a, p), dist(b, p))));
        if (d > Math.max(0.3, slack * 1.5) && d < 3) out.push({ kind: 'kink', x: p.x, y: p.y, ci });
      }
    }
  });
  if (on('pointed')) contours.forEach((c, ci) => pointedTops(c).forEach(({ x, y }) => out.push({ kind: 'pointed', x, y, ci })));
  if (on('many') && total > MANY && contours.length) out.push({ kind: 'many', x: contours[0][0]?.x ?? 0, y: contours[0][0]?.y ?? 0, ci: 0 });
  return out;
};

/** Leave out on-curve points that TrueType would imply anyway (midway between two quadratic handles). */
const dropImplied = (contours) => contours.map((c) => {
  const n = c.length;
  if (n < 4) return c;
  const out = c.filter((p, i) => {
    const a = c[(i - 1 + n) % n]; const b = c[(i + 1) % n];
    return !(p.on && !p.smooth && !a.on && !b.on && !a.cubic && !b.cubic && Math.abs(p.x - (a.x + b.x) / 2) <= 0.5 && Math.abs(p.y - (a.y + b.y) / 2) <= 0.5);
  });
  return out.some(p => p.on) ? out : c;
});
const same = (a, b) => a.length === b.length && a.every((c, i) => c.length === b[i].length && c.every((p, k) => p.x === b[i][k].x && p.y === b[i][k].y && p.on === b[i][k].on));

/** Fix one kind of problem in a glyph's contours. Returns new contours (or the same ones if nothing changed). `keep`: with the points that TrueType would imply. */
export const fixOutline = (contours, kind, { keep = false } = {}) => {
  let next = fixKind(contours, kind);
  // turning a handle can bend the next point a little, and a line moves the end of the next one: go round until all lines up
  if (kind === 'kink' || kind === 'straight') for (let k = 0; k < 8; k++) { const more = fixKind(next, kind); if (same(more, next)) break; next = more; }
  if (next === contours) return contours;
  const tidy = keep || kind === 'extrema' || kind === 'tiny' ? next : dropImplied(next);
  return same(tidy, contours) ? contours : tidy;
};

const fixKind = (contours, kind) => {
  if (kind === 'extrema') return addExtrema(contours).contours;
  if (kind === 'close') {
    return cleanUp(contours.map(mergeClose)).contours;
  }
  if (kind === 'straight') {
    return contours.map((c) => {
      const e = explicitImplied(c).map(p => ({ ...p }));
      const n = e.length;
      for (let i = 0; i < n; i++) {
        const p = e[i]; const q = e[(i + 1) % n];
        if (!p.on || !q.on) continue;
        const dx = Math.abs(q.x - p.x); const dy = Math.abs(q.y - p.y);
        if (Math.hypot(dx, dy) < 8 || Math.min(dx, dy) < 1) continue;
        const a = deg(Math.atan2(Math.min(dx, dy), Math.max(dx, dy)));
        if (a <= 0 || a >= 2) continue;
        // the handles beside the line move with its ends, so a smooth join stays smooth
        const k = dx > dy ? 'y' : 'x'; const v = Math.round((p[k] + q[k]) / 2);
        [[p, e[(i - 1 + n) % n]], [q, e[(i + 2) % n]]].forEach(([end, h]) => { if (!h.on) h[k] += v - end[k]; end[k] = v; });
      }
      return e;
    });
  }
  if (kind === 'flat') {
    return contours.map((c) => {
      const e = explicitImplied(c);
      const drop = new Set();
      flatCurves(e, segmentsOf(e)).forEach(({ inner }) => inner.forEach(i => drop.add(i)));
      return drop.size && e.length - drop.size >= 3 ? e.filter((_, i) => !drop.has(i)) : c;
    });
  }
  if (kind === 'kink') {
    return contours.map((c) => {
      const e = explicitImplied(c).map(p => ({ ...p }));
      const n = e.length;
      const bend = (i) => { const p = e[i]; let d = Math.abs(deg(angleOf(e[(i - 1 + n) % n], p) - angleOf(p, e[(i + 1) % n]))); if (d > 180) d = 360 - d; return d; };
      for (let i = 0; i < n; i++) {
        const p = e[i]; const a = e[(i - 1 + n) % n]; const b = e[(i + 1) % n];
        if (!p.on || a.on || b.on || dist(a, p) < 12 || dist(b, p) < 12) continue;
        const d = bend(i);
        if (d <= 0.3 || d >= 3) continue;
        // keep the longer handle, turn the shorter one to line up with it
        const [long, short] = dist(a, p) >= dist(b, p) ? [a, b] : [b, a];
        // a TrueType handle belongs to the point at its other end too: where that one is smooth,
        // turning the handle would bend it there, so the point itself moves onto the line
        const far = (i + (short === b ? 2 : -2) + n) % n;
        if (!short.cubic && !e[(far + (short === b ? 1 : -1) + n) % n].on && bend(far) < 3) {
          const dx = b.x - a.x; const dy = b.y - a.y; const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy);
          p.x = Math.round(a.x + t * dx); p.y = Math.round(a.y + t * dy); p.smooth = true;
          continue;
        }
        const ang = angleOf(long, p); const L = dist(short, p);
        short.x = Math.round(p.x + Math.cos(ang) * L); short.y = Math.round(p.y + Math.sin(ang) * L);
        p.smooth = true;
      }
      return e;
    });
  }
  if (kind === 'pointed') return contours.map(c => pointedTops(c).reduce((q, { i }) => roundTop(q, i), c));
  if (kind === 'tiny') {
    const kept = contours.filter((c) => { if (c.length < 2) return false; const xs = c.map(p => p.x); const ys = c.map(p => p.y); return Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) >= 3; });
    return kept.length === contours.length ? contours : kept;
  }
  return contours;
};

// Results per glyph object (glyphs never change in place), so a check after an edit only redoes the changed glyph
const cache = new WeakMap();

/** What the brush itself leaves in a stroke that stays a stroke: it is drawn again at every change, so tidying it would not last. */
const BY_PEN = new Set(['flat', 'close', 'kink', 'pointed']);
/** Problems of glyph `g` (its own contours; composites are checked through their parts). */
export const glyphOutlineProblems = (g, off = null) => {
  if (!g || g.components?.length || !g.contours?.length) return [];
  const key = off ? [...off].sort().join(',') : '';
  let byKey = cache.get(g);
  if (!byKey) { byKey = new Map(); cache.set(g, byKey); }
  if (!byKey.has(key)) { const list = outlineProblems(g.contours, off); const own = list.length && g.meta?.live?.length ? new Set(livePieces(g).flatMap(x => x.idx)) : null; const out = list.length && g.meta?.layers ? leftOutContours(g) : null; byKey.set(key, own?.size || out?.size ? list.filter(x => (!own?.has(x.ci) || !BY_PEN.has(x.kind)) && !out?.has(x.ci)) : list); }
  return byKey.get(key);
};
