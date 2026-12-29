// Outline clean-up and point commands from FontLab and FontForge, on the editor's contours
// (points { x, y, on, cubic? }; cubic handles carry cubic: true, TrueType handles don't).
//
// Most commands work on whole contours or on the selected points (`keys`, "ci:pi" strings);
// an empty selection means the whole glyph.

import { explicitImplied, segmentsOf, keyOf, parseKey } from '../editorOps';
import { signedArea } from './outline';

const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const r = (v) => Math.round(v);
const rp = (p) => ({ ...p, x: r(p.x), y: r(p.y) });
const all = (keys) => !keys || !keys.size;

/** Where two lines (a1→a2 and b1→b2) cross, or null when they are parallel. */
export const intersect = (a1, a2, b1, b2) => {
  const d = (a2.x - a1.x) * (b2.y - b1.y) - (a2.y - a1.y) * (b2.x - b1.x);
  if (Math.abs(d) < 1e-9) return null;
  const t = ((b1.x - a1.x) * (b2.y - b1.y) - (b1.y - a1.y) * (b2.x - b1.x)) / d;
  return { x: a1.x + (a2.x - a1.x) * t, y: a1.y + (a2.y - a1.y) * t };
};

/** Distance of p from the line through a and b. */
const lineDist = (p, a, b) => { const L = dist(a, b); return L < 1e-9 ? dist(p, a) : Math.abs((b.x - a.x) * (a.y - p.y) - (a.x - p.x) * (b.y - a.y)) / L; };

/** Split a cubic at t (de Casteljau): [left 4 points, right 4 points]. */
export const splitCubic = (P, t) => {
  const a = lerp(P[0], P[1], t); const b = lerp(P[1], P[2], t); const c = lerp(P[2], P[3], t);
  const d = lerp(a, b, t); const e = lerp(b, c, t); const f = lerp(d, e, t);
  return [[P[0], a, d, f], [f, e, c, P[3]]];
};
export const splitQuad = (P, t) => {
  const a = lerp(P[0], P[1], t); const b = lerp(P[1], P[2], t); const m = lerp(a, b, t);
  return [[P[0], a, m], [m, b, P[2]]];
};

// Roots of the derivative of one coordinate of a cubic (extrema), inside (0, 1)
const cubicExtremaT = (p0, p1, p2, p3) => {
  const a = -p0 + 3 * p1 - 3 * p2 + p3; const b = 2 * (p0 - 2 * p1 + p2); const c = p1 - p0;
  const out = [];
  if (Math.abs(a) < 1e-9) { if (Math.abs(b) > 1e-9) out.push(-c / b); }
  else { const disc = b * b - 4 * a * c; if (disc >= 0) { const s = Math.sqrt(disc); out.push((-b + s) / (2 * a), (-b - s) / (2 * a)); } }
  return out.filter(t => t > 0.02 && t < 0.98);
};
const quadExtremaT = (p0, p1, p2) => { const d = p0 - 2 * p1 + p2; if (Math.abs(d) < 1e-9) return []; const t = (p0 - p1) / d; return t > 0.02 && t < 0.98 ? [t] : []; };

/** Inflection points of a cubic (where the curve turns the other way), inside (0, 1). */
export const cubicInflectionsT = (P) => {
  const [p0, p1, p2, p3] = P;
  const ax = p1.x - p0.x; const ay = p1.y - p0.y;
  const bx = p2.x - p1.x - ax; const by = p2.y - p1.y - ay;
  const cx = p3.x - p2.x - ax - 2 * bx; const cy = p3.y - p2.y - ay - 2 * by;
  // cross(B'(t), B''(t)) = 0 → quadratic in t
  const qa = bx * cy - by * cx; const qb = ax * cy - ay * cx; const qc = ax * by - ay * bx;
  const out = [];
  if (Math.abs(qa) < 1e-9) { if (Math.abs(qb) > 1e-9) out.push(-qc / qb); }
  else { const disc = qb * qb - 4 * qa * qc; if (disc >= 0) { const s = Math.sqrt(disc); out.push((-qb + s) / (2 * qa), (-qb - s) / (2 * qa)); } }
  return out.filter(t => t > 0.05 && t < 0.95);
};

