// What the canvas does to points and curves, as plain functions on the letter's contours and the chosen points
// (keys "contour:point"). They hand the work to the pen's helpers (penOps.js, curveOps.js), which know one contour
// of lines and cubic curves; a contour with TrueType's quadratic curves keeps the older helpers, so that a click
// never turns it into cubics.

import { deletePoints, explicitImplied, keyOf, parseKey } from '../fontlab/editorOps';
import { setPointType } from '../fontlab/engine/drawTools';
import { harmonize, balance, cleanUp, addExtrema } from '../fontlab/engine/contourOps';
import { addPoint, deletePoint, dragSegment, nearestOnContour, setPointKind } from '../fontlab/engine/penOps';
import { curveProblems, fixProblem, nudgeTension, smoothIt, tensionOf, tidy, tensionsOf } from '../fontlab/engine/curveOps';
import { nearestT, piecesOf } from '../fontlab/engine/curveMath';

/** Whether a contour is made of lines and cubic curves only (what the pen's helpers work on as it is). */
export const cubicOnly = (c) => !!c && c.every(p => p.on || p.cubic);
const one = (contours, ci, c) => contours.map((x, i) => (i === ci ? c : x));
const picked = (sel) => { const by = new Map(); sel.forEach((k) => { const [ci, pi] = parseKey(k); by.set(ci, [...(by.get(ci) || []), pi]); }); return by; };
/** The chosen points of contour `ci` as a set of places, or null when none of it is chosen (then all of it is meant). */
const placesOf = (sel, ci) => { if (!sel?.size) return null; const s = new Set(); sel.forEach((k) => { const [c, p] = parseKey(k); if (c === ci) s.add(p); }); return s.size ? s : undefined; };
const onCount = (cs) => cs.reduce((a, c) => a + c.filter(p => p.on).length, 0);

/** The place on the outline nearest to `p`, among the contours of `set` (null: all): { ci, i, t, x, y, d, line } or null. */
export const nearestOnOutline = (contours, p, reach = Infinity, set = null) => {
  let best = null;
  contours.forEach((c, ci) => {
    if (!c.length || (set && !set.has(ci)) || !cubicOnly(c)) return;
    const hit = nearestOnContour(c, p, { reach: best ? best.d : reach }); if (hit && (!best || hit.d < best.d)) best = { ci, ...hit };
  });
  return best;
};

/** A point added on contour `ci` at stretch `i`, place `t`; the shape stays. @returns {{ contours, key } | null} */
export const addPointAt = (contours, ci, i, t) => {
  const got = cubicOnly(contours[ci]) ? addPoint(contours[ci], i, Math.max(0.02, Math.min(0.98, t))) : null;
  return got ? { contours: one(contours, ci, got.contour), key: keyOf(ci, got.at) } : null;
};

/** The handles at these places drawn in to their own points; a stretch left with none is a line. A contour of cubic curves. */
const drawIn = (c, places) => {
  const n = c.length; const gone = new Set(places.filter(pi => c[pi] && !c[pi].on)); if (!gone.size) return c;
  const next = c.slice(); const at = (k) => ((k % n) + n) % n; const same = (p, q) => p.x === q.x && p.y === q.y;
  gone.forEach((pi) => { const base = c[at(pi - 1)].on ? at(pi - 1) : at(pi + 1); next[pi] = { ...c[pi], x: c[base].x, y: c[base].y }; if (c[base].smooth) next[base] = { ...c[base], smooth: undefined }; });
  const left = next.filter((p, i) => { if (p.on) return true; const first = next[at(i - 1)].on ? i : at(i - 1); return !(same(next[first], next[at(first - 1)]) && same(next[at(first + 1)], next[at(first + 2)])); });
  return left.length < 3 ? c : left; // (two points and a line hold no ink)
};

/**
 * Chosen points taken away with the curve kept: the two stretches beside a point become one that runs as the old
 * ones did. Handles that are chosen by themselves are drawn in (the stretch becomes straight at that end).
 * A contour that would be left with nothing to hold goes whole.
 * @returns {{ contours, removed, far }}  how many points on the curve went, and how far the curve moved at most
 */
