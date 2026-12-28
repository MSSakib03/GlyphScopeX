// The ends of a hand's stroke: the small faults a pen or a finger leaves where it lands and where it
// lifts, an end that was meant to reach another stroke, and ready-made tapers.
//
//   calmEnds     the hook or blob of the first and the last few samples is taken out (D23)
//   snapEnd      an end dropped near another stroke is carried onto it (D108)
//   TAPERS …     "wedge in", "taper out", "both": ends for a stroke, as the brush record says them (D112)
//
// Pure functions: a line is a list of { x, y, p?, t?, turn? } in font units.

import { sharpTurns } from './curveFit';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const lerp = (a, b, t) => a + (b - a) * t;

// --- 1. the first and the last samples ------------------------------------------------------------------
//
// A pen that lands is not yet moving the way the stroke will go: the tip skids, the hand settles, a
// finger rolls onto the glass. The first samples (and, as it lifts, the last) point somewhere else, and
// since the brush follows the line faithfully the stroke begins with a small hook or a swelling. Steady
// cannot help: it leaves the two ends where they are, and narrows its window to nothing towards them.
//
// So the end is read from the body of the stroke. "The end" is what lies within one reach of the first
// sample; the body begins where the line leaves that circle for good. Over the first three reaches of
// the body a circle is fitted (a straight line, where the circle would be very wide or the body is only
// shaky), by least squares in which the body alone counts: the samples of the end have no weight at
// all, for they are what is in doubt. Where the end's samples lie on that curve already (within
// `slack`), the end is left exactly as it was drawn. Where they do not, they are put on the curve: the
// stroke begins where its ink began (the place of the curve nearest the sample furthest back), and the
// first reach of the body is drawn towards the curve, less and less, so that the two meet without a kink.
//
// What is left alone: a stroke whose body is shorter than five reaches (a dot, a tick, a comma: all of
// it is "end"); an end with a real corner in the first reach and a half of its body (a deliberate first
// leg is longer than a skid, and a curve through a corner would round it away: the fit stops short of
// a corner, and with less than a reach and a half of body to read it is not made at all).

/**
 * The circle and the straight line that fit places best, each place with a weight; the one to go by comes
 * first. Each: a function from a length along it (0 at the foot of `from`, growing the way `towards` lies)
 * to a place, how far a place is off it, and where along it a place lies.
 */
const arcFit = (xs, ys, ws, from, towards, flat, fine) => {
  let sw = 0; let mx = 0; let my = 0; for (let i = 0; i < xs.length; i++) { sw += ws[i]; mx += ws[i] * xs[i]; my += ws[i] * ys[i]; }
  if (!(sw > 0)) return []; mx /= sw; my /= sw;
  let a = 0; let b = 0; let c = 0; let p = 0; let q = 0; let z0 = 0;
  for (let i = 0; i < xs.length; i++) { const w = ws[i]; const x = xs[i] - mx; const y = ys[i] - my; const z = x * x + y * y; a += w * x * x; b += w * x * y; c += w * y * y; p += w * x * z; q += w * y * z; z0 += w * z; }
  // the line: through the middle, along the way the places are spread most
  const turn = Math.atan2(2 * b, a - c) / 2; const lx = Math.cos(turn); const ly = Math.sin(turn);
  const line = () => {
    const way = (towards.x - from.x) * lx + (towards.y - from.y) * ly < 0 ? -1 : 1; const f0 = (from.x - mx) * lx + (from.y - my) * ly;
    return { at: (v) => ({ x: mx + lx * (f0 + way * v), y: my + ly * (f0 + way * v) }), off: (pt) => Math.abs((pt.x - mx) * -ly + (pt.y - my) * lx), where: (pt) => way * ((pt.x - mx) * lx + (pt.y - my) * ly - f0) };
  };
  // the circle (centred least squares on x² + y² + Dx + Ey + F); so wide a one that it is a line is taken as a line
  const det = a * c - b * b; if (!(Math.abs(det) > 1e-9 * Math.max(1, a * c))) return [line()];
  const cx = (p * c - q * b) / (2 * det); const cy = (a * q - b * p) / (2 * det); const R = Math.sqrt(cx * cx + cy * cy + z0 / sw);
  if (!(R < flat)) return [line()];
  // a hand's shake must not be read as a bend: the circle is taken only where the line is clearly off and the circle clearly nearer
  let el = 0; let ec = 0; for (let i = 0; i < xs.length; i++) { const x = xs[i] - mx; const y = ys[i] - my; el += ws[i] * (x * -ly + y * lx) ** 2; ec += ws[i] * (Math.hypot(x - cx, y - cy) - R) ** 2; }
  const first = Math.sqrt(el / sw) < fine || ec > el * 0.5 ? 0 : 1;
  const X = cx + mx; const Y = cy + my; const t0 = Math.atan2(from.y - Y, from.x - X); let d = Math.atan2(towards.y - Y, towards.x - X) - t0; d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI; const way = d < 0 ? -1 : 1;
  const circle = { at: (v) => ({ x: X + R * Math.cos(t0 + (way * v) / R), y: Y + R * Math.sin(t0 + (way * v) / R) }), off: (pt) => Math.abs(Math.hypot(pt.x - X, pt.y - Y) - R), where: (pt) => { let g = Math.atan2(pt.y - Y, pt.x - X) - t0; g -= Math.round(g / (2 * Math.PI)) * 2 * Math.PI; return way * g * R; } };
  return first ? [circle, line()] : [line(), circle];
};

