// Reading a photo of a form (sheetForm.js): the four corner marks are looked for, the page is pulled square between them, the
// row of squares says which form and page it is, and every cell is cut out as a small grey picture, ready to be traced where it
// stands. No picture leaves the device and nothing but this file is needed.

import { CODE, CORNERS, GRID, MARK, PAGE, PER_PAGE, cellAt, readCode } from './sheetForm';

/** Grey, 0 black to 255 white, of { data, width, height } with four bytes a pixel. */
export const greyOf = ({ data, width, height }) => { const g = new Uint8Array(width * height); for (let i = 0; i < g.length; i++) g[i] = (data[i * 4] * 77 + data[i * 4 + 1] * 151 + data[i * 4 + 2] * 28) >> 8; return g; };
/** Dark places against what is around them, so that a shadow over the page does not count as ink. */
const darkIn = (g, w, h) => {
  const s = new Float64Array((w + 1) * (h + 1)); for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += g[y * w + x]; s[(y + 1) * (w + 1) + x + 1] = s[y * (w + 1) + x + 1] + row; } }
  const R = Math.max(12, Math.round(Math.max(w, h) / 22)); const out = new Uint8Array(w * h); for (let y = 0; y < h; y++) { const y0 = Math.max(0, y - R); const y1 = Math.min(h, y + R + 1); for (let x = 0; x < w; x++) { const x0 = Math.max(0, x - R); const x1 = Math.min(w, x + R + 1); const m = (s[y1 * (w + 1) + x1] - s[y0 * (w + 1) + x1] - s[y1 * (w + 1) + x0] + s[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0)); if (g[y * w + x] < m * 0.72 - 4) out[y * w + x] = 1; } } return out;
};
/** Connected dark shapes: [{ x0, y0, x1, y1, n, cx, cy }]. */
const shapesIn = (m, w, h) => {
  const seen = new Uint8Array(w * h); const stack = new Int32Array(w * h); const out = [];
  for (let i = 0; i < m.length; i++) { if (!m[i] || seen[i]) continue; let k = 0; stack[k++] = i; seen[i] = 1; const b = { x0: w, y0: h, x1: 0, y1: 0, n: 0, cx: 0, cy: 0 };
    while (k) { const j = stack[--k]; const x = j % w; const y = (j - x) / w; b.n++; b.cx += x; b.cy += y; if (x < b.x0) b.x0 = x; if (x > b.x1) b.x1 = x; if (y < b.y0) b.y0 = y; if (y > b.y1) b.y1 = y; if (x > 0 && m[j - 1] && !seen[j - 1]) { seen[j - 1] = 1; stack[k++] = j - 1; } if (x < w - 1 && m[j + 1] && !seen[j + 1]) { seen[j + 1] = 1; stack[k++] = j + 1; } if (y > 0 && m[j - w] && !seen[j - w]) { seen[j - w] = 1; stack[k++] = j - w; } if (y < h - 1 && m[j + w] && !seen[j + w]) { seen[j + w] = 1; stack[k++] = j + w; } }
    if (b.n > 12) out.push({ ...b, cx: b.cx / b.n, cy: b.cy / b.n }); } return out;
};
/** The corner marks: square rings of dark with white in them, `solid` when a dark square stands in the middle. */
const marksIn = (shapes, w, h) => {
  const least = Math.max(w, h) / 90; const most = Math.max(w, h) / 9; const size = (b) => [b.x1 - b.x0 + 1, b.y1 - b.y0 + 1];
  return shapes.flatMap((b) => {
    const [bw, bh] = size(b); if (bw < least || bw > most || bh < least || bh > most || bw / bh > 1.7 || bh / bw > 1.7) return []; const fill = b.n / (bw * bh); if (fill < 0.2 || fill > 0.72) return []; const mx = (b.x0 + b.x1) / 2; const my = (b.y0 + b.y1) / 2; if (Math.hypot(b.cx - mx, b.cy - my) > Math.max(bw, bh) * 0.12) return [];
    const inner = shapes.find(c => { const [cw, ch] = size(c); return c !== b && c.x0 > b.x0 && c.x1 < b.x1 && c.y0 > b.y0 && c.y1 < b.y1 && cw > bw * 0.25 && cw < bw * 0.66 && ch > bh * 0.25 && ch < bh * 0.66 && c.n / (cw * ch) > 0.55; }); return [{ x: inner ? inner.cx : mx, y: inner ? inner.cy : my, size: Math.max(bw, bh), solid: !!inner }];
  });
};
/** The map from the paper (mm) to the picture (px) by four pairs of points: (x, y) → [px, py]. */
export const mapBy = (from, to) => {
  const A = []; const d = []; from.forEach(([x, y], i) => { const [u, v] = to[i]; A.push([x, y, 1, 0, 0, 0, -x * u, -y * u]); d.push(u); A.push([0, 0, 0, x, y, 1, -x * v, -y * v]); d.push(v); });
  for (let i = 0; i < 8; i++) { let p = i; for (let j = i + 1; j < 8; j++) if (Math.abs(A[j][i]) > Math.abs(A[p][i])) p = j; if (Math.abs(A[p][i]) < 1e-9) return null; [A[i], A[p]] = [A[p], A[i]]; [d[i], d[p]] = [d[p], d[i]]; for (let j = i + 1; j < 8; j++) { const f = A[j][i] / A[i][i]; if (!f) continue; for (let k = i; k < 8; k++) A[j][k] -= f * A[i][k]; d[j] -= f * d[i]; } }
  const h = new Array(8); for (let i = 7; i >= 0; i--) { let s = d[i]; for (let k = i + 1; k < 8; k++) s -= A[i][k] * h[k]; h[i] = s / A[i][i]; } return (x, y) => { const q = h[6] * x + h[7] * y + 1; return [(h[0] * x + h[1] * y + h[2]) / q, (h[3] * x + h[4] * y + h[5]) / q]; };
};
const lightAt = (g, w, h, x, y) => { const X = Math.max(0, Math.min(w - 1.001, x)); const Y = Math.max(0, Math.min(h - 1.001, y)); const i = Math.floor(X); const j = Math.floor(Y); const a = X - i; const b = Y - j; const at = j * w + i; const r = Math.min(1, w - 1 - i); const s = Math.min(1, h - 1 - j) * w; return (g[at] * (1 - a) + g[at + r] * a) * (1 - b) + (g[at + s] * (1 - a) + g[at + s + r] * a) * b; };
const turn = (l, k) => l.map((_, i) => l[(i + k) % l.length]);

