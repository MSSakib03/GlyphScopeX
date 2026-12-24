// Guides a calligrapher rules before writing: lines at the pen's angle, heights counted in nib
// widths, and dots of the pen (nuqta) to measure letters by, plus the order of the strokes.

import { livePieces, pieceNow } from './live';

const r = (v) => Math.round(v * 10) / 10;
export const GUIDE_DEFAULTS = { angle: 40, nib: 80, up: 5, down: 3, body: 0, angles: true, ladder: true, dots: false, order: true };
/** The guides as chosen, the rest as usual; the pen's width goes by the size of the font's square. */
export const guidesOf = (chosen, upm = 1000) => ({ ...GUIDE_DEFAULTS, nib: Math.round(upm * 0.08), ...(chosen || {}) });

/** Parallel lines at the pen's angle through a box, `gap` apart. */
export const penAngleLines = (box, angle, gap) => {
  const a = (angle * Math.PI) / 180; const nx = -Math.sin(a); const ny = Math.cos(a); const c = [[box.x0, box.y0], [box.x1, box.y0], [box.x0, box.y1], [box.x1, box.y1]].map(([x, y]) => x * nx + y * ny);
  const lo = Math.min(...c); const hi = Math.max(...c); const L = Math.hypot(box.x1 - box.x0, box.y1 - box.y0); const out = []; const step = Math.max(10, gap);
  for (let d = Math.ceil(lo / step) * step; d <= hi && out.length < 200; d += step) { const cx = nx * d; const cy = ny * d; const mid = ((box.x0 + box.x1) / 2 - cx) * Math.cos(a) + ((box.y0 + box.y1) / 2 - cy) * Math.sin(a); const x = cx + Math.cos(a) * mid; const y = cy + Math.sin(a) * mid; out.push([r(x - Math.cos(a) * L), r(y - Math.sin(a) * L), r(x + Math.cos(a) * L), r(y + Math.sin(a) * L)]); }
  return out;
};
/** The ladder of nib widths: squares stepping left and right from the baseline up and down. */
export const nibLadder = (x, nib, up, down) => [...Array.from({ length: up }, (_, i) => ({ x: x + (i % 2 ? nib : 0), y: i * nib, n: i + 1 })), ...Array.from({ length: down }, (_, i) => ({ x: x + (i % 2 ? 0 : nib), y: -(i + 1) * nib, n: -(i + 1) }))];
/** Dots of the pen on their corner, one above the other, as Arabic letters are measured. */
export const nuqtas = (x, y, nib, count, angle) => { const a = (angle * Math.PI) / 180; const h = nib * (Math.abs(Math.sin(a)) + Math.abs(Math.cos(a))); const u = [Math.cos(a) * nib / 2, Math.sin(a) * nib / 2]; return Array.from({ length: count }, (_, i) => { const cy = y + h * (i + 0.5); return [[x - u[0] + u[1], cy - u[1] - u[0]], [x + u[0] + u[1], cy + u[1] - u[0]], [x + u[0] - u[1], cy + u[1] + u[0]], [x - u[0] - u[1], cy - u[1] + u[0]]].map(q => q.map(r)); }); };
/** Where each live stroke begins, in the order they were painted: [{ n, x, y, dx, dy }]. */
export const strokeOrder = (g) => livePieces(g).map(pieceNow).filter(it => it.kind === 'stroke').map((it, i) => { const [x, y] = it.line[0]; const q = it.line[Math.min(it.line.length - 1, Math.max(1, Math.floor(it.line.length / 6)))]; const L = Math.hypot(q[0] - x, q[1] - y) || 1; return { n: i + 1, x, y, dx: (q[0] - x) / L, dy: (q[1] - y) / L, id: it.id, at: it.at }; });
