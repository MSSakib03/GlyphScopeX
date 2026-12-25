// Pencil 2: from the hand's raw line to a curve with few, well-placed points, by ONE fitter and ONE value,
// Faithful (0) ↔ Clean (1), that can be changed AFTER the stroke: keep the raw line and call `refitLine` again.
//
// What does not depend on the value is worked out once per raw line and kept (even steps along the line, whether
// its ends meet, the corners the hand meant), so a slider can show every setting live. The value sets how much of
// the hand's shake is taken out and how far the curve may stray. Corners stay corners at every setting; points
// are put at the leftmost, rightmost, highest and lowest places, with level and upright handles, as a type
// designer would put them.
//
// `redrawPiece`: a new line that begins and ends on an outline replaces the piece between the two places.

import { angleBetween, crossing, dist, dot, farFrom, fitCubic, fromPieces, handleOf, lerp, nearestOnPieces, nodeOf, part, piecesOf, sub, unit, wayAt } from './curveMath';

const RAD = Math.PI / 180;
const kept = new WeakMap(); // raw line → what was worked out for it, per way of closing

/** A line at even steps: `n` places `step` apart (an open one keeps both its ends). */
const evenly = (pts, closed, step) => {
  const src = closed ? [...pts, pts[0]] : pts; const out = [{ x: src[0].x, y: src[0].y }]; let need = step;
  for (let i = 1; i < src.length; i++) {
    let a = src[i - 1]; const b = src[i]; let d = dist(a, b);
    while (d >= need) { const t = need / d; a = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }; out.push(a); d -= need; need = step; }
    need -= d;
  }
  const last = src[src.length - 1];
  if (closed) { if (out.length > 3 && dist(out[out.length - 1], out[0]) < step * 0.5) out.pop(); }
  else if (dist(out[out.length - 1], last) < step * 0.5 && out.length > 1) out[out.length - 1] = { x: last.x, y: last.y }; else out.push({ x: last.x, y: last.y });
  return out;
};

/** Where a line at even steps turns sharply: the corners the hand meant. */
const cornersOf = (pts, closed, w, degrees) => {
  const n = pts.length; if (n < (closed ? 6 : 5)) return [];
  const p = (i) => pts[closed ? ((i % n) + n) % n : i];
  // (a little of the shake taken out first, or it would be read as turns)
  const soft = pts.map((q, i) => { if (!closed && (i === 0 || i === n - 1)) return q; const a = p(i - 1); const b = p(i + 1); return { x: (a.x + 2 * q.x + b.x) / 4, y: (a.y + 2 * q.y + b.y) / 4 }; });
  const s = (i) => soft[closed ? ((i % n) + n) % n : i];
  const turn = (i, k) => { if (!closed && (i - k < 0 || i + k > n - 1)) return 0; const a = s(i - k); const q = s(i); const b = s(i + k); return angleBetween({ x: q.x - a.x, y: q.y - a.y }, { x: b.x - q.x, y: b.y - q.y }); };
  const half = Math.max(2, Math.round(w / 2)); const wide = new Float64Array(n); const near = new Float64Array(n);
  for (let i = 0; i < n; i++) { wide[i] = turn(i, w); near[i] = turn(i, half); }
  const found = [];
  for (let i = 0; i < n; i++) {
    // a corner turns at one place: half the window sees nearly as much of the turn as the whole of it; a round turn is spread out
    if (wide[i] < degrees || near[i] < wide[i] * 0.72) continue;
    let top = true; // the sharpest place of its own turn (another corner may stand a little further on)
    for (let k = 1; k <= half + 1 && top; k++) { const a = closed ? (i - k + n) % n : i - k; const b = closed ? (i + k) % n : i + k; if ((a >= 0 && near[a] > near[i]) || (b < n && near[b] >= near[i])) top = false; }
    if (top) found.push(i);
  }
  return found;
};

/**
 * What is worked out once for a raw line: { pts, step, unit, closed, corners, total, size }.
 * `unit`: about one pixel of the screen in font units when the line was drawn (the tolerances are counted in it).
 */
