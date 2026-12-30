// A picture made ready for tracing: grey, the uneven light of a phone photo taken out, grain
// calmed, split into ink and paper, specks gone, turned straight, cut to the ink, or pulled
// square from four corners. All on typed arrays and without the DOM, so it runs in a worker:
// the caller hands over pixels as ImageData gives them ({ data, width, height }).
// A step that finds nothing to do returns the very array it was given.

const PI = Math.PI;

/**
 * Grey levels (0 black .. 255 white) of RGBA pixels; see-through parts count as white paper.
 * A picture that is grey already (one byte a pixel) is taken as it is.
 */
export const toGrey = ({ data, width, height }, { invert = false } = {}) => {
  const n = width * height;
  if (data.length === n) { if (!invert && data instanceof Uint8Array) return data; const g = new Uint8Array(n); for (let i = 0; i < n; i++) g[i] = invert ? 255 - data[i] : data[i]; return g; }
  const g = new Uint8Array(n);
  for (let i = 0, o = 0; i < n; i++, o += 4) {
    let v = (data[o] * 77 + data[o + 1] * 150 + data[o + 2] * 29 + 128) >> 8;
    if (invert) v = 255 - v;
    const a = data[o + 3];
    g[i] = a === 255 ? v : ((v * a + 255 * (255 - a) + 127) / 255) | 0;
  }
  return g;
};

/** How strong the grain is: the usual jump of a pixel against its neighbours, in grey levels. */
export const grainOf = (grey, w, h) => {
  if (w < 3 || h < 3) return 0;
  const hist = new Uint32Array(1024); let count = 0;
  const step = Math.max(1, Math.round(Math.sqrt((w * h) / 250000)));
  for (let y = 1; y < h - 1; y += step) for (let x = 1; x < w - 1; x += step) {
    const i = y * w + x;
    const l = Math.abs(grey[i - w - 1] - 2 * grey[i - w] + grey[i - w + 1] - 2 * grey[i - 1] + 4 * grey[i] - 2 * grey[i + 1] + grey[i + w - 1] - 2 * grey[i + w] + grey[i + w + 1]);
    hist[l > 1023 ? 1023 : l]++; count++;
  }
  let seen = 0; let m = 0; while (m < 1023 && (seen += hist[m]) < count / 2) m++;
  return m / 4.047; // the middle of |L| is 0.6745 × 6 σ
};

const blurOnce = (src, w, h) => {
  const tmp = new Uint8Array(w * h); const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) { const r = y * w; for (let x = 0; x < w; x++) tmp[r + x] = (src[r + (x ? x - 1 : 0)] + src[r + x] + src[r + (x < w - 1 ? x + 1 : x)] + 1) / 3; }
  for (let y = 0; y < h; y++) { const r = y * w; const a = y ? r - w : r; const b = y < h - 1 ? r + w : r; for (let x = 0; x < w; x++) out[r + x] = (tmp[a + x] + tmp[r + x] + tmp[b + x] + 1) / 3; }
  return out;
};
/** Grain calmed: each pixel becomes the average of its neighbours, `amount` times (0 = as it is). */
export const calm = (grey, w, h, amount = 1) => { let g = grey; for (let k = 0; k < Math.min(6, Math.round(amount)); k++) g = blurOnce(g, w, h); return g; };

/** The brightest (or darkest) value within R cells, along rows then columns. */
const slide = (src, cw, ch, R, max) => {
  const tmp = new Float32Array(cw * ch); const out = new Float32Array(cw * ch);
  for (let y = 0; y < ch; y++) {
    const r = y * cw;
    for (let x = 0; x < cw; x++) { const a = x - R < 0 ? 0 : x - R; const b = x + R >= cw ? cw - 1 : x + R; let v = src[r + a]; if (max) { for (let k = a + 1; k <= b; k++) if (src[r + k] > v) v = src[r + k]; } else for (let k = a + 1; k <= b; k++) if (src[r + k] < v) v = src[r + k]; tmp[r + x] = v; }
  }
  for (let x = 0; x < cw; x++) for (let y = 0; y < ch; y++) { const a = y - R < 0 ? 0 : y - R; const b = y + R >= ch ? ch - 1 : y + R; let v = tmp[a * cw + x]; if (max) { for (let k = a + 1; k <= b; k++) if (tmp[k * cw + x] > v) v = tmp[k * cw + x]; } else for (let k = a + 1; k <= b; k++) if (tmp[k * cw + x] < v) v = tmp[k * cw + x]; out[y * cw + x] = v; }
  return out;
};
/** The average within R cells, along rows then columns. */
const soften = (src, cw, ch, R) => {
  const tmp = new Float32Array(cw * ch); const out = new Float32Array(cw * ch); const run = new Float64Array(Math.max(cw, ch) + 1);
  for (let y = 0; y < ch; y++) { const r = y * cw; for (let x = 0; x < cw; x++) run[x + 1] = run[x] + src[r + x]; for (let x = 0; x < cw; x++) { const a = x - R < 0 ? 0 : x - R; const b = x + R >= cw ? cw - 1 : x + R; tmp[r + x] = (run[b + 1] - run[a]) / (b - a + 1); } }
  for (let x = 0; x < cw; x++) { for (let y = 0; y < ch; y++) run[y + 1] = run[y] + tmp[y * cw + x]; for (let y = 0; y < ch; y++) { const a = y - R < 0 ? 0 : y - R; const b = y + R >= ch ? ch - 1 : y + R; out[y * cw + x] = (run[b + 1] - run[a]) / (b - a + 1); } }
  return out;
};

/**
 * The paper made evenly bright (a phone photo is darker in a corner, or has a shadow across it):
 * the paper's brightness is read around every place and each pixel is lifted by what is missing
 * there. Dark things narrower than twice `reach` pixels are ink, not shadow (default: a third of
 * the picture), and so is anything darker than a third of the paper. Returns the same array
 * when the light is even already.
 */
