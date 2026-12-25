// Ink into outlines with few, well placed points. The edge between ink and paper is followed
// on typed arrays (no strings, no objects per pixel), placed between the pixels where the grey
// says the edge really is, corners are found before anything is rounded, the stairs and the
// grain are steadied away between them, and the app's own fitter (curveFit.js) draws the rest:
// points at the extremes, straight runs as lines, smooth joins marked smooth.

import { fitLoop } from './curveFit';
import { correctDirections } from './outline';
import { fixOutline } from './outlineChecks';

/**
 * The closed edges of a mask (1 = ink), each as a line of points between ink and paper, one
 * point per pixel side. With the `grey` picture the mask was made from (and its `level`), a
 * point sits where the grey crosses the level, not midway: a soft edge is then placed finer than
 * a pixel. Outer edges run clockwise on screen (area > 0), holes the other way (area < 0). Pixels
 * that touch only by a corner stay apart. Edges that hold less than `minArea` pixels are left out.
 * @returns {{ x: Float32Array, y: Float32Array, n: number, area: number }[]}
 */
export const maskLoops = (mask, w, h, { grey = null, level = 128, minArea = 0 } = {}) => {
  const W = w + 1; const flags = new Uint8Array(W * (h + 1));
  for (let y = 0; y < h; y++) {
    const r = y * w;
    for (let x = 0; x < w; x++) {
      if (!mask[r + x]) continue;
      const v = y * W + x;
      if (y === 0 || !mask[r + x - w]) flags[v] |= 1; // along its top, to the right
      if (x === w - 1 || !mask[r + x + 1]) flags[v + 1] |= 2; // down its right side
      if (y === h - 1 || !mask[r + x + w]) flags[v + W + 1] |= 4; // back along its bottom
      if (x === 0 || !mask[r + x - 1]) flags[v + W] |= 8; // up its left side
    }
  }
  let X = new Float32Array(4096); let Y = new Float32Array(4096); let len = 0;
  const cut = level - 0.5;
  /**
   * How far from the ink pixel's middle towards the paper pixel's the edge lies (0..1): where the
   * grey crosses the level on the line through the two, each averaged with its two neighbours on
   * that line (`far` is the step from ink to paper). That is exact for an edge drawn crisp by a
   * program as well as for one a lens has blurred; midway when the grey does not say.
   */
  const part = (ink, paper, far, deep, out) => {
    const gi = grey[ink]; const gp = grey[paper];
    const a = (deep ? grey[ink - far] : gi) + gi + gp; const b = gi + gp + (out ? grey[paper + far] : gp);
    if (a < 3 * cut && b > 3 * cut) return (3 * cut - a) / (b - a);
    return gi < cut && gp > cut ? (cut - gi) / (gp - gi) : 0.5; // a tip or a hair line: the two pixels alone
  };
  const loops = [];
  for (let s = 0; s < flags.length; s++) {
    while (flags[s]) {
      let v = s; let b = flags[s] & -flags[s]; const start = len;
      for (;;) {
        flags[v] &= ~b;
        if (len === X.length) { const x2 = new Float32Array(len * 2); x2.set(X); X = x2; const y2 = new Float32Array(len * 2); y2.set(Y); Y = y2; }
        const vx = v % W; const vy = (v - vx) / W;
        // the ink is on the right of the way we go
        if (b === 1) { X[len] = vx + 0.5; Y[len] = grey && vy > 0 ? vy + 0.5 - part(vy * w + vx, (vy - 1) * w + vx, -w, vy < h - 1, vy > 1) : vy; v += 1; }
        else if (b === 2) { Y[len] = vy + 0.5; X[len] = grey && vx < w ? vx - 0.5 + part(vy * w + vx - 1, vy * w + vx, 1, vx > 1, vx < w - 1) : vx; v += W; }
        else if (b === 4) { X[len] = vx - 0.5; Y[len] = grey && vy < h ? vy - 0.5 + part((vy - 1) * w + vx - 1, vy * w + vx - 1, w, vy > 1, vy < h - 1) : vy; v -= 1; }
        else { Y[len] = vy - 0.5; X[len] = grey && vx > 0 ? vx + 0.5 - part((vy - 1) * w + vx, (vy - 1) * w + vx - 1, -1, vx < w - 1, vx > 1) : vx; v -= W; }
        len++;
        // where two pixels touch by a corner, turn right: they stay two shapes
        const f = flags[v]; const right = b === 8 ? 1 : b << 1;
        if (f & right) b = right; else if (v === s || !f) break; else b = f & -f;
      }
      const n = len - start; let area = 0;
      for (let i = 0; i < n; i++) { const j = i + 1 < n ? i + 1 : 0; area += X[start + i] * Y[start + j] - X[start + j] * Y[start + i]; }
      area /= 2;
      if (n >= 4 && Math.abs(area) >= minArea) loops.push({ x: X.slice(start, len), y: Y.slice(start, len), n, area });
      len = start;
    }
  }
  return loops;
};