/** A contour as on-curve-starting segments, and back. */
export const toSegments = (c) => {
  const e = explicitImplied(c);
  const segs = segmentsOf(e);
  return segs.map(s => ({ kind: s.kind, P: s.pts.map(i => e[i]) }));
};
export const fromSegments = (segs) => {
  const out = [];
  segs.forEach((s) => {
    out.push({ ...rp(s.P[0]), on: true, cubic: undefined, smooth: s.P[0].smooth });
    if (s.kind === 'cubic') { out.push({ ...rp(s.P[1]), on: false, cubic: true }); out.push({ ...rp(s.P[2]), on: false, cubic: true }); }
    if (s.kind === 'quad') out.push({ ...rp(s.P[1]), on: false });
  });
  return out.map(p => { const q = { ...p }; if (q.cubic === undefined) delete q.cubic; if (q.smooth === undefined) delete q.smooth; return q; });
};

const splitAt = (s, ts) => {
  if (!ts.length) return [s];
  const sorted = [...new Set(ts.map(t => +t.toFixed(4)))].sort((a, b) => a - b);
  const out = [];
  let cur = s; let done = 0;
  sorted.forEach((t) => {
    const local = (t - done) / (1 - done);
    const [a, b] = cur.kind === 'cubic' ? splitCubic(cur.P, local) : splitQuad(cur.P, local);
    out.push({ kind: cur.kind, P: a });
    cur = { kind: cur.kind, P: b };
    done = t;
  });
  out.push(cur);
  // a point made at an extremum or inflection is smooth
  out.forEach((x, i) => { if (i > 0) x.P[0] = { ...x.P[0], smooth: true }; });
  return out;
};

/** Add points at horizontal and vertical extremes (FontLab "Nodes at Extremes", FontForge "Add Extrema"). */
export const addExtrema = (contours, keys = null) => {
  const pick = contoursPicked(contours, keys);
  let added = 0;
  const next = contours.map((c, ci) => {
    if (!pick.has(ci) || c.length < 3) return c;
    const segs = toSegments(c).flatMap((s) => {
      if (s.kind === 'line') return [s];
      const ts = s.kind === 'cubic'
        ? [...cubicExtremaT(s.P[0].x, s.P[1].x, s.P[2].x, s.P[3].x), ...cubicExtremaT(s.P[0].y, s.P[1].y, s.P[2].y, s.P[3].y)]
        : [...quadExtremaT(s.P[0].x, s.P[1].x, s.P[2].x), ...quadExtremaT(s.P[0].y, s.P[1].y, s.P[2].y)];
      const parts = splitAt(s, ts);
      added += parts.length - 1;
      return parts;
    });
    return fromSegments(segs);
  });
  return { contours: next, added };
};

/** Add points where curves change direction (FontForge "Add Points of Inflection"). */
export const addInflections = (contours, keys = null) => {
  const pick = contoursPicked(contours, keys);
  let added = 0;
  const next = contours.map((c, ci) => {
    if (!pick.has(ci)) return c;
    const segs = toSegments(c).flatMap((s) => {
      if (s.kind !== 'cubic') return [s];
      const parts = splitAt(s, cubicInflectionsT(s.P));
      added += parts.length - 1;
      return parts;
    });
    return fromSegments(segs);
  });
  return { contours: next, added };
};

/** Contour indices touched by a selection (all when nothing is selected). */
export const contoursPicked = (contours, keys) => new Set(all(keys) ? contours.map((_, i) => i) : [...keys].map(k => parseKey(k)[0]));

