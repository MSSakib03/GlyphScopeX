// The hand's shake taken out of a line without taking the line's shape with it (D22).
//
// `steady` (curveFit.js) puts each place at the average of its neighbours. An average cuts every bend short: the bowl
// of a small letter shrinks, a turn is rounded off, and near the ends, where there are neighbours on one side only, its
// window closes to nothing and the shake stays. Here the line's course around each place is read instead: a curve of
// the second degree is laid through its neighbours (nearer ones count more, least squares) and the place goes onto that.
// A bend that lies on such a curve stays where it is, however wide the window, so the window can be wider and more of
// the shake goes.
//
//   the ends     are read from the side there is, and then carried to the very place where the pen was set down and
//                lifted, less and less over one window: the stroke always reaches the pen
//   the corners  a sharp turn of the hand is found first (the shake alone never makes one) and the line is read on each
//                side of it by itself: it stays sharp. So does a place where the hand rested (`corner: true`)
//
// What a place becomes depends on the line within `modelReach(reach)` of it and on nothing else, so a stroke can be
// painted piece by piece while it is drawn (draft.js) and is the same when it is let go.
//
// A line says itself that it is to be read so: its first place carries `way: 2`, which is kept with a stroke
// (live.js `packLine`). Strokes painted before this keep the average they were made with and never change by themselves.

import { isRing } from './closeRing';

const dist = (a, b) => { const x = a.x - b.x; const y = a.y - b.y; return Math.sqrt(x * x + y * y); };
const WIDE = 2; // the window, in reaches: as calm as the average of one reach on an even line, and calmer on a slow shake

/** How far along the line a place looks, on each side, for a `steady` of `reach`: its window, and what tells whether a corner lies in it. */
export const modelReach = (reach) => reach * (WIDE + 1);
/** Whether a line asks for this way of steadying. */
export const isModelled = (points) => points?.[0]?.way === 2;
/** The line marked so (the same line when it is already). */
export const modelled = (points) => (!points?.length || isModelled(points) ? points : [{ ...points[0], way: 2 }, ...points.slice(1)]);

const lengths = (pts) => { const s = new Float64Array(pts.length); for (let i = 1; i < pts.length; i++) s[i] = s[i - 1] + dist(pts[i], pts[i - 1]); return s; };
/** The line at places no further apart than `step`, its own places among them (as they are: their marks stay). */
const filled = (pts, step) => {
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) { const a = pts[i - 1]; const b = pts[i]; const k = Math.max(1, Math.ceil(dist(a, b) / step)); for (let j = 1; j < k; j++) out.push({ x: a.x + ((b.x - a.x) * j) / k, y: a.y + ((b.y - a.y) * j) / k }); out.push(b); }
  return out;
};

/**
 * [{ i, x, y }]: where the hand turned sharply: the way it came over one window and the way it went on over one window lie more than
 * 55° apart, most of that turn is made close by, and the line there is told far better by two straight ways that meet
 * than by one curve (a small round turn is not, however the hand shook in it).
 */