export const flattenLight = (grey, w, h, { reach = 0 } = {}) => {
  if (w < 16 || h < 16) return grey;
  const cell = Math.max(4, Math.round(Math.max(w, h) / 96));
  const cw = Math.ceil(w / cell); const ch = Math.ceil(h / cell);
  const top = new Float32Array(cw * ch);
  // the brightest place of each cell, grain averaged out over four pixels
  for (let cy = 0; cy < ch; cy++) for (let cx = 0; cx < cw; cx++) {
    const x1 = Math.min(w - 1, (cx + 1) * cell); const y1 = Math.min(h - 1, (cy + 1) * cell); let m = 0;
    for (let y = Math.min(cy * cell, h - 2); y < y1; y += 2) for (let x = Math.min(cx * cell, w - 2); x < x1; x += 2) { const i = y * w + x; const v = grey[i] + grey[i + 1] + grey[i + w] + grey[i + w + 1]; if (v > m) m = v; }
    top[cy * cw + cx] = m / 4;
  }
  const R = Math.max(2, Math.round((reach || Math.max(w, h) / 6) / cell));
  const closed = slide(slide(top, cw, ch, R, true), cw, ch, R, false);
  // what is still very dark is a mass of ink (a fat letter that fills the picture), not a shadow:
  // paper in a shadow keeps a third of its light and more. Such places take the paper around them.
  let bright = 0; for (let i = 0; i < closed.length; i++) if (closed[i] > bright) bright = closed[i];
  const seen = new Float32Array(closed.length); const kept = new Float32Array(closed.length);
  const dark = (x, y) => x >= 0 && y >= 0 && x < cw && y < ch && closed[y * cw + x] < 0.3 * bright;
  // (the cells at the rim of such a mass are half ink: they say nothing either)
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { let near = false; for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1; dx++) if (dark(x + dx, y + dy)) { near = true; break; } if (!near) { seen[y * cw + x] = 1; kept[y * cw + x] = closed[y * cw + x]; } }
  const S = Math.max(1, R >> 1); const sum = soften(kept, cw, ch, S); const share = soften(seen, cw, ch, S);
  const paper = sum.map((v, i) => (share[i] > 0.02 ? v / share[i] : bright));
  let lo = 255; let hi = 0; for (let i = 0; i < paper.length; i++) { if (paper[i] < lo) lo = paper[i]; if (paper[i] > hi) hi = paper[i]; }
  if (hi < 8 || hi - lo < 0.06 * hi) return grey; // even
  const gain = paper.map(v => hi / Math.max(8, v));
  const out = new Uint8Array(w * h);
  const ix = new Int32Array(w); const fx = new Float32Array(w);
  for (let x = 0; x < w; x++) { const u = Math.max(0, Math.min(cw - 1, (x + 0.5) / cell - 0.5)); ix[x] = Math.min(cw - 2, u | 0); fx[x] = cw > 1 ? u - ix[x] : 0; if (cw < 2) ix[x] = 0; }
  for (let y = 0; y < h; y++) {
    const v = Math.max(0, Math.min(ch - 1, (y + 0.5) / cell - 0.5)); const iy = ch > 1 ? Math.min(ch - 2, v | 0) : 0; const fy = ch > 1 ? v - iy : 0;
    const r0 = iy * cw; const r1 = (ch > 1 ? iy + 1 : iy) * cw;
    for (let x = 0; x < w; x++) {
      const a = ix[x]; const b = cw > 1 ? a + 1 : a; const f = fx[x];
      const g = (gain[r0 + a] * (1 - f) + gain[r0 + b] * f) * (1 - fy) + (gain[r1 + a] * (1 - f) + gain[r1 + b] * f) * fy;
      const o = grey[y * w + x] * g; out[y * w + x] = o > 255 ? 255 : o;
    }
  }
  return out;
};

/** How many pixels have each grey level. */
export const histogramOf = (grey) => { const hist = new Float64Array(256); for (let i = 0; i < grey.length; i++) hist[grey[i]]++; return hist; };
/**
 * The grey level that best splits ink from paper (Otsu's method), from a histogram: ink is
 * every level below it. 128 when there is one grey only.
 */
export const otsuLevel = (hist) => {
  let total = 0; let sumAll = 0;
  for (let i = 0; i < 256; i++) { total += hist[i]; sumAll += i * hist[i]; }
  if (!total) return 128;
  let w0 = 0; let sum0 = 0; let best = -1; let first = 0; let last = 0;
  for (let t = 0; t < 255; t++) {
    w0 += hist[t]; sum0 += t * hist[t];
    const w1 = total - w0;
    if (!w0 || !w1) continue;
    const m0 = sum0 / w0; const m1 = (sumAll - sum0) / w1;
    const v = w0 * w1 * (m0 - m1) * (m0 - m1);
    if (v > best * (1 + 1e-9)) { best = v; first = t; last = t; } else if (v >= best * (1 - 1e-9)) last = t;
  }
  return best < 0 ? 128 : Math.min(255, Math.floor((first + last) / 2) + 1);
};

/**
 * Ink and paper: 1 where the grey is darker than the level. `level` is 'auto' (Otsu) or 0..255;
 * `weight` moves it: more makes every stroke heavier, less makes it lighter (grey levels).
 * @returns {{ mask: Uint8Array, level: number }}
 */
export const toMask = (grey, w, h, { level = 'auto', weight = 0 } = {}) => {
  const base = level === 'auto' || level == null ? otsuLevel(histogramOf(grey)) : Number(level);
  const at = Math.max(0, Math.min(256, Math.round(base + (Number(weight) || 0))));
  const mask = new Uint8Array(w * h);
  for (let i = 0; i < mask.length; i++) mask[i] = grey[i] < at ? 1 : 0;
  return { mask, level: at };
};