const prepare = (raw, close, unitGiven, gapGiven) => {
  const src = []; raw.forEach((p) => { const q = src[src.length - 1]; if (!q || Math.abs(q.x - p.x) > 1e-6 || Math.abs(q.y - p.y) > 1e-6) src.push({ x: p.x, y: p.y }); });
  if (src.length < 2) return null;
  let total = 0; let x0 = Infinity; let x1 = -Infinity; let y0 = Infinity; let y1 = -Infinity; const along = [0];
  src.forEach((p, i) => { if (i) { total += dist(p, src[i - 1]); along.push(total); } if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y; });
  const size = Math.hypot(x1 - x0, y1 - y0); const u = unitGiven > 0 ? unitGiven : Math.max(1, size / 300);
  // the ends meet: near each other for the length of the line, and the line is more than a tick
  const gap = dist(src[0], src[src.length - 1]); const reach = gapGiven > 0 ? gapGiven : Math.max(8 * u, total * 0.06);
  const closed = close === 'always' || (close !== 'never' && src.length > 3 && gap <= reach && total > gap * 4 && total > 12 * u);
  let line = src;
  if (closed && close !== 'always') {
    // a hand that ran on past its start: cut both ends where they come nearest
    let bi = 0; let bj = src.length - 1; let least = gap;
    for (let i = 0; along[i] <= total * 0.12; i++) for (let j = src.length - 1; along[j] >= total * 0.88 && j > i + 2; j--) { const d = dist(src[i], src[j]); if (d < least * 0.6) { least = d; bi = i; bj = j; } }
    if (bi > 0 || bj < src.length - 1) { line = src.slice(bi, bj + 1); total = along[bj] - along[bi]; }
  }
  const round = closed ? total + dist(line[0], line[line.length - 1]) : total;
  const step = Math.max(u * 0.8, round / 360);
  const pts = evenly(line, closed, step);
  if (pts.length < 2) return null;
  const w = Math.max(3, Math.min(Math.floor(pts.length / 6), Math.round(Math.max(5 * u, round * 0.022) / step)));
  const corners = cornersOf(pts, closed, w, 50);
  // a corner stands where the hand's own point was, not at the even step beside it
  corners.forEach((c) => { let best = null; let least = step * 0.75; line.forEach((q) => { const d = dist(q, pts[c]); if (d < least) { least = d; best = q; } }); if (best) pts[c] = { x: best.x, y: best.y }; });
  return { pts, step, unit: u, closed, corners, total: round, size };
};
const preparedFor = (raw, close, u, gap) => {
  let by = kept.get(raw); if (!by) { by = new Map(); kept.set(raw, by); }
  const key = `${close}|${u || 0}|${gap || 0}|${raw.length}`;
  if (!by.has(key)) by.set(key, prepare(raw, close, u, gap));
  return by.get(key);
};

/** The shake taken out: each place becomes the average of those within `w` steps (less near the ends of an open run, which stay). */
const steadied = (pts, w, ring) => {
  const n = pts.length; if (w < 1 || n < 3) return pts;
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    const k = ring ? w : Math.min(w, i, n - 1 - i);
    if (!k) { out[i] = pts[i]; continue; }
    let x = 0; let y = 0; let sum = 0;
    for (let j = -k; j <= k; j++) { const q = pts[ring ? ((i + j) % n + n) % n : i + j]; const m = k + 1 - (j < 0 ? -j : j); x += q.x * m; y += q.y * m; sum += m; }
    out[i] = { x: x / sum, y: y / sum };
  }
  return out;
};