/** One end calmed: `pts` begins at that end. Gives the new line, or `pts` itself when nothing was to do. */
const calmStart = (pts, reach, slack) => {
  const n = pts.length; const s = [0]; for (let i = 1; i < n; i++) s.push(s[i - 1] + dist(pts[i], pts[i - 1]));
  // the end is what lies within a reach of the first sample; the body begins where the line leaves that circle for good
  let e = n; let i0 = n - 1; while (i0 > 0 && s[i0] > reach * 4) i0--; for (let i = i0; i >= 0 && dist(pts[i], pts[0]) > reach; i--) e = i; if (e === n && i0 < n - 1) e = i0 + 1; // (a line that comes back to its own end much later, as an e does, has no hook there)
  if (e >= n || e < 1 || s[n - 1] - s[e] < reach * 5) return pts;
  const u = pts.map((p, i) => s[i] - s[e]);
  // the body that is read: three reaches, never past its middle, and short of a real corner
  let far = Math.min(reach * 3, (s[n - 1] - s[e]) / 2);
  for (const i of sharpTurns(pts, Math.max(reach * 0.5, 2))) { if (i >= e && u[i] < far) { far = u[i] - reach * 0.25; break; } }
  if (far < reach * 1.5) return pts;
  const xs = []; const ys = []; const ws = []; const step = reach / 8; let last = pts[e];
  // (places an eighth of a reach apart or closer, so that a stretch of the body counts by its length and not by how many samples it has)
  for (let i = e; i + 1 < n && u[i] < far; i++) {
    const p = pts[i]; const q = pts[i + 1]; const len = u[i + 1] - u[i]; const k = Math.max(1, Math.ceil(len / step));
    for (let j = 0; j < k; j++) { if (u[i] + (len * j) / k > far) break; last = { x: lerp(p.x, q.x, j / k), y: lerp(p.y, q.y, j / k) }; xs.push(last.x); ys.push(last.y); ws.push(1); }
  }
  const fits = arcFit(xs, ys, ws, pts[e], last, reach * 60, slack * 0.05); const fit = fits[0]; if (!fit) return pts;
  // does the end lie on the body's curve as it is? (On the line or on the circle: which of the two a shaky body is, is not always to be told, and an end that agrees with either is no fault.)
  if (fits.some((g) => { let worst = 0; for (let i = 0; i < e; i++) worst = Math.max(worst, g.off(pts[i])); return worst <= slack; })) return pts;
  // the stroke begins where its ink began: the place of the curve beside the sample that lies furthest back
  let begin = 0; for (let i = 0; i < e; i++) begin = Math.min(begin, fit.where(pts[i]));
  begin = clamp(begin, -reach * 2, -reach * 0.25);
  // the new end: places on the curve up to where the body begins, with the hand's pressure and time in their order;
  // then the samples as drawn, the first of them drawn towards the curve, less and less over one reach
  const m = Math.max(2, Math.ceil(-begin / (reach / 6))); const head = [];
  for (let k = 0; k < m; k++) { const { x: _x, y: _y, ...more } = pts[Math.round((k / m) * (e - 1))]; head.push({ ...more, ...fit.at(lerp(begin, 0, k / m)) }); }
  const tail = [];
  for (let i = e; i < n; i++) {
    if (u[i] >= reach || u[i] > far) { tail.push(...pts.slice(i)); break; }
    const t = u[i] / reach; const w = t * t * (3 - 2 * t); const c = fit.at(fit.where(pts[i]));
    tail.push({ ...pts[i], x: lerp(c.x, pts[i].x, w), y: lerp(c.y, pts[i].y, w) });
  }
  return [...head, ...tail];
};

