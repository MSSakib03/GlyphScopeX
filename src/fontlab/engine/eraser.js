// The Eraser. A hand rubs along a line with a round tip `width` units wide, and ink goes in one of three ways:
//   'area'         what the tip passes over goes
//   'stroke'       every shape the tip touches goes whole, with its holes
//   'to-crossing'  of a shape the tip touches, the part up to where other shapes, or it itself, cross it goes (an overshoot is trimmed)
//
// Boxes come first: a contour the line does not come near is not looked at, and is given back as the
// same object. What is cut is cut exactly: the line is fitted with a few curves and drawn as one clean
// band, Skia (pathops.js) says which parts of the outlines are left, and then every part is put back
// from where it came: the old outline's own points with their handles and marks, the band's own few
// points along the cut, and one new point where the two meet. So a straight sweep leaves a straight cut,
// a stop inside a shape leaves a round end of three points, and nothing else moves.
//
// Lines that are not closed (a sketch) are cut into pieces. Which contours are such lines is said by
// `open`, a list of their numbers, as a sketch layer keeps it.

import { asNumbers, signedArea } from './outline';
import { fitLine } from './curveFit';
import { combine, cutLoose, markSmooth, pathOpsReady } from './pathops';
import { putEnds } from './stemEnds';
import { insideOf } from './rubTips';
import { ownParts } from './ownCrossings';

const r = Math.round;
const SNAP = 0.75; // a crossing this near a point is that point: in whole units the two would lie on one another
const NEAR = 0.05; // what Skia gives back lies this near the outline it came from
const LOOSE = 0.5; // and this near where it has made a hard little curve simpler: less than whole units move a point
const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
const far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// --- boxes, and how near a line comes -----------------------------------------------------------------

const boxes = new WeakMap(); // (a contour is never changed, only replaced)
export const boxOf = (c) => {
  let b = boxes.get(c); if (b) return b;
  let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
  for (let i = 0; i < c.length; i++) { const p = c[i]; if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y; }
  b = [x0, y0, x1, y1]; boxes.set(c, b); return b;
};
const meet = (a, b, pad = 0) => a[0] <= b[2] + pad && b[0] <= a[2] + pad && a[1] <= b[3] + pad && b[1] <= a[3] + pad;
const inBox = (a, b) => a[0] >= b[0] - 1 && a[1] >= b[1] - 1 && a[2] <= b[2] + 1 && a[3] <= b[3] + 1;

const ptSeg2 = (px, py, ax, ay, bx, by) => { const dx = bx - ax; const dy = by - ay; const L = dx * dx + dy * dy; const t = L ? clamp(((px - ax) * dx + (py - ay) * dy) / L) : 0; const ex = ax + dx * t - px; const ey = ay + dy * t - py; return ex * ex + ey * ey; };
const crosses = (ax, ay, bx, by, cx, cy, dx, dy) => {
  const d1 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax); const d2 = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
  const d3 = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx); const d4 = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx);
  return (d1 > 0) !== (d2 > 0) && (d3 > 0) !== (d4 > 0);
};
const segSeg2 = (ax, ay, bx, by, cx, cy, dx, dy) => (crosses(ax, ay, bx, by, cx, cy, dx, dy) ? 0 : Math.min(ptSeg2(ax, ay, cx, cy, dx, dy), ptSeg2(bx, by, cx, cy, dx, dy), ptSeg2(cx, cy, ax, ay, bx, by), ptSeg2(dx, dy, ax, ay, bx, by)));

/** The hand's line as numbers, with its box: { v: [x, y, …], box }. */
const trailOf = (points) => {
  const v = []; points.forEach((p, i) => { if (!i || p.x !== points[i - 1].x || p.y !== points[i - 1].y) v.push(p.x, p.y); });
  if (v.length === 2) v.push(v[0], v[1]);
  let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
  for (let i = 0; i < v.length; i += 2) { if (v[i] < x0) x0 = v[i]; if (v[i] > x1) x1 = v[i]; if (v[i + 1] < y0) y0 = v[i + 1]; if (v[i + 1] > y1) y1 = v[i + 1]; }
  return { v, box: [x0, y0, x1, y1] };
};
/** How near a place is to the hand's line, squared. */
const toTrail2 = (T, x, y) => { let best = Infinity; const v = T.v; for (let j = 0; j + 3 < v.length; j += 2) { const d = ptSeg2(x, y, v[j], v[j + 1], v[j + 2], v[j + 3]); if (d < best) best = d; } return best; };
/** Whether a line of numbers (closed or not) comes within `reach` of the hand's line. */
const reaches = (v, closed, T, reach) => {
  const n = v.length; const [x0, y0, x1, y1] = T.box; const R2 = reach * reach; const t = T.v;
  for (let i = 0; i < (closed ? n : n - 2); i += 2) {
    const j = i + 2 < n ? i + 2 : 0; const ax = v[i]; const ay = v[i + 1]; const bx = v[j]; const by = v[j + 1];
    if ((ax < x0 - reach && bx < x0 - reach) || (ax > x1 + reach && bx > x1 + reach) || (ay < y0 - reach && by < y0 - reach) || (ay > y1 + reach && by > y1 + reach)) continue;
    for (let k = 0; k + 3 < t.length; k += 2) {
      const cx = t[k]; const cy = t[k + 1]; const dx = t[k + 2]; const dy = t[k + 3];
      if ((ax < cx - reach && bx < cx - reach && ax < dx - reach && bx < dx - reach) || (ax > cx + reach && bx > cx + reach && ax > dx + reach && bx > dx + reach) || (ay < cy - reach && by < cy - reach && ay < dy - reach && by < dy - reach) || (ay > cy + reach && by > cy + reach && ay > dy + reach && by > dy + reach)) continue;
      if (segSeg2(ax, ay, bx, by, cx, cy, dx, dy) <= R2) return true;
    }
  }
  return false;
};
const inPoly = (x, y, v) => { let inside = false; const n = v.length; for (let i = 0, j = n - 2; i < n; j = i, i += 2) { const ay = v[i + 1]; const by = v[j + 1]; if ((ay > y) !== (by > y) && x < ((v[j] - v[i]) * (y - ay)) / (by - ay) + v[i]) inside = !inside; } return inside; };

const flat = new WeakMap();
const linesOf = (c) => { let v = flat.get(c); if (!v) { v = asNumbers(c); flat.set(c, v); } return v; };
/** Whether the tip (the hand's line, `reach` round it) and a closed contour's inside have a place in common. */
const tipMeets = (c, T, reach) => { const v = linesOf(c); return reaches(v, true, T, reach) || inPoly(T.v[0], T.v[1], v); };

// --- a contour as its stretches ------------------------------------------------------------------------

const midOf = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
/**
 * The stretches of a contour, in order: { P: [from, handles…, to], i: the number of each of them in the
 * contour (−1: a point that is only implied, between two handles) }.
 */
