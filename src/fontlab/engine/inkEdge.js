// The edge that ink leaves on paper: type pressed into it prints a little wider than it was cut, its corners fill and soften, and
// its sides run uneven. One function makes it, for a brush that writes so (brushSet.js `worn`) and for the design "Worn print".
//
// The outline is read as a close line. Each place goes to the middle of the line round it: on a straight side that changes nothing,
// at a tip it takes the sharpness off (`soft`: over how many units), in a crotch it fills it (`fill`). Then the side is moved in and
// out in slow waves (`amount`, `grain`), and drawn again with few points. The waves come from `seed` and the length of the side, so the
// same letter is uneven in the same way each time the font is made, and two letters are not alike.

import { toSegments, ptAt } from './contourOps';
import { fitLoop } from './curveFit';

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const r = Math.round;

/** A number, −1…1, for a whole number; the same for the same seed. */
const hash = (i, seed) => { let s = (Math.imul(i + 1, 2654435761) ^ Math.imul(seed + 11, 1597334677)) >>> 0; s ^= s >>> 15; s = Math.imul(s, 2246822519) >>> 0; s ^= s >>> 13; s = Math.imul(s, 3266489917) >>> 0; s ^= s >>> 16; return ((s >>> 0) / 4294967295) * 2 - 1; };
/** Slow waves round a closed line of `period` waves. */
const waves = (seed, period) => (x) => { const i = Math.floor(x); const t = x - i; const k = t * t * (3 - 2 * t); const at = (j) => hash(((j % period) + period) % period, seed); return at(i) * (1 - k) + at(i + 1) * k; };
/** A seed from a few numbers: where something lies, how long it is. */
export const seedOf = (...v) => v.reduce((h, x) => Math.imul(h ^ r(x), 16777619) >>> 0, 2166136261) % 100003;

/** A contour as a closed line with a point about every `step` units. */
const evenly = (c, step) => {
  const pts = []; if (c[0]?.on === undefined) c.forEach(p => pts.push({ x: p.x, y: p.y })); else toSegments(c).forEach((s) => { const n = s.kind === 'line' ? 1 : 12; for (let k = 0; k < n; k++) { const q = ptAt(s, k / n); pts.push({ x: q.x, y: q.y }); } });
  const l = pts.filter((p, i) => dist(p, pts[(i + 1) % pts.length]) > 1e-4); const n = l.length; if (n < 3) return null;
  let total = 0; l.forEach((p, i) => { total += dist(p, l[(i + 1) % n]); }); const m = clamp(r(total / step), 12, 4000); const gap = total / m;
  const out = []; let k = 0; let at = 0; let d = dist(l[0], l[1]);
  for (let i = 0; i < m; i++) { const want = i * gap; while (at + d < want && k < n - 1) { at += d; k++; d = dist(l[k], l[(k + 1) % n]); } const t = d ? clamp((want - at) / d, 0, 1) : 0; const a = l[k]; const b = l[(k + 1) % n]; out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }); }
  return { pts: out, total, gap };
};
/** Each place as the middle of the line `far` places to both sides of it, the near ones counting more. */
const middles = (pts, far) => {
  const n = pts.length; const w = clamp(r(far), 0, Math.floor(n / 4)); if (w < 1) return pts;
  return pts.map((_, i) => { let x = 0; let y = 0; let m = 0; for (let j = -w; j <= w; j++) { const k = w + 1 - Math.abs(j); const q = pts[(i + j + n) % n]; x += q.x * k; y += q.y * k; m += k; } return { x: x / m, y: y / m }; });
};

/**
 * The lines of an inked edge: closed lines of close points, for contours or for closed lines (outer ones clockwise, as everywhere).
 * @param o { amount: how far the side goes in and out, grain: how long a wave is, fill: how much ink stands in a crotch, soft: how much is off a tip; all in units, seed }
 */
export const inkLines = (cs, { amount = 5, grain = 60, fill = 20, soft = 10, seed = 7 } = {}) => cs.map((c, ci) => {
  const step = clamp(Math.min(grain / 8, Math.max(3, Math.min(fill || 99, soft || 99) / 3)), 2, 12); const l = evenly(c, step); if (!l) return null;
  const { pts, total, gap } = l; const n = pts.length; const full = middles(pts, fill / gap); const light = middles(pts, soft / gap);
  const count = Math.max(3, r(total / grain)); const big = waves(seed + ci * 131, count); const small = waves(seed + 977 + ci * 131, count * 2);
  return pts.map((p, i) => {
    const a = pts[(i - 1 + n) % n]; const b = pts[(i + 1) % n]; const d = Math.hypot(b.x - a.x, b.y - a.y) || 1; const nx = -(b.y - a.y) / d; const ny = (b.x - a.x) / d; // (out of the ink: it lies on the right of the way)
    const into = (full[i].x - p.x) * nx + (full[i].y - p.y) * ny; const off = (light[i].x - p.x) * nx + (light[i].y - p.y) * ny;
    const q = into > 0 ? full[i] : off < 0 ? light[i] : p; const x = (i / n) * count; const w = amount * (big(x) * 0.72 + small(x * 2) * 0.38);
    return { x: q.x + nx * w, y: q.y + ny * w };
  });
}).filter(Boolean);

/** The outline with that edge, drawn again with few points. The same contours when nothing is asked. */
export const inkEdge = (cs, o = {}) => {
  if (!cs.length || !(o.amount > 0 || o.fill > 0 || o.soft > 0)) return cs;
  const tolerance = o.tolerance || clamp(0.7 + (o.amount || 0) * 0.16, 0.8, 2.4);
  const out = inkLines(cs, o).map(l => fitLoop(l, { tolerance, corner: 75 })).filter(c => c && c.length > 2);
  return out.length ? out.map(c => c.map(p => ({ ...p, x: r(p.x), y: r(p.y) }))) : cs;
};