/**
 * A hand's line without the hook or swelling of its first and last samples (see above). The samples'
 * pressure, time and lean stay with them.
 * @param points  the line as drawn
 * @param reach   how long a fault may be, in the line's units: about 12 px of the screen (12 ÷ zoom); 0 leaves the line alone
 * @param opts.ends   'both' | 'start' | 'end'
 * @param opts.slack  how far the end's samples may lie from the curve of the body and still be left exactly as drawn (reach ÷ 10)
 * @returns the line; the very same array when neither end had a fault
 */
export const calmEnds = (points, reach, { ends = 'both', slack = reach / 10 } = {}) => {
  if (!(reach > 0) || !Array.isArray(points)) return points;
  const given = points.filter((p, i) => i === 0 || dist(p, points[i - 1]) > 1e-6); if (given.length < 4) return points;
  let line = given;
  if (ends !== 'end') line = calmStart(line, reach, slack);
  if (ends !== 'start') { const back = [...line].reverse(); const got = calmStart(back, reach, slack); if (got !== back) line = got.reverse(); }
  return line === given ? points : line;
};

/** How far the first samples of a line turn away from the way its body goes, in degrees (0: none): for tests and for a look at a pen's habits. */
export const endTurn = (points, reach, end = 'start') => {
  const pts = end === 'end' ? [...points].reverse() : points; const s = [0]; for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + dist(pts[i], pts[i - 1]));
  const place = (d) => { let i = 1; while (i < pts.length - 1 && s[i] < d) i++; const t = clamp((d - s[i - 1]) / (s[i] - s[i - 1] || 1), 0, 1); return { x: lerp(pts[i - 1].x, pts[i].x, t), y: lerp(pts[i - 1].y, pts[i].y, t) }; };
  const a = place(0); const b = place(reach * 0.35); const c = place(reach * 1.5); const d = place(reach * 3);
  const u = Math.atan2(b.y - a.y, b.x - a.x); const v = Math.atan2(d.y - c.y, d.x - c.x); let turn = Math.abs(u - v) * (180 / Math.PI); if (turn > 180) turn = 360 - turn;
  return turn;
};

// --- 2. an end dropped near another stroke ---------------------------------------------------------------
//
// A hand that means "this stroke joins that one" stops a little short of it or runs a little through
// it. Within `reach` of the other stroke's ink the end is taken as meant for it: the stroke is drawn on
// in its own direction, or cut back, until it ends on the other stroke's middle line. Ending on the
// middle line is what joins cleanly: the end, whatever its shape, lies inside the other stroke's ink,
// and it is there that a brush which thins its joins looks for it (strokeWidths.js `thinAtJoins`).
// `to: 'near'` ends it on the edge it comes to first, `to: 'far'` on the edge beyond.

const xy = (p) => (Array.isArray(p) ? { x: p[0], y: p[1] } : p);
const cross = (ax, ay, bx, by) => ax * by - ay * bx;