/** Make the selected point (or each contour's leftmost-lowest point) the contour's first point. */
export const setStartPoint = (contours, keys = null) => contours.map((c, ci) => {
  if (c.length < 2) return c;
  let at = -1;
  if (!all(keys)) {
    const mine = [...keys].map(parseKey).filter(([k]) => k === ci).map(([, pi]) => pi).filter(pi => c[pi]?.on);
    if (!mine.length) return c;
    at = mine[0];
  } else {
    // FontForge's canonical start point: leftmost, then lowest, on-curve point
    c.forEach((p, i) => { if (p.on && (at < 0 || p.x < c[at].x || (p.x === c[at].x && p.y < c[at].y))) at = i; });
  }
  return at <= 0 ? c : [...c.slice(at), ...c.slice(0, at)];
});

/** Round every point to whole units. */
export const roundPoints = (contours) => contours.map(c => c.map(rp));

/** Remove points that change nothing: on-curve points in the middle of a straight line, zero-length segments, handles lying on their point. */
export const cleanUp = (contours, { tolerance = 0.5 } = {}) => {
  let removed = 0;
  const next = contours.map((c) => {
    if (c.length < 3) return c;
    let pts = c.map(p => ({ ...p }));
    // handles sitting on their own point make a line
    let changed = true;
    while (changed) {
      changed = false;
      const n = pts.length;
      for (let i = 0; i < n && pts.length > 3; i++) {
        const p = pts[i]; const a = pts[(i - 1 + n) % n]; const b = pts[(i + 1) % n];
        // duplicate consecutive on-curve points
        if (p.on && b.on && dist(p, b) < tolerance) { pts.splice(i, 1); removed++; changed = true; break; }
        // an on-curve point between two lines, on the line
        if (p.on && a.on && b.on && lineDist(p, a, b) < tolerance && dist(a, b) > 1e-6
          && (p.x - a.x) * (b.x - p.x) + (p.y - a.y) * (b.y - p.y) >= 0) { pts.splice(i, 1); removed++; changed = true; break; }
      }
    }
    // a cubic whose handles both lie on the chord is a line
    const n = pts.length;
    const drop = new Set();
    for (let i = 0; i < n; i++) {
      const p0 = pts[i]; const h1 = pts[(i + 1) % n]; const h2 = pts[(i + 2) % n]; const p3 = pts[(i + 3) % n];
      if (p0.on && h1.cubic && h2.cubic && p3.on && lineDist(h1, p0, p3) < tolerance && lineDist(h2, p0, p3) < tolerance) { drop.add((i + 1) % n); drop.add((i + 2) % n); }
    }
    if (drop.size) { removed += drop.size; pts = pts.filter((_, i) => !drop.has(i)); }
    return pts;
  });
  return { contours: next, removed };
};

/**
 * Harmonize smooth points (FontLab "Harmonize", G2): each smooth on-curve point between two
 * cubics slides along its handle line to where the curvature on both sides matches.
 * With h1, h2 the distances of the outer handles from the tangent line, the point divides its
 * handles in the ratio √h1 : √h2.
 */
export const harmonize = (contours, keys = null) => {
  let moved = 0;
  const next = contours.map((c, ci) => {
    const n = c.length;
    if (n < 7) return c;
    const out = c.map(p => ({ ...p }));
    c.forEach((p, i) => {
      if (!p.on || (!all(keys) && !keys.has(keyOf(ci, i)))) return;
      const c1 = c[(i - 1 + n) % n]; const c0 = c[(i - 2 + n) % n]; const c2 = c[(i + 1) % n]; const c3 = c[(i + 2) % n];
      if (!(c1.cubic && c0.cubic && c2.cubic && c3.cubic)) return;
      // only smooth points: handles in line with the point
      if (lineDist(p, c1, c2) > 1.5 || dist(c1, c2) < 1 || (p.x - c1.x) * (c2.x - p.x) + (p.y - c1.y) * (c2.y - p.y) <= 0) return; // (and on either side of it: a tip whose handles go one way is a corner)
      const h1 = lineDist(c0, c1, c2); const h2 = lineDist(c3, c1, c2);
      if (h1 < 0.5 || h2 < 0.5) return; // (the curve runs straight into the point on that side: no place would match, the nearest is the end of its handle)
      const k = Math.sqrt(h1) / (Math.sqrt(h1) + Math.sqrt(h2));
      const np = lerp(c1, c2, k);
      if (dist(np, p) >= 0.5) { out[i] = { ...p, x: r(np.x), y: r(np.y) }; moved++; }
    });
    return out;
  });
  return { contours: next, moved };
};

