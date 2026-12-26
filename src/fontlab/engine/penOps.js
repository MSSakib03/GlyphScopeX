// What the Pen does to a contour beyond setting points: pull a curve by its middle, turn a point into a corner or a
// smooth one, add a point without changing the shape, take one away with the least change, round a polygon of clicks.
//
// Every function takes ONE contour (the editor's points) and gives a new one back; the points it does not touch are
// the very same objects. `closed: false` is an open line (it begins and ends on the curve). A stretch is named by the
// place `i` in the contour of the point it begins at, a point by its own place `pi`.

import { angleBetween, at, clamp, dist, dot, farFrom, fitCubic, handleOf, lerp, nearestOnPieces, nodeOf, piecesOf, split, sub, unit, wayAt } from './curveMath';

const thirds = (P) => [P[0], lerp(P[0], P[1], 1 / 3), lerp(P[0], P[1], 2 / 3), P[1]];
const curveOf = (s) => (s.P.length === 4 ? s.P : thirds(s.P));
const off = (p) => ({ x: p.x, y: p.y, on: false, cubic: true });
const gone = (h, node) => dist(h, node) < 0.5; // a handle that lies on its own point is none

/** Stretches as a contour again, with the place each stretch begins at. A closed contour that began with handles begins with them again. */
const build = (given, pieces, closed, round) => {
  const out = []; const starts = [];
  pieces.forEach((s) => { starts.push(out.length); out.push(nodeOf(s.P[0], round)); if (s.P.length === 4) out.push(handleOf(s.P[1], round), handleOf(s.P[2], round)); });
  if (!closed && pieces.length) { const last = pieces[pieces.length - 1].P; out.push(nodeOf(last[last.length - 1], round)); }
  const lead = closed ? given.findIndex(p => p.on) : 0;
  if (lead > 0 && out.length > lead && out.slice(-lead).every(p => !p.on)) return { contour: [...out.slice(-lead), ...out.slice(0, -lead)], starts: starts.map(i => i + lead) };
  return { contour: out, starts };
};
/** Stretches (curveMath's `piecesOf`, changed) as a contour again: { contour, starts }, `starts[k]` the place stretch k begins at. */
export const contourFrom = build;
const find = (pieces, i) => pieces.findIndex(s => s.i === i);
/** The stretches that end and begin at the point at `pi`: [before, after] as numbers of stretches, -1 where there is none. */
const around = (pieces, pi, closed) => {
  const next = find(pieces, pi); const n = pieces.length;
  if (next >= 0) return [closed ? (next - 1 + n) % n : next - 1, next];
  return [!closed && n ? n - 1 : -1, -1]; // the last point of an open line
};

/** The place on a contour nearest to `p`: { i, t, x, y, d, line }, or null when none is within `reach`. */
export const nearestOnContour = (contour, p, { closed = true, reach = Infinity } = {}) => {
  const pieces = piecesOf(contour, closed); const hit = nearestOnPieces(pieces, p, reach);
  return hit && { i: pieces[hit.k].i, t: hit.t, x: hit.x, y: hit.y, d: hit.d, line: pieces[hit.k].line };
};

/** The handle on the other side of a smooth point follows a handle that moved: in line with it, as long as it was. */
const follow = (node, moved, other) => { const u = unit(sub(node, moved)); const l = dist(other, node); return u.x || u.y ? { ...other, x: node.x + u.x * l, y: node.y + u.y * l } : other; };
/** Beside a straight line a smooth point's handle keeps to the line's way. */
const along = (node, from, h) => { const u = unit(sub(node, from)); return { ...h, x: node.x + u.x * Math.max(1, dot(sub(h, node), u)), y: node.y + u.y * Math.max(1, dot(sub(h, node), u)) }; };

/**
 * Pull a stretch by a place on it: the curve follows the pointer, both handles move, the two end points stay. A
 * straight stretch is given handles first ("straight first, pull the curve out later"). At a smooth end the handle on
 * the other side turns with it; beside a straight line the handle keeps to that line.
 * Call it with the contour as it was when the drag began and the whole way the pointer has gone since.
 * @param {number} i   the stretch (the place of the point it begins at)
 * @param {number} t   where on it the pointer took hold, 0…1
 * @returns {{ contour, i } | null}
 */