export const removePoints = (contours, sel) => {
  const by = picked(sel); let removed = 0; let far = 0; let drawn = false; const out = [];
  contours.forEach((c, ci) => {
    const mine = by.get(ci); if (!mine) { out.push(c); return; }
    const ons = mine.filter(pi => c[pi]?.on).sort((a, b) => b - a); const all = c.filter(p => p.on).length;
    if (all ? ons.length >= all : mine.length >= c.length) { removed += all || 1; return; } // every point of it: the shape goes (a round shape of TrueType can be all control points)
    if (!ons.length && cubicOnly(c)) { const left = drawIn(c, mine); drawn ||= left !== c; out.push(left); return; }
    if (!cubicOnly(c)) { const left = deletePoints([c], new Set(mine.map(pi => keyOf(0, pi)))); removed += ons.length; drawn ||= left[0] !== c; out.push(...left); return; }
    let now = c; let stuck = 0;
    ons.forEach((pi) => { const res = deletePoint(now, pi); if (res.removed) { now = res.contour; removed++; far = Math.max(far, res.far); } else stuck++; });
    if (stuck && stuck === ons.length) { out.push(c); return; }
    out.push(now);
  });
  return { contours: removed || drawn || out.length !== contours.length ? out : contours, removed, far };
};

/** Corner ↔ smooth for one point (a double click). A smooth point gets its handles in one line. @returns {{ contours, key, smooth }} */
export const togglePointAt = (contours, key) => {
  const [ci, pi] = parseKey(key); const c = contours[ci]; const p = c?.[pi]; if (!p?.on) return { contours, key, smooth: !!p?.smooth };
  if (!cubicOnly(c)) return { contours: setPointType(contours, new Set([key]), !p.smooth), key, smooth: !p.smooth };
  const res = setPointKind(c, pi, p.smooth ? 'corner' : 'smooth');
  return { contours: one(contours, ci, res.contour), key: keyOf(ci, res.at), smooth: res.smooth };
};
/** Every chosen point on the curve made smooth or a corner. */
export const setKindOf = (contours, sel, smooth) => {
  const by = picked(sel); let out = contours;
  by.forEach((mine, ci) => {
    const c = out[ci]; if (!c) return;
    if (!cubicOnly(c)) { out = setPointType(out, new Set(mine.map(pi => keyOf(ci, pi))), smooth); return; }
    // (from the last place down: a corner that gets handles makes the list longer behind it)
    let now = c; mine.filter(pi => c[pi]?.on).sort((a, b) => b - a).forEach((pi) => { now = setPointKind(now, pi, smooth ? 'smooth' : 'corner').contour; });
    if (now !== c) out = one(out, ci, now);
  });
  return out;
};

/**
 * The curves the chosen points and handles belong to, each with the line between its two handles: [{ ci, i, P, a, b, mid, percent }].
 * `percent`: how far the handles reach towards the place where they would meet, the two together (55 is a circle, more is squarer).
 */
export const tensionLines = (contours, sel, { most = 4, set = null } = {}) => {
  if (!sel?.size) return [];
  const out = [];
  picked(sel).forEach((mine, ci) => {
    const c = contours[ci]; if (!c || (set && !set.has(ci)) || !cubicOnly(c)) return; const n = c.length;
    piecesOf(c, true).forEach((s) => {
      if (s.line || ![0, 1, 2, 3].some(j => mine.includes((s.i + j) % n))) return;
      const T = tensionOf(s.P); if (!T || T.t1 > 1.2 || T.t2 > 1.2) return;
      out.push({ ci, i: s.i, P: s.P, a: s.P[1], b: s.P[2], mid: { x: (s.P[1].x + s.P[2].x) / 2, y: (s.P[1].y + s.P[2].y) / 2 }, percent: Math.round((T.t1 + T.t2) * 50) });
    });
  });
  return out.length > most ? [] : out; // (many at once would hide the letter)
};
/**
 * A curve made rounder or squarer by its handle line: `line` as `tensionLines` gave it, pulled from `from` to `to`.
 * The handles keep their directions and stay in proportion, so a smooth point stays smooth. @returns {contours | null}
 */