/** Where the ray from `p` along (tx, ty) meets a line of points: the nearest meeting with t in [lo, hi], as { t, sin, i } (sin: of the angle between the two; i: which stretch), or null. */
const rayHit = (p, tx, ty, line, lo, hi) => {
  let best = null;
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i]; const b = line[i + 1]; const sx = b.x - a.x; const sy = b.y - a.y; const len = Math.hypot(sx, sy); if (!len) continue;
    const den = cross(tx, ty, sx, sy); if (Math.abs(den) < 0.17 * len) continue; // nearer than 10° to running along it: no end joins a stroke so
    const t = cross(a.x - p.x, a.y - p.y, sx, sy) / den; const u = cross(a.x - p.x, a.y - p.y, tx, ty) / den;
    if (u < -1e-9 || u > 1 + 1e-9 || t < lo || t > hi) continue;
    if (!best || Math.abs(t) < Math.abs(best.t)) best = { t, sin: Math.abs(den) / len, i };
  }
  return best;
};

/** One end snapped: `pts` ends at that end. Gives { pts, snap } or null. */
const snapLast = (pts, others, reach, to) => {
  const n = pts.length; const z = pts[n - 1]; let total = 0; for (let i = 1; i < n; i++) total += dist(pts[i], pts[i - 1]);
  // the way the stroke arrives: over its last stretch of about two reaches (one sample alone may be a flick)
  let k = n - 2; while (k > 0 && dist(pts[k], z) < reach * 2) k--;
  const L = dist(pts[k], z); if (L < 1e-6) return null; const tx = (z.x - pts[k].x) / L; const ty = (z.y - pts[k].y) / L;
  let best = null;
  others.forEach((o, which) => {
    const half = (o.size || 0) / 2; const most = (reach + half) / 0.17; const hit = rayHit(z, tx, ty, o.line, -most, most); if (!hit) return;
    // on the middle line, or on one of the two edges: so much nearer or further along the stroke's own way
    const off = half / Math.max(0.17, hit.sin); const t = to === 'near' ? hit.t - off : to === 'far' ? hit.t + off : hit.t;
    // the end must lie within reach of the other stroke's ink to be meant for it
    const gap = Math.abs(hit.t) * hit.sin - half; if (gap > reach || Math.abs(hit.t) > 3 * (reach + half)) return; // (nor is a stroke drawn on for a long way to meet one it runs nearly along)
    if (t < -total * 0.5) return; // never cut away half the stroke
    if (!best || Math.abs(hit.t) < Math.abs(best.hit.t)) best = { t, hit, which };
  });
  if (!best || Math.abs(best.t) < 1e-6) return best ? { pts, snap: { to: best.which, x: z.x, y: z.y, moved: 0 } } : null;
  const end = { ...z, x: z.x + tx * best.t, y: z.y + ty * best.t };
  if (best.t > 0) return { pts: [...pts, end], snap: { to: best.which, x: end.x, y: end.y, moved: best.t } };
  // cut back: the samples that lie beyond the new end go
  let j = n - 1; while (j > 1 && (pts[j - 1].x - end.x) * tx + (pts[j - 1].y - end.y) * ty > 0) j--;
  return { pts: [...pts.slice(0, j), end], snap: { to: best.which, x: end.x, y: end.y, moved: best.t } };
};

/**
 * A stroke's ends carried onto the strokes they were dropped near.
 * @param points  the line as drawn (after `calmEnds`, where that is used)
 * @param others  [{ line: [{ x, y }] or [[x, y, …]], size }]: the other strokes of the letter (live items will do)
 * @param opts.reach  how far from the other stroke's ink an end may lie and still be meant for it: about 10 px (10 ÷ zoom)
 * @param opts.ends   'both' | 'start' | 'end'
 * @param opts.to     'middle' (default) | 'near' | 'far': see above
 * @returns {{ pts: object[], snaps: { end: 'start'|'end', to: number, x: number, y: number, moved: number }[] }}
 *   pts: the very array given when nothing was caught; snaps: for a mark on the screen (`to`: which of `others`;
 *   `moved`: how far the end went, negative when the stroke was cut back)
 */
export const snapEnd = (points, others, { reach = 10, ends = 'both', to = 'middle' } = {}) => {
  const lines = (others || []).map(o => ({ size: o.size, line: (o.line || []).map(xy) })).filter(o => o.line.length > 1);
  if (!lines.length || !Array.isArray(points) || points.length < 2 || !(reach > 0)) return { pts: points, snaps: [] };
  let pts = points; const snaps = [];
  if (ends !== 'start') { const got = snapLast(pts, lines, reach, to); if (got) { pts = got.pts; snaps.push({ end: 'end', ...got.snap }); } }
  if (ends !== 'end') { const got = snapLast([...pts].reverse(), lines, reach, to); if (got) { pts = got.pts.reverse(); snaps.unshift({ end: 'start', ...got.snap }); } }
  return { pts: snaps.some(s => s.moved) ? pts : points, snaps };
};