export const dragSegment = (contour, i, t, dx, dy, { closed = true, round = true, smooth = true } = {}) => {
  const pieces = piecesOf(contour, closed); const k = find(pieces, i); if (k < 0) return null;
  const P = curveOf(pieces[k]); const u = clamp(t, 0.15, 0.85); const v = 1 - u;
  // the place at u moves by (dx, dy): the handle nearer to it takes the larger share
  const w = (u * u * u) / (u * u * u + v * v * v); const k1 = (1 - w) / (3 * u * v * v); const k2 = w / (3 * u * u * v);
  let h1 = { ...off(P[1]), x: P[1].x + dx * k1, y: P[1].y + dy * k1 }; let h2 = { ...off(P[2]), x: P[2].x + dx * k2, y: P[2].y + dy * k2 };
  const n = pieces.length; const next = pieces.slice();
  if (smooth) {
    const b = closed || k > 0 ? (k - 1 + n) % n : -1; const a = closed || k < n - 1 ? (k + 1) % n : -1;
    if (b >= 0 && b !== k && P[0].smooth) { const s = pieces[b]; if (s.line) h1 = along(P[0], s.P[0], h1); else next[b] = { ...s, P: [s.P[0], s.P[1], follow(P[0], h1, s.P[2]), s.P[3]] }; }
    if (a >= 0 && a !== k && P[3].smooth) { const s = next[a]; if (s.line) h2 = along(P[3], s.P[1], h2); else next[a] = { ...s, P: [s.P[0], follow(P[3], h2, s.P[1]), s.P[2], s.P[3]] }; }
  }
  next[k] = { ...pieces[k], P: [P[0], h1, h2, P[3]], line: false };
  const made = build(contour, next, closed, round);
  return { contour: made.contour, i: made.starts[k] };
};

/** A straight stretch given handles a third of the way along: the same shape, ready to be bent. */
export const curveFromLine = (contour, i, { closed = true, round = true } = {}) => {
  const pieces = piecesOf(contour, closed); const k = find(pieces, i); if (k < 0 || !pieces[k].line) return contour;
  const next = pieces.slice(); const [a, h1, h2, b] = thirds(pieces[k].P); next[k] = { P: [a, off(h1), off(h2), b], line: false };
  return build(contour, next, closed, round).contour;
};

/**
 * Make the point at `pi` smooth or a corner.
 * Smooth: its two handles are put in line through it, each as long as it was. A corner with no handles gets two, each
 * a third of the way to its neighbour, along the line from one neighbour to the other. With a handle on one side
 * and a straight line on the other, the handle is put in line with the line (a tangent point).
 * Corner: the mark goes and the shape stays; with `retract` the handles go too.
 * @returns {{ contour, at, smooth }}  `at`: where the point is now
 */
export const setPointKind = (contour, pi, kind, { closed = true, round = true, retract = false } = {}) => {
  const p = contour[pi]; if (!p?.on) return { contour, at: pi, smooth: !!p?.smooth };
  const pieces = piecesOf(contour, closed); const [b, a] = around(pieces, pi, closed); const next = pieces.slice();
  const before = b >= 0 ? pieces[b] : null; const after = a >= 0 ? pieces[a] : null;
  const hin = before && !before.line && !gone(before.P[2], p) ? before.P[2] : null; const hout = after && !after.line && !gone(after.P[1], p) ? after.P[1] : null;
  const node = (smooth) => (smooth ? { x: p.x, y: p.y, on: true, smooth: true } : { x: p.x, y: p.y, on: true });
  const q = node(kind === 'smooth');
  const setIn = (h) => { next[b] = { P: [curveOf(before)[0], before.line ? off(lerp(before.P[0], p, 1 / 3)) : before.P[1], h, q], line: false }; };
  const setOut = (h) => { next[a] = { P: [q, h, after.line ? off(lerp(after.P[1], p, 1 / 3)) : after.P[2], curveOf(after)[3]], line: false }; };
  if (kind === 'smooth') {
    if (hin && hout) {
      const li = dist(hin, p); const lo = dist(hout, p); let d = unit({ x: (hout.x - p.x) / lo - (hin.x - p.x) / li, y: (hout.y - p.y) / lo - (hin.y - p.y) / li });
      if (!d.x && !d.y) d = unit(sub(after.P[3], before.P[0])); // both on one side: along the neighbours
      setIn({ ...hin, x: p.x - d.x * li, y: p.y - d.y * li }); setOut({ ...hout, x: p.x + d.x * lo, y: p.y + d.y * lo });
    } else if (hin && after) { const d = unit(wayAt(curveOf(after), 0)); const l = dist(hin, p); setIn({ ...hin, x: p.x - d.x * l, y: p.y - d.y * l }); }
    else if (hout && before) { const d = unit(wayAt(curveOf(before), 1)); const l = dist(hout, p); setOut({ ...hout, x: p.x + d.x * l, y: p.y + d.y * l }); }
    else if (before && after) {
      const from = curveOf(before)[0]; const to = curveOf(after)[3]; const d = unit(sub(to, from));
      if (d.x || d.y) { setIn(off({ x: p.x - d.x * dist(p, from) / 3, y: p.y - d.y * dist(p, from) / 3 })); setOut(off({ x: p.x + d.x * dist(p, to) / 3, y: p.y + d.y * dist(p, to) / 3 })); }
    }
  } else if (retract) {
    const plain = (s, mine, far) => (s.line || gone(s.P[far], s.P[far === 1 ? 0 : 3]) ? null : mine);
    if (before && !before.line) { const keep = plain(before, 2, 1); next[b] = keep ? { P: [before.P[0], before.P[1], off(p), q], line: false } : { P: [before.P[0], q], line: true }; }
    if (after && !after.line) { const keep = plain(after, 1, 2); next[a] = keep ? { P: [q, off(p), after.P[2], after.P[3]], line: false } : { P: [q, after.P[3]], line: true }; }
  }
  // the point itself, in the stretches that were not rebuilt above
  if (after && next[a].P[0] !== q) next[a] = { ...next[a], P: [q, ...next[a].P.slice(1)] };
  if (!after && before && next[b].P[next[b].P.length - 1] !== q) next[b] = { ...next[b], P: [...next[b].P.slice(0, -1), q] };
  const made = build(contour, next, closed, round);
  return { contour: made.contour, at: after ? made.starts[a] : made.contour.length - 1, smooth: kind === 'smooth' };
};
/** Corner ↔ smooth (a double tap). A point counts as smooth when it is marked so. */
export const togglePoint = (contour, pi, opts = {}) => setPointKind(contour, pi, contour[pi]?.smooth ? 'corner' : 'smooth', opts);

