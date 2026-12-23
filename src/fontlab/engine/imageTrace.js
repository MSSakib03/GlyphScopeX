// Pictures into glyphs (FontLab's Autotrace of a background image, FontForge's import + trace):
// a picture becomes a black-and-white mask, and the mask's ink becomes outlines. A sheet of
// written letters is cut into one box per letter, line by line, in the script's reading order,
// so each letter can go to its own glyph, sitting on the line's baseline. No DOM: the caller
// decodes the picture into RGBA pixels (ImageData or the same shape).

import { traceToContours } from './autotrace';

/** The grey level that best splits a picture into ink and paper (Otsu's method). Ink is darker. */
export const otsuThreshold = (gray) => {
  const hist = new Float64Array(256);
  for (let i = 0; i < gray.length; i++) hist[gray[i]]++;
  const total = gray.length;
  if (!total) return 128;
  let sumAll = 0;
  for (let i = 0; i < 256; i++) sumAll += i * hist[i];
  let w0 = 0; let sum0 = 0; let best = -1; let first = 0; let last = 0;
  for (let t = 0; t < 255; t++) {
    w0 += hist[t]; sum0 += t * hist[t];
    const w1 = total - w0;
    if (!w0 || !w1) continue;
    const m0 = sum0 / w0; const m1 = (sumAll - sum0) / w1;
    const v = w0 * w1 * (m0 - m1) * (m0 - m1);
    if (v > best * (1 + 1e-9)) { best = v; first = t; last = t; } else if (v >= best * (1 - 1e-9)) last = t;
  }
  if (best < 0) return 128; // one grey only
  // levels up to the middle of the best plateau are ink: ink = grey < threshold
  return Math.min(255, Math.floor((first + last) / 2) + 1);
};

/**
 * Black and white from a picture: 1 = ink. Transparent pixels (alpha < 128) are paper.
 * `invert` is for light letters on a dark ground. `threshold` is 'auto' (Otsu) or 0..255.
 */
export const imageToMask = ({ data, width, height }, { threshold = 'auto', invert = false } = {}) => {
  const n = width * height;
  const gray = new Uint8Array(n);
  const opaque = [];
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    if (data[o + 3] < 128) { gray[i] = 255; continue; }
    const g = Math.round(0.299 * data[o] + 0.587 * data[o + 1] + 0.114 * data[o + 2]);
    gray[i] = invert ? 255 - g : g;
    opaque.push(gray[i]);
  }
  const th = threshold === 'auto' || threshold == null ? otsuThreshold(Uint8Array.from(opaque)) : Math.max(0, Math.min(256, Number(threshold)));
  const mask = new Uint8Array(n);
  for (let i = 0; i < n; i++) mask[i] = gray[i] < th ? 1 : 0;
  return { mask, width, height, threshold: th };
};

/**
 * Trace a whole picture into contours in font units. The picture's top-left corner sits at font
 * (x, y), one pixel is `scale` units, and y goes up in the font.
 */
export const traceImage = (imageData, { x = 0, y = 0, scale = 1, threshold = 'auto', invert = false, smooth, minArea, edge = false } = {}) => {
  const { mask, width, height } = threshold === 'smart' ? inkMask(imageData, { invert }) : imageToMask(imageData, { threshold, invert });
  const place = { x, y: y - height * scale, width: width * scale, height: height * scale };
  return traceToContours(mask, width, height, place, { ...(smooth != null && { smooth }), ...(minArea != null && { minArea }), edge });
};

/**
 * Ink against the paper around it (a photo of a page has shadows, so one grey level for the
 * whole picture turns the dark corner into ink): a pixel is ink when it is clearly darker than
 * the average of a wide window about it.
 */
export const localMask = (gray, width, height, { bias = 0.82 } = {}) => {
  const W = width + 1;
  const sum = new Float64Array(W * (height + 1));
  for (let y = 0; y < height; y++) {
    let row = 0;
    for (let x = 0; x < width; x++) { row += gray[y * width + x]; sum[(y + 1) * W + x + 1] = sum[y * W + x + 1] + row; }
  }
  const R = Math.max(8, Math.round(Math.max(width, height) / 7));
  const mask = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - R); const y1 = Math.min(height, y + R + 1);
    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - R); const x1 = Math.min(width, x + R + 1);
      const mean = (sum[y1 * W + x1] - sum[y0 * W + x1] - sum[y1 * W + x0] + sum[y0 * W + x0]) / ((x1 - x0) * (y1 - y0));
      if (gray[y * width + x] < mean * bias) mask[y * width + x] = 1;
    }
  }
  return mask;
};

