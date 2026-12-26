// The five lines the brush engine is tried on: a stem, a bar, an S, a circle and the shaky bowl of ব.
// Font units, y up. Each point has a time; `pressed` adds a stylus's pressure.

const wob = (i, k, amp) => Math.sin(i * 12.9898 + k) * amp;
const timed = (pts) => pts.map((p, i) => ({ ...p, t: i * 9 }));

export const stem = timed(Array.from({ length: 31 }, (_, i) => ({ x: 300, y: 700 - i * 20 })));
export const bar = timed(Array.from({ length: 31 }, (_, i) => ({ x: 100 + i * 20, y: 400 })));
export const ess = timed(Array.from({ length: 140 }, (_, i) => { const t = i / 139; return { x: 110 + 480 * (0.5 + 0.45 * Math.sin(t * Math.PI * 2.2)) + wob(i, 1, 1), y: 110 + 580 * (1 - t) + wob(i, 2.3, 1) }; }));
export const circle = timed(Array.from({ length: 81 }, (_, i) => { const a = Math.PI / 2 - (i / 80) * Math.PI * 2; return i === 80 ? { x: 400, y: 620 } : { x: 400 + 220 * Math.cos(a), y: 400 + 220 * Math.sin(a) }; }));
// ব: down and left from under the headline to a point, back along the bottom, up into the stem
const bowlPath = [[560, 640], [470, 560], [330, 440], [190, 330], [330, 260], [470, 215], [560, 250], [585, 380]];
export const bowl = timed((() => {
  const out = [];
  for (let k = 0; k + 1 < bowlPath.length; k++) { const [ax, ay] = bowlPath[k]; const [bx, by] = bowlPath[k + 1]; const n = Math.max(4, Math.round(Math.hypot(bx - ax, by - ay) / 12)); for (let j = k ? 1 : 0; j <= n; j++) { const i = out.length; out.push({ x: ax + ((bx - ax) * j) / n + wob(i, 4.1, 3), y: ay + ((by - ay) * j) / n + wob(i, 7.7, 3) }); } }
  return out;
})());
export const LINES = { stem, bar, ess, circle, bowl };
/** How much each line is steadied before it is painted, as the app would. */
export const STEADY = { stem: 0, bar: 0, ess: 14, circle: 0, bowl: 16 };
export const pressed = (line) => line.map((p, i) => ({ ...p, p: 0.2 + 0.7 * Math.sin((i / (line.length - 1)) * Math.PI) }));

// --- measuring what was painted ---
import { asLines, signedArea } from '../src/fontlab/engine/outline.js';
/** The area of contours with their curves followed (holes count against it). */
export const inkArea = (cs) => Math.abs(cs.reduce((s, c) => s + signedArea(asLines(c)), 0));
export const pointsIn = (cs) => cs.reduce((s, c) => s + c.length, 0);

// --- comparing what two outlines cover ---
/** A long S as a hand draws it, with a little shake, a place every 8 ms; `press` adds a stylus's pressure. */
export const hand = (n = 420, { shake = 2, press = false } = {}) => Array.from({ length: n }, (_, i) => {
  const t = i / (n - 1); const jig = Math.sin(i * 12.9898) * shake;
  return { x: 100 + 500 * (0.5 + 0.45 * Math.sin(t * 6.5)) + jig, y: 900 - 800 * t + jig * 0.7, t: i * 8, ...(press ? { p: 0.35 + 0.3 * Math.sin(t * 14) } : {}) };
});
/** What polygons ([{ x, y }]) cover under a non-zero fill: for each level line, one unit apart, the stretches that are inked. */
export const spansOf = (list, H = 1100) => {
  const rows = Array.from({ length: H }, () => []);
  list.forEach((c) => {
    for (let i = 0; i < c.length; i++) {
      const a = c[i]; const b = c[(i + 1) % c.length]; if (a.y === b.y) continue; const lo = Math.min(a.y, b.y); const hi = Math.max(a.y, b.y);
      for (let gy = Math.max(0, Math.ceil(lo - 0.37)); gy < H && gy + 0.37 < hi; gy++) { const y = gy + 0.37; rows[gy].push([a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x), b.y > a.y ? 1 : -1]); }
    }
  });
  return rows.map((xs) => { xs.sort((p, q) => p[0] - q[0]); const out = []; let w = 0; for (let j = 0; j + 1 < xs.length; j++) { w += xs[j][1]; if (w && xs[j + 1][0] > xs[j][0]) { if (out.length && out[out.length - 1][1] >= xs[j][0]) out[out.length - 1][1] = xs[j + 1][0]; else out.push([xs[j][0], xs[j + 1][0]]); } } return out; });
};
/** The area of what `spansOf` found. */
export const spanArea = (g) => g.reduce((s, row) => s + row.reduce((t, v) => t + v[1] - v[0], 0), 0);
/** The area that only one of two covers. */
export const spanApart = (A, B) => { let both = 0; A.forEach((ra, y) => { const rb = B[y]; ra.forEach(([a0, a1]) => { for (let k = 0; k < rb.length && rb[k][0] < a1; k++) both += Math.max(0, Math.min(a1, rb[k][1]) - Math.max(a0, rb[k][0])); }); }); return spanArea(A) + spanArea(B) - 2 * both; };
/** How long the edges of polygons are, together. */
export const edgeLength = (list) => list.reduce((s, c) => s + c.reduce((t, p, i) => t + Math.hypot(p.x - c[(i + 1) % c.length].x, p.y - c[(i + 1) % c.length].y), 0), 0);
/** Contours as polygons, their curves followed. */
export const polysOf = (cs) => cs.map(c => asLines(c));
/**
 * How far two shapes are apart: `area` the difference of their areas as a share of the second, `off` the
 * mean distance between their edges in units (the area only one covers, over the length of the edge).
 */
export const compare = (polysA, polysB) => { const A = spansOf(polysA); const B = spansOf(polysB); const b = spanArea(B); return { area: spanArea(A) / (b || 1) - 1, off: spanApart(A, B) / (edgeLength(polysB) || 1), ink: b }; };
