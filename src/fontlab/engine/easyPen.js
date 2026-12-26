// The Easy pen: the user taps places ON the curve and the curve through them makes itself.
//
// A knot is { x, y, corner?, tension? }. The curve through the knots is John Hobby's spline ("Smooth, easy to
// compute interpolating splines", 1986: the curves of METAFONT), written here from the paper: at every smooth knot
// the curve keeps its direction and its "mock curvature", so it looks drawn in one sweep. A corner breaks the
// spline in two; two corners next to each other are joined by a straight line. `tension` (1 by default, 0.75 to
// 10) pulls the curve tighter towards the straight line at that knot.
//
// The knots are kept beside the contour they draw (the editor's ordinary points), so a shape stays an Easy-pen
// shape until one of its handles is edited: `isEasy` tells.

import { at, cutAtExtremes, dist, fromPieces, nearestOnPieces, nearestT } from './curveMath';

const R = (v) => Math.round(v) + 0; // (never -0)
const A = 0.5 * (Math.sqrt(5) - 1); const B = 0.5 * (3 - Math.sqrt(5));
/** Hobby's velocity: how long a handle is, as a share of the chord, for a curve that leaves at θ and arrives at φ. */
const velocity = (st, ct, sf, cf) => {
  const v = (2 + Math.SQRT2 * (st - sf / 16) * (sf - st / 16) * (ct - cf)) / (3 * (1 + A * ct + B * cf));
  return v > 4 / 3 ? 4 / 3 : v > 0.02 ? v : 0.02; // (METAFONT bounds it the same way)
};
const tensionOf = (k) => { const t = Number(k.tension); return t > 0 ? Math.min(10, Math.max(0.75, t)) : 1; };

/** a·x[i-1] + b·x[i] + c·x[i+1] = r, in a row (Thomas). Arrays are used up. */
const solveRow = (a, b, c, r, n) => {
  for (let i = 1; i < n; i++) { const m = a[i] / b[i - 1]; b[i] -= m * c[i - 1]; r[i] -= m * r[i - 1]; }
  const x = new Float64Array(n); x[n - 1] = r[n - 1] / b[n - 1];
  for (let i = n - 2; i >= 0; i--) x[i] = (r[i] - c[i] * x[i + 1]) / b[i];
  return x;
};
/** The same in a ring: a[0] belongs to x[n-1] and c[n-1] to x[0] (Sherman–Morrison). */
const solveRing = (a, b, c, r, n) => {
  if (n === 1) return Float64Array.of(r[0] / (a[0] + b[0] + c[0]));
  if (n === 2) { // both neighbours of a knot are the other knot
    const p = a[0] + c[0]; const q = a[1] + c[1]; const det = b[0] * b[1] - p * q;
    return Float64Array.of((r[0] * b[1] - p * r[1]) / det, (b[0] * r[1] - q * r[0]) / det);
  }
  const g = -b[0]; const bb = Float64Array.from(b); bb[0] -= g; bb[n - 1] -= (a[0] * c[n - 1]) / g;
  const u = new Float64Array(n); u[0] = g; u[n - 1] = c[n - 1];
  const y = solveRow(Float64Array.from(a), Float64Array.from(bb), Float64Array.from(c), Float64Array.from(r), n);
  const z = solveRow(Float64Array.from(a), bb, Float64Array.from(c), u, n);
  const k = (y[0] + (a[0] * y[n - 1]) / g) / (1 + z[0] + (a[0] * z[n - 1]) / g);
  for (let i = 0; i < n; i++) y[i] -= k * z[i];
  return y;
};

/**
 * Hobby's spline through a run of knots: the two handles of every stretch, [[h1, h2], …].
 * `ring`: the run is closed (its last knot is joined to its first); else it is open and its ends are free ("curl 1":
 * the curve leaves an end as a circle's arc would).
 */