const segsOf = (c, closed = true) => {
  const n = c.length; const out = []; if (n < 2) return out;
  const f = c.findIndex(p => p.on);
  if (f < 0) { for (let i = 0; i < n; i++) out.push({ P: [midOf(c[(i - 1 + n) % n], c[i]), c[i], midOf(c[i], c[(i + 1) % n])], i: [-1, i, -1] }); return out; }
  const first = closed ? f : 0; const last = closed ? n : n - 1; let cur = c[first]; let ci = first;
  for (let k = 1; k <= last;) {
    const j = (first + k) % n; const p = c[j];
    if (p.on) { out.push({ P: [cur, p], i: [ci, j] }); cur = p; ci = j; k++; continue; }
    const j1 = (first + k + 1) % n; const q = c[j1];
    if (p.cubic && k + 2 <= last && !q.on) { const j2 = (first + k + 2) % n; out.push({ P: [cur, p, q, c[j2]], i: [ci, j, j1, j2] }); cur = c[j2]; ci = j2; k += 3; continue; }
    if (k + 1 > last) { out.push({ P: [cur, p], i: [ci, j] }); break; } // (a line left open on a handle)
    if (q.on) { out.push({ P: [cur, p, q], i: [ci, j, j1] }); cur = q; ci = j1; k += 2; } else { const m = midOf(p, q); out.push({ P: [cur, p, m], i: [ci, j, -1] }); cur = m; ci = -1; k++; }
  }
  return out;
};
const pointAt = (P, t) => {
  const u = 1 - t;
  if (P.length === 2) return { x: P[0].x + (P[1].x - P[0].x) * t, y: P[0].y + (P[1].y - P[0].y) * t };
  if (P.length === 3) { const a = u * u; const b = 2 * u * t; const c = t * t; return { x: a * P[0].x + b * P[1].x + c * P[2].x, y: a * P[0].y + b * P[1].y + c * P[2].y }; }
  const a = u * u * u; const b = 3 * u * u * t; const c = 3 * u * t * t; const d = t * t * t;
  return { x: a * P[0].x + b * P[1].x + c * P[2].x + d * P[3].x, y: a * P[0].y + b * P[1].y + c * P[2].y + d * P[3].y };
};
/** The part of a stretch from t0 to t1, as a stretch of the same kind. */
const part = (P, t0, t1) => {
  const bl = (...ts) => { let q = P; ts.forEach((t) => { q = q.slice(1).map((b, i) => ({ x: q[i].x + (b.x - q[i].x) * t, y: q[i].y + (b.y - q[i].y) * t })); }); return q[0]; };
  return P.length === 2 ? [bl(t0), bl(t1)] : P.length === 3 ? [bl(t0, t0), bl(t0, t1), bl(t1, t1)] : [bl(t0, t0, t0), bl(t0, t0, t1), bl(t0, t1, t1), bl(t1, t1, t1)];
};
/** How long a stretch is from t0 to t1, nearly. */
const lengthOf = (P, t0 = 0, t1 = 1) => { if (P.length === 2) return far(P[0], P[1]) * Math.abs(t1 - t0); let len = 0; let was = pointAt(P, t0); for (let i = 1; i <= 6; i++) { const p = pointAt(P, t0 + ((t1 - t0) * i) / 6); len += far(p, was); was = p; } return len; };
/** The place on a stretch nearest to (x, y): [t, distance squared]. */
const nearOn = (P, x, y) => {
  if (P.length === 2) { const dx = P[1].x - P[0].x; const dy = P[1].y - P[0].y; const L = dx * dx + dy * dy; const t = L ? clamp(((x - P[0].x) * dx + (y - P[0].y) * dy) / L) : 0; const ex = P[0].x + dx * t - x; const ey = P[0].y + dy * t - y; return [t, ex * ex + ey * ey]; }
  const N = 10; let t = 0; let best = Infinity;
  for (let i = 0; i <= N; i++) { const q = pointAt(P, i / N); const d = (q.x - x) * (q.x - x) + (q.y - y) * (q.y - y); if (d < best) { best = d; t = i / N; } }
  // Newton's steps towards the foot of the perpendicular
  const cubic = P.length === 4;
  for (let k = 0; k < 8; k++) {
    const u = 1 - t; const q = pointAt(P, t); let d1x; let d1y; let d2x; let d2y;
    if (cubic) {
      d1x = 3 * (u * u * (P[1].x - P[0].x) + 2 * u * t * (P[2].x - P[1].x) + t * t * (P[3].x - P[2].x)); d1y = 3 * (u * u * (P[1].y - P[0].y) + 2 * u * t * (P[2].y - P[1].y) + t * t * (P[3].y - P[2].y));
      d2x = 6 * (u * (P[2].x - 2 * P[1].x + P[0].x) + t * (P[3].x - 2 * P[2].x + P[1].x)); d2y = 6 * (u * (P[2].y - 2 * P[1].y + P[0].y) + t * (P[3].y - 2 * P[2].y + P[1].y));
    } else {
      d1x = 2 * (u * (P[1].x - P[0].x) + t * (P[2].x - P[1].x)); d1y = 2 * (u * (P[1].y - P[0].y) + t * (P[2].y - P[1].y));
      d2x = 2 * (P[2].x - 2 * P[1].x + P[0].x); d2y = 2 * (P[2].y - 2 * P[1].y + P[0].y);
    }
    const f = (q.x - x) * d1x + (q.y - y) * d1y; const g = d1x * d1x + d1y * d1y + (q.x - x) * d2x + (q.y - y) * d2y;
    if (Math.abs(g) < 1e-12) break;
    const next = clamp(t - f / g); const w = pointAt(P, next); const d = (w.x - x) * (w.x - x) + (w.y - y) * (w.y - y);
    if (d > best) break;
    const step = Math.abs(next - t); best = d; t = next; if (step < 1e-9) break;
  }
  return [t, best];
};

/** Contours made ready to be asked "where on you is this place?": [{ c, segs, box }], each stretch with its box. */
const sourceOf = (contours) => contours.map((c) => {
  const segs = segsOf(c);
  let sum = 0;
  segs.forEach((s) => { let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity; s.P.forEach((p) => { if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y; }); s.box = [x0, y0, x1, y1]; s.from = sum; sum += lengthOf(s.P); });
  return { c, segs, box: boxOf(c), length: sum };
});
/** Every place on the contours of `src` within `eps` of (x, y): [{ ci, u }], u the stretch's number plus how far along it. */
const locate = (src, x, y, eps) => {
  const out = []; const e2 = eps * eps;
  for (let ci = 0; ci < src.length; ci++) {
    const { segs, box } = src[ci]; const N = segs.length;
    if (x < box[0] - eps || x > box[2] + eps || y < box[1] - eps || y > box[3] + eps) continue;
    for (let i = 0; i < N; i++) {
      const b = segs[i].box; if (x < b[0] - eps || x > b[2] + eps || y < b[1] - eps || y > b[3] + eps) continue;
      const [t, d] = nearOn(segs[i].P, x, y); if (d > e2) continue;
      const u = (i + t) % N;
      if (!out.some((o) => { if (o.ci !== ci) return false; const g = Math.abs(o.u - u); return Math.min(g, N - g) < 1e-6; })) out.push({ ci, u });
    }
  }
  return out;
};
const fwd = (a, b, N) => (((b - a) % N) + N) % N;
/** How far along a contour of a source the place u is, in units. */
const wayTo = ({ segs }, u) => { const i = Math.min(segs.length - 1, Math.floor(u)); return segs[i].from + lengthOf(segs[i].P, 0, u - i); };

/**
 * Where a stretch that Skia gave lies on the contours it was made from: on `srcs[k]`, contour `ci`, from u0
 * to u1, going with the contour (dir 1) or against it (−1). null: on none of them. Its two ends and its
 * middle must lie on the contour, and the way between the ends must be as long as the stretch is: that
 * tells the two ways round apart, and a cut straight through a shape from its edge.
 */
const whereIs = (srcs, P, eps) => {
  const a = P[0]; const b = P[P.length - 1]; const m = pointAt(P, 0.5); const len = lengthOf(P); const slack = Math.max(4 * eps, len * 0.08);
  for (let k = 0; k < srcs.length; k++) {
    const A = locate(srcs[k], a.x, a.y, eps); if (!A.length) continue;
    const B = locate(srcs[k], b.x, b.y, eps); if (!B.length) continue;
    const M = locate(srcs[k], m.x, m.y, eps); if (!M.length) continue;
    let best = null;
    A.forEach((qa) => B.forEach((qb) => {
      if (qa.ci !== qb.ci || !M.some(q => q.ci === qa.ci)) return;
      const src = srcs[k][qa.ci]; const f = (((wayTo(src, qb.u) - wayTo(src, qa.u)) % src.length) + src.length) % src.length; const g = src.length - f;
      [[f, 1], [g, -1]].forEach(([way, dir]) => { const off = Math.abs(way - len); if (off <= slack && (!best || off < best.off)) best = { src: k, ci: qa.ci, u0: qa.u, u1: qb.u, dir, off }; });
    }));
    if (best) return best;
  }
  return null;
};

/**
 * One contour of Skia's as runs: each a way along one of the contours it was made from.
 * @returns {{ whole: true, src, ci } | { runs: [{ src, ci, dir, u0, u1, a, b, len }] }} `whole`: the contour is one of them, all of it
 */
const runsOf = (rc, srcs, eps) => {
  const parts = segsOf(rc).filter(s => s.P.some(p => far(p, s.P[0]) > 1e-3)); // (Skia now and then gives a point twice)
  const w = parts.map((s) => { const at = whereIs(srcs, s.P, eps) || whereIs(srcs, s.P, LOOSE); if (!at) throw new Error('lost'); return { ...at, a: s.P[0], b: s.P[s.P.length - 1], len: lengthOf(s.P) }; });
  if (!w.length) throw new Error('lost');
  const same = (p, q) => { if (p.src !== q.src || p.ci !== q.ci || p.dir !== q.dir) return false; const N = srcs[p.src][p.ci].segs.length; const g = Math.abs(p.u1 - q.u0); return Math.min(g, N - g) < 1e-3; };
  const n = w.length; let start = -1;
  for (let k = 0; k < n && start < 0; k++) if (!same(w[(k - 1 + n) % n], w[k])) start = k;
  if (start < 0) return { whole: true, src: w[0].src, ci: w[0].ci, dir: w[0].dir };
  const runs = [];
  for (let k = 0; k < n; k++) { const q = w[(start + k) % n]; const z = runs[runs.length - 1]; if (k && same(w[(start + k - 1) % n], q)) { z.u1 = q.u1; z.b = q.b; z.len += q.len; } else runs.push({ src: q.src, ci: q.ci, dir: q.dir, u0: q.u0, u1: q.u1, a: q.a, b: q.b, len: q.len }); }
  return { runs };
};