/** The tops and bottoms of a series that stand out by more than `prom`: places in it. */
const turnsIn = (v, prom) => {
  const out = []; let dir = 0; let best = 0; const n = v.length;
  for (let i = 1; i < n; i++) {
    if (!dir) { if (v[i] - v[0] > prom) { dir = 1; best = i; } else if (v[0] - v[i] > prom) { dir = -1; best = i; } continue; }
    if (dir > 0 ? v[i] >= v[best] : v[i] <= v[best]) { best = i; continue; }
    if (Math.abs(v[i] - v[best]) > prom) { out.push(best); dir = -dir; best = i; }
  }
  // the middle of a flat top, not its end
  return out.map((i) => { let a = i; let b = i; while (a > 0 && Math.abs(v[a - 1] - v[i]) < prom * 0.02) a--; while (b < n - 1 && Math.abs(v[b + 1] - v[i]) < prom * 0.02) b++; return Math.round((a + b) / 2); });
};

/** A fitted curve whose handles go past the place where their lines cross is wound up: they are cut back to just short of it. Returns the curve, or null when it was fine. */
const tamed = (P) => {
  const u = sub(P[1], P[0]); const v = sub(P[2], P[3]); const X = crossing(P[0], u, P[3], v);
  if (!X || X.s <= 1e-6 || X.k <= 1e-6 || (X.s >= 1.03 && X.k >= 1.03)) return null;
  const a = Math.min(1, X.s * 0.96); const b = Math.min(1, X.k * 0.96);
  return [P[0], { x: P[0].x + u.x * a, y: P[0].y + u.y * a }, { x: P[3].x + v.x * b, y: P[3].y + v.y * b }, P[3]];
};
/**
 * Cubics through pts[lo…hi] that leave along t1 and arrive against t2, within `tol`; cut where the worst place is when
 * one will not do. `free1`, `free2`: that end is a corner or the line's end, so a straight stretch may leave it any way;
 * at a smooth join a straight stretch is only right when it runs the way the curve beside it does.
 */
const fitSection = (pts, lo, hi, t1, t2, tol, depth, out, free1, free2) => {
  const a = pts[lo]; const b = pts[hi]; const count = hi - lo + 1;
  if (count < 3) { out.push({ P: [a, b], line: true }); return; }
  const chord = unit(sub(b, a)); let bow = 0;
  for (let i = lo + 1; i < hi; i++) { const d = Math.abs((pts[i].x - a.x) * chord.y - (pts[i].y - a.y) * chord.x); if (d > bow) bow = d; }
  const mayBeLine = (free1 || dot(chord, t1) > 0.9995) && (free2 || dot(chord, t2) < -0.9995);
  if (bow <= tol * 0.5 && mayBeLine) { out.push({ P: [a, b], line: true }); return; }
  const run = pts.slice(lo, hi + 1); const fit = fitCubic(run, t1, t2, 4);
  const calm = tamed(fit.P); if (calm) { fit.P = calm; fit.far = farFrom(calm, run); }
  if (fit.far <= tol || depth >= 6 || count < 8) {
    // handles that hardly leave the chord: a straight line says the same
    const off = (h) => Math.abs((h.x - a.x) * chord.y - (h.y - a.y) * chord.x);
    out.push(mayBeLine && off(fit.P[1]) <= 1 && off(fit.P[2]) <= 1 && fit.far <= tol ? { P: [a, b], line: true } : { P: fit.P, line: false }); return;
  }
  const m = lo + Math.max(3, Math.min(count - 4, fit.at)); const k = Math.min(3, m - lo, hi - m);
  const way = unit(sub(pts[m + k], pts[m - k]));
  fitSection(pts, lo, m, t1, { x: -way.x, y: -way.y }, tol, depth + 1, out, free1, false); const from = out.length;
  fitSection(pts, m, hi, way, t2, tol, depth + 1, out, false, free2); out[from].smooth = true;
};

/**
 * One run of the line, from a corner (or an end) to the next, as stretches. `first` and `last` say how it begins and
 * ends: { way } a direction that is given (of length one, in the run's direction), or nothing for a free end.
 */