export const pullTension = (contours, line, from, to) => {
  const c = contours[line.ci]; const [A, , , D] = line.P; const T = tensionOf(line.P); if (!c || !T) return null;
  const mx = T.x - (A.x + D.x) / 2; const my = T.y - (A.y + D.y) / 2; const long = mx * mx + my * my; if (long < 1) return null;
  const was = (T.t1 + T.t2) / 2; const now = was + ((to.x - from.x) * mx + (to.y - from.y) * my) / long;
  const f = Math.max(0.1 / was, Math.min(1 / Math.max(T.t1, T.t2), now / was)); if (!(f > 0)) return null;
  const n = c.length; const at = (p, end, k) => ({ ...p, x: Math.round(end.x + (T.x - end.x) * k), y: Math.round(end.y + (T.y - end.y) * k) });
  const next = c.slice(); next[(line.i + 1) % n] = at(c[(line.i + 1) % n], A, T.t1 * f); next[(line.i + 2) % n] = at(c[(line.i + 2) % n], D, T.t2 * f);
  return one(contours, line.ci, next);
};

/**
 * The weak spots of the whole letter, the worst of each shape first: { spots: [{ ci, kind, label, at, i, fix }] (at most `most`), all: how many }.
 */
export const weakSpots = (contours, { most = 3, upm = 1000, set = null } = {}) => {
  const by = contours.map((c, ci) => (c.length > 2 && (!set || set.has(ci)) && cubicOnly(c) ? curveProblems(c, { most: Infinity, upm }).map(q => ({ ...q, ci })) : []));
  const spots = []; const deep = Math.max(0, ...by.map(l => l.length));
  for (let k = 0; k < deep && spots.length < most; k++) by.forEach((l) => { if (l[k] && spots.length < most) spots.push(l[k]); });
  return { spots, all: by.reduce((a, l) => a + l.length, 0) };
};
/** One weak spot mended. @returns {contours | null}  null when nothing could be changed */
export const mendSpot = (contours, spot) => { const c = contours[spot.ci]; const next = c && fixProblem(c, spot); return next && next !== c && next.length > 2 && JSON.stringify(next) !== JSON.stringify(c) ? one(contours, spot.ci, next) : null; };

/** A stretch pulled by a place on it (the contour as it was when the drag began, the whole way since). @returns {contours | null} */
export const bendStretch = (contours, ci, i, t, dx, dy) => {
  const got = cubicOnly(contours[ci]) ? dragSegment(contours[ci], i, t, dx, dy) : null;
  return got ? one(contours, ci, got.contour) : null;
};

/**
 * A point slid along its own curve to the place nearest `to`. The point is set anew on the stretch it slides onto
 * (that side of it keeps its curve exactly) and the old point goes, the curve kept (`removePoints`). Its neighbours
 * stay where they are.
 * @returns {{ contours, key, far } | null}  `far`: how far the curve moved at most; null when the point cannot slide
 */
export const slidePoint = (contours, ci, pi, to) => {
  const c = contours[ci]; const p = c?.[pi]; if (!cubicOnly(c) || !p?.on) return null;
  const pieces = piecesOf(c); const k = pieces.findIndex(s => s.i === pi); if (k < 0 || pieces.length < 3) return null;
  const after = pieces[k]; const before = pieces[(k - 1 + pieces.length) % pieces.length];
  const ha = nearestT(after.P, to); const hb = nearestT(before.P, to); const onto = ha.d <= hb.d ? after : before; const t = (onto === after ? ha : hb).t;
  if ((onto === after && t < 0.04) || (onto === before && t > 0.96)) return { contours, key: keyOf(ci, pi), far: 0 }; // (it is there already)
  const got = addPoint(c, onto.i, Math.max(0.04, Math.min(0.96, t))); if (!got) return null;
  const fresh = got.contour[got.at]; let old = got.contour.indexOf(p); if (old < 0) old = got.contour.findIndex((q, i) => i !== got.at && q.on && q.x === p.x && q.y === p.y);
  const res = old < 0 ? null : deletePoint(got.contour, old); if (!res?.removed) return null;
  let at = res.contour.indexOf(fresh); if (at < 0) at = res.contour.findIndex(q => q.on && q.x === fresh.x && q.y === fresh.y);
  return at < 0 ? null : { contours: one(contours, ci, res.contour), key: keyOf(ci, at), far: res.far };
};