/** A place on a contour as the piece-maker wants it: the point it is (nearly) on, or how far along a stretch. */
const spot = (S, c, u) => {
  const N = S.length; const i = Math.floor(u) % N; const t = u - Math.floor(u); const s = S[i]; const X = pointAt(s.P, t);
  const d0 = far(X, s.P[0]); const d1 = far(X, s.P[s.P.length - 1]);
  const k = t < 1e-9 || (d0 <= SNAP && d0 <= d1) ? i : d1 <= SNAP ? (i + 1) % N : -1;
  return k < 0 ? { U: i + t, node: null } : { U: k, node: S[k].i[0] >= 0 ? c[S[k].i[0]] : null };
};
const handle = (p, cubic) => (cubic ? { x: r(p.x), y: r(p.y), on: false, cubic: true } : { x: r(p.x), y: r(p.y), on: false });
/** The points between the two ends of a run (not the ends), taken from the contour the run lies on, in the run's own direction. */
const inner = (srcs, run) => {
  const { c, segs: S } = srcs[run.src][run.ci]; const N = S.length; const E = 1e-9;
  const from = run.dir > 0 ? run.A : run.B; const to = run.dir > 0 ? run.B : run.A;
  const U0 = from.U; let U1 = to.U; if (U1 < U0 - E || (Math.abs(U1 - U0) <= E && run.len > 2 * SNAP + 1)) U1 += N;
  const out = []; let len = 0;
  for (let k = Math.floor(U0 + E); k < U1 - E; k++) {
    const s = S[k % N]; const a = Math.max(U0, k) - k; const b = Math.min(U1, k + 1) - k; const whole = a < E && b > 1 - E;
    const P = whole ? null : part(s.P, a, b); len += lengthOf(s.P, a, b);
    for (let j = 1; j < s.P.length - 1; j++) out.push(whole ? c[s.i[j]] : handle(P[j], s.P.length === 4));
    if (k + 1 < U1 - E) {
      const e = s.i[s.i.length - 1]; const z = s.P[s.P.length - 1];
      // a point that was only implied between two handles is written out where one of the two has changed
      if (e >= 0) out.push(c[e]); else if (!whole || U1 < k + 2 - E) out.push({ x: z.x, y: z.y, on: true });
    }
  }
  // a piece much longer than what it stands for went the wrong way round: better the plain cut than that
  if (Number.isFinite(run.len) && run.len > 0 && len > run.len * 1.1 + 4 * SNAP) throw new Error('astray');
  return run.dir > 0 ? out : out.reverse();
};
const spots = (srcs, run) => { const { c, segs } = srcs[run.src][run.ci]; run.A = spot(segs, c, run.u0); run.B = spot(segs, c, run.u1); return run; };
/** The point where one run ends and the next begins: an old point when the crossing is on one, else a new one in whole units. */
const joint = (p, q) => {
  const list = [[p.src, p.B.node], [q.src, q.A.node]].filter(x => x[1]).sort((x, y) => x[0] - y[0]);
  if (!list.length) return { x: r(q.a.x), y: r(q.a.y), on: true }; // (Skia's own place for the crossing: within a thousandth of both lines)
  const { smooth: _was, ...rest } = list[0][1]; return rest; // (what was a smooth point is a corner where the cut begins, unless the two still run on in line: `tidy` looks)
};

/** Points on top of one another go, and new points where the line runs straight through are marked smooth. */
const tidy = (pts, fresh) => {
  let c = pts; const same = (a, b) => a.x === b.x && a.y === b.y;
  for (let i = 0; i < c.length && c.length > 2;) {
    const n = c.length; const p = c[i]; if (!p.on) { i++; continue; }
    const q = c[(i + 1) % n];
    if (q.on) { if (q !== p && same(p, q)) { const drop = fresh.has(p) && !fresh.has(q) ? i : (i + 1) % n; c = c.filter((_, k) => k !== drop); } else i++; continue; }
    // a curve that has shrunk to nothing
    let j = 1; while (j < n && !c[(i + j) % n].on) j++;
    const e = c[(i + j) % n];
    if (e !== p && same(p, e) && Array.from({ length: j - 1 }, (_, k) => c[(i + 1 + k) % n]).every(h => far(h, p) <= 1.5)) { const drop = new Set(Array.from({ length: j }, (_, k) => (i + 1 + k) % n)); c = c.filter((_, k) => !drop.has(k)); continue; }
    i++;
  }
  if (c.length < 3 || c.filter(p => p.on).length < 2) return null;
  return c.map((p, i) => {
    if (!fresh.has(p)) return p;
    const a = c[(i - 1 + c.length) % c.length]; const b = c[(i + 1) % c.length]; if (a.on && b.on) return p;
    const x1 = p.x - a.x; const y1 = p.y - a.y; const x2 = b.x - p.x; const y2 = b.y - p.y; const L = Math.hypot(x1, y1) * Math.hypot(x2, y2);
    if (!L || x1 * x2 + y1 * y2 <= 0) return p;
    return Math.abs(x1 * y2 - y1 * x2) / L < 0.02 ? { ...p, smooth: true } : p;
  });
};
const areaOf = (c) => { const v = asNumbers(c); let a = 0; for (let i = 0; i < v.length; i += 2) { const j = i + 2 < v.length ? i + 2 : 0; a += v[i] * v[j + 1] - v[j] * v[i + 1]; } return a / 2; };
const isSliver = (c) => { const b = boxOf(c); return Math.abs(areaOf(c)) < 16 && (b[2] - b[0] <= 6 || b[3] - b[1] <= 6); };
/** A contour turned round, starting on the same point. */
const turned = (c) => { const k = c.findIndex(p => p.on); const from = k < 0 ? c : [...c.slice(k), ...c.slice(0, k)]; return [from[0], ...from.slice(1).reverse()]; };
/** Begin on an old point when there is one (the lowest of them), so that a contour cut twice begins where it did. */
const fromOld = (c, order) => { let at = -1; let low = Infinity; c.forEach((p, i) => { const k = order.get(p); if (p.on && k !== undefined && k < low) { low = k; at = i; } }); if (at < 0) at = c.findIndex(p => p.on); return at > 0 ? [...c.slice(at), ...c.slice(0, at)] : c; };

/** Runs as one contour: the joint before each, then what lies within it. */
const stitch = (srcs, runs) => {
  runs.forEach(q => spots(srcs, q));
  const pts = []; const fresh = new Set();
  runs.forEach((q, k) => { const j = joint(runs[(k - 1 + runs.length) % runs.length], q); fresh.add(j); pts.push(j, ...inner(srcs, q)); });
  return tidy(pts, fresh);
};
/** A whole contour against its own direction, as runs are: for the walk that trims. */
const backwards = (runs) => runs.slice().reverse().map(q => ({ ...q, dir: -q.dir, u0: q.u1, u1: q.u0, a: q.b, b: q.a }));

// --- the band ------------------------------------------------------------------------------------------

/** How far the cut may stray from the hand's own line when nobody says: a tenth of the tip, 1 to 8 units. */
export const eraserTolerance = (width) => clamp(width * 0.1, 1, 8);
const KAPPA = 0.5523; // a quarter of a circle as one curve: its handles are this share of the radius
const wayAt = (P, t) => {
  let x; let y; const u = 1 - t;
  if (P.length === 2) { x = P[1].x - P[0].x; y = P[1].y - P[0].y; } else { x = u * u * (P[1].x - P[0].x) + 2 * u * t * (P[2].x - P[1].x) + t * t * (P[3].x - P[2].x); y = u * u * (P[1].y - P[0].y) + 2 * u * t * (P[2].y - P[1].y) + t * t * (P[3].y - P[2].y); }
  let L = Math.hypot(x, y); if (L < 1e-9) { const p = pointAt(P, Math.max(0, t - 0.01)); const q = pointAt(P, Math.min(1, t + 0.01)); x = q.x - p.x; y = q.y - p.y; L = Math.hypot(x, y) || 1; }
  return { x: x / L, y: y / L };
};
/** Places `R` to the left (side 1) or right (−1) of a fitted line, close together, with an arc round each of its corners. */
const sideOf = (line, R, side) => {
  const out = []; let was = null;
  const add = (p, n) => { const q = { x: p.x + n.x * R, y: p.y + n.y * R }; if (!out.length || far(q, out[out.length - 1]) > 1e-6) out.push(q); };
  line.forEach((P) => {
    const n = P.length === 2 ? 1 : Math.max(8, Math.min(64, Math.ceil((far(P[0], P[1]) + far(P[1], P[2]) + far(P[2], P[3])) / 4)));
    for (let i = 0; i <= n; i++) {
      const p = pointAt(P, i / n); const d = wayAt(P, i / n); const nrm = { x: -d.y * side, y: d.x * side };
      if (!i && was) { // round the corner, the short way
        const a0 = Math.atan2(was.y, was.x); let turn = Math.atan2(nrm.y, nrm.x) - a0; while (turn > Math.PI) turn -= 2 * Math.PI; while (turn < -Math.PI) turn += 2 * Math.PI;
        const steps = Math.ceil(Math.abs(turn) / 0.2); for (let k = 1; k < steps; k++) { const a = a0 + (turn * k) / steps; add(p, { x: Math.cos(a), y: Math.sin(a) }); }
      }
      add(p, nrm); was = nrm;
    }
  });
  return out;
};
/**
 * What the tip covers on its way, as one clean contour of few points: the hand's line fitted with a few curves
 * (a sweep that was meant straight is straight), its two sides that far away fitted again, and a half circle of
 * three points at each end. Where the line bends back on itself the contour lies over itself (fill: non-zero).
 */
