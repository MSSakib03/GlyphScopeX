// Pictures for the tracing tests, drawn here from distance fields (no picture files in the repo):
// discs, rings, bars, lines of discs, simple letters, on a page that can be turned, seen at an
// angle, lit unevenly, blurred and made noisy. Edges are soft, as a scanner or camera gives them.

/** The same "chance" every run. */
export const rand = (seed = 1) => { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

// A shape: { d(x, y): distance to its edge, negative inside; box: [x0, y0, x1, y1] }
export const disc = (cx, cy, r) => ({ d: (x, y) => Math.hypot(x - cx, y - cy) - r, box: [cx - r, cy - r, cx + r, cy + r] });
export const ellipse = (cx, cy, rx, ry) => ({ d: (x, y) => { const k = Math.hypot((x - cx) / rx, (y - cy) / ry); const g = Math.hypot((x - cx) / (rx * rx), (y - cy) / (ry * ry)); return g < 1e-9 ? -Math.min(rx, ry) : (k * (k - 1)) / g; }, box: [cx - rx, cy - ry, cx + rx, cy + ry] });
/** A ring: the middle of its line at radius r, the line `t` thick. */
export const ring = (cx, cy, r, t) => ({ d: (x, y) => Math.abs(Math.hypot(x - cx, y - cy) - r) - t / 2, box: [cx - r - t / 2, cy - r - t / 2, cx + r + t / 2, cy + r + t / 2] });
export const bar = (x0, y0, x1, y1) => ({ d: (x, y) => { const dx = Math.max(x0 - x, x - x1); const dy = Math.max(y0 - y, y - y1); return dx > 0 && dy > 0 ? Math.hypot(dx, dy) : Math.max(dx, dy); }, box: [x0, y0, x1, y1] });
export const capsule = (ax, ay, bx, by, r) => ({ d: (x, y) => { const vx = bx - ax; const vy = by - ay; const L = vx * vx + vy * vy; const t = L ? Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / L)) : 0; return Math.hypot(x - ax - t * vx, y - ay - t * vy) - r; }, box: [Math.min(ax, bx) - r, Math.min(ay, by) - r, Math.max(ax, bx) + r, Math.max(ay, by) + r] });
/** A pen line: discs of radius r (a number, or a function of 0..1 along the line) along the points. */
export const penLine = (pts, r) => pts.slice(1).map((p, i) => { const a = pts[i]; const k = typeof r === 'function' ? r((i + 0.5) / (pts.length - 1)) : r; return capsule(a.x, a.y, p.x, p.y, k); });
/** Part of a ring: the angles a0..a1 (radians, screen: clockwise from the right), as a pen line. */
export const arc = (cx, cy, r, a0, a1, t) => penLine(Array.from({ length: 49 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / 48; return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) }; }), t / 2);
/** The middle line of an S, `h` tall, its top-left at x, y: `n` points. */
export const sLine = (x, y, h, n = 80) => Array.from({ length: n }, (_, i) => { const t = i / (n - 1); const r = h / 4; return t < 0.5 ? { x: x + r + r * Math.cos(-0.25 * Math.PI - t * 2 * 1.25 * Math.PI), y: y + r + r * Math.sin(-0.25 * Math.PI - t * 2 * 1.25 * Math.PI) } : { x: x + r + r * Math.cos(-0.5 * Math.PI + (t - 0.5) * 2 * 1.25 * Math.PI), y: y + 3 * r + r * Math.sin(-0.5 * Math.PI + (t - 0.5) * 2 * 1.25 * Math.PI) }; });

/**
 * Simple letters standing on the baseline `base`, their left side at x, `size` tall (the x-height).
 * @returns {{ shapes: object[], box: [x0, y0, x1, y1] }}
 */