const hobby = (z, ring) => {
  const n = z.length; const m = ring ? n : n - 1; // stretches
  const dx = new Float64Array(m); const dy = new Float64Array(m); const l = new Float64Array(m);
  for (let k = 0; k < m; k++) { const q = z[(k + 1) % n]; dx[k] = q.x - z[k].x; dy[k] = q.y - z[k].y; l[k] = Math.max(1e-3, Math.sqrt(dx[k] * dx[k] + dy[k] * dy[k])); }
  // ψ: how far the chords turn at a knot
  const psi = new Float64Array(n + 1);
  for (let k = ring ? 0 : 1; k < (ring ? n : n - 1); k++) { const j = (k - 1 + m) % m; psi[k] = Math.atan2(dx[j] * dy[k] - dy[j] * dx[k], dx[j] * dx[k] + dy[j] * dy[k]); }
  if (ring) psi[n] = psi[0];
  const al = z.map(k => 1 / tensionOf(k)); // 1 / tension, leaving and arriving alike
  const a = new Float64Array(n); const b = new Float64Array(n); const c = new Float64Array(n); const r = new Float64Array(n);
  for (let k = ring ? 0 : 1; k < (ring ? n : n - 1); k++) {
    const p = (k - 1 + n) % n; const q = (k + 1) % n; const lin = l[(k - 1 + m) % m]; const lout = l[k % m];
    const Ak = al[p] / (al[k] * al[k] * lin); const Bk = (3 - al[p]) / (al[k] * al[k] * lin);
    const Ck = (3 - al[q]) / (al[k] * al[k] * lout); const Dk = al[q] / (al[k] * al[k] * lout);
    a[k] = Ak; b[k] = Bk + Ck; c[k] = Dk; r[k] = -Bk * psi[k] - Dk * psi[k + 1];
  }
  let theta;
  if (ring) theta = solveRing(a, b, c, r, n);
  else {
    const e = n - 1;
    const x0 = (al[0] * al[0]) / (al[1] * al[1]); b[0] = x0 * al[0] + 3 - al[1]; c[0] = (3 - al[0]) * x0 + al[1]; r[0] = -c[0] * psi[1];
    const xe = (al[e] * al[e]) / (al[e - 1] * al[e - 1]); b[e] = xe * al[e] + 3 - al[e - 1]; a[e] = (3 - al[e]) * xe + al[e - 1]; r[e] = 0;
    theta = solveRow(a, b, c, r, n);
  }
  const out = [];
  for (let k = 0; k < m; k++) {
    const q = (k + 1) % n; const th = theta[k]; const ph = -psi[ring ? q : k + 1] - theta[q];
    const st = Math.sin(th); const ct = Math.cos(th); const sf = Math.sin(ph); const cf = Math.cos(ph);
    const f1 = velocity(st, ct, sf, cf) * al[k]; const f2 = velocity(sf, cf, st, ct) * al[q];
    out.push([
      { x: z[k].x + (dx[k] * ct - dy[k] * st) * f1, y: z[k].y + (dx[k] * st + dy[k] * ct) * f1 },
      { x: z[q].x - (dx[k] * cf + dy[k] * sf) * f2, y: z[q].y - (dy[k] * cf - dx[k] * sf) * f2 },
    ]);
  }
  return out;
};

/**
 * The curve through the knots as stretches, not rounded: [{ P: [knot, handle, handle, knot] | [knot, knot], line }],
 * one for every two knots that follow each other (and one more that closes a closed shape). For painting a draft.
 */
export const easyPieces = (knots, { closed = false } = {}) => {
  const n = knots.length; if (n < 2) return [];
  const ring = closed && n > 1; const m = ring ? n : n - 1;
  const node = knots.map(k => ({ x: k.x, y: k.y, on: true, ...(k.corner ? {} : { smooth: true }) }));
  const hs = new Array(m).fill(null);
  const run = (from, count) => { // `count` stretches from knot `from` on, free at both ends
    if (count < 2) return;
    hobby(Array.from({ length: count + 1 }, (_, i) => knots[(from + i) % n]), false).forEach((h, i) => { hs[(from + i) % n] = h; });
  };
  const corners = knots.flatMap((k, i) => (k.corner ? [i] : []));
  if (ring) {
    if (!corners.length) hobby(knots, true).forEach((h, i) => { hs[i] = h; });
    else corners.forEach((from, i) => run(from, ((corners[(i + 1) % corners.length] - from + n) % n) || n));
  } else {
    const cuts = [0, ...corners.filter(i => i > 0 && i < n - 1), n - 1];
    cuts.slice(1).forEach((to, i) => run(cuts[i], to - cuts[i]));
  }
  return hs.map((h, k) => { const a = node[k]; const b = node[(k + 1) % n]; return h ? { P: [a, h[0], h[1], b], line: false } : { P: [a, b], line: true }; });
};

/**
 * The knots as an ordinary contour: points on the curve with their handles, smooth marks on the knots that are
 * not corners. One point on the curve per knot, in the knots' order, so knot i is the i-th point on the curve.
 * @param {{x:number,y:number,corner?:boolean,tension?:number}[]} knots
 * @param {{ closed?: boolean, round?: boolean, extremes?: boolean }} opts  `extremes`: points are added at the
 *   leftmost, rightmost, highest and lowest places (for turning the shape into normal points: it is then no longer
 *   one point per knot)
 */
export const easyCurve = (knots, { closed = false, round = true, extremes = false } = {}) => {
  const n = knots.length;
  if (n < 2) return knots.map(k => ({ x: round ? R(k.x) : k.x, y: round ? R(k.y) : k.y, on: true, ...(k.corner ? {} : { smooth: true }) }));
  let pieces = easyPieces(knots, { closed });
  if (extremes) pieces = cutAtExtremes(pieces, 0.02, 0.5);
  return fromPieces(pieces, closed && n > 1, round);
};
/** The shape as normal points, for good: with points at the extremes unless told otherwise. */
export const easyNodes = (knots, { closed = false, round = true, extremes = true } = {}) => easyCurve(knots, { closed, round, extremes });

