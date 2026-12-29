// Help with curves, in plain words: Rounder / Squarer, Smooth it, Tidy, and up to three worded problems with a fix.
//
// Every function takes ONE contour (the editor's points) and `{ closed, round }` as the Pen helpers do. `sel` is a
// set of places in the contour (points on the curve or handles); a curve counts as chosen when one of its four
// points is in it, and with no `sel` everything is chosen.
//
// "Tension" is how long a curve's handles are, as a share of the way from their points to where the two handle
// lines cross: 0.55 is a circle's arc, 0.60–0.63 a grotesque's round, 0.70–0.77 squarish.

import { angleBetween, at, crossing, cutAtExtremes, dist, extremesOf, farFrom, fitCubic, lerp, nearestT, piecesOf, sub, unit, wayAt } from './curveMath';
import { pointedTops, roundTop } from './extremeFaults';
import { contourFrom, deletePoint, setPointKind } from './penOps';

export const TENSIONS = { circle: 0.5523, grotesque: 0.61, squarish: 0.74 };
const ROUNDEST = TENSIONS.circle; const SQUAREST = 0.85;
const off = (p) => ({ x: p.x, y: p.y, on: false, cubic: true });
const chosen = (sel, s, n) => !sel || !sel.size || (s.line ? [0, 1] : [0, 1, 2, 3]).some(j => sel.has((s.i + j) % n));

/**
 * Where the handle lines of a curve cross, and the share of the way there each handle goes: { x, y, t1, t2 }. Null when
 * they never meet ahead of both points, or when the curve is no plain arc (an S: its handles lie on different sides of
 * the line between its ends, or one lies on that line).
 */
export const tensionOf = (P) => {
  if (P.length !== 4) return null;
  const u = sub(P[1], P[0]); const v = sub(P[2], P[3]);
  if (u.x * u.x + u.y * u.y < 1e-6 || v.x * v.x + v.y * v.y < 1e-6) return null;
  const c = sub(P[3], P[0]); const L = Math.sqrt(c.x * c.x + c.y * c.y); if (L < 1e-6) return null;
  const s1 = (c.x * u.y - c.y * u.x) / L; const s2 = (c.x * v.y - c.y * v.x) / L;
  if (s1 * s2 <= 0 || Math.abs(s1) < 0.5 || Math.abs(s2) < 0.5) return null;
  const X = crossing(P[0], u, P[3], v);
  return X && X.s > 1e-6 && X.k > 1e-6 ? { x: X.x, y: X.y, t1: 1 / X.s, t2: 1 / X.k } : null;
};
/** The tension of every curve of a contour: [{ i, t1, t2, x, y }] (`i`: the place of the point it begins at). */
export const tensionsOf = (contour, { closed = true } = {}) => piecesOf(contour, closed).flatMap((s) => { const T = s.line ? null : tensionOf(s.P); return T ? [{ i: s.i, ...T }] : []; });

const withTension = (s, X, t1, t2 = t1) => ({ ...s, P: [s.P[0], { ...off(s.P[1]), ...lerp(s.P[0], X, t1) }, { ...off(s.P[2]), ...lerp(s.P[3], X, t2) }, s.P[3]] });
const changedPieces = (contour, closed, round, sel, fn) => {
  const pieces = piecesOf(contour, closed); let changed = 0; let sum = 0;
  const next = pieces.map((s) => {
    if (s.line || !chosen(sel, s, contour.length)) return s;
    const T = tensionOf(s.P); if (!T || Math.max(dist(s.P[0], T), dist(s.P[3], T)) > dist(s.P[0], s.P[3]) * 2) return s; // (handles that run almost alike cross far away: a share of the way there would send them off the letter)
    const t = fn(T); if (t === null) return s;
    sum += t; changed++; return withTension(s, T, t);
  });
  return changed ? { contour: contourFrom(contour, next, closed, round).contour, changed, tension: sum / changed } : { contour, changed: 0, tension: null };
};
/**
 * Give the chosen curves one tension: both handles go that share of the way to where their lines cross. The points on
 * the curve and the directions of the handles stay. Curves whose handle lines do not cross ahead (an S), or only far off, are left.
 * @returns {{ contour, changed, tension }}
 */
export const setTension = (contour, tension, { sel = null, closed = true, round = true } = {}) => changedPieces(contour, closed, round, sel, () => Math.max(0.05, Math.min(1, tension)));
/**
 * "Rounder" (dir -1) and "Squarer" (dir 1): each chosen curve's tension a step towards a circle's (0.55) or away
 * from it (to 0.85 at most). A curve flatter than a circle's arc is made rounder by going up to 0.55.
 * @returns {{ contour, changed, tension }}  `tension`: the mean of the changed curves afterwards
 */