// --- 3. ready-made tapers ----------------------------------------------------------------------------------
//
// The ends of a stroke are part of its brush (brushSet.js: `ends.entry`, `ends.exit`, of `END_KINDS`). A
// taper preset is a brush with those two changed, kept on the one stroke: the stroke's own brush record
// is copied, so the brush in the picker and the other strokes stay as they are.

/** The presets, in the order to show them. `about` is the hint. */
export const TAPERS = Object.freeze([
  { id: 'none', name: 'As the brush', about: 'Both ends as the brush makes them' },
  { id: 'in', name: 'Wedge in', about: 'Starts as a point and widens to the full stroke' },
  { id: 'out', name: 'Taper out', about: 'Runs out to a point at the end' },
  { id: 'both', name: 'Both', about: 'Pointed at both ends' },
]);
/** How long and how thin, in brush sizes and as a share: a wedge is short and blunt, a tail long and fine. */
export const TAPER_DEFAULTS = Object.freeze({ in: Object.freeze({ length: 1.2, tip: 0.12 }), out: Object.freeze({ length: 2.2, tip: 0.05 }) });

const isOld = (b) => !(b && (b.version === 2 || (typeof b.nib === 'object' && b.nib !== null)));
const taperEnd = (o) => ({ kind: 'taper', length: clamp(o.length, 0.1, 8), tip: clamp(o.tip, 0.01, 1) });

/**
 * A brush with a taper preset on its ends. A brush in the new form gets `ends`; one of the first engine
 * its `start` and `end` (0–100: a quarter of a brush size each step of 6.25).
 * @param plain  the brush as it is in the picker, for 'none' and for the end a preset leaves alone (default: the brush given, with its tapers taken off)
 */
export const taperedBrush = (brush, id, { in: wedge = TAPER_DEFAULTS.in, out = TAPER_DEFAULTS.out, plain = null } = {}) => {
  const a = id === 'in' || id === 'both'; const z = id === 'out' || id === 'both';
  if (isOld(brush)) { const base = plain || brush; return { ...brush, start: a ? clamp(Math.round(wedge.length * 25), 1, 100) : base === brush ? 0 : base.start || 0, end: z ? clamp(Math.round(out.length * 25), 1, 100) : base === brush ? 0 : base.end || 0 }; }
  const own = (key) => { const e = (plain || brush).ends?.[key]; return e && (plain || e.kind !== 'taper') ? e : { kind: 'nib' }; };
  return { ...brush, ends: { entry: a ? taperEnd(wedge) : own('entry'), exit: z ? taperEnd(out) : own('exit') } };
};
/** A live stroke (live.js item) with a taper preset: for `changePieces(p, gids, it => withTaper(it, id))`. */
export const withTaper = (item, id, opts = {}) => (item?.kind === 'stroke' ? { ...item, brush: taperedBrush(item.brush, id, opts) } : item);
/** Which preset a brush (or a stroke's brush) shows now. */
export const taperOf = (brush) => {
  const a = isOld(brush) ? brush?.start > 0 : brush.ends?.entry?.kind === 'taper'; const z = isOld(brush) ? brush?.end > 0 : brush.ends?.exit?.kind === 'taper';
  return a && z ? 'both' : a ? 'in' : z ? 'out' : 'none';
};
/**
 * A width graph as places for a stroke's `nibs`: the "then a graph" of the taper presets.
 * @param profile  [[at 0–1, share of the size], …] as a graph's points
 */
export const profileNibs = (profile, size) => (profile || []).filter(q => Array.isArray(q) && Number.isFinite(q[0]) && Number.isFinite(q[1])).map(([at, w]) => ({ at: clamp(at, 0, 1), size: Math.max(0.5, size * clamp(w, 0.02, 4)) })).sort((p, q) => p.at - q.at);