/**
 * Balance curves (FontLab "Balance", FontForge "Balance"): both handles of a cubic get the same
 * tension, the share of the way to where the handle lines cross, keeping their directions.
 */
export const balance = (contours, keys = null) => {
  let changed = 0;
  const next = contours.map((c, ci) => {
    const n = c.length;
    const out = c.map(p => ({ ...p }));
    for (let i = 0; i < n; i++) {
      const p0 = c[i]; const a = c[(i + 1) % n]; const b = c[(i + 2) % n]; const p3 = c[(i + 3) % n];
      if (!(p0.on && a.cubic && b.cubic && p3.on)) continue;
      if (!all(keys) && ![i, (i + 1) % n, (i + 2) % n, (i + 3) % n].some(j => keys.has(keyOf(ci, j)))) continue;
      const x = intersect(p0, a, p3, b);
      if (!x) continue;
      const d0 = dist(p0, x); const d3 = dist(p3, x);
      if (d0 < 1e-6 || d3 < 1e-6) continue;
      // the handles must point towards the crossing
      if ((a.x - p0.x) * (x.x - p0.x) + (a.y - p0.y) * (x.y - p0.y) <= 0 || (b.x - p3.x) * (x.x - p3.x) + (b.y - p3.y) * (x.y - p3.y) <= 0) continue;
      const t1 = dist(p0, a) / d0; const t2 = dist(p3, b) / d3; const t = (t1 + t2) / 2;
      // a handle far past the crossing (nearly in line with its curve): the other one would be sent as far
      if (Math.max(t1, t2) > 1.5) continue;
      const na = lerp(p0, x, t); const nb = lerp(p3, x, t);
      out[(i + 1) % n] = { ...a, x: r(na.x), y: r(na.y) };
      out[(i + 2) % n] = { ...b, x: r(nb.x), y: r(nb.y) };
      changed++;
    }
    return out;
  });
  return { contours: next, changed };
};

/** Tunni tension of each cubic segment, for display: { ci, i, t1, t2, x } (handle share of the way to the crossing). */
export const tensions = (contours) => {
  const out = [];
  contours.forEach((c, ci) => {
    const n = c.length;
    for (let i = 0; i < n; i++) {
      const p0 = c[i]; const a = c[(i + 1) % n]; const b = c[(i + 2) % n]; const p3 = c[(i + 3) % n];
      if (!(p0.on && a.cubic && b.cubic && p3.on)) continue;
      const x = intersect(p0, a, p3, b);
      if (!x) continue;
      const d0 = dist(p0, x); const d3 = dist(p3, x);
      if (d0 < 1e-6 || d3 < 1e-6) continue;
      out.push({ ci, i, t1: dist(p0, a) / d0, t2: dist(p3, b) / d3, x, a, b });
    }
  });
  return out;
};

/** Move chosen points along one axis by `by` (key → distance); the handles of a point that are not chosen themselves go with it. */
const moveWithHandles = (contours, by, ax) => contours.map((c, ci) => c.map((p, pi) => {
  let d = by.get(keyOf(ci, pi));
  if (d === undefined && !p.on) {
    const n = c.length; const near = [(pi - 1 + n) % n, (pi + 1) % n].filter(j => c[j].on).map(j => by.get(keyOf(ci, j))).filter(v => v !== undefined);
    if (near.length) d = near.reduce((s, v) => s + v, 0) / near.length;
  }
  return d === undefined ? p : { ...p, [ax]: r(p[ax] + d) };
}));