/**
 * The separate pieces of a mask. Pieces are numbered from 1 in reading order of their first
 * pixel; `eight`: pixels that touch by a corner belong together.
 * @returns {{ labels: Int32Array, count: number, x0: Int32Array, y0: Int32Array, x1: Int32Array, y1: Int32Array, area: Int32Array }}
 *   boxes by piece number (index 0 unused), x1 and y1 one past the last pixel
 */
export const labelMask = (mask, w, h, eight = true) => {
  const n = w * h; const labels = new Int32Array(n); let stack = new Int32Array(4096);
  const X0 = [0]; const Y0 = [0]; const X1 = [0]; const Y1 = [0]; const A = [0]; let count = 0;
  for (let start = 0; start < n; start++) {
    if (!mask[start] || labels[start]) continue;
    const id = ++count; let top = 0; let x0 = w; let y0 = h; let x1 = 0; let y1 = 0; let area = 0;
    stack[top++] = start;
    // whole runs of a row at a time: a large piece is filled many times faster than pixel by pixel
    while (top) {
      const i = stack[--top]; if (labels[i]) continue;
      const y = (i / w) | 0; const row = y * w; const end = row + w - 1; let l = i; let r = i;
      while (l > row && mask[l - 1] && !labels[l - 1]) l--;
      while (r < end && mask[r + 1] && !labels[r + 1]) r++;
      for (let j = l; j <= r; j++) labels[j] = id;
      area += r - l + 1; if (l - row < x0) x0 = l - row; if (r - row >= x1) x1 = r - row + 1; if (y < y0) y0 = y; if (y >= y1) y1 = y + 1;
      const a = eight && l > row ? l - 1 : l; const b = eight && r < end ? r + 1 : r;
      if (top + 2 * (b - a + 2) > stack.length) { const more = new Int32Array(Math.max(stack.length * 2, top + 2 * (b - a + 2))); more.set(stack.subarray(0, top)); stack = more; }
      if (y > 0) for (let j = a - w; j <= b - w; j++) if (mask[j] && !labels[j]) { stack[top++] = j; while (j < b - w && mask[j + 1] && !labels[j + 1]) j++; }
      if (y < h - 1) for (let j = a + w; j <= b + w; j++) if (mask[j] && !labels[j]) { stack[top++] = j; while (j < b + w && mask[j + 1] && !labels[j + 1]) j++; }
    }
    X0.push(x0); Y0.push(y0); X1.push(x1); Y1.push(y1); A.push(area);
  }
  return { labels, count, x0: Int32Array.from(X0), y0: Int32Array.from(Y0), x1: Int32Array.from(X1), y1: Int32Array.from(Y1), area: Int32Array.from(A) };
};

/**
 * Specks of ink and pinholes in the ink taken out. `minArea` and `minHole` in pixels; 'auto':
 * a five-hundredth of the largest piece, at least 4. Returns the same mask when it is clean.
 */
export const despeckle = (mask, w, h, { minArea = 'auto', minHole = 'auto' } = {}) => {
  const ink = labelMask(mask, w, h, true);
  let biggest = 0; for (let i = 1; i <= ink.count; i++) if (ink.area[i] > biggest) biggest = ink.area[i];
  const auto = Math.max(4, Math.round(biggest * 0.002));
  const least = minArea === 'auto' ? auto : Number(minArea) || 0; const leastHole = minHole === 'auto' ? auto : Number(minHole) || 0;
  let out = mask;
  const own = () => { if (out === mask) out = mask.slice(); return out; };
  let specks = false; for (let i = 1; i <= ink.count; i++) if (ink.area[i] < least) { specks = true; break; }
  if (specks) { const o = own(); for (let i = 0; i < o.length; i++) if (ink.labels[i] && ink.area[ink.labels[i]] < least) o[i] = 0; }
  if (leastHole > 1) {
    const inv = new Uint8Array(w * h); for (let i = 0; i < inv.length; i++) inv[i] = out[i] ? 0 : 1;
    const gap = labelMask(inv, w, h, false);
    const fill = new Uint8Array(gap.count + 1); let any = false;
    for (let i = 1; i <= gap.count; i++) if (gap.area[i] < leastHole && gap.x0[i] > 0 && gap.y0[i] > 0 && gap.x1[i] < w && gap.y1[i] < h) { fill[i] = 1; any = true; }
    if (any) { const o = own(); for (let i = 0; i < o.length; i++) if (fill[gap.labels[i]]) o[i] = 1; }
  }
  return out;
};