/** Running sums of a loop laid out three times over, so any stretch of it is summed in one step. */
const sumsOf = (x, y, n) => {
  const m = 3 * n + 1; const sx = new Float64Array(m); const sy = new Float64Array(m); const sxx = new Float64Array(m); const sxy = new Float64Array(m); const syy = new Float64Array(m);
  for (let i = 0; i < 3 * n; i++) { const a = x[i % n]; const b = y[i % n]; sx[i + 1] = sx[i] + a; sy[i + 1] = sy[i] + b; sxx[i + 1] = sxx[i] + a * a; sxy[i + 1] = sxy[i] + a * b; syy[i + 1] = syy[i] + b * b; }
  return { sx, sy, sxx, sxy, syy };
};
/** The straight line nearest to the points from..from+count of the loop (from may be below 0): its middle and its way. */
const lineOf = (S, x, y, n, from, count, out) => {
  const a = from + n; const b = a + count;
  const mx = (S.sx[b] - S.sx[a]) / count; const my = (S.sy[b] - S.sy[a]) / count;
  const xx = (S.sxx[b] - S.sxx[a]) / count - mx * mx; const xy = (S.sxy[b] - S.sxy[a]) / count - mx * my; const yy = (S.syy[b] - S.syy[a]) / count - my * my;
  const t = Math.atan2(2 * xy, xx - yy) / 2; let dx = Math.cos(t); let dy = Math.sin(t);
  const p = (((from % n) + n) % n); const q = (((from + count - 1) % n) + n) % n;
  if ((x[q] - x[p]) * dx + (y[q] - y[p]) * dy < 0) { dx = -dx; dy = -dy; }
  out.x = mx; out.y = my; out.dx = dx; out.dy = dy; out.off = Math.sqrt(Math.max(0, (xx + yy) / 2 - Math.sqrt(((xx - yy) / 2) ** 2 + xy * xy)));
};

/**
 * The corners of a loop: places where two straight stretches meet at an angle of `least` degrees
 * or more. Two kinds are found, before steadying rounds anything off:
 * - a sharp corner: the `len` points before it and the `len` after it run straight, and the line
 *   passes through where they meet (a round, however small, passes inside that place);
 * - a corner a blur has rounded off: the line passes inside, but the stretches further out (from
 *   `len` to three times `len` away on each side) run truly straight; a tip that is round by
 *   design has no such sides and stays round.
 * `rough`: how much the line shakes (roughOf).
 * @returns {{ i: number, x: number, y: number, off: number }[]}  the place in the loop, where the two sides meet, and how far the line passes from there
 */
