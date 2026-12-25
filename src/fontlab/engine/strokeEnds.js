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
  let e = n; for (let i = n - 1; i >= 0 && dist(pts[i], pts[0]) > reach; i--) e = i;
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