/** A point added on a stretch at t; the shape does not change. On a curve the new point is smooth. @returns {{ contour, at } | null} */
export const addPoint = (contour, i, t, { closed = true, round = true } = {}) => {
  const pieces = piecesOf(contour, closed); const k = find(pieces, i); if (k < 0 || !(t > 0 && t < 1)) return null;
  const s = pieces[k]; let two;
  if (s.line) { const m = { ...lerp(s.P[0], s.P[1], t), on: true }; two = [{ P: [s.P[0], m], line: true }, { P: [m, s.P[1]], line: true }]; }
  else { const [l, r] = split(s.P, t); const m = { x: l[3].x, y: l[3].y, on: true, smooth: true }; two = [{ P: [l[0], off(l[1]), off(l[2]), m], line: false }, { P: [m, off(r[1]), off(r[2]), r[3]], line: false }]; }
  const made = build(contour, [...pieces.slice(0, k), ...two, ...pieces.slice(k + 1)], closed, round);
  return { contour: made.contour, at: made.starts[k + 1] };
};

const samplesOf = (s, count = 12) => (s.line ? [s.P[0], lerp(s.P[0], s.P[1], 0.5)] : Array.from({ length: count }, (_, j) => at(s.P, j / count)));
/**
 * Take the point at `pi` away so that the curve stays as near as it can to the old one: the two stretches beside it
 * become one, which leaves and arrives the way the old ones did (so its neighbours stay smooth) and whose handle
 * lengths are fitted to the old curve. A closed shape never opens, and keeps at least two points on the curve (three
 * when its sides are straight); an open line loses its end stretch with an end point and keeps two points.
 * @returns {{ contour, far, removed }}  `far`: how far the curve moved, at most; `removed`: false when the point had to stay
 */
export const deletePoint = (contour, pi, { closed = true, round = true } = {}) => {
  const stay = { contour, far: 0, removed: false };
  if (!contour[pi]?.on) return stay;
  const pieces = piecesOf(contour, closed); const [b, a] = around(pieces, pi, closed); const n = pieces.length;
  if (!closed) {
    if (n < 2) return stay;
    if (b < 0) return { contour: build(contour, pieces.slice(1), false, round).contour, far: 0, removed: true };
    if (a < 0) return { contour: build(contour, pieces.slice(0, -1), false, round).contour, far: 0, removed: true };
  } else if (n < 3 || (n === 3 && pieces.every(s => s.line))) return stay;
  const before = pieces[b]; const after = pieces[a]; const from = before.P[0]; const to = after.P[after.P.length - 1];
  let one; let far = 0;
  if (before.line && after.line) { one = { P: [from, to], line: true }; far = nearestOnPieces([one], contour[pi]).d; }
  else {
    const pts = [...samplesOf(before), ...samplesOf(after), to];
    const t1 = unit(wayAt(curveOf(before), 0)); const w2 = wayAt(curveOf(after), 1); const t2 = unit({ x: -w2.x, y: -w2.y });
    const P = fitCubic(pts, t1, t2, 6).P; far = farFrom(P, pts);
    one = { P: [from, off(P[1]), off(P[2]), to], line: false };
  }
  const rest = a > b ? [...pieces.slice(0, b), one, ...pieces.slice(a + 1)] : [...pieces.slice(a + 1, b), one]; // (a closed contour's first point: its last stretch and its first)
  return { contour: build(contour, rest, closed, round).contour, far, removed: true };
};

