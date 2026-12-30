// A design in another master, with the points the letter has in the main one, so that it goes on varying between them. A design draws
// new outlines (it joins strokes, cuts corners, runs a line along an edge), and does so for each master by itself: what comes out
// looks right there, but its points are others. So the outline of the main master is taken to the other one stretch by stretch
// (carry.js), in a few ways, and the one nearest to what the design made there is used, when that is the same to the eye.

import { boundsOfContours, reverseContour, signedArea } from './outline';
import { carry, distanceTo } from './carry';
import { ptAt, toSegments } from './contourOps';
import { fitCubic } from './curveMath';
import { foldsBetween, matchContours } from './matchmaker';
import { sameShape } from './masters';
import { joinedOutline, pathOpsReady } from './pathops';
import { insideOf } from './rubTips';
import { inkSpans } from './stems';

/** Whether a letter varies between two outlines. */
export const variesTo = (a, b) => sameShape(a, b) && !foldsBetween(a, b);
/**
 * How deep the ink of one of two outlines reaches where the other has none, looked at along the edge of `cs` one sees (not where an
 * outline runs inside the ink of another part): the deepest place, `least` when none is deeper. `off`: how far a place is from the edge of `other`.
 */
const farthestSeen = (cs, other, off, least) => {
  const [ink, there] = [insideOf(cs), insideOf(other)]; let far = least;
  cs.forEach(c => toSegments(c).forEach(s => [0.02, 0.35, 0.65].forEach((t) => {
    const p = ptAt(s, t); const d = off(p); if (d <= far) return; const q = ptAt(s, t + 0.02); const l = Math.hypot(q.x - p.x, q.y - p.y); if (!l) return; const nx = -(q.y - p.y) / l; const ny = (q.x - p.x) / l;
    const left = ink(p.x + nx, p.y + ny); if (left === ink(p.x - nx, p.y - ny)) return;
    // straight in from the edge, as far as the two differ: a gap or a spike of a unit or two is no more than that, however far the next edge is
    const both = there(p.x, p.y); const way = left === both ? -1 : 1; let deep = 1; while (deep < d) { const x = p.x + nx * way * deep; const y = p.y + ny * way * deep; if (ink(x, y) === both || there(x, y) !== both) break; deep++; }
    if (Math.min(deep, d) > far) far = Math.min(deep, d);
  })));
  return far;
};
/** How far apart two outlines are where they are farthest from each other, in units: a spike or a dent anywhere tells. `or`: an outline that `a` may lie on as well. */
export const farthest = (a, b, or = null) => farthestSeen(b, a, distanceTo(a), farthestSeen(a, b, distanceTo(or ? [...b, ...or] : b), 0));
const mod = (v, n) => ((v % n) + n) % n; const turn = (a, b) => Math.abs(Math.atan2(a.x * b.y - a.y * b.x, a.x * b.x + a.y * b.y)); const unit = (a, b) => { const l = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { x: (b.x - a.x) / l, y: (b.y - a.y) / l }; };
const CORNER = 0.45; // radians: a sharper turn is a corner
const boxOf = (l) => l.reduce((b, q) => [Math.min(b[0], q.x), Math.min(b[1], q.y), Math.max(b[2], q.x), Math.max(b[3], q.y)], [Infinity, Infinity, -Infinity, -Infinity]);
/** A contour as places along it: { pts, xy: the same as numbers, box, at (how far along each lies), long, corners: places in `pts` }. */
const walked = (c) => {
  const pts = []; const corners = []; const segs = toSegments(c); segs.forEach((s, i) => { const before = segs[mod(i - 1, segs.length)]; if (turn(unit(ptAt(before, 0.97), s.P[0]), unit(s.P[0], ptAt(s, 0.03))) > CORNER) corners.push(pts.length); const n = s.kind === 'line' ? 8 : 16; for (let k = 0; k < n; k++) pts.push(ptAt(s, k / n)); });
  const at = [0]; pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; at.push(at[i] + Math.hypot(q.x - p.x, q.y - p.y)); }); const xy = new Float64Array(pts.length * 2 + 2); pts.concat(pts.slice(0, 1)).forEach((q, i) => { xy[i * 2] = q.x; xy[i * 2 + 1] = q.y; }); return { pts, xy, box: boxOf(pts), at, long: at[pts.length], corners };
};
/** The place on a walked contour for a point that runs `way` there: { x, y, s }; a corner goes to a corner when one is near. */
const placeOn = (w, p, way, corner, reach) => {
  let best = null; if (corner) w.corners.forEach((i) => { const q = w.pts[i]; const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < reach && (!best || d < best.d)) best = { x: q.x, y: q.y, s: w.at[i], d }; }); if (best) return best;
  if (w.box[0] - p.x >= reach || p.x - w.box[2] >= reach || w.box[1] - p.y >= reach || p.y - w.box[3] >= reach) return null;
  const { xy, at } = w; let least = reach; let on = -1; let part = 0; // (numbers only: this is the inmost loop)
  for (let i = 0; i + 3 < xy.length; i += 2) {
    const x0 = xy[i]; const y0 = xy[i + 1]; const x = xy[i + 2] - x0; const y = xy[i + 3] - y0; if (!corner && x * way.x + y * way.y < 0) continue; const l = x * x + y * y; if (!l) continue;
    let t = ((p.x - x0) * x + (p.y - y0) * y) / l; t = t < 0 ? 0 : t > 1 ? 1 : t; const dx = x0 + x * t - p.x; const dy = y0 + y * t - p.y; const d = Math.sqrt(dx * dx + dy * dy); if (d < least) { least = d; on = i; part = t; }
  }
  if (on < 0) return null; const i = on / 2; const x = xy[on + 2] - xy[on]; const y = xy[on + 3] - xy[on + 1]; return { x: xy[on] + x * part, y: xy[on + 1] + y * part, s: at[i] + Math.hypot(x, y) * part, d: least };
};
/** The places from `s` on as far as `to` along a walked contour. */
const stretch = (w, s, to) => { const place = (v) => { const u = mod(v, w.long); let i = 0; while (i < w.pts.length - 1 && w.at[i + 1] <= u) i++; const a = w.pts[i]; const b = w.pts[(i + 1) % w.pts.length]; const k = (u - w.at[i]) / ((w.at[i + 1] - w.at[i]) || 1); return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }; }; return Array.from({ length: 17 }, (_, k) => place(s + ((to - s) * k) / 16)); };
/** The points of a contour that lie on it: { i, corner, a: which way it comes in, b: which way it goes on, way: both }. */
const pointsOf = (c) => {
  const n = c.length; const next = (i, d) => { let k = mod(i + d, n); for (let j = 0; j < n && Math.hypot(c[k].x - c[i].x, c[k].y - c[i].y) < 0.5; j++) k = mod(k + d, n); return c[k]; };
  return c.flatMap((q, i) => { if (!q.on) return []; const a = unit(next(i, -1), q); const b = unit(q, next(i, 1)); return [{ i, a, b, corner: turn(a, b) > CORNER, way: { x: a.x + b.x, y: a.y + b.y } }]; });
};
/** `c` with its points at `spots` of the walked contour `w` (a place or null for each) and its curves along it, the same points in the same order. */
const shapedOn = (c, on, w, spots, reach) => {
  const n = c.length; const out = c.slice(); on.forEach((i, k) => { if (spots[k]) out[i] = { ...c[i], x: Math.round(spots[k].x), y: Math.round(spots[k].y) }; });
  on.forEach((i, k) => {
    const j = on[(k + 1) % on.length]; const gap = mod(j - i, n); if (gap < 2) return; const [h1, h2] = [mod(i + 1, n), mod(i + 2, n)]; const [a, b] = [spots[k], spots[(k + 1) % on.length]]; const cubic = gap === 3 && c[h1].cubic; const moved = () => { for (let m = 1; m < gap; m++) { const h = mod(i + m, n); const u = m < gap / 2 ? 0 : m > gap / 2 ? 1 : 0.5; out[h] = { ...c[h], x: Math.round(c[h].x + (out[i].x - c[i].x) * (1 - u) + (out[j].x - c[j].x) * u), y: Math.round(c[h].y + (out[i].y - c[i].y) * (1 - u) + (out[j].y - c[j].y) * u) }; } };
    const chord = Math.hypot(c[j].x - c[i].x, c[j].y - c[i].y); const run = a && b ? mod(b.s - a.s, w.long) : 0; if ((!cubic && gap !== 2) || !a || !b || run < 1 || run > chord * 2 + reach) { moved(); return; }
    const pts = stretch(w, a.s, a.s + run); if (!cubic) { let [sx, sy, all] = [0, 0, 0]; pts.forEach((q, m) => { const u = m / 16; const f = 2 * u * (1 - u); sx += f * (q.x - (1 - u) * (1 - u) * pts[0].x - u * u * pts[16].x); sy += f * (q.y - (1 - u) * (1 - u) * pts[0].y - u * u * pts[16].y); all += f * f; }); out[h1] = { ...c[h1], x: Math.round(sx / all), y: Math.round(sy / all) }; return; }
    const P = fitCubic(pts, unit(pts[0], pts[1]), unit(pts[16], pts[15]), 6).P; out[h1] = { ...c[h1], x: Math.round(P[1].x), y: Math.round(P[1].y) }; out[h2] = { ...c[h2], x: Math.round(P[2].x), y: Math.round(P[2].y) };
  });
  return out;
};
/** `cs` laid on the outline `seen` it is near to. */
const laidOn = (cs, seen, reach) => {
  const walks = seen.map(walked);
  return cs.map((c) => {
    const ways = pointsOf(c); const on = ways.map(x => x.i); if (on.length < 2) return c;
    let best = null; const own = boxOf(c); walks.forEach((w) => { if (w.box[0] - own[2] >= reach || own[0] - w.box[2] >= reach || w.box[1] - own[3] >= reach || own[1] - w.box[3] >= reach) return; const spots = on.map((i, k) => placeOn(w, c[i], ways[k].way, ways[k].corner, reach)); const off = spots.reduce((s, q) => s + (q ? q.d : reach), 0); if (!best || off < best.off) best = { w, spots, off }; }); if (!best || best.off > reach * 0.6 * on.length) return c;
    return shapedOn(c, on, best.w, best.spots, reach);
  });
};
/**
 * `cs` laid on `seen` contour by contour, for two outlines with the same contours that may lie far apart (the inner edge of a hollow
 * letter in a much heavier master): each contour is walked beside its partner, its points in their order, a corner beside a corner.
 * Null when the two have not the same contours.
 */