export const letter = (kind, x, base, size) => {
  const s = size; const stem = Math.max(3, s * 0.14); let shapes;
  if (kind === 'o') shapes = [ring(x + s * 0.4, base - s / 2, s / 2 - stem / 2, stem)];
  else if (kind === 'l') shapes = [bar(x, base - s * 1.4, x + stem, base)];
  else if (kind === 'i') shapes = [bar(x, base - s, x + stem, base), disc(x + stem / 2, base - s * 1.3, stem * 0.62)];
  else if (kind === 'j') shapes = [bar(x + s * 0.2, base - s, x + s * 0.2 + stem, base + s * 0.25), ...arc(x + s * 0.2 + stem / 2 - s * 0.2, base + s * 0.25, s * 0.2, 0, Math.PI / 2, stem), disc(x + s * 0.2 + stem / 2, base - s * 1.3, stem * 0.62)];
  else if (kind === 'n') shapes = [bar(x, base - s, x + stem, base), ...arc(x + s * 0.35, base - s * 0.65, s * 0.35 - stem / 2, Math.PI, 2 * Math.PI, stem), bar(x + s * 0.7 - stem, base - s * 0.65, x + s * 0.7, base)];
  else if (kind === 'p') shapes = [bar(x, base - s, x + stem, base + s * 0.4), ring(x + s * 0.4, base - s / 2, s / 2 - stem / 2, stem)];
  else if (kind === 'x') shapes = [...penLine([{ x: x + stem / 2, y: base - s + stem / 2 }, { x: x + s * 0.7, y: base - stem / 2 }], stem / 2), ...penLine([{ x: x + s * 0.7, y: base - s + stem / 2 }, { x: x + stem / 2, y: base - stem / 2 }], stem / 2)];
  else if (kind === ':') shapes = [disc(x + stem * 0.62, base - stem * 0.62, stem * 0.62), disc(x + stem * 0.62, base - s + stem * 0.62, stem * 0.62)];
  else if (kind === 'dot') shapes = [disc(x + stem * 0.62, base - stem * 0.62, stem * 0.62)];
  else shapes = [bar(x, base - s, x + s * 0.6, base)]; // a block
  const box = shapes.reduce((b, sh) => [Math.min(b[0], sh.box[0]), Math.min(b[1], sh.box[1]), Math.max(b[2], sh.box[2]), Math.max(b[3], sh.box[3])], [Infinity, Infinity, -Infinity, -Infinity]);
  return { shapes, box };
};

// --- the page's place in the picture ---------------------------------------------------------
/** Turned by `deg` degrees clockwise on screen about cx, cy. */
export const turned = (deg, cx, cy) => { const a = (deg * Math.PI) / 180; const c = Math.cos(a); const s = Math.sin(a); return { to: (x, y) => [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c], from: (x, y) => [cx + (x - cx) * c + (y - cy) * s, cy - (x - cx) * s + (y - cy) * c], scale: () => 1 }; };
const solve8 = (A, b) => { const n = 8; const M = A.map((r, i) => [...r, b[i]]); for (let c = 0; c < n; c++) { let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r; [M[c], M[p]] = [M[p], M[c]]; for (let r = 0; r < n; r++) { if (r === c) continue; const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; } } return M.map((r, i) => r[n] / M[i][i]); };
const homography = (src, dst) => { const A = []; const b = []; src.forEach(([x, y], i) => { const [u, v] = dst[i]; A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u); A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v); }); const h = solve8(A, b); return (x, y) => { const w = h[6] * x + h[7] * y + 1; return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w]; }; };
/** The page w × h seen so that its corners (top-left, top-right, bottom-right, bottom-left) land on `quad`. */
export const seenAt = (w, h, quad) => { const page = [[0, 0], [w, 0], [w, h], [0, h]]; const to = homography(page, quad); const from = homography(quad, page); return { to, from, scale: (x, y) => { const [a, b] = from(x, y); const [c, d] = from(x + 1, y); const [e, f] = from(x, y + 1); return (Math.hypot(c - a, d - b) + Math.hypot(e - a, f - b)) / 2; } }; };