export const eraserBand = (points, width, tolerance = eraserTolerance(width)) => {
  const pts = points.filter((p, i) => !i || far(p, points[i - 1]) > 1e-6); if (!pts.length || !(width > 0)) return [];
  const R = width / 2; const k = R * KAPPA; const edge = clamp(width * 0.02, 0.5, 1.5);
  const span = pts.reduce((m, p) => Math.max(m, far(p, pts[0])), 0);
  const line = span < Math.max(1, width * 0.04) ? [] : fitLine(pts, tolerance);
  const out = []; const on = (p) => out.push({ x: r(p.x), y: r(p.y), on: true }); const off = (x, y) => out.push({ x: r(x), y: r(y), on: false, cubic: true });
  /** Half a circle round `c` from c + R·n by way of c + R·d to c − R·n; the last of its points is left to what follows. */
  const cap = (c, d, n) => { off(c.x + n.x * R + d.x * k, c.y + n.y * R + d.y * k); off(c.x + d.x * R + n.x * k, c.y + d.y * R + n.y * k); on({ x: c.x + d.x * R, y: c.y + d.y * R }); off(c.x + d.x * R - n.x * k, c.y + d.y * R - n.y * k); off(c.x - n.x * R + d.x * k, c.y - n.y * R + d.y * k); };
  if (!line.length) { // a dab
    const c = pts[0]; const d = { x: 1, y: 0 }; const n = { x: 0, y: 1 };
    on({ x: c.x, y: c.y + R }); cap(c, d, n); on({ x: c.x, y: c.y - R }); cap(c, { x: -1, y: 0 }, { x: 0, y: -1 });
  } else {
    const first = line[0]; const last = line[line.length - 1]; const d0 = wayAt(first, 0); const d1 = wayAt(last, 1);
    // a curve too short or too flat to be told from a line is one: in whole units its handles would sit on its ends
    const curved = (P) => P.length === 4 && far(P[0], P[3]) > 6 && Math.max(ptSeg2(P[1].x, P[1].y, P[0].x, P[0].y, P[3].x, P[3].y), ptSeg2(P[2].x, P[2].y, P[0].x, P[0].y, P[3].x, P[3].y)) > edge * edge;
    const side = (list) => fitLine(list, edge).forEach((P, i) => { if (!i) on(P[0]); if (curved(P)) { off(P[1].x, P[1].y); off(P[2].x, P[2].y); } on(P[P.length - 1]); });
    side(sideOf(line, R, 1));
    cap(last[last.length - 1], d1, { x: -d1.y, y: d1.x });
    side(sideOf(line, R, -1).reverse());
    cap(first[0], { x: -d0.x, y: -d0.y }, { x: d0.y, y: -d0.x });
  }
  // whole units put some of them on one another
  const c = out.filter((p, i) => { const q = out[(i - 1 + out.length) % out.length]; return !(p.on && q.on && p.x === q.x && p.y === q.y); });
  return c.length > 2 ? [markSmooth(c)] : [];
};

// --- which contours belong together --------------------------------------------------------------------

/**
 * Shapes with their holes: [{ root, holes: [] }] (numbers of contours) for every contour that is no hole.
 * A hole is a contour that runs the other way round than the smallest contour it lies in.
 */
const shapesOf = (contours, among) => {
  const n = contours.length; const area = new Array(n); const A = (i) => (area[i] === undefined ? (area[i] = signedArea(contours[i])) : area[i]);
  const parent = new Array(n); const level = new Array(n);
  const parentOf = (i) => {
    if (parent[i] !== undefined) return parent[i];
    // (a shape that holds all of it comes before one that only lies over the place where it begins: a stroke that crosses it there)
    let best = -1; let all = false; const c = contours[i]; const b = boxOf(c); const p = c.find(q => q.on) || c[0];
    for (let k = 0; k < n; k++) {
      if (k === i || contours[k].length < 3 || !inBox(b, boxOf(contours[k])) || Math.abs(A(k)) <= Math.abs(A(i)) || (A(k) > 0) === (A(i) > 0)) continue;
      const v = linesOf(contours[k]); const whole = c.every(q => !q.on || inPoly(q.x, q.y, v)); if (!whole && (all || !inPoly(p.x, p.y, v))) continue;
      if (best < 0 || (whole && !all) || Math.abs(A(k)) < Math.abs(A(best))) { best = k; all = whole; }
    }
    return (parent[i] = best);
  };
  const levelOf = (i) => { if (level[i] === undefined) { level[i] = 0; const p = parentOf(i); level[i] = p < 0 ? 0 : levelOf(p) + 1; } return level[i]; };
  const out = new Map();
  among.forEach((i) => { if (contours[i].length < 3) return; const root = levelOf(i) % 2 ? parentOf(i) : i; if (!out.has(root)) out.set(root, { root, holes: [] }); if (root !== i) out.get(root).holes.push(i); });
  // a shape asked for by one of its holes only has the others too
  out.forEach((s) => { for (let k = 0; k < n; k++) if (k !== s.root && !s.holes.includes(k) && contours[k].length > 2 && inBox(boxOf(contours[k]), boxOf(contours[s.root])) && levelOf(k) % 2 && parentOf(k) === s.root) s.holes.push(k); s.holes.sort((a, b) => a - b); });
  return [...out.values()].sort((a, b) => a.root - b.root);
};

/**
 * Contours that must be cut together for the cut to be right: a shape and the holes that lie in it are one group.
 * Shapes lying over one another stay each on its own, so that rubbing over crossing strokes does not join them; so
 * they do where one of them runs across the hole of another (joined, a hole the tip did not come near would be cut out
 * of both). A hole that lies in no shape as a whole goes with every one it meets.
 */
const groupsOf = (contours, among) => {
  const lead = new Map(among.map(i => [i, i])); const find = (i) => { while (lead.get(i) !== i) { lead.set(i, lead.get(lead.get(i))); i = lead.get(i); } return i; };
  const area = new Map(among.map(i => [i, signedArea(contours[i])])); const size = (i) => Math.abs(area.get(i)); const main = Math.sign(among.reduce((m, i) => (Math.abs(area.get(i)) > Math.abs(m) ? area.get(i) : m), 0));
  among.forEach((i) => {
    const others = among.filter(k => k !== i && (area.get(k) > 0) !== (area.get(i) > 0) && meet(boxOf(contours[i]), boxOf(contours[k])));
    const round = others.filter(k => size(k) > size(i) && inBox(boxOf(contours[i]), boxOf(contours[k])) && contours[i].every(p => !p.on || inPoly(p.x, p.y, linesOf(contours[k])))).sort((a, b) => size(a) - size(b))[0];
    if (round !== undefined) lead.set(find(i), find(round)); else if (Math.sign(area.get(i)) !== main) others.forEach(k => lead.set(find(i), find(k)));
  });
  const out = new Map(); among.forEach((i) => { const l = find(i); if (!out.has(l)) out.set(l, []); out.get(l).push(i); });
  return [...out.values()];
};

// --- the three ways -------------------------------------------------------------------------------------

/** Which way round an outer contour goes in a group: as its largest contour does. */
const outerSign = (list) => { let best = 0; list.forEach((c) => { const a = signedArea(c); if (Math.abs(a) > Math.abs(best)) best = a; }); return best > 0 ? 1 : -1; };
/** New contours that lie on no old one (a hole rubbed into a shape, an island inside a scribble) are turned the right way round: by how many of the others they lie in. */
const turnNew = (made, isNew, sign) => made.map((c, i) => {
  if (!isNew[i]) return c;
  const p = c.find(q => q.on) || c[0]; const mine = Math.abs(areaOf(c)); let depth = 0;
  made.forEach((o, k) => { if (k !== i && Math.abs(areaOf(o)) > mine && inPoly(p.x, p.y, linesOf(o))) depth++; });
  return Math.sign(areaOf(c)) === (depth % 2 ? -sign : sign) ? c : turned(c);
});