// The pixels on the edge of the ink: `upright` false, those with paper above or below (tops and bottoms of strokes); true,
// those with paper to the left or right (the sides of stems). At most 24,000 of them, measured from the middle of the picture.
const edgePixels = (mask, w, h, upright) => {
  const on = (x, y) => (upright ? x === 0 || !mask[y * w + x - 1] || x === w - 1 || !mask[y * w + x + 1] : y === 0 || !mask[(y - 1) * w + x] || y === h - 1 || !mask[(y + 1) * w + x]);
  let total = 0;
  for (let y = 0; y < h; y++) { const r = y * w; for (let x = 0; x < w; x++) if (mask[r + x] && on(x, y)) total++; }
  const keep = Math.max(1, Math.ceil(total / 24000)); const n = Math.ceil(total / keep);
  const px = new Float32Array(n); const py = new Float32Array(n); let k = 0; let seen = 0;
  for (let y = 0; y < h; y++) { const r = y * w; for (let x = 0; x < w; x++) if (mask[r + x] && on(x, y)) { if (seen++ % keep === 0 && k < n) { px[k] = x - w / 2; py[k] = y - h / 2; k++; } } }
  return { px, py, k, total };
};
// How sharply edge pixels pile up on a ruler held at `deg`: level edges are laid on an upright ruler, the sides of stems on a level one.
const pileUp = (e, reach, upright) => (deg, bin) => {
  const a = (deg * PI) / 180; const c = Math.cos(a) / bin; const s = Math.sin(a) / bin; const size = Math.ceil((2 * reach) / bin) + 2; const off = reach / bin + 1;
  const hist = new Float32Array(size);
  for (let i = 0; i < e.k; i++) { const p = (upright ? e.px[i] * c + e.py[i] * s : e.py[i] * c - e.px[i] * s) + off; const b = p | 0; const f = p - b; hist[b] += 1 - f; hist[b + 1] += f; }
  let sum = 0; for (let i = 0; i < size; i++) sum += hist[i] * hist[i];
  return sum / bin; // wider bins hold more: the same scale at every bin width
};
// The angle at which the pile is sharpest, from coarse to fine (a wide ruler first, or the narrow peak is stepped over).
const sharpest = (score, side, range, least) => {
  let best = 0; let step = 0.5; let span = range; let bin = Math.max(1, (side * Math.tan((0.5 * PI) / 180)) / 2);
  let sure = 0;
  for (let level = 0; level < 3; level++) {
    let top = -1; let at = best; const scores = []; const tried = [];
    for (let d = best - span; d <= best + span + 1e-9; d += step) { const v = score(d, bin); scores.push(v); tried.push(d); if (v > top) { top = v; at = d; } }
    // a short straight edge piles up as well over a degree or so: of angles that score alike, the middle one is taken, not the first
    { let i0 = tried.indexOf(at); let i1 = i0; while (i0 > 0 && scores[i0 - 1] >= top * 0.995) i0--; while (i1 < scores.length - 1 && scores[i1 + 1] >= top * 0.995) i1++; at = tried[(i0 + i1) >> 1]; if ((i0 + i1) % 2) at = (at + tried[((i0 + i1) >> 1) + 1]) / 2; }
    if (level === 0) { const sorted = [...scores].sort((p, q) => p - q); const mid = sorted[sorted.length >> 1] || 1; sure = top / mid - 1; if (sure < least) return { angle: 0, sure: Math.max(0, sure) }; }
    best = at; span = step; step /= 5; bin = Math.max(1, bin / 5);
  }
  // the top of the peak between the last steps
  const d = step * 5; const a = score(best - d, 1); const b = score(best, 1); const c = score(best + d, 1);
  const den = a - 2 * b + c; if (den < 0) best += Math.max(-d, Math.min(d, (0.5 * (a - c) * d) / den));
  return { angle: Math.abs(best) < 0.05 ? 0 : best, sure };
};

/** The widest a single letter is taken to be turned: beyond this a lean is somebody's design, not a crooked photo. */
export const LETTER_TURN = 12;
/** The least: under this, upright stems and a level foot say the same, and nothing is turned on the stems' word. */
export const LETTER_LEAST = 2;
/** Below this the level edges are no clear line of writing (a page of letters gives more): the stems are asked as well. */
export const LINES_SURE = 1;

/**
 * What the stems of a letter say about a turn by `deg` (the angle their sides pile up at). The ink is looked at along the
 * stems: a stem is a column with much ink in it. Two things can be read from stems alone:
 *   the cut at a stem's end, when it is straight: square to the stem (a roman letter, turned) or level in the picture
 *     (an italic letter that stands as it should);
 *   the feet of two stems: on a line square to the stems, or on a level line.
 * Round ends and single stems say nothing.
 * @returns {{ square: number, level: number, stems: number }} votes for "turned" and for "leans by design"
 */
export const stemVotes = (mask, w, h, deg) => {
  const a = (deg * PI) / 180; const c = Math.cos(a); const s = Math.sin(a); const step = Math.max(1, Math.ceil(Math.sqrt((w * h) / 400000)));
  const reach = Math.hypot(w, h) / 2 + 2; const n = Math.ceil((2 * reach) / step) + 3;
  const count = new Float32Array(n); const lo = new Float32Array(n).fill(Infinity); const hi = new Float32Array(n).fill(-Infinity); let vMin = Infinity; let vMax = -Infinity;
  for (let y = 0; y < h; y += step) { const r = y * w; for (let x = 0; x < w; x += step) if (mask[r + x]) { const dx = x - w / 2; const dy = y - h / 2; const u = dx * c + dy * s; const v = dy * c - dx * s; const k = Math.round((u + reach) / step); count[k]++; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; if (v < vMin) vMin = v; if (v > vMax) vMax = v; } }
  let most = 0; for (let k = 0; k < n; k++) if (count[k] > most) most = count[k];
  const out = { square: 0, level: 0, stems: 0 }; if (!most || (most * step) < (vMax - vMin) * 0.25) return out;
  // stems: runs of columns with at least 0.6 of the most ink, four columns wide or more
  const groups = []; let from = -1;
  for (let k = 0; k <= n; k++) { const on = k < n && count[k] >= most * 0.6; if (on && from < 0) from = k; if (!on && from >= 0) { if (k - from >= 4) groups.push([from, k - 1]); from = -1; } }
  out.stems = groups.length; if (!groups.length) return out;
  const tol = Math.max(1.5, Math.abs(deg) * 0.3);
  const vote = (ang, weight = 1) => { const sq = Math.abs(ang); const lv = Math.abs(ang + deg); if (sq <= tol && lv - sq >= 1) out.square += weight; else if (lv <= tol && sq - lv >= 1) out.level += weight; };
  const feet = [];
  groups.forEach(([g0, g1]) => {
    const trim = Math.max(1, Math.round((g1 - g0 + 1) * 0.2)); const i0 = g0 + trim; const i1 = g1 - trim; const m = i1 - i0 + 1;
    const end = (arr) => { // a line through the end of the stem, column by column: its slope in degrees, or null when the end is not straight
      if (m < 8) return null; let su = 0; let sv = 0; let suu = 0; let suv = 0;
      for (let k = i0; k <= i1; k++) { const u = k * step; su += u; sv += arr[k]; suu += u * u; suv += u * arr[k]; }
      const den = m * suu - su * su; if (!den) return null; const slope = (m * suv - su * sv) / den; const at0 = (sv - slope * su) / m; let err = 0;
      for (let k = i0; k <= i1; k++) { const d = arr[k] - (at0 + slope * k * step); err += d * d; }
      return Math.sqrt(err / m) <= 1.2 * step ? (Math.atan(slope) * 180) / PI : null;
    };
    // the foot counts twice: a letter stands on it, while a bowl or an arch often joins at the top and hides the cut there
    [end(hi), end(lo)].forEach((ang, k) => { if (ang !== null) vote(ang, k ? 1 : 2); });
    if (m >= 1) { const mid = (i0 + i1) >> 1; feet.push([mid * step, hi[mid]]); }
  });
  for (let i = 0; i < feet.length; i++) for (let j = i + 1; j < feet.length; j++) { const du = feet[j][0] - feet[i][0]; if (du > 8 * step) vote((Math.atan2(feet[j][1] - feet[i][1], du) * 180) / PI, 2); }
  return out;
};