const corner = (p) => ({ x: p.x, y: p.y, on: true });
/**
 * A shape split in two along the straight line between two chosen points of it: both halves are closed shapes.
 * @returns {{ contours, at: [number, number] } | null}  null unless exactly two points on the curve of one contour are chosen and both halves hold ink
 */
export const splitBetween = (contours, sel) => {
  const by = picked(sel); if (by.size !== 1) return null;
  const [[ci, mine]] = [...by]; const c0 = contours[ci]; const ons = mine.filter(pi => c0[pi]?.on); if (ons.length !== 2) return null;
  const marks = ons.map(pi => c0[pi]); const c = cubicOnly(c0) ? c0 : explicitImplied(c0);
  const [a, b] = marks.map(m => c.indexOf(m)).sort((x, y) => x - y); if (a < 0 || b < 0) return null;
  const first = c.slice(a, b + 1); const second = [...c.slice(b), ...c.slice(0, a + 1)];
  if (first.length < 3 || second.length < 3) return null; // (two points joined by a straight line hold no ink)
  const ends = (part) => [corner(part[0]), ...part.slice(1, -1), corner(part[part.length - 1])];
  return { contours: [...contours.slice(0, ci), ends(first), ends(second), ...contours.slice(ci + 1)], at: [ci, ci + 1] };
};

const crosses = (p1, p2, p3, p4) => {
  const d = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  const d1 = d(p3, p4, p1); const d2 = d(p3, p4, p2); const d3 = d(p1, p2, p3); const d4 = d(p1, p2, p4);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
};
/** Whether two places of a contour are neighbours on the curve; gives [from, to] in the contour's own order. */
const inOrder = (c, i, j) => {
  const n = c.length; const next = (k) => { let q = (k + 1) % n; while (!c[q].on) q = (q + 1) % n; return q; };
  return next(i) === j ? [i, j] : next(j) === i ? [j, i] : null;
};
/**
 * Two shapes joined into one: on each, two neighbouring points are chosen; the stretch between them goes and a
 * straight bridge is laid from shape to shape.
 * @returns {{ contours, at } | null}  null unless two neighbouring points on each of two contours are chosen
 */
export const joinShapes = (contours, sel) => {
  const by = picked(sel); if (by.size !== 2) return null;
  const [[ca, ma], [cb, mb]] = [...by].sort((x, y) => x[0] - y[0]);
  const prep = (ci, mine) => { const c0 = contours[ci]; const ons = mine.filter(pi => c0[pi]?.on); if (ons.length !== 2) return null; const marks = ons.map(pi => c0[pi]); const c = cubicOnly(c0) ? c0 : explicitImplied(c0); const o = inOrder(c, c.indexOf(marks[0]), c.indexOf(marks[1])); return o ? { c, from: o[0], to: o[1] } : null; };
  const A = prep(ca, ma); const B = prep(cb, mb); if (!A || !B) return null;
  // each shape from the point after the gap, all the way round to the point before it
  const round = ({ c, from, to }) => { const n = c.length; const out = []; for (let k = to; ; k = (k + 1) % n) { out.push(c[k]); if (k === from) break; } return out; };
  const ra = round(A); let rb = round(B);
  // the bridge must not cross itself: else the second shape is gone round the other way
  if (crosses(ra[ra.length - 1], rb[0], rb[rb.length - 1], ra[0])) rb = [...rb].reverse();
  const ends = (part) => [corner(part[0]), ...part.slice(1, -1), corner(part[part.length - 1])];
  const made = [...ends(ra), ...ends(rb)];
  return { contours: contours.flatMap((c, i) => (i === ca ? [made] : i === cb ? [] : [c])), at: ca };
};

/** The contours a selection means: those with a chosen point, or all (within `set`) when nothing is chosen. */
const meant = (contours, sel, set = null) => contours.map((_, ci) => ci).filter(ci => (!set || set.has(ci)) && contours[ci].length && (!sel?.size || placesOf(sel, ci)));