export const cornersOf = (loop, len, { least = 40, rough = 0 } = {}) => {
  const { x, y, n } = loop;
  if (len < 3 || n < len * 6) return [];
  const S = sumsOf(x, y, n); const gap = 1; const min = (least * Math.PI) / 180;
  const C = new Float64Array(n); const X = new Float64Array(n); const Y = new Float64Array(n);
  const a = {}; const b = {};
  /** Where the two lines meet, if that is within `within` of point i: its turn, a little less the further off, else 0. */
  const meet = (i, within) => {
    const turn = Math.acos(Math.max(-1, Math.min(1, a.dx * b.dx + a.dy * b.dy))); if (turn < min) return 0;
    const den = a.dx * b.dy - a.dy * b.dx; if (Math.abs(den) <= 0.2) return 0;
    const t = ((b.x - a.x) * b.dy - (b.y - a.y) * b.dx) / den; const mx = a.x + a.dx * t; const my = a.y + a.dy * t;
    const d = Math.hypot(mx - x[i], my - y[i]); if (d > within) return 0;
    X[i] = mx; Y[i] = my; return turn - 0.01 * d;
  };
  const wide = n >= len * 10; const half = Math.max(2, Math.round(len / 2));
  for (let i = 0; i < n; i++) {
    lineOf(S, x, y, n, i - gap - len, len, a); lineOf(S, x, y, n, i + gap + 1, len, b);
    if (a.off <= 0.12 + rough && b.off <= 0.12 + rough) C[i] = meet(i, 0.75 + rough);
    if (!C[i] && wide) {
      lineOf(S, x, y, n, i - 3 * len, 2 * len, a); lineOf(S, x, y, n, i + len + 1, 2 * len, b);
      if (a.off <= 0.15 + rough && b.off <= 0.15 + rough) {
        const c = meet(i, 3.2 + rough);
        if (c) {
          // halfway out to those stretches the line must be back on them: a round is still well inside there
          const off = Math.hypot(X[i] - x[i], Y[i] - y[i]); const p = (i - half + n) % n; const q = (i + half) % n;
          const allowed = 0.2 * off + 0.1 + rough;
          if (Math.abs((x[p] - a.x) * a.dy - (y[p] - a.y) * a.dx) <= allowed && Math.abs((x[q] - b.x) * b.dy - (y[q] - b.y) * b.dx) <= allowed) C[i] = c;
        }
      }
    }
  }
  const found = [];
  for (let i = 0; i < n; i++) {
    if (!C[i]) continue;
    let top = true;
    for (let k = 1; k <= len && top; k++) if (C[(i - k + n) % n] > C[i] || C[(i + k) % n] >= C[i]) top = false;
    if (top) found.push({ i, x: X[i], y: Y[i], off: Math.hypot(X[i] - x[i], Y[i] - y[i]) });
  }
  return found;
};

/**
 * How much a loop's line shakes: the usual sideways distance of a point from the line between
 * its neighbours `step` points before and after, in pixels (the stairs of a mask about 0.2, a
 * clean soft edge under 0.05, a grainy photo 0.2 and more). Corners and tight rounds do not
 * count: the largest fifth of the distances is left out.
 */
export const roughOf = (loop, step = 1) => {
  const { x, y, n } = loop; if (n < 8 * step) return 0;
  const hist = new Uint32Array(256); const sums = new Float64Array(256);
  for (let i = 0; i < n; i++) {
    const p = (i - step + n) % n; const q = (i + step) % n; const dx = x[q] - x[p]; const dy = y[q] - y[p]; const l = Math.sqrt(dx * dx + dy * dy);
    const far = l > 1e-6 ? Math.abs(dx * (y[i] - y[p]) - dy * (x[i] - x[p])) / l : 0; const bin = far >= 2.55 ? 255 : (far * 100) | 0;
    hist[bin]++; sums[bin] += far * far;
  }
  let seen = 0; let sum = 0; let m = 0;
  for (; m < 256 && seen < n * 0.8; m++) { seen += hist[m]; sum += sums[m]; }
  return Math.sqrt(sum / Math.max(1, seen)) / 0.8;
};

/** A run of points averaged with its neighbours up to `m` away on each side, twice; nearer an end, fewer: the ends stay. */
const steadyRun = (x, y, count, m) => {
  if (m < 1 || count < 3) return;
  const sx = new Float64Array(count + 1); const sy = new Float64Array(count + 1);
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < count; i++) { sx[i + 1] = sx[i] + x[i]; sy[i + 1] = sy[i] + y[i]; }
    for (let i = 1; i < count - 1; i++) { const k = Math.min(m, i, count - 1 - i); x[i] = (sx[i + k + 1] - sx[i - k]) / (2 * k + 1); y[i] = (sy[i + k + 1] - sy[i - k]) / (2 * k + 1); }
  }
};
/** The same for a whole loop, whose ends meet. */
const steadyRing = (x, y, n, m) => {
  const k = Math.min(m, Math.floor((n - 1) / 4)); if (k < 1) return;
  const sx = new Float64Array(3 * n + 1); const sy = new Float64Array(3 * n + 1);
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < 3 * n; i++) { sx[i + 1] = sx[i] + x[i % n]; sy[i + 1] = sy[i] + y[i % n]; }
    for (let i = 0; i < n; i++) { x[i] = (sx[n + i + k + 1] - sx[n + i - k]) / (2 * k + 1); y[i] = (sy[n + i + k + 1] - sy[n + i - k]) / (2 * k + 1); }
  }
};