const cornersOf = (pts, s, reach) => {
  const n = pts.length; const out = []; const long = reach; const short = reach * 0.4;
  const place = (d) => { let lo = 0; let hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (s[m] <= d) lo = m; else hi = m; } const t = (d - s[lo]) / (s[hi] - s[lo] || 1); return { x: pts[lo].x + (pts[hi].x - pts[lo].x) * t, y: pts[lo].y + (pts[hi].y - pts[lo].y) * t }; };
  const turn = (i, w) => { const a = place(s[i] - w); const b = place(s[i] + w); const p = pts[i]; const ux = p.x - a.x; const uy = p.y - a.y; const vx = b.x - p.x; const vy = b.y - p.y; const l = Math.sqrt((ux * ux + uy * uy) * (vx * vx + vy * vy)); return l < 1e-9 ? 0 : (Math.acos(Math.max(-1, Math.min(1, (ux * vx + uy * vy) / l))) * 180) / Math.PI; };
  /** How far the places within a window lie, on the whole, from one curve of the second degree and from two straight ways that meet here. */
  const told = (i) => {
    const M = Array.from({ length: 3 }, () => new Float64Array(5)); const N = Array.from({ length: 3 }, () => new Float64Array(5)); const run = [];
    for (let j = i; j >= 0 && s[i] - s[j] <= long; j--) run.push(j); for (let j = i + 1; j < n && s[j] - s[i] <= long; j++) run.push(j);
    const add = (A, a, b, c, x, y) => { const v = [a, b, c]; for (let r = 0; r < 3; r++) { for (let q = 0; q < 3; q++) A[r][q] += v[r] * v[q]; A[r][3] += v[r] * x; A[r][4] += v[r] * y; } };
    run.forEach((j) => { const u = (s[j] - s[i]) / long; const x = pts[j].x - pts[i].x; const y = pts[j].y - pts[i].y; add(M, 1, u, u * u, x, y); add(N, 1, Math.min(0, u), Math.max(0, u), x, y); });
    const solve = (A) => { for (let c = 0; c < 3; c++) { if (Math.abs(A[c][c]) < 1e-9) return null; for (let r = 0; r < 3; r++) { if (r === c) continue; const k = A[r][c] / A[c][c]; for (let q = c; q < 5; q++) A[r][q] -= k * A[c][q]; } } return [0, 1, 2].map(r => [A[r][3] / A[r][r], A[r][4] / A[r][r]]); };
    const m = solve(M); const l = solve(N); if (!m || !l) return [0, 1, null]; let curve = 0; let ways = 0;
    run.forEach((j) => { const u = (s[j] - s[i]) / long; const x = pts[j].x - pts[i].x; const y = pts[j].y - pts[i].y; const d = (c, a, b) => (c[0][0] + c[1][0] * a + c[2][0] * b - x) ** 2 + (c[0][1] + c[1][1] * a + c[2][1] * b - y) ** 2; curve += d(m, u, u * u); ways += d(l, Math.min(0, u), Math.max(0, u)); });
    return [curve, ways, { x: pts[i].x + l[0][0], y: pts[i].y + l[0][1] }];
  };
  const sharp = new Float64Array(n);
  for (let i = 1; i < n - 1; i++) { if (s[i] < long || s[n - 1] - s[i] < long) continue; const w = turn(i, long); if (w < 55) continue; const near = turn(i, short); if (near > w * 0.55) sharp[i] = w + near; }
  for (let i = 1; i < n - 1; i++) {
    if (!sharp[i]) continue; let top = true;
    for (let j = i - 1; top && j >= 0 && s[i] - s[j] <= long; j--) if (sharp[j] >= sharp[i]) top = false;
    for (let j = i + 1; top && j < n && s[j] - s[i] <= long; j++) if (sharp[j] > sharp[i]) top = false;
    if (top) { const [curve, ways, at] = told(i); if (ways < curve * 0.4) out.push({ i, ...at }); }
  }
  return out;
};

/** One run without a corner inside, read by its own course; both its ends stay. */
const readRun = (pts, h0) => {
  const n = pts.length; if (n < 3) return pts; const s = lengths(pts); const total = s[n - 1]; const h = Math.min(h0, total); if (h < 1e-6) return pts;
  const out = new Array(n); let from = 0;
  for (let i = 0; i < n; i++) {
    const c = s[i]; while (s[i] - s[from] > h) from++;
    // sums for x(u) = a + b·u + c·u² about this place, u in windows
    let w0 = 0; let w1 = 0; let w2 = 0; let w3 = 0; let w4 = 0; let x0 = 0; let x1 = 0; let x2 = 0; let y0 = 0; let y1 = 0; let y2 = 0;
    for (let j = from; j < n && s[j] - c <= h; j++) {
      const u = (s[j] - c) / h; const k = 1 - u * u; const span = ((j ? s[j] - s[j - 1] : 0) + (j < n - 1 ? s[j + 1] - s[j] : 0)) / 2; const w = k * k * span; const X = pts[j].x - pts[i].x; const Y = pts[j].y - pts[i].y; const u2 = u * u;
      w0 += w; w1 += w * u; w2 += w * u2; w3 += w * u2 * u; w4 += w * u2 * u2; x0 += w * X; x1 += w * u * X; x2 += w * u2 * X; y0 += w * Y; y1 += w * u * Y; y2 += w * u2 * Y;
    }
    const A = w2 * w4 - w3 * w3; const B = w2 * w3 - w1 * w4; const C = w1 * w3 - w2 * w2; const det = w0 * A + w1 * B + w2 * C;
    out[i] = Math.abs(det) < 1e-12 * (w0 * w0 * w0 || 1) ? pts[i] : { x: pts[i].x + (A * x0 + B * x1 + C * x2) / det, y: pts[i].y + (A * y0 + B * y1 + C * y2) / det };
  }
  // carried to where the hand began and ended, less and less over a window
  const ends = [[0, 1], [n - 1, -1]].map(([i]) => ({ x: pts[i].x - out[i].x, y: pts[i].y - out[i].y })); const ease = (v) => { const t = Math.max(0, 1 - v / h); return t * t * (3 - 2 * t); };
  return out.map((p, i) => { if (i === 0 || i === n - 1) return pts[i]; const a = ease(s[i]); const b = ease(total - s[i]); return a || b ? { x: p.x + ends[0].x * a + ends[1].x * b, y: p.y + ends[0].y * a + ends[1].y * b } : p; });
};