/** Line the selected points up (FontLab "Align Points", FontForge "Average Points"). edge: left|right|top|bottom|hcenter|vcenter */
export const alignPoints = (contours, keys, edge) => {
  const pts = [...keys].map(parseKey).map(([ci, pi]) => contours[ci]?.[pi]).filter(Boolean);
  if (pts.length < 2) return contours;
  const xs = pts.map(p => p.x); const ys = pts.map(p => p.y);
  const v = { left: Math.min(...xs), right: Math.max(...xs), bottom: Math.min(...ys), top: Math.max(...ys), hcenter: (Math.min(...xs) + Math.max(...xs)) / 2, vcenter: (Math.min(...ys) + Math.max(...ys)) / 2 }[edge];
  const ax = ['left', 'right', 'hcenter'].includes(edge) ? 'x' : 'y';
  const by = new Map([...keys].map((k) => { const [ci, pi] = parseKey(k); const p = contours[ci]?.[pi]; return p ? [k, v - p[ax]] : null; }).filter(Boolean));
  return moveWithHandles(contours, by, ax);
};

/** Space three or more selected points evenly (FontForge "Space Points"), along the direction they spread most. */
export const distributePoints = (contours, keys) => {
  const list = [...keys].map(parseKey).filter(([ci, pi]) => contours[ci]?.[pi]);
  if (list.length < 3) return contours;
  const pts = list.map(([ci, pi]) => ({ ci, pi, p: contours[ci][pi] }));
  const xs = pts.map(o => o.p.x); const ys = pts.map(o => o.p.y);
  const horiz = Math.max(...xs) - Math.min(...xs) >= Math.max(...ys) - Math.min(...ys);
  const ax = horiz ? 'x' : 'y';
  pts.sort((a, b) => a.p[ax] - b.p[ax]);
  const lo = pts[0].p[ax]; const hi = pts[pts.length - 1].p[ax];
  return moveWithHandles(contours, new Map(pts.map((o, i) => [keyOf(o.ci, o.pi), lo + ((hi - lo) * i) / (pts.length - 1) - o.p[ax]])), ax);
};

/** Sort contours: outer shapes by their left edge, then top to bottom (FontForge "Canonical Contour Order"). */
export const sortContours = (contours) => {
  const box = (c) => ({ x: Math.min(...c.map(p => p.x)), y: Math.max(...c.map(p => p.y)) });
  return contours.slice().sort((a, b) => { const A = box(a); const B = box(b); return A.x - B.x || B.y - A.y; });
};

/** Copy of contours moved outwards (positive) or inwards along their normals, a simple offset (FontLab "Create Parallel Contour"). */
export const offsetContours = (contours, d) => contours.map((c) => {
  const n = c.length;
  if (n < 3) return c;
  const area = c.reduce((s, p, i) => { const q = c[(i + 1) % n]; return s + (p.x * q.y - q.x * p.y); }, 0);
  const sign = area < 0 ? 1 : -1; // TrueType outer contours run clockwise
  return c.map((p, i) => {
    const a = c[(i - 1 + n) % n]; const b = c[(i + 1) % n];
    let tx = b.x - a.x; let ty = b.y - a.y; const L = Math.hypot(tx, ty) || 1; tx /= L; ty /= L;
    return { ...p, x: r(p.x - ty * d * sign), y: r(p.y + tx * d * sign) };
  });
});

/**
 * Where the line a→b crosses the outline, nearest a first: [{ x, y, t, turn }] (FontForge's ruler).
 * Curves are flattened finely; `turn` is 1 or -1 by the way the outline crosses. Crossings in one
 * place count once, except with `every` (for counting how the ink winds).
 */