export const nudgeTension = (contour, dir, { sel = null, step = 0.03, closed = true, round = true } = {}) => changedPieces(contour, closed, round, sel, (T) => {
  const now = (T.t1 + T.t2) / 2;
  if (dir > 0) return Math.min(SQUAREST, Math.max(now, ROUNDEST - step) + step);
  return now > ROUNDEST ? Math.max(ROUNDEST, now - step) : Math.min(ROUNDEST, now + step);
});

const lineFar = (p, a, b) => { const L = dist(a, b); return L < 1e-9 ? dist(p, a) : ((b.x - a.x) * (a.y - p.y) - (a.x - p.x) * (b.y - a.y)) / L; }; // (with its sign)
/**
 * "Smooth it": the two handles of each chosen curve get the same tension (balance), and each smooth joint between two
 * curves is made to bend alike on both sides (G2), by sliding the point along its handle line and, where that is
 * not enough, by making one handle longer and the other shorter. Nothing moves further than `most` units; a joint
 * that would need more is brought as near as that allows and counted in `left`.
 * @returns {{ contour, moved, joints, left }}  points moved, joints now alike on both sides, joints that are not yet
 */
export const smoothIt = (contour, { sel = null, most = 4, balance = true, closed = true, round = true } = {}) => {
  const n = contour.length; const pieces = piecesOf(contour, closed); const next = pieces.slice(); const touched = new Set();
  if (balance) pieces.forEach((s, k) => {
    if (s.line || !chosen(sel, s, n)) return;
    const T = tensionOf(s.P); if (!T || Math.abs(T.t1 - T.t2) < 1e-3) return;
    const want = withTension(s, T, (T.t1 + T.t2) / 2).P; const far = Math.max(dist(want[1], s.P[1]), dist(want[2], s.P[2])); const f = far > most ? most / far : 1;
    next[k] = { ...s, P: [s.P[0], { ...off(s.P[1]), ...lerp(s.P[1], want[1], f) }, { ...off(s.P[2]), ...lerp(s.P[2], want[2], f) }, s.P[3]] };
    touched.add(`${k}:1`).add(`${k}:2`);
  });
  let joints = 0; let left = 0; const m = pieces.length;
  for (let a = 0; a < m; a++) {
    const b = closed ? (a - 1 + m) % m : a - 1; if (b < 0 || b === a) continue;
    const before = next[b]; const after = next[a]; if (before.line || after.line) continue;
    if (sel && sel.size && !chosen(sel, pieces[b], n) && !chosen(sel, pieces[a], n)) continue;
    const p = after.P[0]; const c1 = before.P[2]; const c2 = after.P[1]; const a1 = dist(p, c1); const a2 = dist(p, c2);
    if (a1 < 1e-6 || a2 < 1e-6 || (!p.smooth && angleBetween(sub(p, c1), sub(c2, p)) > 3)) continue; // a corner, or a handle that is none
    const h1 = lineFar(before.P[1], c1, c2); const h2 = lineFar(after.P[2], c1, c2);
    if (h1 * h2 <= 0 || Math.abs(h1) < 1e-6 || Math.abs(h2) < 1e-6) continue; // the curve turns the other way here (or runs straight): nothing to match
    const L = a1 + a2; const r1 = Math.sqrt(Math.abs(h1)); const r2 = Math.sqrt(Math.abs(h2)); const slide = (L * r1) / (r1 + r2) - a1; // along c1 → c2
    if (Math.abs(slide) < 0.25) { joints++; continue; }
    const u = unit(sub(c2, c1)); const step = Math.max(-most, Math.min(most, slide));
    const q = { x: p.x + u.x * step, y: p.y + u.y * step, on: true, ...(p.smooth ? { smooth: true } : {}) };
    let n1 = c1; let n2 = c2; let done = Math.abs(slide) <= most;
    if (!done) {
      // the rest by the handles: their lengths in the ratio that makes the bend alike, their product kept
      const b1 = a1 + step; const b2 = a2 - step; const ratio = r1 / r2; const w1 = Math.sqrt(b1 * b2 * ratio); const w2 = Math.sqrt((b1 * b2) / ratio);
      const f = Math.min(1, most / Math.max(Math.abs(w1 - b1), Math.abs(w2 - b2), 1e-9)); done = f >= 1;
      const l1 = b1 + (w1 - b1) * f; const l2 = b2 + (w2 - b2) * f;
      n1 = { ...off(c1), x: q.x - u.x * l1, y: q.y - u.y * l1 }; n2 = { ...off(c2), x: q.x + u.x * l2, y: q.y + u.y * l2 };
      if (dist(n1, c1) > most + 0.5 || dist(n2, c2) > most + 0.5) { left++; continue; } // (marked smooth, but its handles are far from one line: to put them on one is "Smooth point", not this)
      touched.add(`${b}:2`).add(`${a}:1`);
    }
    next[b] = { ...before, P: [before.P[0], before.P[1], n1, q] }; next[a] = { ...next[a], P: [q, n2, after.P[2], after.P[3]] };
    touched.add(`${a}:0`); if (done) joints++; else left++;
  }
  if (!touched.size) return { contour, moved: 0, joints, left };
  const made = contourFrom(contour, next, closed, round).contour;
  return { contour: made, moved: made.filter((p, i) => p.x !== contour[i]?.x || p.y !== contour[i]?.y).length, joints, left };
};