/** A knot moved; the others stay. */
export const moveKnot = (knots, i, to) => (knots[i] ? knots.map((k, j) => (j === i ? { ...k, x: to.x, y: to.y } : k)) : knots);
/** A knot made a corner or smooth, or given a tension: `patch` is { corner?, tension? }. */
export const setKnot = (knots, i, patch) => {
  if (!knots[i]) return knots;
  return knots.map((k, j) => { if (j !== i) return k; const q = { ...k, ...patch }; if (!q.corner) delete q.corner; if (!(q.tension > 0) || q.tension === 1) delete q.tension; return q; });
};
/** The knot nearest a place, within `reach`: its number, or -1. */
export const knotNear = (knots, p, reach = Infinity) => {
  let best = -1; let least = reach;
  knots.forEach((k, i) => { const d = dist(k, p); if (d <= least) { least = d; best = i; } });
  return best;
};

/** How far the new stretches stray from the old ones they stand for (`map[k]`: the old stretch of new stretch k). */
const strayed = (now, old, map) => {
  let far = 0;
  now.forEach((s, k) => {
    const o = old[map(k)]; if (!o) return;
    for (let j = 1; j < 6; j++) { const q = s.P.length === 4 ? at(s.P, j / 6) : { x: s.P[0].x + (s.P[1].x - s.P[0].x) * j / 6, y: s.P[0].y + (s.P[1].y - s.P[0].y) * j / 6 }; const d = nearestT(o.P, q).d; if (d > far) far = d; }
  });
  return far;
};
/**
 * A knot added on the curve, at the place nearest to `p`. The shape is kept as near as it can be: the new knot lies
 * on the old curve, and is given the tension (of a few tried) that moves the curve least. On a straight stretch
 * between two corners the new knot is a corner.
 * @returns {{ knots, index, far } | null}  the new knots, the number of the new one, how far the curve moved; null
 *   when `p` is further than `reach` from the curve
 */
export const insertKnot = (knots, p, { closed = false, reach = Infinity, round = true } = {}) => {
  const old = easyPieces(knots, { closed }); const hit = nearestOnPieces(old, p, reach);
  if (!hit) return null;
  const k = hit.k; const spot = { x: round ? R(hit.x) : hit.x, y: round ? R(hit.y) : hit.y };
  if (dist(spot, knots[k]) < 0.5 || dist(spot, knots[(k + 1) % knots.length]) < 0.5) return null; // on a knot: nothing to add
  const put = (knot) => [...knots.slice(0, k + 1), knot, ...knots.slice(k + 1)];
  const map = (j) => (j <= k ? j : j - 1);
  if (old[k].line) { const next = put({ ...spot, corner: true }); return { knots: next, index: k + 1, far: strayed(easyPieces(next, { closed }), old, map) }; }
  let best = null;
  [1, 0.8, 0.9, 1.15, 1.35, 1.7].forEach((tension) => {
    const next = put(tension === 1 ? spot : { ...spot, tension }); const far = strayed(easyPieces(next, { closed }), old, map);
    if (!best || far < best.far * 0.8) best = { knots: next, index: k + 1, far }; // (another tension only for a clear gain)
  });
  return best;
};
/**
 * A knot taken away. A closed shape stays closed (it never opens) and keeps at least three knots, so that it always
 * holds ink; an open line keeps at least two. When the knot cannot go the same knots come back.
 */
export const removeKnot = (knots, i, { closed = false } = {}) => (!knots[i] || knots.length <= (closed ? 3 : 2) ? knots : knots.filter((_, j) => j !== i));

/**
 * The knots of a contour that came from the Easy pen: one per point on the curve. `kept` (the knots stored beside the
 * contour) are given back when they still stand where the contour's points stand, so their tensions are not lost.
 */
export const toKnots = (contour, kept = null) => {
  const ons = (contour || []).filter(p => p.on);
  if (kept && kept.length === ons.length && kept.every((k, i) => R(k.x) === ons[i].x && R(k.y) === ons[i].y)) return kept;
  return ons.map(p => ({ x: p.x, y: p.y, ...(p.smooth ? {} : { corner: true }) }));
};
/** Whether a contour is still what its knots draw: no handle has been edited, no point added or moved by another tool. */
export const isEasy = (contour, knots, { closed = false } = {}) => {
  if (!contour || !knots?.length) return false;
  const c = easyCurve(knots, { closed });
  return c.length === contour.length && c.every((p, i) => { const q = contour[i]; return p.x === q.x && p.y === q.y && !p.on === !q.on && !p.smooth === !q.smooth; });
};
/** The number of the knot that a point of the contour is (the place `pi` in the contour), or -1 for a handle. */
export const knotOfPoint = (contour, pi) => (contour[pi]?.on ? contour.slice(0, pi).filter(p => p.on).length : -1);
/** The place in the contour of knot `i`. */
export const pointOfKnot = (contour, i) => { let seen = -1; return contour.findIndex(p => p.on && ++seen === i); };