/**
 * How far the lines of writing are turned: degrees clockwise on screen (turnGrey by the
 * opposite puts them level). The tops and bottoms of the ink are laid on a ruler held at every
 * angle; at the right one they pile up at the baselines. `sure` is how clearly one angle wins
 * (0 = no line to go by, as for a single round letter); the angle is 0 then.
 *
 * One letter has no line of writing: a P is a stem and a bowl, and the bowl misleads the ruler. Where the level
 * edges are weak (`LINES_SURE`) the sides of the stems are laid on the ruler too. Stems that lean by 2° to 12° may
 * be a letter turned or a letter that leans by design, so they are believed only with a witness (`stemVotes`): the
 * cut of a stem's end square to the stem, or the feet of two stems on a line square to them. A level cut or level
 * feet say the letter stands as it should, and nothing is turned; with no witness the answer is what it was
 * without the stems. `by`: 'stems' when they decided, 'level' when they said to leave the picture as it is.
 * @returns {{ angle: number, sure: number, by?: 'stems'|'level' }}
 */
export const findSkew = (mask, w, h, { range = 20, letter = true } = {}) => {
  const level = edgePixels(mask, w, h, false);
  if (level.total < 40) return { angle: 0, sure: 0 };
  const reach = Math.hypot(w, h) / 2 + 2; const side = Math.max(w, h);
  const lines = sharpest(pileUp(level, reach, false), side, range, 0.12);
  if (!letter || lines.sure >= LINES_SURE) return lines;
  const sides = edgePixels(mask, w, h, true); if (sides.total < 40) return lines;
  const stems = sharpest(pileUp(sides, reach, true), side, LETTER_TURN + 1, 1);
  if (stems.sure < 1 || Math.abs(stems.angle) > LETTER_TURN) return lines; // no clear stem, or one that leans further than a photo is crooked
  // upright stems: a small turn the level edges speak of is the bowl's doing, and is not taken; a large one is not the bowl's
  if (Math.abs(stems.angle) < LETTER_LEAST) return Math.abs(lines.angle) <= LETTER_LEAST + 0.5 ? { angle: 0, sure: lines.sure, by: 'level' } : lines;
  const votes = stemVotes(mask, w, h, stems.angle);
  if (votes.square > votes.level) return { angle: stems.angle, sure: Math.max(lines.sure, 0.5), by: 'stems' };
  if (votes.level) return { angle: 0, sure: lines.sure, by: 'level' };
  return lines;
};

const sample = (grey, w, h, sx, sy, paper) => {
  if (sx <= -1 || sy <= -1 || sx >= w || sy >= h) return paper;
  const x0 = Math.floor(sx); const y0 = Math.floor(sy); const fx = sx - x0; const fy = sy - y0;
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? paper : grey[y * w + x]);
  return (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
};

/**
 * The picture turned by `deg` degrees clockwise on screen, in a frame that holds all of it; new
 * corners are `paper`. Quarter turns move the pixels as they are. `back` maps a place in the new
 * picture to the old one: x' = a·x + b·y + c, y' = d·x + e·y + f.
 * @returns {{ grey: Uint8Array, width: number, height: number, back: number[] }}
 */
export const turnGrey = (grey, w, h, deg, { paper = 255 } = {}) => {
  const q = ((deg % 360) + 360) % 360;
  if (q === 0) return { grey, width: w, height: h, back: [1, 0, 0, 0, 1, 0] };
  if (q === 90 || q === 180 || q === 270) {
    const W = q === 180 ? w : h; const H = q === 180 ? h : w; const out = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) out[y * W + x] = q === 90 ? grey[(h - 1 - x) * w + y] : q === 180 ? grey[(h - 1 - y) * w + (w - 1 - x)] : grey[x * w + (w - 1 - y)];
    return { grey: out, width: W, height: H, back: q === 90 ? [0, 1, 0, -1, 0, h - 1] : q === 180 ? [-1, 0, w - 1, 0, -1, h - 1] : [0, -1, w - 1, 1, 0, 0] };
  }
  const a = (deg * PI) / 180; const c = Math.cos(a); const s = Math.sin(a);
  const W = Math.ceil(Math.abs(w * c) + Math.abs(h * s) - 1e-6); const H = Math.ceil(Math.abs(w * s) + Math.abs(h * c) - 1e-6);
  const out = new Uint8Array(W * H);
  // a place in the new picture, turned back about the middle
  const back = [c, s, w / 2 - 0.5 - (W / 2 - 0.5) * c - (H / 2 - 0.5) * s, -s, c, h / 2 - 0.5 + (W / 2 - 0.5) * s - (H / 2 - 0.5) * c];
  for (let y = 0; y < H; y++) {
    let sx = back[1] * y + back[2]; let sy = back[4] * y + back[5];
    for (let x = 0; x < W; x++, sx += c, sy -= s) {
      if (sx >= 0 && sy >= 0 && sx < w - 1 && sy < h - 1) {
        const x0 = sx | 0; const y0 = sy | 0; const fx = sx - x0; const fy = sy - y0; const i = y0 * w + x0;
        out[y * W + x] = (grey[i] * (1 - fx) + grey[i + 1] * fx) * (1 - fy) + (grey[i + w] * (1 - fx) + grey[i + w + 1] * fx) * fy + 0.5;
      } else out[y * W + x] = sample(grey, w, h, sx, sy, paper) + 0.5;
    }
  }
  return { grey: out, width: W, height: H, back };
};