/** The contours of one group with the band cut out of them: old points and the band's own, as they were. */
const cutGroup = (group, band, order) => {
  const { contours: raw, moved } = cutLoose(group, band);
  const srcs = [sourceOf(group), sourceOf(band)]; const made = []; const isNew = [];
  raw.forEach((rc) => {
    const got = runsOf(rc, srcs, moved ? LOOSE : NEAR); // (points that had to be shifted for a whole result lie less near)
    if (got.whole) { if (got.src === 0) { made.push(group[got.ci]); isNew.push(false); } else { made.push(band[got.ci]); isNew.push(true); } return; }
    const old = got.runs.filter(q => q.src === 0); let c = stitch(srcs, got.runs); if (!c || isSliver(c)) return;
    // Skia goes round as it likes: the old parts keep their direction
    const back = old.reduce((s, q) => s + (q.dir < 0 ? q.len : -q.len), 0) > 0; if (back) c = turned(c);
    made.push(fromOld(c, order)); isNew.push(!old.length);
  });
  return isNew.some(Boolean) ? turnNew(made, isNew, outerSign(group)) : made;
};
/** The same without the care: Skia's result in whole units, when the careful way lost its footing. */
const cutPlain = (group, band) => combine(group, band, 'difference');
/** How often each way was taken (for the tests and for measuring). */
export const eraserCounts = { exact: 0, plain: 0 };

/** Whether Skia's contour `i` lies in an odd number of the others: a hole of the smallest of them. */
const holeIn = (raw, i) => { const p = raw[i][0]; let host = -1; let n = 0; let small = Infinity; raw.forEach((o, k) => { if (k === i || !inPoly(p.x, p.y, linesOf(o))) return; n++; const a = Math.abs(areaOf(o)); if (a < small) { small = a; host = k; } }); return n % 2 ? host : -1; };

/** Whether some of the line a → b lies in a box. */
const lineIn = (ax, ay, bx, by, x0, y0, x1, y1) => {
  if ((ax < x0 && bx < x0) || (ax > x1 && bx > x1) || (ay < y0 && by < y0) || (ay > y1 && by > y1)) return false;
  const dx = bx - ax; const dy = by - ay; let t0 = 0; let t1 = 1;
  for (const [p, q] of [[-dx, ax - x0], [dx, x1 - ax], [-dy, ay - y0], [dy, y1 - ay]]) {
    if (p === 0) { if (q < 0) return false; continue; }
    const t = q / p; if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; }
  }
  return true;
};
const grown = (b, by) => [Math.floor(b[0] - by), Math.floor(b[1] - by), Math.ceil(b[2] + by), Math.ceil(b[3] + by)];
const within = (a, b, by = 0) => a[0] >= b[0] + by && a[1] >= b[1] + by && a[2] <= b[2] - by && a[3] <= b[3] - by;
const boxAll = (list) => { const o = [Infinity, Infinity, -Infinity, -Infinity]; list.forEach((b) => { if (b[0] < o[0]) o[0] = b[0]; if (b[1] < o[1]) o[1] = b[1]; if (b[2] > o[2]) o[2] = b[2]; if (b[3] > o[3]) o[3] = b[3]; }); return o; };

/** A place well inside a contour (as numbers): beside the middle of one of its sides. Null for one too thin to have any. */
const placeIn = (v) => {
  let a2 = 0; for (let i = 0, j = v.length - 2; i < v.length; j = i, i += 2) a2 += v[j] * v[i + 1] - v[i] * v[j + 1];
  const s = a2 > 0 ? 1 : -1;
  for (let i = 0, j = v.length - 2; i < v.length; j = i, i += 2) {
    const dx = v[i] - v[j]; const dy = v[i + 1] - v[j + 1]; const L = Math.hypot(dx, dy); if (L < 3) continue;
    const x = (v[i] + v[j]) / 2 - (s * dy / L) * 1.2; const y = (v[i + 1] + v[j + 1]) / 2 + (s * dx / L) * 1.2;
    if (inPoly(x, y, v) && inPoly(x - (s * dy / L) * 1.2, y + (s * dx / L) * 1.2, v)) return [x, y];
  }
  return null;
};
/** What shows of a shape beside others, and which of these parts the tip touches: { raw (Skia's contours), touched (their numbers), eps }. */
const facesOf = (mine, others, T, reach, loose) => {
  const got = others.length ? cutLoose(mine, others) : { contours: mine, moved: 0 }; const raw = got.contours;
  // in pieces: each an outer contour of Skia's with its holes
  const host = raw.map((_, i) => holeIn(raw, i)); const pieces = raw.map((rc, i) => (host[i] < 0 ? [i] : null)); host.forEach((h, i) => { if (h >= 0) pieces[h]?.push(i); });
  const touched = new Set(); const shows = []; // (`shows`: a place in every part that is not touched)
  pieces.forEach((list) => {
    if (!list) return; const [outer, ...holes] = list.map(i => linesOf(raw[i]));
    if (reaches(outer, true, T, reach) || holes.some(h => reaches(h, true, T, reach)) || (inPoly(T.v[0], T.v[1], outer) && !holes.some(h => inPoly(T.v[0], T.v[1], h)))) list.forEach(i => touched.add(i));
    else { const p = placeIn(outer); if (p) shows.push(p); }
  });
  return { raw, touched, shows, host, eps: got.moved || loose ? LOOSE : NEAR };
};
/** Whether a contour (as numbers) has ink in a box: its outline passes through, or it lies all round. */
const inkIn = (v, W) => {
  for (let i = 0, j = v.length - 2; i < v.length; j = i, i += 2) if (lineIn(v[j], v[j + 1], v[i], v[i + 1], W[0], W[1], W[2], W[3])) return true;
  return inPoly(W[0], W[1], v);
};
/**
 * The same, asked of a window round the hand's line: the other shapes are cut down to it first, so that
 * Skia does not work out how all of them cross one another far from there (that is what takes long in a
 * letter of many strokes). A part that lies well within the window is as it is with the others whole.
 * The window is the same for every shape one rub touches, so each other shape is cut down once (`memo`).
 * @param shapes  the other shapes, each with its holes: [[contour, …]] (a hole by itself would be ink)
 * @returns {{ raw, touched, eps, used }|null} null: the tip touches nothing that shows
 */
const facesNear = (mine, shapes, T, reach, memo) => {
  let W = grown(T.box, reach + 28); let last = null;
  for (let round = 0; ; round++) {
    // wider, and at last round the parts found: what is left of them when more is cut away lies in there
    if (round) W = round === 1 ? grown(W, Math.min(W[2] - W[0], W[3] - W[1]) / 2 + reach) : grown(boxAll([W, ...last]), 4);
    const key = W.join(); let clips = memo.get(key); if (!clips) { clips = new Map(); memo.set(key, clips); }
    let loose = false; const pieces = []; const used = [];
    /** A shape's ink in the window: the shape itself when all of it is in there. */
    const inWindow = (shape) => {
      const root = shape[0]; const b = boxOf(root); if (!meet(b, W)) return [];
      if (within(b, W)) return shape;
      let got = clips.get(root);
      if (!got) {
        // (each in a window a little wider than the last: sides that lie on one another are what Skia is weakest at)
        const w = grown(W, 1 + (clips.size % 64) * 0.37);
        got = inkIn(linesOf(root), W) ? cutLoose(shape, [[{ x: w[0], y: w[1], on: true }, { x: w[0], y: w[3], on: true }, { x: w[2], y: w[3], on: true }, { x: w[2], y: w[1], on: true }]], 'intersect') : { contours: [], moved: 0 };
        clips.set(root, got);
      }
      if (got.moved) loose = true; return got.contours;
    };
    // of the others only what comes near my own ink in the window: the rest cannot cut me there
    const my = inWindow(mine).map(c => grown(boxOf(c), 1));
    shapes.forEach((shape) => { const near = inWindow(shape).filter((c) => { const b = boxOf(c); return my.some(q => meet(b, q)); }); if (near.length) { pieces.push(...near); used.push(...shape); } });
    const f = facesOf(mine, pieces, T, reach, loose);
    if (!f.touched.size) return null;
    last = [...f.touched].map(i => boxOf(f.raw[i]));
    if (round > 1 || last.every(q => within(q, W, 1.5))) return { ...f, used };
  }
};

/**
 * A shape with what the tip touches of it trimmed away, up to where other shapes cross it.
 * @returns {{ now: object[][], hidden: object[][] } | null} `now`: its contours (untouched ones as they were);
 *   `hidden`: what else is left of it but shows nowhere: it lay under other shapes beside a part that went.
 *   Null when the tip touches nothing of it that shows.
 */