/**
 * "Rapid": a polygon of clicks, rounded afterwards with one radius or one tension.
 * `radius`: every corner becomes an arc of that radius (less where a side is too short for it). `tension`: how long
 * the handles are, as a share of the way to the corner (0.55 a circle's arc, towards 1 squarer); with a tension and no
 * radius the points sit in the middle of the sides and the clicks pull the curve towards them, so four clicks at the
 * corners of a square with tension 0.55 are a circle. A click marked `corner: true` stays sharp.
 * @param {{x:number,y:number,corner?:boolean}[]} points  the clicks, in order
 * @returns {object[]|null}  a contour, or null for fewer than two clicks (three for a closed shape)
 */
export const rapidRound = (points, { radius = null, tension = null, closed = true, round = true } = {}) => {
  const pts = points.filter((p, i) => !i || dist(p, points[i - 1]) > 1e-6); const n = pts.length;
  if (n < (closed ? 3 : 2)) return null;
  const want = radius === null ? (tension === null ? 0 : Infinity) : Math.max(0, radius);
  const sharp = (i) => !!pts[i].corner || want <= 0 || (!closed && (i === 0 || i === n - 1));
  const R = (v) => (round ? Math.round(v) + 0 : v);
  const out = []; const same = (a, b) => !!a && Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5;
  for (let i = 0; i < n; i++) {
    const p = pts[i]; const ia = (i - 1 + n) % n; const ib = (i + 1) % n;
    const plain = () => { const q = { x: R(p.x), y: R(p.y), on: true }; if (same(out[out.length - 1], q)) out[out.length - 1] = q; else out.push(q); }; // (an arc that ends on a sharp click leaves it sharp)
    if (sharp(i)) { plain(); continue; }
    const a = pts[ia]; const b = pts[ib]; const la = dist(a, p); const lb = dist(b, p); const ua = unit(sub(a, p)); const ub = unit(sub(b, p));
    const open = angleBetween(ua, ub) * Math.PI / 180; // the angle of the corner
    if (open > Math.PI - 0.02 || open < 0.02) { plain(); continue; }
    const d = Math.min(want / Math.tan(open / 2), la * (sharp(ia) ? 1 : 0.5), lb * (sharp(ib) ? 1 : 0.5));
    // a circle's arc that turns by π − open has handles of this share of the way to the corner
    const share = tension === null ? (4 / 3) * Math.tan((Math.PI - open) / 4) * Math.tan(open / 2) : clamp(tension, 0, 1);
    const A = { x: p.x + ua.x * d, y: p.y + ua.y * d }; const B = { x: p.x + ub.x * d, y: p.y + ub.y * d };
    const first = { x: R(A.x), y: R(A.y), on: true, smooth: true };
    if (!same(out[out.length - 1], first)) out.push(first); else if (!sharp(ia)) out[out.length - 1] = first;
    out.push({ x: R(A.x - ua.x * d * share), y: R(A.y - ua.y * d * share), on: false, cubic: true }, { x: R(B.x - ub.x * d * share), y: R(B.y - ub.y * d * share), on: false, cubic: true });
    out.push({ x: R(B.x), y: R(B.y), on: true, smooth: true });
  }
  // the last point of a closed shape may be the first again
  if (closed && out.length > 3 && out[out.length - 1].on && same(out[0], out[out.length - 1])) { const z = out.pop(); if (!z.smooth && out[0].smooth) out[0] = z; }
  return out;
};

/** Whether the point at `pi` looks smooth, whatever its mark says: its two sides leave it in line, within `degrees`. */
export const looksSmooth = (contour, pi, { closed = true, degrees = 2 } = {}) => {
  const pieces = piecesOf(contour, closed); const [b, a] = around(pieces, pi, closed); if (b < 0 || a < 0) return false;
  const win = wayAt(curveOf(pieces[b]), 1); const wout = wayAt(curveOf(pieces[a]), 0);
  return angleBetween(win, wout) <= degrees;
};