/**
 * The ink of a scan or a phone photo of paper: one grey level when that is enough, else against
 * the paper around it ('smart'); without specks and without ruled lines, or scraps of them, that
 * touch no letter.
 * @returns {{ mask, width, height, threshold: number|null, local: boolean, box: {x0,y0,x1,y1}|null }}
 */
export const inkMask = (image, { threshold = 'smart', invert = false } = {}) => {
  const { width: w, height: h, data } = image;
  const smart = threshold === 'smart';
  const plain = imageToMask(image, { threshold: smart ? 'auto' : threshold, invert });
  let { mask } = plain;
  let local = false;
  if (smart) {
    let edge = 0; let ink = 0;
    for (let x = 0; x < w; x++) edge += mask[x] + mask[(h - 1) * w + x];
    for (let y = 0; y < h; y++) edge += mask[y * w] + mask[y * w + w - 1];
    for (let i = 0; i < mask.length; i++) ink += mask[i];
    // dark edges or a mostly dark page mean a shadow, not ink
    if (edge > 0.06 * 2 * (w + h) || ink > 0.5 * w * h) {
      const gray = new Uint8Array(w * h);
      for (let i = 0; i < w * h; i++) {
        const o = i * 4;
        const g = data[o + 3] < 128 ? 255 : Math.round(0.299 * data[o] + 0.587 * data[o + 1] + 0.114 * data[o + 2]);
        gray[i] = invert && data[o + 3] >= 128 ? 255 - g : g;
      }
      mask = localMask(gray, w, h); local = true;
    }
  }
  const { labels, comps } = findComponents(mask, w, h);
  const biggest = comps.reduce((m, c) => Math.max(m, c.area), 0);
  // how thick each piece is (its ink over half its outline), and the pen that wrote the page
  const edge = new Float64Array(comps.length + 1);
  for (let i = 0; i < labels.length; i++) {
    const id = labels[i];
    if (!id) continue;
    const x = i % w;
    edge[id] += (x === 0 || !labels[i - 1]) + (x === w - 1 || !labels[i + 1]) + (i < w || !labels[i - w]) + (i + w >= labels.length || !labels[i + w]);
  }
  const thick = (c) => (2 * c.area) / edge[c.id];
  const pen = median(comps.filter(c => c.area > biggest * 0.15).map(thick));
  const kept = comps.filter((c) => {
    const cw = c.x1 - c.x0; const ch = c.y1 - c.y0;
    if (c.area < Math.max(3, biggest * 0.002)) return false; // a speck
    if (smart && pen >= 5 && thick(c) < 0.45 * pen) return false; // a scrap of a ruled line
    if ((cw > 0.6 * w && ch < 0.025 * h) || (ch > 0.6 * h && cw < 0.025 * w)) return false; // a ruled line
    if (c.area === biggest || !(c.x0 <= 1 || c.y0 <= 1 || c.x1 >= w - 1 || c.y1 >= h - 1)) return true;
    // at the picture's edge: shadows, and the ends of ruled lines (long, and thin even when slanted)
    const long = Math.max(cw, ch);
    return !local && !(c.area / long < Math.max(2.5, 0.012 * Math.max(w, h)) && long > 0.04 * Math.max(w, h));
  });
  const ids = new Set(kept.map(c => c.id));
  const out = new Uint8Array(w * h);
  for (let i = 0; i < labels.length; i++) if (ids.has(labels[i])) out[i] = 1;
  const box = kept.length ? { x0: Math.min(...kept.map(c => c.x0)), y0: Math.min(...kept.map(c => c.y0)), x1: Math.max(...kept.map(c => c.x1)), y1: Math.max(...kept.map(c => c.y1)) } : null;
  return { mask: out, width: w, height: h, threshold: local ? null : plain.threshold, local, box };
};

/** 8-connected pieces of ink: a label per pixel (0 = paper) and each piece's box and size. */
export const findComponents = (mask, w, h) => {
  const labels = new Int32Array(w * h);
  const comps = [];
  const stack = [];
  for (let start = 0; start < w * h; start++) {
    if (!mask[start] || labels[start]) continue;
    const id = comps.length + 1;
    const c = { id, x0: w, y0: h, x1: 0, y1: 0, area: 0 };
    labels[start] = id; stack.push(start);
    while (stack.length) {
      const i = stack.pop();
      const px = i % w; const py = (i - px) / w;
      c.area++;
      if (px < c.x0) c.x0 = px; if (py < c.y0) c.y0 = py;
      if (px + 1 > c.x1) c.x1 = px + 1; if (py + 1 > c.y1) c.y1 = py + 1;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = py + dy; if (ny < 0 || ny >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = px + dx; if (nx < 0 || nx >= w) continue;
          const j = ny * w + nx;
          if (mask[j] && !labels[j]) { labels[j] = id; stack.push(j); }
        }
      }
    }
    comps.push(c);
  }
  return { labels, comps };
};