export const lineHits = (contours, a, b, steps = 32, every = false) => hitsIn(contours.map(toSegments), a, b, steps, every);
/** Whether a place lies in a contour. */
export const holds = (c, x, y) => c.length > 2 && lineHits([c], { x, y }, { x: x + 1e5, y: y + 0.013 }, 32, true).length % 2 === 1; // (every crossing counts, also two close to each other at a narrow tip)
/** The picked contours by shape: a hole goes with the contour it is cut out of, when that one is picked too. */
export const wholeShapes = (contours, given) => {
  const picked = given.filter(ci => contours[ci]?.length);
  const area = new Map(picked.map(ci => [ci, signedArea(contours[ci])])); const size = (ci) => Math.abs(area.get(ci));
  const box = new Map(picked.map((ci) => { const xs = contours[ci].map(p => p.x); const ys = contours[ci].map(p => p.y); return [ci, [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]]; }));
  const inIt = (i, o) => { const [x0, y0, x1, y1] = box.get(o); const ons = contours[i].filter(p => p.on); const pts = ons.length ? ons : contours[i]; const near = pts.filter(p => p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1); return near.length * 2 > pts.length && near.filter(p => holds(contours[o], p.x, p.y)).length * 2 > pts.length; };
  const ofHole = (i) => {
    const round = picked.filter(o => o !== i && size(i) < size(o) && inIt(i, o)).sort((a, b) => size(a) - size(b)); const other = round.findIndex(o => area.get(o) * area.get(i) > 0);
    // with no hole between them, two that both lie round it only lie over each other: it belongs to the one it was drawn after, as contours are written
    const near = other < 0 ? round : round.slice(0, other); return near.length > 1 ? near.filter(o => o < i).sort((a, b) => b - a)[0] ?? Math.min(...near) : near[0];
  };
  // (outer contours run the way the largest one does)
  const way = picked.length ? Math.sign(area.get(picked.reduce((a, b) => (size(b) > size(a) ? b : a)))) : 0; const by = new Map();
  picked.forEach((ci) => { const at = Math.sign(area.get(ci)) === -way ? ofHole(ci) ?? ci : ci; if (!by.has(at)) by.set(at, []); by.get(at).push(ci); });
  return [...by.values()];
};
/** The same for an outline that is already in stretches (`contours.map(toSegments)`): for many lines over one letter. */
export const hitsIn = (lists, a, b, steps = 32, every = false) => {
  const hits = [];
  const segHit = (p, q) => {
    const d = (b.x - a.x) * (q.y - p.y) - (b.y - a.y) * (q.x - p.x);
    if (Math.abs(d) < 1e-9) return;
    const t = ((p.x - a.x) * (q.y - p.y) - (p.y - a.y) * (q.x - p.x)) / d;
    const u = ((p.x - a.x) * (b.y - a.y) - (p.y - a.y) * (b.x - a.x)) / d;
    if (t >= 0 && t <= 1 && u >= 0 && u < 1) hits.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, t, turn: Math.sign(d) });
  };
  const side = (q) => (b.x - a.x) * (q.y - a.y) - (b.y - a.y) * (q.x - a.x); const off = 1e-6 * (1 + Math.abs(b.x - a.x) + Math.abs(b.y - a.y));
  lists.forEach((segs) => {
    segs.forEach((s) => {
      let over = 0; let under = 0; for (const q of s.P) { const d = side(q); if (d > off) over++; else if (d < -off) under++; } if (over === s.P.length || under === s.P.length) return; // all on one side of the line
      const pts = [];
      if (s.kind === 'line') pts.push(s.P[0], s.P[1]);
      else for (let k = 0; k <= steps; k++) {
        const t = k / steps;
        if (s.kind === 'quad') { const q1 = lerp(s.P[0], s.P[1], t); const q2 = lerp(s.P[1], s.P[2], t); pts.push(lerp(q1, q2, t)); }
        else { const [l] = splitCubic(s.P, t); pts.push(l[3]); }
      }
      for (let k = 0; k < pts.length - 1; k++) segHit(pts[k], pts[k + 1]);
    });
  });
  return hits.sort((x, y) => x.t - y.t).filter((h, i, arr) => every || i === 0 || Math.hypot(h.x - arr[i - 1].x, h.y - arr[i - 1].y) > 0.5);
};