/**
 * One loop as a steadied line of points in pixels, corners marked: [{ x, y, corner? }].
 * `calm` is how many points each side are averaged (0: the line as it is).
 */
export const steadyLoop = (loop, corners, calm) => {
  const { n } = loop;
  if (!corners.length) {
    const x = Float64Array.from(loop.x); const y = Float64Array.from(loop.y); steadyRing(x, y, n, calm);
    const out = new Array(n); for (let i = 0; i < n; i++) out[i] = { x: x[i], y: y[i] }; return out;
  }
  const out = [];
  corners.forEach((c, k) => {
    const to = corners[(k + 1) % corners.length]; const count = (((to.i - c.i) % n) + n) % n || n;
    const x = new Float64Array(count + 1); const y = new Float64Array(count + 1);
    for (let j = 0; j <= count; j++) { x[j] = loop.x[(c.i + j) % n]; y[j] = loop.y[(c.i + j) % n]; }
    // the points right beside a corner are its rounded-off tip: the two sides go straight to where they meet
    x[0] = c.x; y[0] = c.y; x[count] = to.x; y[count] = to.y;
    const tip = (at, off, way) => { const r = Math.min(Math.ceil(2.4 * (off || 0)) + 1, Math.floor(count / 3)); for (let j = 1; j < r; j++) { const q = at + way * j; const e = at + way * r; x[q] = x[at] + ((x[e] - x[at]) * j) / r; y[q] = y[at] + ((y[e] - y[at]) * j) / r; } };
    tip(0, c.off, 1); tip(count, to.off, -1);
    steadyRun(x, y, count + 1, calm);
    for (let j = 0; j < count; j++) out.push(j ? { x: x[j], y: y[j] } : { x: x[j], y: y[j], corner: true });
  });
  return out;
};

/**
 * The straight runs of a steadied line (a stem's side, a headline) laid exactly on their line, so
 * grain cannot make a stem wavy: [{x, y}] is changed in place. A run is at least `least` points
 * that stay within `near` pixels of one line; `size` is how large the shape is: a stretch of a
 * wide round that long is not straight.
 */
export const straighten = (pts, { near = 0.1, size = 100 } = {}) => {
  const n = pts.length; const gap = n > 1 ? pts.reduce((t, p, i) => { const q = pts[(i + 1) % n]; return t + Math.hypot(q.x - p.x, q.y - p.y); }, 0) / n : 1;
  const M = Math.round(Math.max(10, Math.sqrt(27 * near * size)) / Math.max(0.3, gap));
  if (n < M * 2) return pts;
  const m = 3 * n + 1; const sx = new Float64Array(m); const sy = new Float64Array(m); const sxx = new Float64Array(m); const sxy = new Float64Array(m); const syy = new Float64Array(m);
  for (let i = 0; i < 3 * n; i++) { const a = pts[i % n].x; const b = pts[i % n].y; sx[i + 1] = sx[i] + a; sy[i + 1] = sy[i] + b; sxx[i + 1] = sxx[i] + a * a; sxy[i + 1] = sxy[i] + a * b; syy[i + 1] = syy[i] + b * b; }
  const fit = (from, count) => { // the line through `count` points from `from` on, and how far they are from it (root mean square)
    const a = from; const b = a + count; const mx = (sx[b] - sx[a]) / count; const my = (sy[b] - sy[a]) / count;
    const xx = (sxx[b] - sxx[a]) / count - mx * mx; const xy = (sxy[b] - sxy[a]) / count - mx * my; const yy = (syy[b] - syy[a]) / count - my * my;
    const t = Math.atan2(2 * xy, xx - yy) / 2; const off = (xx + yy) / 2 - Math.sqrt(((xx - yy) / 2) ** 2 + xy * xy);
    return { x: mx, y: my, dx: Math.cos(t), dy: Math.sin(t), off: Math.sqrt(Math.max(0, off)) };
  };
  const ok = new Uint8Array(n); let none = -1;
  for (let i = 0; i < n; i++) { ok[i] = fit(n + i, M).off <= near ? 1 : 0; if (!ok[i] && none < 0) none = i; }
  if (none < 0) return pts;
  for (let k = 1; k <= n; k++) {
    const i = (none + k) % n; if (!ok[i]) continue;
    let run = 1; while (run < n && ok[(i + run) % n]) run++;
    let from = i; let count = run + M - 1; k += run - 1;
    // the ends reach a little into the rounds beside the run: take them back
    let line = fit(n + from, count);
    const away = (j) => { const p = pts[j % n]; return Math.abs((p.x - line.x) * line.dy - (p.y - line.y) * line.dx); };
    while (count > M && away(from) > near * 1.5) { from++; count--; }
    while (count > M && away(from + count - 1) > near * 1.5) count--;
    line = fit(n + (from % n), count);
    let worst = 0; for (let j = 0; j < count; j++) worst = Math.max(worst, away(from + j));
    if (worst > Math.max(0.5, near * 4)) continue; // a very wide round, not a line
    for (let j = 0; j < count; j++) { const p = pts[(from + j) % n]; const t = (p.x - line.x) * line.dx + (p.y - line.y) * line.dy; p.x = line.x + line.dx * t; p.y = line.y + line.dy * t; }
  }
  return pts;
};