/**
 * "Smooth the curves": handles balanced and smooth joints made to bend alike on both sides, nothing moved further
 * than `most` units. @returns {{ contours, moved, left }}
 */
export const smoothCurves = (contours, sel = null, { most = 4, set = null } = {}) => {
  let moved = 0; let left = 0; let out = contours;
  meant(contours, sel, set).forEach((ci) => {
    const c = out[ci];
    if (!cubicOnly(c)) { const keys = sel?.size ? sel : null; const next = balance(harmonize(out, keys).contours, keys).contours[ci]; const n = next.filter((p, i) => p.x !== c[i].x || p.y !== c[i].y).length; if (n) { moved += n; out = one(out, ci, next); } return; }
    const res = smoothIt(c, { sel: placesOf(sel, ci) || null, most }); left += res.left;
    if (res.moved) { moved += res.moved; out = one(out, ci, res.contour); }
  });
  return { contours: out, moved, left };
};

/** Rounder (−1) or squarer (+1) curves. @returns {{ contours, changed, tension }}  `tension`: the mean of the curves meant, afterwards (0.55 a circle) */
export const roundness = (contours, sel = null, dir = 0, { set = null } = {}) => {
  let out = contours; let changed = 0; const all = [];
  meant(contours, sel, set).forEach((ci) => {
    const c = out[ci]; if (!cubicOnly(c)) return;
    const next = dir ? nudgeTension(c, dir, { sel: placesOf(sel, ci) || null }).contour : c;
    if (next !== c) { changed++; out = one(out, ci, next); }
    tensionsOf(next).forEach(T => all.push((T.t1 + T.t2) / 2));
  });
  return { contours: out, changed, tension: all.length ? all.reduce((a, b) => a + b, 0) / all.length : null };
};

/**
 * "Tidy": needless points go, straight curves become lines, nearly level handles are made level, extremes get
 * points. @returns {{ contours, before, after, moved, removed, added }}  counts of points on the curve
 */
export const tidyOutline = (contours, sel = null, { tolerance = 1.5, extremes = true, set = null } = {}) => {
  let out = contours; const sum = { before: 0, after: 0, moved: 0, removed: 0, added: 0 };
  meant(contours, sel, set).forEach((ci) => {
    const c = out[ci];
    if (!cubicOnly(c)) {
      const cleaned = cleanUp([c], { tolerance: Math.max(0.5, tolerance / 3) }); const more = extremes ? addExtrema(cleaned.contours) : { contours: cleaned.contours, added: 0 }; const next = more.contours[0] || c;
      sum.before += onCount([c]); if (!cleaned.removed && !more.added) { sum.after += onCount([c]); return; }
      sum.after += onCount([next]); out = one(out, ci, next); sum.removed += cleaned.removed; sum.added += more.added;
      return;
    }
    const res = tidy(c, { tolerance, extremes }); sum.before += res.before; sum.after += res.after;
    if (res.contour !== c) { out = one(out, ci, res.contour); sum.moved += res.moved || 0; sum.removed += res.removed || 0; sum.added += res.added || 0; }
  });
  return { contours: out, ...sum };
};

/** How far the curve may move for a place of the Simplify slider (0…100), in units of an em of `upm`. */
export const simplifyTolerance = (amount, upm = 1000) => (upm / 1000) * (0.5 + 11.5 * (Math.max(0, Math.min(100, amount)) / 100) ** 2);
/**
 * "Simplify": as few points as hold the shape within what the slider allows; corners stay, extremes keep their points.
 * @returns {{ contours, before, after }}  points on the curve in the contours meant, before and after
 */
export const simplifyOutline = (contours, sel = null, amount = 30, { upm = 1000, set = null } = {}) => {
  const res = tidyOutline(contours, sel, { tolerance: simplifyTolerance(amount, upm), set });
  return { contours: res.contours, before: res.before, after: res.after };
};
/** Points on the curve in the contours a selection means. */
export const pointsMeant = (contours, sel = null, set = null) => onCount(meant(contours, sel, set).map(ci => contours[ci]));