/**
 * Find a form in a picture.
 * @param {{ grey: Uint8Array, width: number, height: number }} pic
 * @returns {{ form: number, page: number, at: (x: number, y: number) => [number, number] } | null}  `at`: millimetres on the paper → pixels
 */
export const findForm = ({ grey, width: w, height: h }) => {
  // a large photo is looked through at half its size or less
  const f = Math.max(1, Math.ceil(Math.max(w, h) / 1700)); const W = Math.floor(w / f); const H = Math.floor(h / f); let g = grey; if (f > 1) { g = new Uint8Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0; for (let j = 0; j < f; j++) for (let i = 0; i < f; i++) s += grey[(y * f + j) * w + x * f + i]; g[y * W + x] = s / (f * f); } }
  const marks = marksIn(shapesIn(darkIn(g, W, H), W, H), W, H); if (marks.length < 4) return null; const mid = [marks.reduce((s, m) => s + m.x, 0) / marks.length, marks.reduce((s, m) => s + m.y, 0) / marks.length]; const far = marks.slice().sort((a, b) => Math.hypot(b.x - mid[0], b.y - mid[1]) - Math.hypot(a.x - mid[0], a.y - mid[1])).slice(0, 9); let best = null;
  // three marks with a square and one without, round a wide four-sided field
  const solids = far.filter(m => m.solid); far.filter(m => !m.solid).forEach((ring) => { for (let a = 0; a < solids.length; a++) for (let b = a + 1; b < solids.length; b++) for (let c = b + 1; c < solids.length; c++) { const four = [ring, solids[a], solids[b], solids[c]]; const cx = four.reduce((s, q) => s + q.x, 0) / 4; const cy = four.reduce((s, q) => s + q.y, 0) / 4; const round = four.sort((p, q) => Math.atan2(p.y - cy, p.x - cx) - Math.atan2(q.y - cy, q.x - cx)); const area = Math.abs(round.reduce((s, q, i) => { const n = round[(i + 1) % 4]; return s + q.x * n.y - n.x * q.y; }, 0)) / 2; const sizes = four.map(q => q.size); if (Math.max(...sizes) > Math.min(...sizes) * 2.2) continue; if (!best || area > best.area) best = { area, round, ring }; } });
  if (!best || best.area < W * H * 0.08) return null; const k = best.round.indexOf(best.ring); const inOrder = turn(best.round, (k + 2) % 4); // (clockwise on the page: top left first, the ring third)
  const at = mapBy(CORNERS, inOrder.map(q => [(q.x + 0.5) * f, (q.y + 0.5) * f])); if (!at) return null; const mean = (x, y, s) => { let v = 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const [px, py] = at(x + (i * s) / 8, y + (j * s) / 8); v += lightAt(grey, w, h, px, py); } return v / 25; };
  const paper = [mean(CODE.x - 4, CODE.y + CODE.s / 2, 3), mean(CODE.x + CODE.n * CODE.s + 4, CODE.y + CODE.s / 2, 3)]; const ink = mean(CORNERS[0][0], CORNERS[0][1], (MARK * 3) / 7); const bits = Array.from({ length: CODE.n }, (_, i) => { const t = (i + 0.5) / CODE.n; return mean(CODE.x + (i + 0.5) * CODE.s, CODE.y + CODE.s / 2, CODE.s * 0.7) < (paper[0] * (1 - t) + paper[1] * t + ink) / 2; }); const said = readCode(bits); return said ? { ...said, at } : null;
};
/** The light of the paper made the same all over (240), so that a shadow falling through a cell is not taken for ink. */
const evenLight = (g, w, h, step) => {
  const nx = Math.max(1, Math.round(w / step)); const ny = Math.max(1, Math.round(h / step)); const top = new Float64Array(nx * ny); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const count = new Uint32Array(256); let n = 0; const y1 = Math.min(h, Math.ceil(((j + 1) * h) / ny)); const x1 = Math.min(w, Math.ceil(((i + 1) * w) / nx)); for (let y = Math.floor((j * h) / ny); y < y1; y++) for (let x = Math.floor((i * w) / nx); x < x1; x++) { count[g[y * w + x]]++; n++; } let k = 255; let s = 0; while (k > 0 && s < n * 0.12) s += count[k--]; top[j * nx + i] = k; }
  // where the pen filled a square the paper beside it says how light it is there; a shadow is never darker than a third of the lightest place
  const most = Math.max(...top); const near = top.map((v, q) => { if (v > most * 0.4) return v; const i = q % nx; const j = (q - i) / nx; let b = most * 0.4; for (let a = -2; a <= 2; a++) for (let c = -2; c <= 2; c++) { const X = i + c; const Y = j + a; if (X >= 0 && Y >= 0 && X < nx && Y < ny && top[Y * nx + X] > b) b = top[Y * nx + X]; } return b; });
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const p = near[Math.min(ny - 1, Math.floor((y * ny) / h)) * nx + Math.min(nx - 1, Math.floor((x * nx) / w))]; g[y * w + x] = Math.min(255, (g[y * w + x] * 240) / Math.max(30, p)); }
};
/** The writing of a cell pulled square: { grey, width, height, inked }, `px` pixels for a millimetre. The edge with its line is left out. */
export const cellPicture = ({ grey, width: w, height: h }, at, i, px = 14) => {
  const c = cellAt(i); const e = 0.45; const W = Math.round((c.w - 2 * e) * px); const H = Math.round((c.h - 2 * e) * px); const out = new Uint8Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const [a, b] = at(c.x + e + (x + 0.5) / px, c.y + e + (y + 0.5) / px); out[y * W + x] = lightAt(grey, w, h, a, b); }
  evenLight(out, W, H, Math.round(px * 2.2)); const level = 118; let dark = 0; for (let k = 0; k < out.length; k++) if (out[k] < level) dark++; // (the pale letter and the lines are far lighter than this)
  return { grey: out, width: W, height: H, level, inked: dark > px * px * 0.7, edge: e, px };
};
/** Where the picture of a cell stands in the glyph, in font units, as the tracer wants it: { x, y, width, height } (y: its bottom). */
export const cellPlace = (pic, frame) => { const u = 1 / (frame.k * pic.px); const w = pic.width * u; const h = pic.height * u; return { x: (pic.edge - frame.left) / frame.k, y: (frame.base - pic.edge) / frame.k - h, width: w, height: h }; };
export const FORM_SIZE = { PAGE, GRID, PER_PAGE };