const alongEach = (cs, seen) => {
  if (cs.length !== seen.length) return null; const [A, B] = [boundsOfContours(cs), boundsOfContours(seen)]; const rel = (b, o) => [(b[0] - o.xMin) / ((o.xMax - o.xMin) || 1), (b[1] - o.yMin) / ((o.yMax - o.yMin) || 1), (b[2] - o.xMin) / ((o.xMax - o.xMin) || 1), (b[3] - o.yMin) / ((o.yMax - o.yMin) || 1)];
  const info = (l, o) => l.map(c => ({ c, at: rel(boxOf(c), o), sign: Math.sign(signedArea(c)) })); const [one, two] = [info(cs, A), info(seen, B)]; const pairs = [];
  one.forEach((x, i) => two.forEach((y, j) => { if (x.sign === y.sign) pairs.push([x.at.reduce((d, v, k) => d + Math.abs(v - y.at[k]), 0), i, j]); })); pairs.sort((a, b) => a[0] - b[0]); const mate = new Map(); const used = new Set(); pairs.forEach(([, i, j]) => { if (!mate.has(i) && !used.has(j)) { mate.set(i, j); used.add(j); } });
  if (mate.size < cs.length) return null; return cs.map((c, i) => beside(c, walked(seen[mate.get(i)])));
};
const beside = (c, w) => {
  const ps = pointsOf(c); const m = w.pts.length; if (ps.length < 2) return c; const own = boxOf(c); const [kx, ky] = [(w.box[2] - w.box[0]) / ((own[2] - own[0]) || 1), (w.box[3] - w.box[1]) / ((own[3] - own[1]) || 1)]; const size = Math.hypot(w.box[2] - w.box[0], w.box[3] - w.box[1]) || 1;
  const ways = w.pts.map((q, i) => [unit(w.pts[mod(i - 1, m)], q), unit(q, w.pts[(i + 1) % m])]);
  // how badly each point would lie at each place: how far off, and how much its two sides turn
  const cost = ps.map(({ i, a, b }) => { const x = w.box[0] + (c[i].x - own[0]) * kx; const y = w.box[1] + (c[i].y - own[1]) * ky; return w.pts.map((q, k) => Math.hypot(q.x - x, q.y - y) / size + 0.12 * (turn(a, ways[k][0]) + turn(b, ways[k][1]))); });
  const lead = ps.reduce((l, x, k) => (turn(x.a, x.b) > turn(ps[l].a, ps[l].b) ? k : l), 0); const starts = cost[lead].map((v, k) => [v, k]).sort((a, b) => a[0] - b[0]).slice(0, 3).map(x => x[1]); let best = null;
  // the leading point stands at one of its best places; from there on the others follow in their order, once around
  starts.forEach((from) => {
    let row = Array.from({ length: m }, (_, k) => (k ? Infinity : cost[lead][from])); const back = [];
    for (let n = 1; n < ps.length; n++) { const line = cost[(lead + n) % ps.length]; let least = Infinity; let at = 0; const now = new Array(m); const prev = new Array(m); for (let k = 0; k < m; k++) { now[k] = least + line[(from + k) % m]; prev[k] = at; if (row[k] < least) { least = row[k]; at = k; } } row = now; back.push(prev); }
    let k = row.reduce((l, v, i) => (v < row[l] ? i : l), 0); if (!(row[k] < Infinity) || (best && row[k] >= best.sum)) return; const sum = row[k]; const places = [k]; for (let n = back.length - 1; n >= 0; n--) { k = back[n][k]; places.unshift(k); } best = { sum, places: places.map(x => (from + x) % m) };
  });
  if (!best) return c; const spots = []; best.places.forEach((k, n) => { spots[(lead + n) % ps.length] = { x: w.pts[k].x, y: w.pts[k].y, s: w.at[k] }; }); return shapedOn(c, ps.map(x => x.i), w, spots, size);
};
const LOOKS = 20;
const looksOf = new WeakMap(); // an outline → the ink that lines across it and down it pass through: several outlines are held against one
const across = (b) => {
  if (!looksOf.has(b)) { const q = boundsOfContours(b); looksOf.set(b, q ? [['x', q.yMin, q.yMax], ['y', q.xMin, q.xMax]].flatMap(([axis, lo, hi]) => Array.from({ length: LOOKS }, (_, k) => { const at = lo + ((hi - lo) * (k + 0.5)) / LOOKS; return { axis, at, ink: inkSpans(b, axis, at) }; })) : []); }
  return looksOf.get(b);
};
/** How far, in the middle, the edges of an outline lie from those of `b`, in units. */
export const edgesApart = (a, b) => {
  let off = 0; let edges = 0; const size = (l) => l.reduce((n, [s, e]) => n + e - s, 0);
  across(b).forEach(({ axis, at, ink: two }) => { const one = inkSpans(a, axis, at); let both = 0; one.forEach(([s, e]) => two.forEach(([t, f]) => { both += Math.max(0, Math.min(e, f) - Math.max(s, t)); })); off += size(one) + size(two) - 2 * both; edges += one.length + two.length; });
  return edges ? off / edges : Infinity;
};
const bothWays = (from, to) => [{ from, to }, { from: from.map(reverseContour), to: to.map(reverseContour) }];
/** An outline made as large as another. */
const sized = (cs, like) => { const a = boundsOfContours(cs); const b = boundsOfContours(like); const kx = (b.xMax - b.xMin) / ((a.xMax - a.xMin) || 1); const ky = (b.yMax - b.yMin) / ((a.yMax - a.yMin) || 1); return cs.map(c => c.map(q => ({ ...q, x: b.xMin + (q.x - a.xMin) * kx, y: b.yMin + (q.y - a.yMin) * ky }))); };

