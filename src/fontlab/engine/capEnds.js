// The ends of strokes as a hand leaves them. `findEnds` (stemEnds.js) knows a stem cut off by one straight stretch; a pen's
// or a brush's end is cut aslant, bent, round, or has a tiny corner beside the real one. Here an end is whatever closes two
// sides that run back side by side, and it can be cut straight so that a serif sits on it.
//
//   findCaps(contours) → [{ ci, i, j, inside }]   contour, the last point of the one side and the first of the other; inside: under another stroke
//   squared(contour, i, j) → { contour, i }   the same outline with that end cut straight; i: where the cut begins now

import { inkSpans } from './stems';
import { findEnds } from './stemEnds';

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** The outline as pieces from one point on it to the next: [{ i, j, pts: places along it, len }]. */
const piecesOf = (c) => {
  const ons = c.flatMap((q, i) => (q.on ? [i] : [])); if (ons.length < 3) return [];
  return ons.map((i, k) => {
    const j = ons[(k + 1) % ons.length]; const offs = []; for (let m = (i + 1) % c.length; m !== j; m = (m + 1) % c.length) offs.push(c[m]);
    const A = c[i]; const B = c[j]; const pts = [A]; const N = 8;
    if (offs.length === 2 && offs[0].cubic) for (let s = 1; s < N; s++) { const t = s / N; const u = 1 - t; pts.push({ x: u * u * u * A.x + 3 * u * u * t * offs[0].x + 3 * u * t * t * offs[1].x + t * t * t * B.x, y: u * u * u * A.y + 3 * u * u * t * offs[0].y + 3 * u * t * t * offs[1].y + t * t * t * B.y }); }
    else if (offs.length) { let from = A; offs.forEach((o, m) => { const to = m === offs.length - 1 ? B : mid(o, offs[m + 1]); for (let s = 1; s <= N; s++) { const t = s / N; const u = 1 - t; if (m < offs.length - 1 || s < N) pts.push({ x: u * u * from.x + 2 * u * t * o.x + t * t * to.x, y: u * u * from.y + 2 * u * t * o.y + t * t * to.y }); } from = to; }); }
    pts.push(B); return { i, j, pts, len: pts.slice(1).reduce((s, q, m) => s + dist(pts[m], q), 0) };
  });
};
/** The way a side runs from a point: its direction over `long`, and how far it strays from a straight line. Null: it is shorter than that. */
const sideFrom = (pieces, k, back, long) => {
  const n = pieces.length; const walk = []; let left = long; const start = back ? pieces[k].pts[0] : pieces[k].pts[0]; let from = start; walk.push(from);
  for (let m = 0; m < n && left > 0; m++) {
    const q = pieces[back ? (k - 1 - m + n * 2) % n : (k + m) % n]; const pts = back ? q.pts.slice().reverse() : q.pts;
    for (let s = 1; s < pts.length && left > 0; s++) { const d = dist(from, pts[s]); if (!d) continue; const to = d <= left ? pts[s] : { x: from.x + ((pts[s].x - from.x) * left) / d, y: from.y + ((pts[s].y - from.y) * left) / d }; left -= d; from = to; walk.push(to); }
  }
  const L = dist(start, from); if (left > 0 || L < long * 0.8) return null; const x = (from.x - start.x) / L; const y = (from.y - start.y) / L;
  return { x, y, stray: Math.max(...walk.map(q => Math.abs((q.x - start.x) * y - (q.y - start.y) * x))) };
};

/**
 * The ends of the strokes of an outline, straight cuts first (as `findEnds` gives them), then slanted, bent and round ones.
 * @param widest  a pair of sides further apart than this is a shape, not a stroke
 */