const samplesOf = (s) => (s.line ? [s.P[0], lerp(s.P[0], s.P[1], 0.5)] : Array.from({ length: 8 }, (_, j) => at(s.P, j / 8)));
const isLevel = (w, degrees) => { const a = Math.abs(Math.atan2(w.y, w.x)) * 180 / Math.PI; return Math.min(a, Math.abs(a - 90), Math.abs(a - 180)) <= degrees; };
/**
 * "Tidy": points that are not needed go (the curve stays within `tolerance` units of where it was; corners and the
 * points at the extremes stay), curves that are straight become lines, handles that are almost level or upright are
 * made so, and points are added where an extreme has none.
 * @returns {{ contour, before, after, moved, removed, added, snapped }}  `before` and `after`: points on the curve;
 *   `moved`: handles that are somewhere else now, level ones and those of a curve that stands for several (for a
 *   before/after flash). The same contour when it was tidy already.
 */
export const tidy = (contour, { tolerance = 1.5, snap = 3, corner = 8, extremes = true, closed = true, round = true } = {}) => {
  const before = contour.filter(p => p.on).length;
  let pieces = piecesOf(contour, closed).map(s => ({ ...s, pts: samplesOf(s) }));
  let removed = 0; let snapped = 0; let straightened = 0;
  // 1. a curve that is straight is a line
  const straight = (s) => {
    if (s.line || dist(s.P[0], s.P[3]) < 1e-6) return s;
    const far = Math.max(nearestT([s.P[0], s.P[3]], s.P[1]).d, nearestT([s.P[0], s.P[3]], s.P[2]).d);
    if (far > tolerance * 0.5) return s;
    straightened++; return { ...s, P: [s.P[0], s.P[3]], line: true };
  };
  pieces = pieces.map(straight);
  // 2. points the curve does not need
  const least = closed ? 2 : 1;
  for (let a = closed ? 0 : 1; a < pieces.length && pieces.length > least;) {
    const m = pieces.length; const b = (a - 1 + m) % m; const s1 = pieces[b]; const s2 = pieces[a]; const p = s2.P[0];
    const from = s1.P[0]; const to = s2.P[s2.P.length - 1]; let one = null;
    if (b !== a && s1.line === s2.line && dist(from, to) > 1e-6) {
      const pts = [...s1.pts, ...s2.pts, to];
      if (s1.line) { const P = [from, to]; if (farFrom(P, pts) <= tolerance && (p.x - from.x) * (to.x - p.x) + (p.y - from.y) * (to.y - p.y) >= 0) one = { P, line: true, pts: pts.slice(0, -1) }; }
      else {
        const win = wayAt(s1.P, 1); const wout = wayAt(s2.P, 0);
        const sharp = angleBetween(win, wout) > corner;
        // a point at an extreme stays: its curve is level or upright there and bends the same way on both sides
        const turns = (s) => Math.sign((s.P[1].x - s.P[0].x) * (s.P[3].y - s.P[0].y) - (s.P[1].y - s.P[0].y) * (s.P[3].x - s.P[0].x)) || Math.sign((s.P[2].x - s.P[0].x) * (s.P[3].y - s.P[0].y) - (s.P[2].y - s.P[0].y) * (s.P[3].x - s.P[0].x));
        const extreme = isLevel(wout, snap) && turns(s1) === turns(s2);
        if (!sharp && !extreme) {
          const w2 = wayAt(s2.P, 1); const P = fitCubic(pts, unit(wayAt(s1.P, 0)), unit({ x: -w2.x, y: -w2.y }), 6).P;
          if (farFrom(P, pts) <= tolerance) one = { P: [from, off(P[1]), off(P[2]), to], line: false, pts: pts.slice(0, -1), refit: true };
        }
      }
    }
    if (!one) { a++; continue; }
    removed++;
    if (a > b) { pieces.splice(b, 2, one); a = Math.max(closed ? 0 : 1, b); } else { pieces = [...pieces.slice(1, -1), one]; a = 0; } // (the first point of a closed contour: its last stretch and its first)
  }
  // 3. handles that are almost level or upright
  const level = (node, h) => {
    const dx = h.x - node.x; const dy = h.y - node.y; if (!dx || !dy || !isLevel({ x: dx, y: dy }, snap)) return h;
    const flat = Math.abs(dx) > Math.abs(dy); if (Math.abs(flat ? dy : dx) > Math.max(2, tolerance * 2)) return h;
    snapped++; return { ...off(h), x: flat ? h.x : node.x, y: flat ? node.y : h.y };
  };
  pieces = pieces.map((s) => { if (s.line) return s; const h1 = level(s.P[0], s.P[1]); const h2 = level(s.P[3], s.P[2]); return h1 === s.P[1] && h2 === s.P[2] ? s : straight({ ...s, P: [s.P[0], h1, h2, s.P[3]] }); }); // (level handles may leave a curve straight)
  // 4. extremes without a point
  const count = pieces.length; const moved = snapped + 2 * pieces.filter(s => s.refit && !s.line).length; // (the two handles of a curve that stands for several)
  if (extremes) pieces = cutAtExtremes(pieces, 0.02, 0.5);
  const added = pieces.length - count;
  if (!removed && !snapped && !added && !straightened) return { contour, before, after: before, moved: 0, removed: 0, added: 0, snapped: 0 };
  const made = contourFrom(contour, pieces, closed, round).contour;
  return { contour: made, before, after: made.filter(p => p.on).length, moved, removed, added, snapped };
};