const trimShape = (mine, shapes, T, reach, order, memo = new Map()) => {
  try { const near = facesNear(mine, shapes, T, reach, memo); return near ? trimmed(mine, near, order) : null; } catch { /* the window did not serve: with all of them whole, then */ }
  const used = shapes.flat(); const found = { ...facesOf(mine, used, T, reach, false), used };
  return found.touched.size ? trimmed(mine, found, order) : null;
};
const trimmed = (mine, { raw, touched, shows, host, eps, used: others }, order) => {
  const srcs = [sourceOf(mine), sourceOf(others)];
  // contours of mine that go or change; the runs along them that go; and parts that lie on other shapes only: a
  // part in the middle of me, which leaves a hole. (A hole in a part that goes which lies on other shapes only is
  // where they cover me in the middle of it: that goes with the part, unseen as it was.)
  const gone = new Set(); const cuts = []; const loose = [];
  touched.forEach((i) => {
    const got = runsOf(raw[i], srcs, eps);
    if (got.whole) { if (got.src === 0) gone.add(got.ci); else if (host[i] < 0) loose.push({ whole: got.ci }); return; }
    // (told with my own direction: the runs along me go forwards)
    const runs = got.runs.filter(q => q.src === 0).reduce((s, q) => s + q.dir * q.len, 0) < 0 ? backwards(got.runs) : got.runs;
    if (!runs.some(q => q.src === 0)) { if (host[i] < 0) loose.push(runs); return; }
    runs.forEach((q, k) => { if (q.src === 0) { gone.add(q.ci); cuts.push({ run: q, runs, k }); } });
  });
  const made = []; const isNew = []; const hidden = [];
  // along me from the end of one cut to the start of the next, then back along the other shapes' edges to the end of the cut before that one
  const seen = new Set();
  cuts.forEach((first) => {
    if (seen.has(first)) return; const walk = []; let cur = first;
    do {
      seen.add(cur); const N = srcs[0][cur.run.ci].segs.length; let next = null; let least = Infinity;
      cuts.forEach((o) => { if (o.run.ci !== cur.run.ci) return; const d = o === cur ? N : fwd(cur.run.u1, o.run.u0, N); const way = d < 1e-6 && o !== cur ? 0 : d; if (way < least) { least = way; next = o; } });
      walk.push({ src: 0, ci: cur.run.ci, dir: 1, u0: cur.run.u1, u1: next.run.u0, a: cur.run.b, b: next.run.a, len: least > 1e-6 ? Infinity : 0 });
      const n = next.runs.length; let back = null;
      for (let step = 1; step < n; step++) { const q = next.runs[(next.k - step + n) % n]; if (q.src === 0) { back = cuts.find(o => o.run === q); break; } walk.push({ ...q, dir: -q.dir, u0: q.u1, u1: q.u0, a: q.b, b: q.a }); }
      cur = back || next;
    } while (cur !== first && !seen.has(cur));
    const c = stitch(srcs, walk.filter(q => q.len > 0 || far(q.a, q.b) > SNAP)); if (!c || isSliver(c)) return;
    const v = linesOf(c); if (shows.some(([x, y]) => inPoly(x, y, v))) { made.push(fromOld(c, order)); isNew.push(false); } else hidden.push(fromOld(c, order));
  });
  loose.forEach((runs) => { const c = runs.whole !== undefined ? others[runs.whole].slice() : stitch(srcs, backwards(runs)); if (c && !isSliver(c)) { made.push(c); isNew.push(true); } });
  const kept = mine.filter((_, i) => !gone.has(i));
  return { now: turnNew([...kept, ...made], [...kept.map(() => false), ...isNew], outerSign(mine)), hidden };
};

// --- lines that are not closed -------------------------------------------------------------------------

/** An open line's places as one number each: the stretch's number plus how far along it. */
const openAt = (S, U) => { const i = Math.min(S.length - 1, Math.floor(U)); return pointAt(S[i].P, U - i); };
/** Where along an open line the tip's edge is crossed: [[from, to], …], the parts under the tip. */
const underTip = (S, T, reach, covered = null) => {
  const R2 = reach * reach; const inside = (U) => { const p = openAt(S, U); return covered ? covered(p.x, p.y) : toTrail2(T, p.x, p.y) <= R2; };
  const edge = (lo, hi, inLo) => { for (let k = 0; k < 24; k++) { const m = (lo + hi) / 2; if (inside(m) === inLo) lo = m; else hi = m; } return (lo + hi) / 2; };
  const out = []; let open = null; let was = inside(0); if (was) open = 0;
  S.forEach((s, i) => {
    const len = s.P.slice(1).reduce((sum, p, k) => sum + far(p, s.P[k]), 0); const n = Math.max(2, Math.min(96, Math.ceil(len / Math.max(1, reach / 4))));
    for (let k = 1; k <= n; k++) { const U = i + k / n; const now = inside(U); if (now !== was) { const x = edge(i + (k - 1) / n, U, was); if (now) open = x; else { out.push([open, x]); open = null; } was = now; } }
  });
  if (open !== null) out.push([open, S.length]);
  return out;
};
/** The part of an open line from U0 to U1 as a line of its own; null when it is too short to be one. */
const openPiece = (c, S, U0, U1) => {
  const E = 1e-9; const N = S.length; if (U1 - U0 < E) return null;
  const end = (U) => { const i = Math.min(N - 1, Math.floor(U)); const t = U - i; const s = S[i]; if (t < E) return c[s.i[0]]; if (t > 1 - E) return c[s.i[s.i.length - 1]]; const p = pointAt(s.P, t); return { x: r(p.x), y: r(p.y), on: true }; };
  const out = [end(U0)];
  for (let k = Math.floor(U0 + E); k < U1 - E && k < N; k++) {
    const s = S[k]; const a = Math.max(U0, k) - k; const b = Math.min(U1, k + 1) - k; const whole = a < E && b > 1 - E; const P = whole ? null : part(s.P, a, b);
    for (let j = 1; j < s.P.length - 1; j++) out.push(whole ? c[s.i[j]] : handle(P[j], s.P.length === 4));
    if (k + 1 < U1 - E) { const e = s.i[s.i.length - 1]; const z = s.P[s.P.length - 1]; out.push(e >= 0 ? c[e] : { x: z.x, y: z.y, on: true }); }
  }
  out.push(end(U1));
  let len = 0; for (let i = 1; i < out.length; i++) len += far(out[i], out[i - 1]);
  return len < 1 ? null : out;
};
/** An open line as numbers, with the place along the line of each: { v, at }. */
const openLines = (S) => { const v = []; const at = []; S.forEach((s, i) => { const n = s.P.length === 2 ? 1 : 16; for (let k = i ? 1 : 0; k <= n; k++) { const p = pointAt(s.P, k / n); v.push(p.x, p.y); at.push(i + k / n); } }); return { v, at }; };
/** Where an open line is crossed by other contours and by itself, as places along it, in order. */
const crossingsOf = (line, others) => {
  const { v, at } = line; const out = [];
  const hit = (i, cx, cy, dx, dy) => {
    const ax = v[i]; const ay = v[i + 1]; const bx = v[i + 2]; const by = v[i + 3]; if (!crosses(ax, ay, bx, by, cx, cy, dx, dy)) return;
    const den = (bx - ax) * (dy - cy) - (by - ay) * (dx - cx); if (!den) return; const t = ((cx - ax) * (dy - cy) - (cy - ay) * (dx - cx)) / den; out.push(at[i / 2] + (at[i / 2 + 1] - at[i / 2]) * clamp(t));
  };
  for (let i = 0; i + 3 < v.length; i += 2) {
    others.forEach(({ v: o, closed }) => { for (let k = 0; k < (closed ? o.length : o.length - 2); k += 2) { const j = k + 2 < o.length ? k + 2 : 0; hit(i, o[k], o[k + 1], o[j], o[j + 1]); } });
    for (let k = 0; k + 3 < v.length; k += 2) if (Math.abs(k - i) > 2) hit(i, v[k], v[k + 1], v[k + 2], v[k + 3]);
  }
  return out.sort((a, b) => a - b);
};

/** An open line rubbed: the pieces that are left (the line itself when the tip does not touch it). */
const eraseOpen = (c, mode, T, reach, others, covered = null) => {
  const S = segsOf(c, false); if (!S.length) return [c];
  const lines = openLines(S); if (!covered && !reaches(lines.v, false, T, reach)) return [c];
  let gaps = covered || mode !== 'stroke' ? underTip(S, T, reach, covered) : []; if (mode === 'stroke') return covered && !gaps.length ? [c] : [];
  if (!gaps.length) return [c];
  if (mode === 'to-crossing') {
    const xs = crossingsOf(lines, others());
    gaps = gaps.map(([a, b]) => { let lo = 0; let hi = S.length; xs.forEach((x) => { if (x <= a && x > lo) lo = x; if (x >= b && x < hi) hi = x; }); return [lo, hi]; }).sort((p, q) => p[0] - q[0]);
  }
  const out = []; let from = 0;
  gaps.forEach(([a, b]) => { if (a > from) { const p = openPiece(c, S, from, a); if (p) out.push(p); } from = Math.max(from, b); });
  if (from < S.length) { const p = openPiece(c, S, from, S.length); if (p) out.push(p); }
  return out;
};