const fitRun = (pts, tol, prom, step, first, last) => {
  const n = pts.length; const out = [];
  if (n < 2) return out;
  const far = Math.max(2, Math.round(Math.max(3 * tol, 4 * step) / step));
  const free = (i, d) => { const j = Math.max(0, Math.min(n - 1, i + d * Math.min(far, Math.max(1, Math.floor((n - 1) / 3))))); return unit(sub(pts[j], pts[i])); };
  // points at the leftmost, rightmost, highest and lowest places, with upright and level handles
  const marks = [];
  const least = Math.max(2, Math.round((2.5 * tol) / step));
  [['x', 0, 1], ['y', 1, 0]].forEach(([axis, wx, wy]) => turnsIn(pts.map(p => p[axis]), prom).forEach((i) => {
    if (i < least || i > n - 1 - least) return;
    const k = Math.min(far, i, n - 1 - i); const d = sub(pts[i + k], pts[i - k]); const s = Math.sign(d.x * wx + d.y * wy) || 1;
    marks.push({ i, way: { x: wx * s, y: wy * s } });
  }));
  marks.sort((a, b) => a.i - b.i);
  const cuts = [{ i: 0, way: first?.way || null, smooth: false }];
  marks.forEach((m) => { if (m.i - cuts[cuts.length - 1].i >= least) cuts.push({ ...m, smooth: true }); });
  cuts.push({ i: n - 1, way: last?.way || null });
  for (let c = 0; c + 1 < cuts.length; c++) {
    const a = cuts[c]; const b = cuts[c + 1]; const from = out.length;
    const t1 = a.way || free(a.i, 1); const back = b.way ? { x: -b.way.x, y: -b.way.y } : free(b.i, -1);
    fitSection(pts, a.i, b.i, t1, back, tol, 0, out, !a.way, !b.way);
    if (a.smooth && out[from]) out[from].smooth = true;
  }
  return out;
};

/** What the value sets: how far the curve may stray, how much shake is taken out, how much a top must stand out. */
const settings = (L, clean) => {
  const c = Math.max(0, Math.min(1, Number(clean) || 0));
  const tol = L.unit * 0.5 * 8 ** c;
  return { tol, w: Math.round((L.unit * (0.4 + 13 * c * c)) / L.step), prom: Math.max(1.5 * tol, 2 * L.unit) };
};

/** The prepared line as stretches (not rounded). `ends`: directions given for the two ends of an open line. */
const piecesFor = (L, clean, ends = null) => {
  const { tol, w, prom } = settings(L, clean); const { pts, step, closed, corners } = L; const n = pts.length; const out = [];
  const add = (run, first, last, sharp) => { const made = fitRun(run, tol, prom, step, first, last); if (made.length && !sharp) made[0].smooth = true; out.push(...made); };
  if (closed && !corners.length) {
    // one sweep all the way round: begun at its leftmost place, where it runs upright
    const soft = steadied(pts, w, true); let k = 0; soft.forEach((p, i) => { if (p.x < soft[k].x) k = i; });
    const run = Array.from({ length: n + 1 }, (_, i) => soft[(k + i) % n]);
    const d = sub(run[Math.min(3, n - 1)], run[n - Math.min(3, n - 1)]); const way = { x: 0, y: Math.sign(d.y) || 1 };
    add(run, { way }, { way }, false);
  } else if (closed) {
    corners.forEach((from, i) => { const span = ((corners[(i + 1) % corners.length] - from + n) % n) || n; add(steadied(Array.from({ length: span + 1 }, (_, j) => pts[(from + j) % n]), w, false), null, null, true); });
  } else {
    const cuts = [0, ...corners.filter(i => i > 0 && i < n - 1), n - 1];
    cuts.slice(1).forEach((to, i) => add(steadied(pts.slice(cuts[i], to + 1), w, false), i === 0 ? ends?.[0] : null, to === n - 1 ? ends?.[1] : null, true));
  }
  // two straight stretches in one line are one; a point is smooth only where the line really runs on through it
  const leaves = (s) => (s.line ? unit(sub(s.P[1], s.P[0])) : unit(wayAt(s.P, 0))); const arrives = (s) => (s.line ? unit(sub(s.P[1], s.P[0])) : unit(wayAt(s.P, 1)));
  for (let i = out.length - 1; i > 0; i--) { const a = out[i - 1]; const b = out[i]; if (a.line && b.line && b.smooth && dot(arrives(a), leaves(b)) > 0.9986) out.splice(i - 1, 2, { P: [a.P[0], b.P[1]], line: true, smooth: a.smooth }); }
  out.forEach((s, i) => { if (!s.smooth) return; const prev = i > 0 ? out[i - 1] : closed ? out[out.length - 1] : null; if (!prev || prev === s || dot(arrives(prev), leaves(s)) < 0.995) s.smooth = false; });
  // stretches as the contour holds them: each begins at a point on the curve that knows whether it is smooth
  return out.map(s => ({ line: s.line, P: [{ x: s.P[0].x, y: s.P[0].y, on: true, ...(s.smooth ? { smooth: true } : {}) }, ...s.P.slice(1)] }));
};
/** Stretches that whole units leave with no length go. */
const whole = (pieces, round) => (round ? pieces.filter(s => Math.round(s.P[0].x) !== Math.round(s.P[s.P.length - 1].x) || Math.round(s.P[0].y) !== Math.round(s.P[s.P.length - 1].y) || (!s.line && pieces.length < 3)) : pieces);