const median = (xs) => { if (!xs.length) return 0; const s = [...xs].sort((a, b) => a - b); return s[s.length >> 1]; };
const union = (a, b) => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1), ids: [...a.ids, ...b.ids], area: a.area + b.area });

/**
 * Bands of ink across the page (lines) or down it (columns), from the gaps in the projection.
 * Thin bands (dots, accents, matras sitting apart from their line) join their nearer neighbour.
 */
const findBands = (comps, size, across) => {
  const lo = across ? 'y0' : 'x0'; const hi = across ? 'y1' : 'x1';
  const ink = new Uint8Array(size + 1);
  comps.forEach(c => { for (let i = c[lo]; i < c[hi]; i++) ink[i] = 1; });
  let bands = [];
  for (let i = 0; i < size;) {
    if (!ink[i]) { i++; continue; }
    let j = i; while (j < size && ink[j]) j++;
    bands.push({ a: i, b: j }); i = j;
  }
  for (let guard = 0; bands.length > 1 && guard < 1000; guard++) {
    const H = median(bands.map(b => b.b - b.a));
    const k = bands.findIndex(b => b.b - b.a < 0.4 * H);
    if (k < 0) break;
    const up = k > 0 ? bands[k].a - bands[k - 1].b : Infinity;
    const down = k < bands.length - 1 ? bands[k + 1].a - bands[k].b : Infinity;
    const into = up <= down ? k - 1 : k + 1;
    const m = { a: Math.min(bands[k].a, bands[into].a), b: Math.max(bands[k].b, bands[into].b) };
    bands = bands.filter((_, i) => i !== k && i !== into);
    bands.push(m); bands.sort((p, q) => p.a - q.a);
  }
  return bands;
};

/** Merge boxes until no two share enough of their extent along the line's cross axis. */
const mergeOverlapping = (boxes, along, mergeGap) => {
  const lo = along === 'x' ? 'x0' : 'y0'; const hi = along === 'x' ? 'x1' : 'y1';
  let list = [...boxes];
  for (let changed = true; changed;) {
    changed = false;
    list.sort((a, b) => a[lo] - b[lo]);
    for (let i = 0; i < list.length && !changed; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i]; const b = list[j];
        if (b[lo] > a[hi] + mergeGap) break;
        const overlap = Math.min(a[hi], b[hi]) - Math.max(a[lo], b[lo]);
        const narrow = Math.min(a[hi] - a[lo], b[hi] - b[lo]);
        if (overlap >= 0.5 * narrow || -overlap < mergeGap) {
          list = list.filter((_, k) => k !== i && k !== j); list.push(union(a, b)); changed = true; break;
        }
      }
    }
  }
  return list;
};

/** Square characters (Chinese, Japanese, Korean): neighbours join while the cell stays about one em. */
const mergeCells = (boxes, along, cell) => {
  const lo = along === 'x' ? 'x0' : 'y0'; const hi = along === 'x' ? 'x1' : 'y1';
  const list = [...boxes].sort((a, b) => a[lo] - b[lo]);
  const out = [];
  list.forEach(b => {
    const cur = out[out.length - 1];
    if (cur && Math.max(cur[hi], b[hi]) - cur[lo] <= 1.15 * cell && b[lo] - cur[hi] < 0.4 * cell) out[out.length - 1] = union(cur, b);
    else out.push(b);
  });
  return out;
};

/**
 * Cut a sheet of written letters into one box per letter, in reading order, line by line.
 * direction: 'ltr' (Latin, Bangla, Devanagari...), 'rtl' (Arabic, Hebrew), 'ttb' (vertical
 * columns read right to left: Chinese, Japanese) or 'ttb-ltr' (columns left to right: Mongolian).
 * Pieces of one letter (i and j dots, Bangla matras and headline pieces, Arabic dots, accents)
 * join when they overlap along the line. `square` also joins the parts of a square character
 * (default on for vertical text). `mergeGap` (pixels) joins pieces at most that far apart.
 * Boxes are in pixel edges: x0, y0 inclusive, x1, y1 exclusive. Each line has a baseline: the
 * most common letter bottom (for columns, null).
 * @returns {{ lines: { top:number, bottom:number, left:number, right:number, baseline:number|null, vertical:boolean, boxes:{x0:number,y0:number,x1:number,y1:number,ids:number[]}[] }[], labels: Int32Array }}
 */