/** The box round the ink of a mask: { x0, y0, x1, y1 } (x1, y1 one past), or null without ink. */
export const inkBox = (mask, w, h) => {
  let x0 = w; let y0 = h; let x1 = 0; let y1 = 0;
  for (let y = 0; y < h; y++) { const r = y * w; let a = 0; while (a < w && !mask[r + a]) a++; if (a === w) continue; let b = w - 1; while (!mask[r + b]) b--; if (a < x0) x0 = a; if (b >= x1) x1 = b + 1; if (y < y0) y0 = y; y1 = y + 1; }
  return x1 > x0 ? { x0, y0, x1, y1 } : null;
};

/**
 * A part of a picture (grey or mask): the box, with `pad` pixels of room where the picture has
 * them. The same array when the box is the whole picture.
 * @returns {{ data: Uint8Array, width: number, height: number, x: number, y: number }}  x, y: where the part began
 */
export const cropTo = (data, w, h, box, pad = 0) => {
  const x0 = Math.max(0, box.x0 - pad); const y0 = Math.max(0, box.y0 - pad); const x1 = Math.min(w, box.x1 + pad); const y1 = Math.min(h, box.y1 + pad);
  if (x0 === 0 && y0 === 0 && x1 === w && y1 === h) return { data, width: w, height: h, x: 0, y: 0 };
  const W = Math.max(0, x1 - x0); const H = Math.max(0, y1 - y0); const out = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) out.set(data.subarray((y0 + y) * w + x0, (y0 + y) * w + x1), y * W);
  return { data: out, width: W, height: H, x: x0, y: y0 };
};

/** The eight numbers that carry four points onto four others (a view at an angle). */
export const fourPointMap = (from, to) => {
  const M = [];
  from.forEach((p, i) => { const q = to[i]; M.push([p.x, p.y, 1, 0, 0, 0, -q.x * p.x, -q.x * p.y, q.x]); M.push([0, 0, 0, p.x, p.y, 1, -q.y * p.x, -q.y * p.y, q.y]); });
  for (let c = 0; c < 8; c++) {
    let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return null; // three of the points in a line
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < 8; r++) { if (r === c) continue; const f = M[r][c] / M[c][c]; for (let k = c; k <= 8; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((r, i) => r[8] / M[i][i]);
};
/** A point carried by such a map. */
export const mapPoint = (m, x, y) => { const k = m[6] * x + m[7] * y + 1; return { x: (m[0] * x + m[1] * y + m[2]) / k, y: (m[3] * x + m[4] * y + m[5]) / k }; };

/**
 * A page photographed at an angle, pulled square: `corners` are the page's four corners in the
 * picture (top-left, top-right, bottom-right, bottom-left, in pixels). The new size is the
 * page's as seen, unless given. The same array when the corners are the picture's own.
 * @returns {{ grey: Uint8Array, width: number, height: number, back: number[]|null }}  `back`: fourPointMap from the new picture to the old
 */
export const warpFour = (grey, w, h, corners, { width, height, paper = 255 } = {}) => {
  const [tl, tr, br, bl] = corners; const far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const W = Math.max(1, Math.round(width || (far(tl, tr) + far(bl, br)) / 2)); const H = Math.max(1, Math.round(height || (far(tl, bl) + far(tr, br)) / 2));
  const own = [[0, 0], [w, 0], [w, h], [0, h]];
  if (W === w && H === h && corners.every((p, i) => Math.abs(p.x - own[i][0]) < 1e-6 && Math.abs(p.y - own[i][1]) < 1e-6)) return { grey, width: w, height: h, back: null };
  const m = fourPointMap([{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: H }, { x: 0, y: H }], corners);
  if (!m) return { grey, width: w, height: h, back: null };
  const out = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    const Y = y + 0.5;
    for (let x = 0; x < W; x++) {
      const X = x + 0.5; const k = m[6] * X + m[7] * Y + 1;
      const sx = (m[0] * X + m[1] * Y + m[2]) / k - 0.5; const sy = (m[3] * X + m[4] * Y + m[5]) / k - 0.5;
      if (sx >= 0 && sy >= 0 && sx < w - 1 && sy < h - 1) {
        const x0 = sx | 0; const y0 = sy | 0; const fx = sx - x0; const fy = sy - y0; const i = y0 * w + x0;
        out[y * W + x] = (grey[i] * (1 - fx) + grey[i + 1] * fx) * (1 - fy) + (grey[i + w] * (1 - fx) + grey[i + w + 1] * fx) * fy + 0.5;
      } else out[y * W + x] = sample(grey, w, h, sx, sy, paper) + 0.5;
    }
  }
  return { grey: out, width: W, height: H, back: m };
};

const SAY = {
  empty: 'No ink was found in this picture.',
  dark: 'Most of this picture is dark. If the letters are light on a dark ground, turn on "Light letters on dark".',
  pale: 'The ink is too pale against the paper. Use a darker pen, or take the picture in better light.',
  small: 'The letters are too small in this picture. Take the picture closer, or scan at a higher setting.',
  blurred: 'The picture is blurred. Hold the camera still, or scan the page.',
  grainy: 'The picture is grainy. Take it in better light, or scan the page.',
};

/**
 * Whether a picture is good enough to trace, and if not, why, in plain words.
 * Measures: `contrast` (grey levels between paper and ink), `grain` (grey levels), `edge` (how
 * many pixels the ink takes to fade into the paper), `pen` (how thick the strokes are, pixels),
 * `tall` (the usual height of a piece of ink, pixels), `cover` (the share of the picture that is ink).
 * @returns {{ ok: boolean, reason: string|null, problems: { id: string, text: string }[], contrast, grain, edge, pen, tall, cover }}
 */
export const scanQuality = (grey, w, h, { mask = null, level = null } = {}) => {
  const hist = histogramOf(grey); const at = level ?? otsuLevel(hist);
  let n0 = 0; let s0 = 0; let n1 = 0; let s1 = 0;
  for (let i = 0; i < 256; i++) { if (i < at) { n0 += hist[i]; s0 += i * hist[i]; } else { n1 += hist[i]; s1 += i * hist[i]; } }
  const contrast = n0 && n1 ? s1 / n1 - s0 / n0 : 0;
  const m = mask || toMask(grey, w, h, { level: at }).mask;
  const grain = grainOf(grey, w, h);
  // the ink's rim: how steeply the grey falls there, and how much rim there is for the ink
  let ink = 0; let rim = 0; const steep = new Uint32Array(256);
  const rows = w * h > 1500000 ? 2 : 1;
  for (let y = 1; y < h - 1; y += rows) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x; if (!m[i]) continue; ink++;
    const open = !m[i - 1] + !m[i + 1] + !m[i - w] + !m[i + w]; if (!open) continue; rim += open;
    const g = Math.hypot(grey[i + 1] - grey[i - 1], grey[i + w] - grey[i - w]) / 2; steep[g > 255 ? 255 : g | 0]++;
  }
  let rims = 0; for (let i = 0; i < 256; i++) rims += steep[i];
  let seen = 0; let g75 = 255; while (g75 > 0 && (seen += steep[g75]) < rims * 0.25) g75--;
  const edge = rims && g75 > 0 ? contrast / g75 : rims ? 99 : 0;
  const pen = rim ? (2 * ink) / rim : 0;
  const parts = ink ? labelMask(m, w, h, true) : null;
  const heights = []; if (parts) { let big = 0; for (let i = 1; i <= parts.count; i++) big = Math.max(big, parts.area[i]); for (let i = 1; i <= parts.count; i++) if (parts.area[i] >= big * 0.1) heights.push(Math.max(parts.y1[i] - parts.y0[i], parts.x1[i] - parts.x0[i])); heights.sort((a, b) => a - b); }
  const tall = heights.length ? heights[heights.length >> 1] : 0; const cover = (ink * rows) / Math.max(1, (w - 2) * (h - 2));
  const ids = [];
  if (!ink || contrast < 12) ids.push('empty');
  else {
    if (cover > 0.6) ids.push('dark');
    if (contrast < 55) ids.push('pale');
    if (tall < 28 || pen < 2) ids.push('small');
    if (edge > Math.max(5, 0.45 * pen)) ids.push('blurred');
    if (grain > 0.14 * contrast) ids.push('grainy');
  }
  const problems = ids.map(id => ({ id, text: SAY[id] }));
  return { ok: !problems.length, reason: problems[0]?.text || null, problems, contrast, grain, edge, pen, tall, cover };
};