/**
 * The hand's raw line as a contour.
 * @param {{x:number,y:number}[]} raw  the places the pointer went through, in font units (keep this array: what is
 *   worked out for it is remembered by it)
 * @param {number} clean  0 Faithful … 1 Clean
 * @param {object} [opts]
 * @param {'near'|'always'|'never'} [opts.close]  'near' (default): the shape is closed when its ends are near each
 *   other, else the line stays open (sketch layers); 'always': ink, closed whatever the ends do; 'never': open
 * @param {number} [opts.unit]  one pixel of the screen in font units at the time of drawing: pass it, the tolerances are
 *   counted in it (default: the line's size / 300, at least one unit, which is too fine for a short line drawn zoomed out)
 * @param {number} [opts.gap]   how near the ends must be to close, in units (default: 8 px or 6 % of the line's length)
 * @returns {{ contour, closed, nodes, points } | null}  `nodes`: points on the curve, `points`: all of them; null for
 *   a line of fewer than two places
 */
export const refitLine = (raw, clean = 0.5, { close = 'near', unit: u = 0, gap = 0, round = true } = {}) => {
  const L = raw?.length > 1 ? preparedFor(raw, close, u, gap) : null; if (!L) return null;
  const pieces = whole(piecesFor(L, clean), round); if (!pieces.length) return null;
  const contour = fromPieces(pieces, L.closed, round);
  return { contour, closed: L.closed, nodes: contour.reduce((s, p) => s + (p.on ? 1 : 0), 0), points: contour.length };
};
/** Whether `refitLine` will close this line (with `close: 'near'`): for showing it before the hand lifts. */
export const willClose = (raw, opts = {}) => !!(raw?.length > 1 && preparedFor(raw, opts.close || 'near', opts.unit || 0, opts.gap || 0)?.closed);
/** The corners the hand meant, as places: the same at every setting. */
export const cornersMeant = (raw, opts = {}) => { const L = raw?.length > 1 ? preparedFor(raw, opts.close || 'near', opts.unit || 0, opts.gap || 0) : null; return L ? L.corners.map(i => ({ x: L.pts[i].x, y: L.pts[i].y })) : []; };