// --- the Eraser ------------------------------------------------------------------------------------------

/** The corners a cut has made in a contour, rounded by `soft` units; those the shape had already (`old`: their places) stay. */
const softened = (c, old, soft) => {
  const n = c.length; const ends = c.flatMap((q, i) => {
    if (!q.on || old.has(`${q.x},${q.y}`)) return []; const a = c[(i - 1 + n) % n]; const b = c[(i + 1) % n]; const A = far(a, q); const B = far(q, b); if (A < 2 || B < 2) return [];
    const sin = ((q.x - a.x) * (b.y - q.y) - (q.y - a.y) * (b.x - q.x)) / (A * B); const cos = ((q.x - a.x) * (b.x - q.x) + (q.y - a.y) * (b.y - q.y)) / (A * B); return Math.abs(sin) < 0.35 && cos > 0 ? [] : [{ i, end: 'round', corner: true, unit: soft, size: 100 }];
  });
  return ends.length ? markSmooth(putEnds(c, ends)) : c;
};
/** The numbers of the contours of the shape a line comes upon first, with its holes: the one a rub is kept to. */
export const firstShape = (contours, points, width) => {
  const all = shapesOf(contours, contours.map((_, i) => i).filter(i => contours[i].length > 2)); const T = points.map(p => trailOf([p])); if (!all.length) return [];
  for (const reach of [0.5, width / 2]) for (const t of T) {
    // the smallest of those that lie there: the stroke on top of a wide shape rather than the shape
    const hit = all.filter(({ root, holes }) => tipMeets(contours[root], t, reach) && !holes.some(h => inPoly(t.v[0], t.v[1], linesOf(contours[h])) && !reaches(linesOf(contours[h]), true, t, reach))).sort((a, b) => Math.abs(areaOf(contours[a.root])) - Math.abs(areaOf(contours[b.root])))[0];
    if (hit) return [hit.root, ...hit.holes];
  }
  return [];
};

/** The numbers of the contours an eraser of this width could change along this line: the others need not be sent or looked at. */
export const eraserScope = (contours, points, width, { mode = 'area', open = [], tolerance = eraserTolerance(width), band = null } = {}) => {
  if (band) {
    const near = contours.flatMap((c, i) => (c.length > 1 && band.some(b => meet(boxOf(c), boxOf(b))) ? [i] : [])); if (mode === 'area') return near; const lines = new Set(open); const all = new Set(near);
    shapesOf(contours.map((c, i) => (lines.has(i) ? [] : c)), near.filter(i => !lines.has(i) && contours[i].length > 2)).forEach(({ root, holes }) => { all.add(root); holes.forEach(h => all.add(h)); }); return [...all].sort((a, b) => a - b);
  }
  if (!points.length || !(width > 0)) return [];
  if (Array.isArray(points[0])) return [...new Set(points.flatMap(l => eraserScope(contours, l, width, { mode, open, tolerance })))].sort((a, b) => a - b); // (what one line leaves of a contour lies where the contour lay)
  const T = trailOf(points); const pad = width / 2 + (mode === 'area' ? tolerance + 2 : 0);
  const near = []; contours.forEach((c, i) => { if (c.length > 1 && meet(boxOf(c), T.box, pad)) near.push(i); });
  if (mode === 'area' || !near.length) return near;
  // a hole goes with its shape and a shape with its holes, wherever on it the tip is; and what crosses a
  // shape says where its parts end (what a contour lies in is among these too: it meets the shape's box)
  const all = new Set(near); const lines = new Set(open);
  shapesOf(contours.map((c, i) => (lines.has(i) ? [] : c)), near.filter(i => !lines.has(i) && contours[i].length > 2)).forEach(({ root, holes }) => {
    all.add(root); holes.forEach(h => all.add(h)); const box = boxOf(contours[root]);
    contours.forEach((c, k) => { if (!all.has(k) && c.length > 1 && meet(boxOf(c), box)) all.add(k); });
  });
  // a line is trimmed to where anything crosses it
  if (mode === 'to-crossing') near.forEach((i) => { if (lines.has(i)) contours.forEach((c, k) => { if (!all.has(k) && c.length > 1 && meet(boxOf(c), boxOf(contours[i]))) all.add(k); }); });
  return [...all].sort((a, b) => a - b);
};

/**
 * What the Eraser does, as a list of what to keep and what to put in: nothing here is one of the old
 * contours, so it can be worked out elsewhere (shapeWorker.js) and applied to the outline as it is then.
 * @param contours  the outline
 * @param points    the hand's line: [{ x, y }]; one place is a dab. Or several lines, [[{ x, y }]], rubbed one after
 *                  the other (the sides of a mirror)
 * @param width     how wide the tip is, in units
 * @param opts      mode: 'area' | 'stroke' | 'to-crossing'; open: numbers of the contours that are lines, not shapes;
 *                  tolerance: how far the cut may stray from the hand's line (`eraserTolerance`)
 * @returns {{ changed: boolean, order: number[], at: number[], made: object[][], open: number[] }}
 *   `order`: the outline now, each entry the number of an old contour (kept as it is) or −1 − k for `made[k]`;
 *   `at`: for each entry, the number of the old contour in whose place it stands;
 *   `open`: which entries of `order` are lines that are not closed
 */