/**
 * A hand's line without its shake. `reach`: as for `steady`. Its first and last place stay exactly where they were; those of a
 * ring (closeRing.js) are one place of the line like any other, read with what lies on both sides of it.
 */
export const modelLine = (points, reach) => {
  const pts = points.filter((p, i) => i === 0 || dist(p, points[i - 1]) > 1e-6); if (pts.length < 3 || !(reach > 0)) return pts;
  return isRing(pts) ? modelRing(pts, reach) : modelOpen(pts, reach);
};
/** A line read from its one end to the other. */
const modelOpen = (pts, reach) => {
  const line = filled(pts, Math.max(0.5, reach / 5)); const s = lengths(line); const h = reach * WIDE; const marked = []; for (let i = 1; i < line.length - 1; i++) if (line[i].corner === true) marked.push(i);
  const turns = cornersOf(line, s, reach).filter(q => !marked.some(m => Math.abs(s[m] - s[q.i]) < reach));
  // (such a corner stands where its two ways meet, not where one shaky sample was)
  turns.forEach((q) => { line[q.i] = { ...line[q.i], x: q.x, y: q.y, corner: true }; });
  const stops = [0, ...[...marked, ...turns.map(q => q.i)].sort((a, b) => a - b), line.length - 1]; const out = [];
  for (let k = 0; k + 1 < stops.length; k++) { const run = readRun(line.slice(stops[k], stops[k + 1] + 1), h); if (k) run.shift(); run.forEach(p => out.push(p)); }
  return out;
};
/** A ring: a stretch of its end is laid before its beginning and one of its beginning after its end, and both go again. */
const modelRing = (pts, reach) => {
  const s = lengths(pts); const n = pts.length; const more = Math.min(s[n - 1] * 0.45, modelReach(reach) * 1.2); let a = 1; while (a < n - 2 && s[a] < more) a++; let b = n - 2; while (b > 1 && s[n - 1] - s[b] < more) b--;
  const seam = { ...pts[0], seam: true }; const line = [...pts.slice(b, n - 1), seam, ...pts.slice(1, n - 1), { ...pts[n - 1], seam: true }, ...pts.slice(1, a + 1)].map((p, i, l) => (i && i < l.length - 1 ? p : { ...p, corner: undefined }));
  const step = Math.max(0.5, reach / 5); let k = 0; let at = 0; let len = 0; for (let i = 0; i < n - 1 - b; i++) len += dist(line[i], line[i + 1]);
  // (the shake is read on the open line of all of it; where the seam lies in what comes back is told by how far along it is)
  // (never as a ring once more, though of a small one with few places it may begin and end on the same place)
  const out = modelOpen(line, reach); const t = lengths(out); const full = lengths(line); const share = t[t.length - 1] / (full[full.length - 1] || 1); const from = len * share; const to = (len + s[n - 1]) * share;
  while (k < out.length && t[k] < from) k++; at = k; while (at < out.length && t[at] < to) at++;
  const got = out.slice(k, at); if (got.length < 6) return pts; const z = got[got.length - 1]; const first = got[0]; const gap = dist(first, z); const last = { x: first.x, y: first.y };
  return gap < step * 0.5 ? [...got.slice(0, -1), last] : [...got, last];
};