/** How far a run of points strays from a cubic at most: each point against the curve as a line of 32 pieces. */
const strayFrom = (P, xs, ys, count) => {
  const cx = new Float64Array(33); const cy = new Float64Array(33);
  for (let k = 0; k <= 32; k++) { const t = k / 32; const u = 1 - t; const a = u * u * u; const b = 3 * u * u * t; const c = 3 * u * t * t; const d = t * t * t; cx[k] = a * P[0] + b * P[2] + c * P[4] + d * P[6]; cy[k] = a * P[1] + b * P[3] + c * P[5] + d * P[7]; }
  let worst = 0;
  for (let i = 1; i < count - 1; i++) {
    let best = Infinity;
    for (let k = 0; k < 32; k++) {
      const vx = cx[k + 1] - cx[k]; const vy = cy[k + 1] - cy[k]; const L = vx * vx + vy * vy;
      const t = L ? Math.max(0, Math.min(1, ((xs[i] - cx[k]) * vx + (ys[i] - cy[k]) * vy) / L)) : 0;
      const dx = xs[i] - cx[k] - t * vx; const dy = ys[i] - cy[k] - t * vy; const d = dx * dx + dy * dy; if (d < best) best = d;
    }
    if (best > worst) worst = best;
  }
  return Math.sqrt(worst);
};

/**
 * The curves of a fitted contour drawn closer to the line they were fitted to: each keeps its
 * two ends and the directions of its handles (so extremes stay extremes and smooth joins stay
 * smooth); only the handles' lengths are found again, by least squares, with the points placed
 * along the curve afresh a few times. A curve that does not come out nearer stays as it was.
 * @param {object[]} c  a contour from fitLoop
 * @param {{x:number,y:number}[]} pts  the closed line it was fitted to, in the same order
 */