export const findCaps = (contours, { widest = Infinity, narrowest = 6 } = {}) => {
  const plain = findEnds(contours, { widest, narrowest }).map(([ci, i]) => ({ ci, i, j: (i + 1) % contours[ci].length })); const out = [...plain];
  contours.forEach((c, ci) => {
    const pieces = piecesOf(c); const n = pieces.length; if (n < 4) return; const found = [];
    pieces.forEach((p0, k) => {
      const A = c[p0.i]; let path = 0;
      for (let m = 1; m <= Math.min(8, n - 2); m++) {
        const last = pieces[(k + m - 1) % n]; path += last.len; const B = c[last.j]; const w = dist(A, B); if (path > widest * 2) break; if (w < narrowest || w > widest || path > w * 1.9) continue;
        const a = sideFrom(pieces, k, true, w * 0.55); const b = sideFrom(pieces, (k + m) % n, false, w * 0.55); if (!a || !b || a.stray > w * 0.09 || b.stray > w * 0.09 || a.x * b.x + a.y * b.y < 0.75) continue;
        const L = Math.hypot(a.x + b.x, a.y + b.y); const x = (a.x + b.x) / L; const y = (a.y + b.y) / L; if (Math.abs(((B.x - A.x) * x + (B.y - A.y) * y) / w) > 0.8) continue; // (cut far too aslant to be an end)
        // what closes it lies outside the two sides, and there is ink behind it
        const deep = Math.max(...Array.from({ length: m }, (_, s) => pieces[(k + s) % n].pts).flat().map(q => Math.min((q.x - A.x) * x + (q.y - A.y) * y, (q.x - B.x) * x + (q.y - B.y) * y))); if (deep > w * 0.12) continue;
        const q = { x: (A.x + B.x) / 2 + x * w * 0.3, y: (A.y + B.y) / 2 + y * w * 0.3 }; if (!inkSpans(contours, 'x', q.y).some(([lo, hi]) => q.x >= lo && q.x <= hi)) continue;
        found.push({ ci, i: p0.i, j: last.j, m, k, score: Math.round(((a.stray + b.stray) / w) * 100) / 100 });
      }
    });
    const taken = new Set(out.filter(e => e.ci === ci).flatMap(e => [e.i, e.j]));
    found.sort((p, q) => p.score - q.score || q.m - p.m).forEach(({ i, j, m, k }) => { const pts = Array.from({ length: m + 1 }, (_, s) => pieces[(k + s) % n].i); if (pts.some(x => taken.has(x))) return; pts.forEach(x => taken.add(x)); out.push({ ci, i, j }); });
  });
  // an end that lies under another stroke, as the end of a crossbar in a stem, is no end of the letter
  return out.map((e) => {
    const others = contours.filter((_, x) => x !== e.ci); if (!others.length) return e; const m = mid(contours[e.ci][e.i], contours[e.ci][e.j]);
    return inkSpans(others, 'x', m.y).some(([lo, hi]) => m.x > lo && m.x < hi) ? { ...e, inside: true } : e;
  });
};

/**
 * An outline with one end cut straight: level with the lines of the letter when the stroke stands or lies, across the stroke
 * when it slants. It reaches as far as the end did, so the letter grows no shorter. An end that is straight already stays.
 * @returns {{ contour, i }}  the same contour when there is nothing to change
 */
export const squared = (c, i, j) => {
  const same = { contour: c, i }; const pieces = piecesOf(c); const n = pieces.length; const k = pieces.findIndex(p => p.i === i); const e = pieces.findIndex(p => p.i === j); if (k < 0 || e < 0) return same;
  const A = c[i]; const B = c[j]; const w = dist(A, B); const a = sideFrom(pieces, k, true, w * 0.55); const b = sideFrom(pieces, e, false, w * 0.55); if (!a || !b) return same;
  const L = Math.hypot(a.x + b.x, a.y + b.y) || 1; const out = { x: -(a.x + b.x) / L, y: -(a.y + b.y) / L };
  const level = Math.abs(out.y) > 0.82 ? { x: 0, y: Math.sign(out.y) } : Math.abs(out.x) > 0.82 ? { x: Math.sign(out.x), y: 0 } : out;
  const m = (e - k + n) % n; const cap = Array.from({ length: m }, (_, s) => pieces[(k + s) % n].pts).flat(); const reach = Math.max(...cap.map(q => q.x * level.x + q.y * level.y));
  if (m === 1 && pieces[k].pts.length === 2 && Math.abs(((B.x - A.x) * level.x + (B.y - A.y) * level.y) / w) < 0.05) return same;
  const cut = (P, s) => { const along = s.x * level.x + s.y * level.y; const t = Math.abs(along) < 0.2 ? 0 : (reach - (P.x * level.x + P.y * level.y)) / along; return { x: Math.round(P.x + s.x * t), y: Math.round(P.y + s.y * t), on: true }; };
  const next = [cut(A, a), cut(B, b)]; for (let q = (j + 1) % c.length; q !== i; q = (q + 1) % c.length) next.push(c[q]);
  return { contour: next, i: 0 };
};
/** The end closed by one straight line from side to side, as slanted as the pen left it. */
export const chorded = (c, i, j) => { const next = [c[i], c[j]]; for (let q = (j + 1) % c.length; q !== i; q = (q + 1) % c.length) next.push(c[q]); return { contour: next, i: 0 }; };
