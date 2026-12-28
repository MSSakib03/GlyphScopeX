// Guides a calligrapher rules before writing: lines at the pen's angle, heights counted in nib
// widths, and dots of the pen (nuqta) to measure letters by, plus the order of the strokes.

import { strokesAround } from './live';

const r = (v) => Math.round(v * 10) / 10;
export const GUIDE_DEFAULTS = { angle: 40, nib: 80, up: 5, down: 3, body: 0, angles: true, ladder: true, dots: false, order: true, across: 1, slants: false };
/** The guides as chosen, the rest as usual; the pen's width goes by the size of the font's square. */
export const guidesOf = (chosen, upm = 1000, italic = 0) => ({ ...GUIDE_DEFAULTS, nib: Math.round(upm * 0.08), gap: Math.round(upm * 0.1), slant: Math.abs(italic || 0) >= 1 ? Math.round(-italic * 10) / 10 : 12, ...(chosen || {}) });
/** How many dots high the alif stands in the known hands. */
export const ALIF_DOTS = [['Naskh', 5], ['Thuluth', 7], ['Muhaqqaq', 8], ['Nastaliq', 3], ['Ruqah', 3]];

/** Parallel lines at the pen's angle through a box, `gap` apart. */
export const penAngleLines = (box, angle, gap) => {
  const a = (angle * Math.PI) / 180; const nx = -Math.sin(a); const ny = Math.cos(a); const c = [[box.x0, box.y0], [box.x1, box.y0], [box.x0, box.y1], [box.x1, box.y1]].map(([x, y]) => x * nx + y * ny);
  const lo = Math.min(...c); const hi = Math.max(...c); const L = Math.hypot(box.x1 - box.x0, box.y1 - box.y0); const out = []; const step = Math.max(10, gap);
  for (let d = Math.ceil(lo / step) * step; d <= hi && out.length < 200; d += step) { const cx = nx * d; const cy = ny * d; const mid = ((box.x0 + box.x1) / 2 - cx) * Math.cos(a) + ((box.y0 + box.y1) / 2 - cy) * Math.sin(a); const x = cx + Math.cos(a) * mid; const y = cy + Math.sin(a) * mid; out.push([r(x - Math.cos(a) * L), r(y - Math.sin(a) * L), r(x + Math.cos(a) * L), r(y + Math.sin(a) * L)]); }
  return out;
};
/**
 * How far an italic's drawing room leans at a height: it turns about half the x-height, so that the letter stands as far from
 * both leaning sides as an upright one from straight ones. 0 at every height when the font is upright.
 */
export const leanAt = (p, y) => { const a = p.post?.italicAngle || 0; return Math.abs(a) < 1 || Math.abs(a) > 60 ? 0 : -Math.tan((a * Math.PI) / 180) * (y - (p.os2?.sxHeight || p.upm * 0.5) / 2); };
/** Lines at the slant of an italic or a copperplate hand, from foot to top of the box; `slant` counted from upright, to the right. */
export const slantLines = (box, slant, gap) => {
  const k = Math.tan((Math.max(-60, Math.min(60, slant)) * Math.PI) / 180); const step = Math.max(10, gap); const out = [];
  const from = Math.min(box.x0 - k * box.y0, box.x0 - k * box.y1); const to = Math.max(box.x1 - k * box.y0, box.x1 - k * box.y1); // where the lines cross the baseline
  for (let x = Math.ceil(from / step) * step; x <= to && out.length < 200; x += step) {
    // cut to the box: the y where the line enters and leaves its sides
    let [lo, hi] = [box.y0, box.y1]; if (Math.abs(k) > 1e-6) { const a = (box.x0 - x) / k; const b = (box.x1 - x) / k; lo = Math.max(lo, Math.min(a, b)); hi = Math.min(hi, Math.max(a, b)); }
    if (hi - lo > 1) out.push([r(x + k * lo), r(lo), r(x + k * hi), r(hi)]);
  }
  return out;
};
/** Dots of the pen side by side and one above the other: `across` columns from x to the right. */
export const nuqtaGrid = (x, y, nib, count, across, angle) => { const a = (angle * Math.PI) / 180; const w = nib * (Math.abs(Math.sin(a)) + Math.abs(Math.cos(a))); return Array.from({ length: across }, (_, i) => nuqtas(x + w * (i + 0.5), y, nib, count, angle)).flat(); };
/** The ladder of nib widths: squares stepping left and right from the baseline up and down. */
export const nibLadder = (x, nib, up, down) => [...Array.from({ length: up }, (_, i) => ({ x: x + (i % 2 ? nib : 0), y: i * nib, n: i + 1 })), ...Array.from({ length: down }, (_, i) => ({ x: x + (i % 2 ? 0 : nib), y: -(i + 1) * nib, n: -(i + 1) }))];
/** Dots of the pen on their corner, one above the other, as Arabic letters are measured. */
export const nuqtas = (x, y, nib, count, angle) => { const a = (angle * Math.PI) / 180; const h = nib * (Math.abs(Math.sin(a)) + Math.abs(Math.cos(a))); const u = [Math.cos(a) * nib / 2, Math.sin(a) * nib / 2]; return Array.from({ length: count }, (_, i) => { const cy = y + h * (i + 0.5); return [[x - u[0] + u[1], cy - u[1] - u[0]], [x + u[0] + u[1], cy + u[1] - u[0]], [x + u[0] - u[1], cy + u[1] + u[0]], [x - u[0] - u[1], cy - u[1] + u[0]]].map(q => q.map(r)); }); };
/** Where each live stroke begins, in the order they were painted: [{ n, x, y, dx, dy }]. */
export const strokeOrder = (g) => strokesAround(g).map((it, i) => { const [x, y] = it.line[0]; const q = it.line[Math.min(it.line.length - 1, Math.max(1, Math.floor(it.line.length / 6)))]; const L = Math.hypot(q[0] - x, q[1] - y) || 1; return { n: i + 1, x, y, dx: (q[0] - x) / L, dy: (q[1] - y) / L, id: it.id, at: it.at }; });