export const refineCurves = (c, pts, reach = 4) => {
  const n = c.length; const N = pts.length; if (N < 8 || n < 3) return c;
  const ons = []; c.forEach((p, i) => { if (p.on) ons.push(i); });
  // where each point on the curve sits on the line: the first by a search all round, the others onwards from it
  const at = []; let start = 0; let bd = Infinity;
  for (let j = 0; j < N; j++) { const d = (pts[j].x - c[ons[0]].x) ** 2 + (pts[j].y - c[ons[0]].y) ** 2; if (d < bd) { bd = d; start = j; } }
  at.push(0); let gone = 0; const lim = (reach + 1.5) ** 2;
  for (let k = 1; k < ons.length; k++) {
    const p = c[ons[k]]; let j = gone + 1; let found = -1; let best = Infinity;
    for (; j < N; j++) { const q = pts[(start + j) % N]; const d = (q.x - p.x) ** 2 + (q.y - p.y) ** 2; if (d < best) { best = d; found = j; } else if (found >= 0 && best <= lim && d > best + lim) break; }
    if (found < 0 || best > lim) return c;
    at.push(found); gone = found;
  }
  const out = c.map(p => ({ ...p }));
  ons.forEach((i, k) => {
    const a = c[i]; const h1 = c[(i + 1) % n]; const h2 = c[(i + 2) % n]; const b = c[(i + 3) % n];
    if (h1.on || h2.on || !h1.cubic || !h2.cubic || !b.on) return;
    const from = at[k]; const to = k + 1 < at.length ? at[k + 1] : N; const count = to - from + 1;
    if (count < 6) return;
    let ax = h1.x - a.x; let ay = h1.y - a.y; let bx = h2.x - b.x; let by = h2.y - b.y; const la = Math.hypot(ax, ay); const lb = Math.hypot(bx, by);
    if (la < 1e-6 || lb < 1e-6) return;
    ax /= la; ay /= la; bx /= lb; by /= lb;
    const xs = new Float64Array(count); const ys = new Float64Array(count); const u = new Float64Array(count);
    for (let j = 0; j < count; j++) { const q = pts[(start + from + j) % N]; xs[j] = q.x; ys[j] = q.y; }
    xs[0] = a.x; ys[0] = a.y; xs[count - 1] = b.x; ys[count - 1] = b.y;
    for (let j = 1; j < count; j++) u[j] = u[j - 1] + Math.hypot(xs[j] - xs[j - 1], ys[j] - ys[j - 1]);
    const total = u[count - 1] || 1; for (let j = 0; j < count; j++) u[j] /= total;
    const chord = Math.hypot(b.x - a.x, b.y - a.y);
    const was = [a.x, a.y, h1.x, h1.y, h2.x, h2.y, b.x, b.y]; let best = was; let least = strayFrom(was, xs, ys, count);
    let P = was;
    for (let round = 0; round < 5; round++) {
      // the handle lengths that bring the curve nearest to the points (least squares)
      let c00 = 0; let c01 = 0; let c11 = 0; let x0 = 0; let x1 = 0;
      for (let j = 0; j < count; j++) {
        const t = u[j]; const v = 1 - t; const b0 = v * v * v; const b1 = 3 * v * v * t; const b2 = 3 * v * t * t; const b3 = t * t * t;
        const ux = ax * b1; const uy = ay * b1; const wx = bx * b2; const wy = by * b2;
        c00 += ux * ux + uy * uy; c01 += ux * wx + uy * wy; c11 += wx * wx + wy * wy;
        const qx = xs[j] - a.x * (b0 + b1) - b.x * (b2 + b3); const qy = ys[j] - a.y * (b0 + b1) - b.y * (b2 + b3);
        x0 += ux * qx + uy * qy; x1 += wx * qx + wy * qy;
      }
      const det = c00 * c11 - c01 * c01; if (Math.abs(det) < 1e-9) break;
      const l1 = (x0 * c11 - x1 * c01) / det; const l2 = (c00 * x1 - c01 * x0) / det;
      if (!(l1 > chord * 0.02 && l2 > chord * 0.02 && l1 < chord * 2 && l2 < chord * 2)) break;
      P = [a.x, a.y, Math.round(a.x + ax * l1), Math.round(a.y + ay * l1), Math.round(b.x + bx * l2), Math.round(b.y + by * l2), b.x, b.y];
      const e = strayFrom(P, xs, ys, count); if (e < least - 1e-9) { least = e; best = P; }
      // each point's place along the curve, one Newton step nearer
      for (let j = 1; j < count - 1; j++) {
        const t = u[j]; const v = 1 - t;
        const qx = v * v * v * P[0] + 3 * v * v * t * P[2] + 3 * v * t * t * P[4] + t * t * t * P[6] - xs[j]; const qy = v * v * v * P[1] + 3 * v * v * t * P[3] + 3 * v * t * t * P[5] + t * t * t * P[7] - ys[j];
        const dx = 3 * (v * v * (P[2] - P[0]) + 2 * v * t * (P[4] - P[2]) + t * t * (P[6] - P[4])); const dy = 3 * (v * v * (P[3] - P[1]) + 2 * v * t * (P[5] - P[3]) + t * t * (P[7] - P[5]));
        const ex = 6 * (v * (P[4] - 2 * P[2] + P[0]) + t * (P[6] - 2 * P[4] + P[2])); const ey = 6 * (v * (P[5] - 2 * P[3] + P[1]) + t * (P[7] - 2 * P[5] + P[3]));
        const den = dx * dx + dy * dy + qx * ex + qy * ey;
        if (Math.abs(den) > 1e-9) u[j] = Math.max(0, Math.min(1, t - (qx * dx + qy * dy) / den));
      }
    }
    if (best !== was) { out[(i + 1) % n].x = best[2]; out[(i + 1) % n].y = best[3]; out[(i + 2) % n].x = best[4]; out[(i + 2) % n].y = best[5]; }
  });
  return out;
};