const LABELS = { loop: 'Handle too long (loop)', kink: 'Kink', close: 'Points too close', extreme: 'Extreme missing', straight: 'Almost straight', pointed: 'Pointed top' };
const ORDER = ['loop', 'kink', 'close', 'extreme', 'straight', 'pointed'];
/**
 * What is wrong with a contour's curves, the worst first, three at most:
 *   [{ kind, label, at: { x, y }, i, fix }]
 * `label` is for the user ("Kink", "Handle too long (loop)", "Points too close", "Extreme missing", "Almost
 * straight", "Pointed top"), `at` where to show the tag, `i` the place in the contour it is about and `fix` the name of the function
 * in FIXES that mends it: `fixProblem(contour, problem)`.
 */
export const curveProblems = (contour, { closed = true, most = 3, upm = 1000 } = {}) => {
  const pieces = piecesOf(contour, closed); const m = pieces.length; const found = [];
  const add = (kind, where, i, fix) => found.push({ kind, label: LABELS[kind], at: { x: where.x, y: where.y }, i, fix });
  const near = Math.max(2, upm * 0.003);
  pieces.forEach((s, k) => {
    const end = s.P[s.P.length - 1];
    if (!s.line) {
      const T = tensionOf(s.P);
      const chord = [s.P[0], s.P[3]]; const far = Math.max(nearestT(chord, s.P[1]).d, nearestT(chord, s.P[2]).d);
      // (past the crossing by more than whole units alone could put it, on a curve that bows enough for it to show)
      const past = (node, h) => dist(node, h) - dist(node, T) > 1.5;
      if (T && far >= 3 && ((T.t1 > 1.02 && past(s.P[0], s.P[1])) || (T.t2 > 1.02 && past(s.P[3], s.P[2])))) add('loop', T.t1 >= T.t2 ? s.P[1] : s.P[2], s.i, 'shortenHandles');
      // (only where a straight line would not leave a kink at a smooth point beside it)
      const inLine = (node, other, way) => !node.smooth || !other || angleBetween(way, sub(s.P[3], s.P[0])) <= 2;
      const prev = closed || k > 0 ? pieces[(k - 1 + m) % m] : null; const next = closed || k < m - 1 ? pieces[(k + 1) % m] : null;
      const fits = inLine(s.P[0], prev, prev ? wayAt(prev.P.length === 4 ? prev.P : [prev.P[0], prev.P[0], prev.P[1], prev.P[1]], 1) : null) && inLine(s.P[3], next, next ? wayAt(next.P.length === 4 ? next.P : [next.P[0], next.P[0], next.P[1], next.P[1]], 0) : null);
      if (dist(s.P[0], s.P[3]) > near * 3 && far > 1e-6 && far <= 1.5 && fits) add('straight', at(s.P, 0.5), s.i, 'makeStraight');
      else {
        const ts = extremesOf(s.P, 0.02).filter((t) => { const q = at(s.P, t); const a = s.P[0]; return q.x < Math.min(a.x, end.x) - 1 || q.x > Math.max(a.x, end.x) + 1 || q.y < Math.min(a.y, end.y) - 1 || q.y > Math.max(a.y, end.y) + 1; });
        if (ts.length) add('extreme', at(s.P, ts[0]), s.i, 'addExtremes');
      }
    }
    const to = closed ? (k + 1) % m : k + 1; if (to >= m || to === k) return;
    const t = pieces[to]; const p = t.P[0];
    if (dist(s.P[0], p) < near && m > 2) add('close', p, t.i, 'mergeClose');
    if (s.line && t.line) return;
    // a kink: marked smooth and not in line, or nearly in line and not quite
    const turn = angleBetween(wayAt(s.P.length === 4 ? s.P : [s.P[0], s.P[0], s.P[1], s.P[1]], 1), wayAt(t.P.length === 4 ? t.P : [t.P[0], t.P[0], t.P[1], t.P[1]], 0));
    const h1 = s.line ? s.P[0] : s.P[2]; const h2 = t.P[1]; const offLine = Math.abs(lineFar(p, h1, h2));
    if (turn > 3 && offLine > 1.25 && (p.smooth || turn < 20)) add('kink', p, t.i, 'fixKink'); // (whole units alone bend a short handle by a degree or two)
  });
  if (closed) pointedTops(contour).forEach(q => add('pointed', q, q.i, 'roundTop'));
  return found.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind)).slice(0, most);
};