/**
 * The lines of ruled paper out of a mask, with what is left of them: a piece that runs across
 * most of the picture and is flat (or down most of it and narrow); with `scraps`, pieces much
 * thinner than the pen that wrote the page (where the pen is 5 pixels or more) that run level or
 * upright as rules and squares do; and long thin pieces at the picture's rim (the end of a line,
 * the shadow of the paper's edge). A thin accent stays: it slants or bends, or it is a short flat
 * one that stands over or under its letter. A line that touches a letter is part of its piece and
 * stays. The same array when nothing goes.
 */
export const dropRules = (mask, w, h, { scraps = true } = {}) => {
  const L = labelMask(mask, w, h, true); const n = L.count; if (!n) return mask;
  const rim = new Int32Array(n + 1); const lab = L.labels;
  for (let y = 0; y < h; y++) { const r = y * w; for (let x = 0; x < w; x++) { const id = lab[r + x]; if (id) rim[id] += (x === 0 || !lab[r + x - 1]) + (x === w - 1 || !lab[r + x + 1]) + (y === 0 || !lab[r - w + x]) + (y === h - 1 || !lab[r + w + x]); } }
  let biggest = 0; for (let i = 1; i <= n; i++) if (L.area[i] > biggest) biggest = L.area[i];
  const thick = (i) => (2 * L.area[i]) / Math.max(1, rim[i]);
  const big = []; for (let i = 1; i <= n; i++) if (L.area[i] > biggest * 0.15) big.push(thick(i));
  big.sort((a, b) => a - b); const pen = big[big.length >> 1] || 0; const side = Math.max(w, h);
  const thin = (i) => scraps && pen >= 5 && thick(i) < 0.45 * pen && Math.max(L.x1[i] - L.x0[i], L.y1[i] - L.y0[i]) > 3 * pen;
  /** Does most of the piece lie in runs along a row or a column that are much longer than it is thick? */
  const alongAxes = (i) => {
    const min = 5 * thick(i); let run = 0; let ink = 0; const end = () => { if (run >= min) ink += run; run = 0; };
    for (let y = L.y0[i]; y < L.y1[i]; y++) { for (let x = L.x0[i]; x < L.x1[i]; x++) if (lab[y * w + x] === i) run++; else end(); end(); }
    for (let x = L.x0[i]; x < L.x1[i]; x++) { for (let y = L.y0[i]; y < L.y1[i]; y++) if (lab[y * w + x] === i) run++; else end(); end(); }
    return ink > 0.5 * L.area[i];
  };
  /** A short flat piece in the middle over or under a letter: a macron, a line below. */
  const isBar = (i) => {
    const wide = L.x1[i] - L.x0[i]; if (L.y1[i] - L.y0[i] > 0.25 * wide || thick(i) < 3) return false; const mid = (L.x0[i] + L.x1[i]) / 2;
    for (let j = 1; j <= n; j++) {
      if (j === i || L.area[j] <= biggest * 0.15 || thin(j)) continue; const jw = L.x1[j] - L.x0[j]; const jh = L.y1[j] - L.y0[j]; const gap = Math.max(L.y0[j] - L.y1[i], L.y0[i] - L.y1[j]);
      if (gap >= 0 && gap < 0.5 * jh && Math.abs(mid - (L.x0[j] + L.x1[j]) / 2) < 0.15 * wide && wide < Math.max(1.25 * jw, 0.75 * jh)) return true;
    }
    return false;
  };
  const out = new Uint8Array(n + 1); let any = false;
  for (let i = 1; i <= n; i++) {
    const cw = L.x1[i] - L.x0[i]; const ch = L.y1[i] - L.y0[i]; const long = Math.max(cw, ch);
    const ruled = (cw > 0.6 * w && ch < 0.025 * h) || (ch > 0.6 * h && cw < 0.025 * w);
    const scrap = thin(i) && alongAxes(i) && !isBar(i);
    const atRim = L.area[i] !== biggest && (L.x0[i] <= 1 || L.y0[i] <= 1 || L.x1[i] >= w - 1 || L.y1[i] >= h - 1) && L.area[i] / long < Math.max(2.5, 0.012 * side) && long > 0.04 * side;
    if (ruled || scrap || atRim) { out[i] = 1; any = true; }
  }
  if (!any) return mask;
  const kept = new Uint8Array(w * h);
  for (let i = 0; i < kept.length; i++) if (lab[i] && !out[lab[i]]) kept[i] = 1;
  return kept;
};