/** The tension of one curve (`near`: a place on it, as `nearestOnOutline` gives it), as a share, or null for a line or an S. */
export const tensionAt = (contours, near) => { const T = near && cubicOnly(contours[near.ci]) ? tensionsOf(contours[near.ci]).find(q => q.i === near.i) : null; return T ? (T.t1 + T.t2) / 2 : null; };
/** That tension given to the curve at `near`, or to every curve that is chosen when that one is among them. @returns {contours | null} null when nothing changes */
export const giveTension = (contours, near, tension, sel = null) => {
  const n = contours[near.ci]?.length; if (!n || !cubicOnly(contours[near.ci])) return null; const ends = [`${near.ci}:${near.i}`, `${near.ci}:${(near.i + 3) % n}`];
  const all = sel?.size > 2 && ends.every(k => sel.has(k)); let out = contours; const plan = new Map();
  if (all) sel.forEach((k) => { const [ci, pi] = k.split(':').map(Number); if (!plan.has(ci)) plan.set(ci, new Set()); plan.get(ci).add(pi); }); else plan.set(near.ci, new Set([near.i, (near.i + 1) % n, (near.i + 2) % n, (near.i + 3) % n]));
  plan.forEach((places, ci) => { const c = out[ci]; if (!c || !cubicOnly(c)) return; const next = c.slice(); let any = false; tensionsOf(c).forEach((T) => { if (!places.has(T.i) || !places.has((T.i + 3) % c.length)) return; const at = (k, end) => { const p = c[k]; const q = { ...p, x: Math.round(end.x + (T.x - end.x) * tension), y: Math.round(end.y + (T.y - end.y) * tension) }; if (q.x !== p.x || q.y !== p.y) any = true; next[k] = q; }; at((T.i + 1) % c.length, c[T.i]); at((T.i + 2) % c.length, c[(T.i + 3) % c.length]); }); if (any) out = out.map((x, i) => (i === ci ? next : x)); });
  return out === contours ? null : out;
};
/**
 * What follows a change of the outline by hand, in the same step: of the contours that changed, needless points and tiny
 * stretches go and extremes get points (`neat`), and curves bend alike on both sides of a smooth point (`even`).
 */
export const settled = (was, next, { even = false, neat = false, upm = 1000 } = {}) => {
  if ((!even && !neat) || was.length !== next.length) return next;
  const set = new Set(next.flatMap((c, i) => (c !== was[i] && c.length > 2 ? [i] : []))); if (!set.size) return next; let out = next;
  if (neat) out = tidyOutline(out, null, { tolerance: Math.max(0.5, upm / 1400), set }).contours;
  if (even) out = smoothCurves(out, null, { most: Math.max(8, upm / 25), set }).contours;
  return out.every(c => c.length > 2 || was.some(o => o === c)) ? out : next;
};

/** A handle set exactly level or upright, whichever it is nearer to, its length kept; across a smooth point the other handle turns with it. @returns {contours | null} null when it is so already */
export const squareHandle = (contours, key) => {
  const [ci, pi] = key.split(':').map(Number); const c = contours[ci]; if (!c || !cubicOnly(c) || c[pi]?.on !== false) return null; const n = c.length;
  const out = c[(pi + 1) % n].on ? -1 : 1; const k = (pi - out + n) % n; const base = c[c[k]?.on ? k : (pi + 1) % n]; const at = c[k]?.on ? k : (pi + 1) % n; const dx = c[pi].x - base.x; const dy = c[pi].y - base.y; const L = Math.hypot(dx, dy); if (L < 1) return null;
  const flat = Math.abs(dx) >= Math.abs(dy); const dir = flat ? { x: Math.sign(dx), y: 0 } : { x: 0, y: Math.sign(dy) }; const put = (p, d, l) => ({ ...p, x: Math.round(base.x + d.x * l), y: Math.round(base.y + d.y * l) });
  const next = c.slice(); next[pi] = put(c[pi], dir, L); const other = (2 * at - pi + 2 * n) % n; const o = c[other];
  if (base.smooth && o && !o.on) next[other] = put(o, { x: -dir.x, y: -dir.y }, Math.hypot(o.x - base.x, o.y - base.y));
  return next.every((p, i) => p.x === c[i].x && p.y === c[i].y) ? null : contours.map((x, i) => (i === ci ? next : x));
};