// ---- points where contours cross (FontLab "Find intersections") --------------------------------

export const ptAt = (s, t) => {
  const P = s.P; const u = 1 - t;
  if (s.kind === 'cubic') return { x: u * u * u * P[0].x + 3 * u * u * t * P[1].x + 3 * u * t * t * P[2].x + t * t * t * P[3].x, y: u * u * u * P[0].y + 3 * u * u * t * P[1].y + 3 * u * t * t * P[2].y + t * t * t * P[3].y };
  if (s.kind === 'quad') return { x: u * u * P[0].x + 2 * u * t * P[1].x + t * t * P[2].x, y: u * u * P[0].y + 2 * u * t * P[1].y + t * t * P[2].y };
  return { x: P[0].x + (P[1].x - P[0].x) * t, y: P[0].y + (P[1].y - P[0].y) * t };
};
export const splitAny = (s, ts) => {
  if (s.kind !== 'line') return splitAt(s, ts);
  const sorted = [...new Set(ts.map(t => +t.toFixed(4)))].sort((a, b) => a - b);
  const pts = [s.P[0], ...sorted.map(t => ({ ...ptAt(s, t), smooth: undefined })), s.P[1]];
  return pts.slice(0, -1).map((p, i) => ({ kind: 'line', P: [p, pts[i + 1]] }));
};

/**
 * Add a point on each contour wherever two contours (or a contour and itself) cross, so they
 * can be cut apart or joined by hand there. Returns { contours, added }.
 */
export const addIntersections = (contours, { steps = 24 } = {}) => {
  const segs = contours.map(c => (c.length < 2 ? [] : toSegments(c)));
  const polys = [];
  segs.forEach((list, ci) => list.forEach((s, si) => {
    const n = s.kind === 'line' ? 1 : steps;
    for (let k = 0; k < n; k++) polys.push({ ci, si, t0: k / n, t1: (k + 1) / n, a: ptAt(s, k / n), b: ptAt(s, (k + 1) / n) });
  }));
  const cuts = new Map(); // "ci:si" -> [t]
  const add = (ci, si, t) => { if (t < 0.01 || t > 0.99) return; const k = `${ci}:${si}`; if (!cuts.has(k)) cuts.set(k, []); if (!cuts.get(k).some(x => Math.abs(x - t) < 0.01)) cuts.get(k).push(t); };
  for (let i = 0; i < polys.length; i++) {
    const A = polys[i];
    for (let j = i + 1; j < polys.length; j++) {
      const B = polys[j];
      if (A.ci === B.ci && (A.si === B.si || Math.abs(A.si - B.si) === 1 || Math.abs(A.si - B.si) === segs[A.ci].length - 1)) continue;
      const d = (A.b.x - A.a.x) * (B.b.y - B.a.y) - (A.b.y - A.a.y) * (B.b.x - B.a.x);
      if (Math.abs(d) < 1e-9) continue;
      const u = ((B.a.x - A.a.x) * (B.b.y - B.a.y) - (B.a.y - A.a.y) * (B.b.x - B.a.x)) / d;
      const v = ((B.a.x - A.a.x) * (A.b.y - A.a.y) - (B.a.y - A.a.y) * (A.b.x - A.a.x)) / d;
      if (u < 0 || u > 1 || v < 0 || v > 1) continue;
      add(A.ci, A.si, A.t0 + (A.t1 - A.t0) * u);
      add(B.ci, B.si, B.t0 + (B.t1 - B.t0) * v);
    }
  }
  let added = 0;
  const next = contours.map((c, ci) => {
    if (![...cuts.keys()].some(k => k.startsWith(`${ci}:`))) return c;
    const out = segs[ci].flatMap((s, si) => { const ts = cuts.get(`${ci}:${si}`); if (!ts) return [s]; added += ts.length; return splitAny(s, ts); });
    return fromSegments(out);
  });
  return { contours: next, added };
};