export const erasePatch = (contours, points, width, opts = {}) => {
  if (opts.band || !Array.isArray(points?.[0])) return patchOne(contours, points, width, opts);
  // one line after the other, each on what the last left; then said as one patch of the outline as it was
  let now = contours; let open = opts.open || []; let at = contours.map((_, i) => i); let changed = false;
  points.forEach((line) => {
    const p = patchOne(now, line, width, { ...opts, open }); if (!p.changed) return;
    now = applyErasePatch(now, p); open = p.open; at = p.at.map(i => at[i]); changed = true;
  });
  const old = new Map(contours.map((c, i) => [c, i])); const made = [];
  return { changed, order: now.map((c) => { const i = old.get(c); if (i !== undefined) return i; made.push(c); return -made.length; }), at, made, open: [...open] };
};
const patchOne = (contours, points, width, { mode = 'area', open = [], tolerance = eraserTolerance(width), band: ready = null, soft = 0 } = {}) => {
  const same = { changed: false, order: contours.map((_, i) => i), at: contours.map((_, i) => i), made: [], open: [...open] };
  // `ready`: what is covered is given as contours (rubTips.js): it has no hand's line and no width, only an edge and an inside
  const bandLine = ready ? ready.flatMap(c => c) : null; const trail = ready ? bandLine : (points || []).filter(p => p && Number.isFinite(p.x) && Number.isFinite(p.y));
  if (!contours.length || !trail.length || (!ready && !(width > 0))) return same;
  const T = trailOf(trail); const reach = ready ? 0.01 : width / 2; const isOpen = new Set(open); const covered = ready ? insideOf(ready) : null;
  const scope = eraserScope(contours, trail, width, { mode, open, tolerance, band: ready }); if (!scope.length) return same;
  const near = ready ? scope.filter(i => meet(boxOf(contours[i]), T.box, 1)) : scope.filter(i => meet(boxOf(contours[i]), T.box, reach + (mode === 'area' ? tolerance + 2 : 0)));
  const put = new Map(); // the number of an old contour → what stands in its place: [] of contours (new ones, or old ones by themselves)
  const order = new Map(); contours.forEach((c, ci) => c.forEach((p, pi) => order.set(p, ci * 1e6 + pi)));

  // lines first: they are cut where the tip's edge crosses them
  const outlines = () => scope.map(i => (isOpen.has(i) ? { v: openLines(segsOf(contours[i], false)).v, closed: false } : { v: linesOf(contours[i]), closed: true }));
  near.forEach((i) => {
    if (!isOpen.has(i)) return; const c = contours[i];
    const left = eraseOpen(c, mode, T, ready ? Math.max(4, width / 2 || 4) : reach, () => { const all = outlines(); return all.filter((_, k) => scope[k] !== i); }, covered);
    if (left.length !== 1 || left[0] !== c) put.set(i, left.map(x => ({ c: x, open: true })));
  });
  const closed = near.filter(i => !isOpen.has(i) && contours[i].length > 2);

  if (mode === 'stroke') {
    shapesOf(contours.map((c, i) => (isOpen.has(i) ? [] : c)), closed).forEach(({ root, holes }) => {
      const v = linesOf(contours[root]); const hv = holes.map(h => linesOf(contours[h]));
      const hit = ready ? covered(v[0], v[1]) || [v, ...hv].some(q => ready.some(b => reaches(q, true, trailOf([...b, b[0]]), 0.01))) || (inPoly(T.v[0], T.v[1], v) && !hv.some(h => inPoly(T.v[0], T.v[1], h))) : reaches(v, true, T, reach) || hv.some(h => reaches(h, true, T, reach)) || (inPoly(T.v[0], T.v[1], v) && !hv.some(h => inPoly(T.v[0], T.v[1], h)));
      if (hit) [root, ...holes].forEach(i => put.set(i, []));
    });
  } else if (mode === 'to-crossing') {
    // every shape in reach with its holes; those the tip is on are trimmed, each beside the others that come near it
    const every = shapesOf(contours.map((c, i) => (isOpen.has(i) ? [] : c)), scope.filter(i => !isOpen.has(i) && contours[i].length > 2));
    const hit = new Set(closed); const memo = new Map(); const unseen = [];
    every.forEach(({ root, holes }) => {
      const mine = [root, ...holes]; if (!mine.some(i => hit.has(i) && tipMeets(contours[i], T, reach))) return;
      const box = boxOf(contours[root]); const others = every.filter(o => o.root !== root && meet(boxOf(contours[o.root]), box)).map(o => [o.root, ...o.holes].map(i => contours[i]));
      let got;
      // (where it crosses itself first: of a loop only the loop, of the bar of a t only the arm; and of that part as much as the others leave)
      const own = ownParts(mine.map(i => contours[i]), (runs, v, holes) => (inPoly(T.v[0], T.v[1], v) && !holes.some(h => inPoly(T.v[0], T.v[1], h))) || runs.some(q => reaches(q, false, T, reach)));
      if (own && !own.gone.length) return;
      try { got = trimShape(own ? own.gone : mine.map(i => contours[i]), others, T, reach, order, own ? new Map() : memo); if (own && got) got = { ...got, now: got.now.length ? combine(own.left, got.now, 'union') : own.left }; eraserCounts.exact++; } catch { got = null; eraserCounts.plain++; }
      if (!got) return; const { now } = got; if (got.hidden.length) unseen.push({ root, hidden: got.hidden });
      const old = new Set(mine.map(i => contours[i])); const stays = new Set(now.filter(c => old.has(c)));
      mine.forEach((i) => { if (!stays.has(contours[i])) put.set(i, []); });
      const fresh = now.filter(c => !old.has(c)); if (fresh.length) put.set(root, [...(stays.has(contours[root]) ? [{ c: contours[root], same: root }] : []), ...fresh.map(c => ({ c }))]);
    });
    // What is left of a shape beside a part that went, and shows nowhere, goes with that part: a sliver under a
    // neighbour is no use to anyone. But only where the neighbour is still there: it may have lost its own part
    // there in this same rub, each taking the other to cover the place.
    const inkOf = (o) => [o.root, ...o.holes].flatMap((i) => { const now = put.get(i); return now ? now.map(x => x.c) : [contours[i]]; });
    unseen.forEach(({ root, hidden }) => hidden.forEach((h) => {
      const b = boxOf(h); const over = every.filter(o => o.root !== root).flatMap(inkOf).filter(c => meet(boxOf(c), b)); let left = [h];
      try { if (over.length) left = cutLoose([h], over).contours; } catch { left = [h]; }
      if (left.reduce((sum, c) => sum + Math.abs(areaOf(c)), 0) <= Math.max(4, Math.abs(areaOf(h)) * 0.02)) return;
      put.set(root, [...(put.get(root) || [{ c: contours[root], same: root }]), { c: h }]);
    }));
  } else if (closed.length) {
    const band = ready || eraserBand(trail, width, tolerance);
    if (band.length) {
      const B = trailOf(band.flatMap(c => c)); const slack = reach + tolerance + 2;
      const cutT = { v: T.v, box: T.box }; // (the band lies within `tolerance` of the hand's line)
      const hit = closed.filter(i => meet(boxOf(contours[i]), B.box) && (ready || tipMeets(contours[i], cutT, slack)));
      groupsOf(contours, hit).forEach((list) => {
        const group = list.map(i => contours[i]); let made;
        try { made = cutGroup(group, band, order); eraserCounts.exact++; } catch { made = cutPlain(group, band); eraserCounts.plain++; }
        const old = new Map(list.map(i => [contours[i], i])); const stays = new Set(made.filter(c => old.has(c)));
        if (stays.size === list.length && made.length === list.length) return; // the band came near and cut nothing
        list.forEach((i) => { if (!stays.has(contours[i])) put.set(i, []); });
        const places = soft > 0 ? new Set(group.flatMap(c => c.filter(p => p.on).map(p => `${p.x},${p.y}`))) : null;
        const fresh = made.filter(c => !old.has(c)).map(c => ({ c: places ? softened(c, places, soft) : c }));
        if (fresh.length) { const at = list[0]; put.set(at, [...(stays.has(contours[at]) ? [{ c: contours[at], same: at }] : []), ...fresh]); }
      });
    }
  }
  if (!put.size) return same;
  const out = { changed: true, order: [], at: [], made: [], open: [] };
  contours.forEach((c, i) => {
    const now = put.get(i);
    if (!now) { if (isOpen.has(i)) out.open.push(out.order.length); out.order.push(i); out.at.push(i); return; }
    now.forEach((x) => { if (x.open) out.open.push(out.order.length); out.at.push(i); if (x.same !== undefined) out.order.push(x.same); else { out.order.push(-1 - out.made.length); out.made.push(x.c); } });
  });
  return out;
};

/** The outline with a patch of `erasePatch` applied: old contours are the same objects as before. */
export const applyErasePatch = (contours, patch) => (patch.changed ? patch.order.map(k => (k >= 0 ? contours[k] : patch.made[-1 - k])) : contours);

/**
 * What to send so that an outline is rubbed elsewhere (shapeWorker.js): only the contours the tip could
 * change, `scope` saying which of the outline they are. The patch that comes back is put in with `placeErasePatch`.
 */
export const eraseAsk = (contours, points, width, { mode = 'area', open = [], tolerance = eraserTolerance(width), band = null, soft = 0 } = {}) => {
  const plain = (l) => (l || []).filter(p => p && Number.isFinite(p.x) && Number.isFinite(p.y)).map(p => ({ x: p.x, y: p.y })); // (the hand's line may say more of each place: not needed here)
  const trail = Array.isArray(points?.[0]) ? points.map(plain) : plain(points);
  const scope = eraserScope(contours, trail, width, { mode, open, tolerance, band }); const at = new Map(scope.map((i, j) => [i, j]));
  return { scope, args: { contours: scope.map(i => contours[i]), points: trail, width, mode, open: open.filter(i => at.has(i)).map(i => at.get(i)), tolerance, ...(band && { band }), ...(soft > 0 && { soft }) } };
};
/**
 * A patch made for some contours of an outline (`scope`: their numbers in it) put into the whole of it:
 * every contour the patch does not speak of stays the same object in its place.
 * @returns {{ contours, open: number[], changed: boolean }}
 */
export const placeErasePatch = (contours, open, patch, scope) => {
  if (!patch.changed) return { contours, open, changed: false };
  const slot = new Map(scope.map((i, j) => [i, j])); const isOpen = new Set(open); const inPatch = new Set(patch.open);
  const parts = scope.map(() => []); patch.order.forEach((k, n) => parts[patch.at[n]].push({ c: k >= 0 ? contours[scope[k]] : patch.made[-1 - k], open: inPatch.has(n) }));
  const out = []; const lines = [];
  contours.forEach((c, i) => {
    const j = slot.get(i);
    if (j === undefined) { if (isOpen.has(i)) lines.push(out.length); out.push(c); return; }
    parts[j].forEach((x) => { if (x.open) lines.push(out.length); out.push(x.c); });
  });
  return { contours: out, open: lines, changed: true };
};

/**
 * Rub along a line. Needs the shape tools loaded for 'area' and 'to-crossing' over closed shapes
 * (`loadPathOps`); 'stroke', and lines that are not closed, need nothing.
 * @returns {{ contours, open: number[], changed: boolean }} `contours` is the very same list when nothing was touched
 */
export const erase = (contours, points, width, opts = {}) => {
  const patch = erasePatch(contours, points, width, opts);
  return { contours: applyErasePatch(contours, patch), open: patch.open, changed: patch.changed };
};
/** Whether `erase` in this mode can be asked now, or the shape tools must be loaded first. */
export const eraserReady = (mode = 'area') => mode === 'stroke' || pathOpsReady();