const lineOf = (pieces, from, to, m, closed, round = false) => {
  // the places along the contour from (stretch, t) `from` forwards to `to`
  const out = []; const put = (P, t0, t1) => { const Q = P.length === 4 ? part(P, t0, t1) : [lerp(P[0], P[1], t0), lerp(P[0], P[1], t1)]; for (let j = 0; j <= 6; j++) { const t = j / 6; out.push(Q.length === 4 ? { x: (1 - t) ** 3 * Q[0].x + 3 * (1 - t) ** 2 * t * Q[1].x + 3 * (1 - t) * t * t * Q[2].x + t ** 3 * Q[3].x, y: (1 - t) ** 3 * Q[0].y + 3 * (1 - t) ** 2 * t * Q[1].y + 3 * (1 - t) * t * t * Q[2].y + t ** 3 * Q[3].y } : lerp(Q[0], Q[1], t)); } };
  if (from.k === to.k && from.t <= to.t && !round) { put(pieces[from.k].P, from.t, to.t); return out; }
  if (!closed && from.k > to.k) return out;
  put(pieces[from.k].P, from.t, 1);
  for (let k = (from.k + 1) % m; k !== to.k; k = (k + 1) % m) put(pieces[k].P, 0, 1);
  put(pieces[to.k].P, 0, to.t);
  return out;
};
const lengthOfLine = (pts) => { let s = 0; for (let i = 1; i < pts.length; i++) s += dist(pts[i], pts[i - 1]); return s; };
const spread = (pts, count) => { const total = lengthOfLine(pts) || 1; const out = [pts[0]]; let s = 0; let i = 1; for (let k = 1; k < count; k++) { const want = (total * k) / (count - 1); while (i < pts.length - 1 && s + dist(pts[i], pts[i - 1]) < want) { s += dist(pts[i], pts[i - 1]); i++; } const d = dist(pts[i], pts[i - 1]) || 1; out.push(lerp(pts[i - 1], pts[i], Math.max(0, Math.min(1, (want - s) / d)))); } return out; };
const meanApart = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += dist(a[i], b[i]); return s / a.length; };

/**
 * Replace a piece of a contour by a newly drawn line. The line must begin and end near the contour (within `reach`);
 * it replaces the piece between those two places: the shorter way round, unless the new line plainly follows the
 * longer one. Where the old curve was smooth and the new line leaves along it, the join is smooth. The rest of the
 * contour keeps its points exactly (the same objects); only a stretch that is cut gets new handles for the part of
 * it that stays, and a line that begins near a point begins AT that point, so nothing is cut there.
 * @param {object[]} contour
 * @param {{x:number,y:number}[]} raw  the new line, either way round
 * @param {object} [opts]  reach (units; default 4 % of the contour's size, at least 12), clean (0…1, as in refitLine),
 *   unit (one screen pixel in font units; default the contour's size / 300), closed, round
 * @returns {{ contour, from, to, way, nodes } | null}  `from`, `to`: the places in the new contour of the two joins;
 *   `way`: 'short' or 'long'; null when the line does not begin and end on the contour
 */