const piece = (contour, i, closed) => { const pieces = piecesOf(contour, closed); return [pieces, pieces.findIndex(s => s.i === i)]; };
/** The functions that mend what `curveProblems` finds: each (contour, i, { closed, round }) → contour. */
export const FIXES = {
  /** The point at `i` made smooth: its handles in line. */
  fixKink: (contour, i, opts = {}) => setPointKind(contour, i, 'smooth', opts).contour,
  /** The handles of the curve that begins at `i` go no further than `tension` of the way to where their lines cross. */
  shortenHandles: (contour, i, { closed = true, round = true, tension = 0.8 } = {}) => {
    const [pieces, k] = piece(contour, i, closed); const T = k >= 0 && !pieces[k].line ? tensionOf(pieces[k].P) : null; if (!T) return contour;
    pieces[k] = withTension(pieces[k], T, Math.min(T.t1, tension), Math.min(T.t2, tension)); return contourFrom(contour, pieces, closed, round).contour;
  },
  /** Points at the extremes of the curve that begins at `i` (of every curve when `i` is not given). */
  addExtremes: (contour, i = null, { closed = true, round = true } = {}) => {
    const pieces = piecesOf(contour, closed); const next = pieces.flatMap(s => (i === null || s.i === i ? cutAtExtremes([s], 0.02, 0.5) : [s]));
    return next.length === pieces.length ? contour : contourFrom(contour, next, closed, round).contour;
  },
  /** The extreme at `i`, where a round curve comes to a point, made round. */
  roundTop: (contour, i) => roundTop(contour, i),
  /** The curve that begins at `i` made a straight line. */
  makeStraight: (contour, i, { closed = true, round = true } = {}) => {
    const [pieces, k] = piece(contour, i, closed); if (k < 0 || pieces[k].line) return contour;
    pieces[k] = { P: [pieces[k].P[0], pieces[k].P[3]], line: true }; return contourFrom(contour, pieces, closed, round).contour;
  },
  /** The point at `i`, which stands almost on the one before it, taken away. */
  mergeClose: (contour, i, opts = {}) => deletePoint(contour, i, opts).contour,
};
/** Mend one problem that `curveProblems` gave. */
export const fixProblem = (contour, problem, opts = {}) => (FIXES[problem?.fix] ? FIXES[problem.fix](contour, problem.i, opts) : contour);