/**
 * Paint shapes on paper.
 * @param {{ paper?, ink?, view?, light?, noise?, blur?, seed? }} o  `view`: turned() or seenAt();
 *   `light(x, y)`: how bright the paper is there (1 = full); `noise`: grey levels of grain; `blur`: pixels
 * @returns {{ data: Uint8ClampedArray, width: number, height: number }} RGBA, as ImageData
 */
export const paint = (w, h, shapes, { paper = 235, ink = 20, view = null, light = null, noise = 0, blur = 0, seed = 7 } = {}) => {
  const cov = new Float32Array(w * h);
  shapes.flat().forEach((sh) => {
    const [bx0, by0, bx1, by1] = sh.box;
    const cs = view ? [[bx0, by0], [bx1, by0], [bx1, by1], [bx0, by1]].map(([x, y]) => view.to(x, y)) : [[bx0, by0], [bx1, by1]];
    const x0 = Math.max(0, Math.floor(Math.min(...cs.map(c => c[0])) - 2)); const x1 = Math.min(w, Math.ceil(Math.max(...cs.map(c => c[0])) + 2));
    const y0 = Math.max(0, Math.floor(Math.min(...cs.map(c => c[1])) - 2)); const y1 = Math.min(h, Math.ceil(Math.max(...cs.map(c => c[1])) + 2));
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      let px = x + 0.5; let py = y + 0.5; let k = 1;
      if (view) { k = 1 / view.scale(px, py); [px, py] = view.from(px, py); }
      const c = 0.5 - sh.d(px, py) * k;
      if (c > cov[y * w + x]) cov[y * w + x] = c > 1 ? 1 : c;
    }
  });
  let g = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) g[i] = paper + (ink - paper) * cov[i];
  for (let pass = 0; pass < (blur > 0 ? 2 : 0); pass++) {
    const r = Math.max(1, Math.round(blur)); const t = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; let n = 0; for (let k = -r; k <= r; k++) { const xx = x + k; if (xx >= 0 && xx < w) { s += g[y * w + xx]; n++; } } t[y * w + x] = s / n; }
    const u = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; let n = 0; for (let k = -r; k <= r; k++) { const yy = y + k; if (yy >= 0 && yy < h) { s += t[yy * w + x]; n++; } } u[y * w + x] = s / n; }
    g = u;
  }
  const rnd = rand(seed);
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    let v = g[i];
    if (light) v *= light(i % w, (i - (i % w)) / w);
    if (noise) v += (rnd() + rnd() + rnd() - 1.5) * 2 * noise;
    const o = i * 4; data[o] = data[o + 1] = data[o + 2] = v; data[o + 3] = 255;
  }
  return { data, width: w, height: h };
};

/** The ink of a picture by a plain level, for counting: 1 = darker than `level`. */
export const inkOf = ({ data, width, height }, level = 128) => { const m = new Uint8Array(width * height); for (let i = 0; i < m.length; i++) m[i] = data[i * 4] < level ? 1 : 0; return m; };

/** The true area of the ink of a picture painted clean: each pixel counts by how much of it is covered. (Counting the pixels darker than a level is a few per cent out for thin shapes.) */
export const inkArea = ({ data, width, height }, paper = 235, ink = 20) => { let s = 0; for (let i = 0; i < width * height; i++) s += (paper - data[i * 4]) / (paper - ink); return s; };