/**
 * `made`, what a design made of `from` in the main master, as it is in another one, where the same letter was `to` and the design made `seen` of it.
 * `most`: how far its edges may lie from `seen`, in the middle, and a quarter of how far anywhere. A design that did nothing there (`seen` is `to`) may do to it
 * what it did in the main one. Null when no way comes near enough, or `from` and `to` do not vary themselves.
 */
export const madeThere = ({ from, to, made, seen }, most) => {
  if (!made.length || !seen.length) return null; if (variesTo(made, seen)) return seen;
  try { const cs = matchContours(made, seen)?.contours; if (cs && variesTo(made, cs)) return cs; } catch { /* the other ways then */ }
  if (!sameShape(from, to)) return null; const free = seen === to ? { mean: edgesApart(made, from) * 1.5, far: farthest(made, from) * 1.5 } : { mean: 0, far: 0 }; let best = null;
  const score = (one, name) => { if (!variesTo(made, one)) return; const mean = edgesApart(one, seen); if (mean - free.mean > most) return; /* (too far already) */ const off = Math.max(mean - free.mean, (farthest(one, seen, to) - free.far) / 4); if (!best || off < best.off) best = { off, cs: one, id: name, mean }; };
  const enough = () => !!best && best.off <= most * 0.25;
  const look = (id, sources) => { let cs; try { cs = carry(made, sources()); } catch { return false; } if (!cs) return false;
    if (seen !== to) for (const reach of [10, 40]) if (!best || best.off > most) try { score(laidOn(cs, seen, most * reach), `${id}+`); } catch { /* as it was carried */ } if (!enough()) score(cs, id); return enough(); };
  if (seen !== to) { try { const cs = alongEach(made, seen); if (cs) score(cs, 'W'); } catch { /* the other ways then */ } if (enough()) return best.cs; }
  const joined = () => { const a = joinedOutline(from); return bothWays(a, carry(a, [{ from, to }])); };
  look('A', () => [{ from, to }]) || look('R', () => bothWays(from, to)) || look('B', () => bothWays(sized(from, made), sized(to, seen))) || (pathOpsReady() && look('J', joined));
  return best && best.off <= most ? best.cs : null;
};
