// Turns an outline into the greys of a low-resolution screen: how much of each pixel is ink, worked out exactly from the areas
// (as FreeType's smooth rasteriser does), not from samples.

/** The lines of a TrueType contour (points in 64ths of a pixel), its curves in pieces as short as FreeType's: calls line(x0, y0, x1, y1) in pixels. */
const linesOf = ({ x, y, on, ends }, line) => {
  let first = 0;
  ends.forEach((last) => {
    const n = last - first + 1; const from = first; first = last + 1; if (n < 2) return; const X = (i) => x[from + (i % n)] / 64; const Y = (i) => y[from + (i % n)] / 64; const O = (i) => on[from + (i % n)];
    let k = 0; while (k < n && !O(k)) k++; const free = k === n; if (free) k = 0;
    let [px, py] = free ? [(X(0) + X(n - 1)) / 2, (Y(0) + Y(n - 1)) / 2] : [X(k), Y(k)]; const [sx, sy] = [px, py]; const to = (qx, qy) => { line(px, py, qx, qy); px = qx; py = qy; };
    const curve = (cx, cy, qx, qy) => { let bend = Math.max(Math.abs(px - 2 * cx + qx), Math.abs(py - 2 * cy + qy)); let m = 1; while (bend > 0.25) { bend /= 4; m *= 2; } const [ax, ay] = [px, py]; for (let i = 1; i <= m; i++) { const t = i / m; const u = 1 - t; to(u * u * ax + 2 * u * t * cx + t * t * qx, u * u * ay + 2 * u * t * cy + t * t * qy); } };
    for (let i = free ? 0 : k + 1, end = free ? n : k + n + 1; i < end; i++) {
      if (O(i)) { to(X(i), Y(i)); continue; } const next = i + 1;
      if (next >= end && !free) { curve(X(i), Y(i), sx, sy); continue; }
      if (O(next)) { curve(X(i), Y(i), X(next), Y(next)); i++; } else curve(X(i), Y(i), (X(i) + X(next)) / 2, (Y(i) + Y(next)) / 2);
    }
    if (px !== sx || py !== sy) line(px, py, sx, sy);
  });
};

/**
 * The ink of an outline in pixels.
 * @param {{ x, y, on, ends }} o  points in 64ths of a pixel, y upwards
 * @param {number} dx, dy  moved by so many pixels first
 * @returns {{ left: number, top: number, width: number, height: number, ink: Uint8Array }}  `top`: the row above the first one, counted upwards from the baseline; ink 0 to 255, row by row
 */
export const inkOf = (o, dx = 0, dy = 0) => {
  if (!o.x.length) return { left: 0, top: 0, width: 0, height: 0, ink: new Uint8Array(0) };
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity]; for (let i = 0; i < o.x.length; i++) { x0 = Math.min(x0, o.x[i]); x1 = Math.max(x1, o.x[i]); y0 = Math.min(y0, o.y[i]); y1 = Math.max(y1, o.y[i]); }
  const left = Math.floor(x0 / 64 + dx); const top = Math.ceil(y1 / 64 + dy); const width = Math.ceil(x1 / 64 + dx) - left + 1; const height = top - Math.floor(y0 / 64 + dy) + 1; const row = width + 1; const acc = new Float64Array(row * height);
  // every line leaves in its rows how much area lies to its right (the change from pixel to pixel)
  linesOf(o, (ax, ay, bx, by) => {
    let [px, py, qx, qy] = [ax + dx - left, top - (ay + dy), bx + dx - left, top - (by + dy)]; if (py === qy) return; let dir = 1; if (py > qy) { [px, py, qx, qy] = [qx, qy, px, py]; dir = -1; } const slope = (qx - px) / (qy - py);
    for (let r = Math.floor(py); r < qy; r++) {
      const [ya, yb] = [Math.max(py, r), Math.min(qy, r + 1)]; if (yb <= ya) continue; let [xa, xb] = [px + (ya - py) * slope, px + (yb - py) * slope]; const d = (yb - ya) * dir; if (xa > xb) [xa, xb] = [xb, xa]; const base = r * row; const c0 = Math.floor(xa); const c1 = Math.ceil(xb);
      if (c1 <= c0 + 1) { const mid = (xa + xb) / 2 - c0; acc[base + c0] += d * (1 - mid); acc[base + c0 + 1] += d * mid; continue; }
      // the part of the line in each pixel it crosses
      let before = 0; for (let c = c0; c < c1; c++) { const [ca, cb] = [Math.max(xa, c), Math.min(xb, c + 1)]; const part = d * (cb - ca) / (xb - xa); const mid = (ca + cb) / 2 - c; acc[base + c] += before + part * (1 - mid); before = part * mid; } acc[base + c1] += before;
    }
  });
  const ink = new Uint8Array(width * height);
  for (let r = 0; r < height; r++) { let sum = 0; for (let c = 0; c < width; c++) { sum += acc[r * row + c]; ink[r * width + c] = Math.min(255, Math.floor(Math.min(1, Math.abs(sum)) * 256)); } }
  return { left, top, width, height, ink };
};