// --- measuring a traced outline ---------------------------------------------------------------
const flat = (c, step = 16) => {
  const out = []; const n = c.length; const first = c.findIndex(p => p.on); if (first < 0) return out;
  let prev = c[first];
  for (let k = 1; k <= n;) {
    const p = c[(first + k) % n];
    if (p.on) { out.push(prev); prev = p; k++; continue; }
    const h2 = c[(first + k + 1) % n]; const e = c[(first + k + 2) % n];
    for (let j = 0; j < step; j++) { const t = j / step; const u = 1 - t; out.push({ x: u * u * u * prev.x + 3 * u * u * t * p.x + 3 * u * t * t * h2.x + t * t * t * e.x, y: u * u * u * prev.y + 3 * u * u * t * p.y + 3 * u * t * t * h2.y + t * t * t * e.y }); }
    prev = e; k += 3;
  }
  return out;
};
/** Contours as dense lines. */
export const flatten = (contours, step) => contours.map(c => flat(c, step));
/** The area a set of contours fills (holes taken off: they run the other way). */
export const areaOf = (contours) => Math.abs(flatten(contours).reduce((s, l) => s + l.reduce((a, p, i) => { const q = l[(i + 1) % l.length]; return a + p.x * q.y - q.x * p.y; }, 0) / 2, 0));
export const onCurve = (contours) => contours.reduce((s, c) => s + c.filter(p => p.on).length, 0);
export const allPoints = (contours) => contours.reduce((s, c) => s + c.length, 0);
/** How far the outline strays from a shape's true edge at most (distance field `d`), in the field's units. `back(p)` maps an outline point to the field. */
export const strayOf = (contours, shapes, back = (p) => p) => { const list = shapes.flat(); let worst = 0; flatten(contours, 8).forEach(l => l.forEach((p) => { const q = back(p); const d = Math.abs(Math.min(...list.map(s => s.d(q.x, q.y)))); if (d > worst) worst = d; })); return worst; };

// --- the pictures the aims are measured on ----------------------------------------------------
/** One shape without another. */
export const minus = (a, b) => ({ d: (x, y) => Math.max(a.d(x, y), -b.d(x, y)), box: a.box });
/** A printed "o" with stress, `h` tall, in a picture with a margin. */
export const printedO = (h = 300, o = {}) => { const m = 30; const w = Math.round(h * 0.82); const sh = minus(ellipse(m + w / 2, m + h / 2, w / 2, h / 2), ellipse(m + w / 2, m + h / 2, w / 2 - h * 0.15, h / 2 - h * 0.07)); return { image: paint(w + 2 * m, h + 2 * m, [sh], o), shapes: [sh] }; };
/** A printed "n", `h` tall. */
export const printedN = (h = 300, o = {}) => { const m = 30; const l = letter('n', m, m + h, h); return { image: paint(Math.round(h * 0.7) + 2 * m, h + 2 * m, l.shapes, o), shapes: l.shapes }; };
/** An S written with a pen by hand: the line shakes a little and the pen presses more in the middle. */
export const inkedS = (h = 400, o = {}) => { const m = 40; const rnd = rand(o.seed || 3); let sx = 0; let sy = 0; const pts = sLine(m, m, h, 120).map((p) => { sx = sx * 0.9 + (rnd() - 0.5) * 1.2; sy = sy * 0.9 + (rnd() - 0.5) * 1.2; return { x: p.x + sx, y: p.y + sy }; }); const sh = penLine(pts, t => h * (0.03 + 0.02 * Math.sin(Math.PI * t))); return { image: paint(Math.round(h / 2) + 2 * m, h + 2 * m, sh, o), shapes: sh, line: pts }; };
/**
 * A sheet of letters in rows: `rows` × `cols` letters of the kinds given in turn, `size` tall.
 * @returns {{ image, boxes: [x0,y0,x1,y1][][] (per row, page places), kinds: string[][], shapes }}
 */
export const sheet = (w, h, { rows = 4, cols = 10, size = 120, kinds = ['o', 'n', 'i', 'l', 'p', 'x', 'j', 'o', 'n', 'i'], view = null, ...o } = {}) => {
  const shapes = []; const boxes = []; const names = [];
  for (let r = 0; r < rows; r++) {
    const base = Math.round(((r + 0.7) * h) / rows); const rowBoxes = []; const rowKinds = [];
    for (let c = 0; c < cols; c++) { const kind = kinds[(r * cols + c) % kinds.length]; const l = letter(kind, Math.round(((c + 0.3) * w) / cols), base, size); shapes.push(...l.shapes); rowBoxes.push(l.box); rowKinds.push(kind); }
    boxes.push(rowBoxes); names.push(rowKinds);
  }
  return { image: paint(w, h, shapes, { view, ...o }), boxes, kinds: names, shapes };
};