/**
 * All the steps in their order, for one picture: grey → pulled square (four `corners`) → light
 * made even → turned straight → grain calmed → ink and paper → specks and ruled lines out.
 * @param {{ data, width, height }} image  RGBA pixels (or grey, one byte a pixel)
 * @param {object} o  invert; corners: four points or null; flatten: true | false | 'auto';
 *   straighten: 'auto' | degrees the page is turned (clockwise) | false; calm: 'auto' | 0..6;
 *   level: 'auto' | 0..255; weight: grey levels heavier (+) or lighter (−); despeckle: true | false;
 *   rules: take the lines of ruled paper out (default true; see dropRules);
 *   crop: cut to the ink with that many pixels of room (false: no cut)
 * @returns {{ grey, mask, width, height, level, angle, sure, calmed, even, quality, box, x, y, back }}
 *   `box`: the ink's box in the returned picture; `x`, `y`: where a cut began; `even`: the light needed no work;
 *   `back`: how the picture was turned and pulled (for toPicture)
 */
export const preparePicture = (image, { invert = false, corners = null, flatten = 'auto', straighten = 'auto', calm: calmBy = 'auto', level = 'auto', weight = 0, despeckle: clean = true, rules = true, crop = false, reach = 0 } = {}) => {
  let { width: w, height: h } = image;
  let grey = toGrey(image, { invert });
  let warp = null; let turn = null;
  if (corners) { const r = warpFour(grey, w, h, corners); grey = r.grey; w = r.width; h = r.height; warp = r.back; }
  const lit = flatten === false ? grey : flattenLight(grey, w, h, { reach }); const even = lit === grey; grey = lit;
  let angle = 0; let sure = 0;
  if (straighten === 'auto') { const s = findSkew(toMask(grey, w, h).mask, w, h); sure = s.sure; angle = Math.abs(s.angle) >= 0.15 ? s.angle : 0; }
  else if (straighten) { angle = Number(straighten) || 0; sure = 1; }
  if (angle) { const r = turnGrey(grey, w, h, -angle); grey = r.grey; w = r.width; h = r.height; turn = r.back; }
  const quality = scanQuality(grey, w, h);
  let calmed = 0;
  if (calmBy === 'auto') { const k = quality.contrast ? quality.grain / quality.contrast : 0; calmed = k < 0.02 ? 0 : k < 0.05 ? 1 : k < 0.1 ? 2 : 3; } else calmed = Math.max(0, Math.min(6, Number(calmBy) || 0));
  grey = calm(grey, w, h, calmed);
  const made = toMask(grey, w, h, { level, weight });
  let mask = clean ? despeckle(made.mask, w, h) : made.mask;
  if (rules) mask = dropRules(mask, w, h, { scraps: level === 'auto' });
  let box = inkBox(mask, w, h); let x = 0; let y = 0;
  if (crop !== false && crop != null && box) {
    const pad = Number(crop) || 0; const g = cropTo(grey, w, h, box, pad); const m = cropTo(mask, w, h, box, pad);
    grey = g.data; mask = m.data; x = g.x; y = g.y; w = g.width; h = g.height; box = { x0: box.x0 - x, y0: box.y0 - y, x1: box.x1 - x, y1: box.y1 - y };
  }
  return { grey, mask, width: w, height: h, level: made.level, angle, sure, calmed, even, quality, box, x, y, back: { turn, warp } };
};

/** A place in a prepared picture (pixel edges), as a place in the picture that was given. */
export const toPicture = (prep, x, y) => {
  let px = x + (prep.x || 0); let py = y + (prep.y || 0); const { turn, warp } = prep.back || {};
  if (turn) { const ix = px - 0.5; const iy = py - 0.5; px = turn[0] * ix + turn[1] * iy + turn[2] + 0.5; py = turn[3] * ix + turn[4] * iy + turn[5] + 0.5; } // the turn counts in pixel middles
  if (warp) { const q = mapPoint(warp, px, py); px = q.x; py = q.y; }
  return { x: px, y: py };
};