export const redrawPiece = (contour, raw, { closed = true, reach = 0, clean = 0.5, unit: u = 0, round = true } = {}) => {
  const pieces = piecesOf(contour, closed); const m = pieces.length;
  if (!m || !raw || raw.length < 2) return null;
  let line = raw.map(p => ({ x: p.x, y: p.y }));
  let x0 = Infinity; let x1 = -Infinity; let y0 = Infinity; let y1 = -Infinity; contour.forEach((p) => { if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y; });
  const across = Math.hypot(x1 - x0, y1 - y0);
  if (!(reach > 0)) reach = Math.max(12, across * 0.04);
  if (!(u > 0)) u = Math.max(1, across / 300); // (the shape's size, not the short line's)
  const hitA = nearestOnPieces(pieces, line[0], reach); const hitB = nearestOnPieces(pieces, line[line.length - 1], reach);
  if (!hitA || !hitB) return null;
  // a join near a point of the contour is made at that point
  const snap = Math.max(2, reach * 0.25);
  const place = (hit) => { const P = pieces[hit.k].P; const end = P[P.length - 1]; const q = { x: hit.x, y: hit.y }; return dist(q, P[0]) <= snap ? { k: hit.k, t: 0 } : dist(q, end) <= snap ? { k: hit.k, t: 1 } : { k: hit.k, t: hit.t }; };
  let A = place(hitA); let B = place(hitB);
  const pos = (h) => h.k + h.t;
  let way = 'short'; const same = A.k === B.k && Math.abs(A.t - B.t) < 1e-9; // it ends where it began: nothing between the two places one way, everything the other
  if (closed) {
    const fwd = lineOf(pieces, A, B, m, true); const bwd = lineOf(pieces, B, A, m, true, same).reverse(); // both from A to B
    const lf = lengthOfLine(fwd); const lb = lengthOfLine(bwd); const mine = spread(line, 16);
    const df = meanApart(mine, spread(fwd.length > 1 ? fwd : [fwd[0] || line[0], fwd[0] || line[0]], 16)); const db = meanApart(mine, spread(bwd.length > 1 ? bwd : [bwd[0] || line[0], bwd[0] || line[0]], 16));
    let back = lb < lf; // the shorter way round…
    if (back ? df < db * 0.6 : db < df * 0.6) { back = !back; way = 'long'; } // …unless the new line goes the other way
    if (back) { line = line.reverse(); [A, B] = [B, A]; }
  } else if (pos(A) > pos(B)) { line = line.reverse(); [A, B] = [B, A]; }
  if (!closed && pos(B) - pos(A) < 1e-6) return null;
  // the same place said from the stretch it begins: A as the end of what stays before it, B as the start of what stays after
  if (A.t >= 1 && (closed || A.k < m - 1)) A = { k: (A.k + 1) % m, t: 0 };
  if (B.t >= 1 && (closed || B.k < m - 1)) B = { k: (B.k + 1) % m, t: 0 };
  const curve = (s) => (s.P.length === 4 ? s.P : [s.P[0], lerp(s.P[0], s.P[1], 1 / 3), lerp(s.P[0], s.P[1], 2 / 3), s.P[1]]);
  const spot = (h) => { const P = curve(pieces[h.k]); const t = h.t; const v = 1 - t; return t <= 0 ? P[0] : t >= 1 ? P[3] : { x: v * v * v * P[0].x + 3 * v * v * t * P[1].x + 3 * v * t * t * P[2].x + t * t * t * P[3].x, y: v * v * v * P[0].y + 3 * v * v * t * P[1].y + 3 * v * t * t * P[2].y + t * t * t * P[3].y }; };
  const pa = spot(A); const pb = spot(B);
  // how the old curve arrives at A and leaves B, and whether it was smooth there
  const before = A.t > 0 ? pieces[A.k] : closed || A.k > 0 ? pieces[(A.k - 1 + m) % m] : null;
  const wayIn = before ? unit(wayAt(curve(before), A.t > 0 ? A.t : 1)) : null;
  const after = B.t < 1 ? pieces[B.k] : null; const wayOut = after ? unit(wayAt(curve(after), B.t)) : null;
  const wasSmooth = (h, node) => (h.t > 0 && h.t < 1) || !!node.smooth || (() => { const prev = closed || h.k > 0 ? pieces[(h.k - 1 + m) % m] : null; return !!prev && angleBetween(wayAt(curve(prev), 1), wayAt(curve(pieces[h.k]), 0)) <= 3; })();
  // the new line laid on the two places
  const total = lengthOfLine(line) || 1; const ea = sub(pa, line[0]); const eb = sub(pb, line[line.length - 1]); let s = 0;
  line = line.map((p, i) => { if (i) s += dist(p, line[i - 1]); const f = s / total; return { x: p.x + ea.x * (1 - f) + eb.x * f, y: p.y + ea.y * (1 - f) + eb.y * f }; });
  const L = prepare(line, 'never', u, 0); if (!L) return null;
  const start = unit(sub(L.pts[Math.min(L.pts.length - 1, Math.max(1, Math.round(4 * L.unit / L.step)))], L.pts[0]));
  const end = unit(sub(L.pts[L.pts.length - 1], L.pts[Math.max(0, L.pts.length - 1 - Math.max(1, Math.round(4 * L.unit / L.step)))]));
  const smoothA = !!wayIn && wasSmooth(A, pieces[A.k].P[0]) && dot(start, wayIn) > Math.cos(35 * RAD);
  const smoothB = !!wayOut && wasSmooth(B, pieces[B.k].P[0]) && dot(end, wayOut) > Math.cos(35 * RAD);
  const fresh = whole(piecesFor(L, clean, [smoothA ? { way: wayIn } : null, smoothB ? { way: wayOut } : null]), false);
  if (!fresh.length) return null;
  const nodeA = A.t <= 0 && !!pieces[A.k].P[0].smooth === smoothA ? pieces[A.k].P[0] : { x: pa.x, y: pa.y, on: true, ...(smoothA ? { smooth: true } : {}) };
  const nodeB = B.t <= 0 && !!pieces[B.k].P[0].smooth === smoothB ? pieces[B.k].P[0] : B.t >= 1 ? pieces[B.k].P[pieces[B.k].P.length - 1] : { x: pb.x, y: pb.y, on: true, ...(smoothB ? { smooth: true } : {}) };
  fresh[0] = { ...fresh[0], P: [nodeA, ...fresh[0].P.slice(1)] };
  const z = fresh.length - 1; fresh[z] = { ...fresh[z], P: [...fresh[z].P.slice(0, -1), nodeB] };
  // what stays: from B forwards to A, its points as they are
  const cut = (s, t0, t1) => { // a stretch between two of its places; whole when nothing is cut off
    if (t0 <= 0 && t1 >= 1) return s;
    if (s.P.length === 2) return { line: true, P: [t0 <= 0 ? s.P[0] : nodeB, t1 >= 1 ? s.P[1] : nodeA] };
    const Q = part(s.P, t0, t1); return { line: false, P: [t0 <= 0 ? s.P[0] : nodeB, { ...Q[1], on: false, cubic: true }, { ...Q[2], on: false, cubic: true }, t1 >= 1 ? s.P[3] : nodeA] };
  };
  const stay = []; const withStart = (s, node) => (s.P[0] === node ? s : { ...s, P: [node, ...s.P.slice(1)] });
  let made;
  if (closed) {
    if (B.k === A.k && B.t <= A.t && !(same && way === 'short')) { if (A.t - B.t > 1e-9) stay.push(cut(pieces[B.k], B.t, A.t)); }
    else {
      if (B.t < 1) stay.push(cut(pieces[B.k], B.t, 1));
      for (let k = (B.k + 1) % m; k !== A.k; k = (k + 1) % m) stay.push(pieces[k]);
      if (A.t > 0) stay.push(cut(pieces[A.k], 0, A.t));
    }
    if (stay.length) stay[0] = withStart(stay[0], nodeB);
    // begun again at the contour's own first point when it is still there (as itself, or as a join made at it)
    const all = [...stay, ...fresh]; const first = A.k === 0 && A.t <= 0 ? nodeA : B.k === 0 && B.t <= 0 ? nodeB : pieces[0].P[0]; const at0 = all.findIndex(q => q.P[0] === first);
    made = at0 > 0 ? [...all.slice(at0), ...all.slice(0, at0)] : all;
  } else {
    const head = [...pieces.slice(0, A.k), ...(A.t > 0 ? [cut(pieces[A.k], 0, A.t)] : [])];
    const tail = B.k >= m ? [] : [...(B.t < 1 ? [withStart(cut(pieces[B.k], B.t, 1), nodeB)] : []), ...pieces.slice(B.k + 1)];
    made = [...head, ...fresh, ...tail];
  }
  const out = []; const starts = new Map();
  made.forEach((q) => { starts.set(q.P[0], out.length); out.push(nodeOf(q.P[0], round)); if (q.P.length === 4) out.push(handleOf(q.P[1], round), handleOf(q.P[2], round)); });
  if (!closed) { const lastP = made[made.length - 1].P; starts.set(lastP[lastP.length - 1], out.length); out.push(nodeOf(lastP[lastP.length - 1], round)); }
  // (a line that went all the way round and ended where it began is the whole contour: one join)
  const from = starts.get(nodeA) ?? -1;
  return { contour: out, from, to: starts.get(nodeB) ?? (closed && !stay.length ? from : -1), way, nodes: out.reduce((c, p) => c + (p.on ? 1 : 0), 0) };
};