/**
 * Trace a mask into contours in font units: few points, extremes, straight lines, smooth joins.
 * `place` maps pixels to the font: the picture's left, bottom, width and height in font units.
 * @param {object} o
 *   grey, level: the grey picture the mask was made from, to place the edge finer than a pixel
 *   smooth: 0..3, how much is steadied and how far a curve may stray (1 = usual; more = fewer points)
 *   minArea: pixels; smaller specks and pinholes are left out
 *   least: the turn, in degrees, that makes a corner
 *   edge: true keeps the rough edge of the ink (only the stairs of the pixels go)
 * @returns {object[][]} contours of { x, y, on, smooth?, cubic? }, outer clockwise, holes the other way
 */
export const traceOutline = (mask, w, h, place, { grey = null, level = 128, smooth = 1, minArea = 12, least = 40, edge = false } = {}) => {
  const sx = place.width / w; const sy = place.height / h; const scale = Math.max(sx, sy);
  const loops = maskLoops(mask, w, h, { grey, level, minArea });
  if (!loops.length) return [];
  // how thick the pen is: corners are judged over a stretch in step with it
  let ink = 0; let around = 0; loops.forEach((l) => { ink += l.area; around += l.n; });
  const pen = (2 * Math.abs(ink)) / (around || 1);
  const contours = [];
  loops.forEach((loop) => {
    const rough = roughOf(loop, Math.max(1, Math.min(4, Math.round(pen / 8))));
    // a stretch to judge a corner by: longer for a thick pen and a rough line, but shorter than the pen is thick, or the far side of a stem's end is taken in
    const len = Math.min(Math.round(Math.max(6, Math.min(14, pen * 0.3)) * (1 + Math.min(1, rough))), Math.max(3, Math.floor(pen * 0.75)), Math.floor(loop.n / 8));
    const found = edge ? [] : cornersOf(loop, len, { least, rough });
    // a thick pen shakes by more pixels, and a lump of a pixel matters less on it
    const loose = Math.max(0.5, Math.min(1.6, pen * 0.055)) * (0.5 + 0.5 * smooth);
    const calm = edge ? 1 : Math.max(1, Math.min(10, Math.round(loose * 2 + 6 * rough)));
    let lo = Infinity; let hi = -Infinity; let left = Infinity; let right = -Infinity; for (let i = 0; i < loop.n; i++) { if (loop.y[i] < lo) lo = loop.y[i]; if (loop.y[i] > hi) hi = loop.y[i]; if (loop.x[i] < left) left = loop.x[i]; if (loop.x[i] > right) right = loop.x[i]; }
    const steadied = steadyLoop(loop, found, calm); if (!edge) straighten(steadied, { near: Math.max(0.1, rough), size: Math.max(hi - lo, right - left) });
    const pts = steadied.map(p => ({ ...(p.corner && { corner: true }), x: place.x + p.x * sx, y: place.y + place.height - p.y * sy }));
    const tolerance = (edge ? 0.35 : loose + 1.2 * rough) * scale;
    const c = fitLoop(pts, { tolerance, corner: edge ? 38 : 46, span: Math.min(loop.n / 20, edge ? 2 : 4) * scale });
    if (c) contours.push(refineCurves(c, pts, tolerance));
  });
  return fixOutline(fixOutline(correctDirections(contours), 'close'), 'extrema');
};