export const segmentSheet = (mask, w, h, { direction = 'ltr', mergeGap = 0, minArea = 3, square } = {}) => {
  const vertical = direction === 'ttb' || direction === 'ttb-ltr' || direction === 'ttb-rtl';
  const sq = square ?? vertical;
  const { labels, comps: all } = findComponents(mask, w, h);
  const comps = all.filter(c => c.area >= minArea);
  const bands = findBands(comps, vertical ? w : h, !vertical);
  const lines = bands.map(b => ({ band: b, comps: [] }));
  comps.forEach(c => {
    const mid = vertical ? (c.x0 + c.x1) / 2 : (c.y0 + c.y1) / 2;
    let best = 0; let bestD = Infinity;
    lines.forEach((l, i) => {
      const d = mid < l.band.a ? l.band.a - mid : mid > l.band.b ? mid - l.band.b : 0;
      if (d < bestD) { bestD = d; best = i; }
    });
    lines[best]?.comps.push({ x0: c.x0, y0: c.y0, x1: c.x1, y1: c.y1, ids: [c.id], area: c.area });
  });
  if (vertical && direction !== 'ttb-ltr') lines.reverse();
  const out = lines.filter(l => l.comps.length).map(l => {
    const along = vertical ? 'y' : 'x';
    let boxes = mergeOverlapping(l.comps, along, mergeGap);
    if (sq) boxes = mergeCells(boxes, along, vertical ? l.band.b - l.band.a : l.band.b - l.band.a);
    if (vertical) boxes.sort((a, b) => a.y0 - b.y0);
    else if (direction === 'rtl') boxes.sort((a, b) => b.x1 - a.x1);
    else boxes.sort((a, b) => a.x0 - b.x0);
    const top = Math.min(...boxes.map(b => b.y0)); const bottom = Math.max(...boxes.map(b => b.y1));
    const left = Math.min(...boxes.map(b => b.x0)); const right = Math.max(...boxes.map(b => b.x1));
    let baseline = null;
    if (!vertical) {
      // the most common bottom, within a small tolerance; descenders and marks below are fewer
      const tol = Math.max(1, Math.round((bottom - top) * 0.04));
      const big = Math.max(...boxes.map(b => b.y1 - b.y0));
      const bottoms = boxes.filter(b => b.y1 - b.y0 >= 0.25 * big).map(b => b.y1);
      let bestN = -1;
      bottoms.forEach(y => {
        const near = bottoms.filter(v => Math.abs(v - y) <= tol);
        if (near.length > bestN || (near.length === bestN && y > baseline)) { bestN = near.length; baseline = median(near); }
      });
    }
    return { top, bottom, left, right, baseline, vertical, boxes: boxes.map(({ x0, y0, x1, y1, ids }) => ({ x0, y0, x1, y1, ids })) };
  });
  return { lines: out, labels };
};

/**
 * One letter from a sheet as contours in font units, sitting on the line's baseline (font y 0)
 * with `sidebearing` units each side. For a vertical column the letter is centred in an
 * `advance`-wide cell and around font y `middle`. With `labels` (from segmentSheet) only the
 * box's own pieces are traced, not a neighbour's stroke reaching into the box.
 * @returns {{ contours: object[][], advance: number, lsb: number }}
 */
export const traceSheetBox = (mask, w, h, box, line, { unitsPerPixel = 1, smooth, minArea, sidebearing = 50, advance: cellAdvance, middle = 0, labels = null } = {}) => {
  const upp = unitsPerPixel;
  const bw = box.x1 - box.x0; const bh = box.y1 - box.y0;
  const sw = bw + 2; const sh = bh + 2;
  const sub = new Uint8Array(sw * sh);
  const own = labels && box.ids ? new Set(box.ids) : null;
  for (let y = box.y0; y < box.y1; y++) for (let x = box.x0; x < box.x1; x++) {
    const i = y * w + x;
    if (mask[i] && (!own || own.has(labels[i]))) sub[(y - box.y0 + 1) * sw + (x - box.x0 + 1)] = 1;
  }
  const inkW = bw * upp;
  let lsb; let advance; let top; // top: font y of the box's top edge
  if (line?.vertical || line?.baseline == null) {
    advance = Math.round(cellAdvance ?? inkW + 2 * sidebearing);
    lsb = Math.round((advance - inkW) / 2);
    top = middle + (bh * upp) / 2;
  } else {
    lsb = Math.round(sidebearing);
    advance = Math.round(inkW + 2 * sidebearing);
    top = (line.baseline - box.y0) * upp;
  }
  const place = { x: lsb - upp, y: top + upp - sh * upp, width: sw * upp, height: sh * upp };
  const opts = { ...(smooth != null && { smooth }), ...(minArea != null && { minArea }) };
  const contours = traceToContours(sub, sw, sh, place, opts);
  return { contours, advance, lsb };
};
