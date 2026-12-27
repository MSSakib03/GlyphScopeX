// The ends of stems: finding them, and putting serifs, wedges, cuts and brush-like endings on them.
//
// An end is the short straight stretch A→B that closes a stem. What is put there is a list of
// points: `side` 'a' or 'b' lies on the stem's side, `d` back from the end; others are `u` across
// (0 at A, 1 at B) plus `o` outward past the stem on the near side, and `v` back from the end. All
// lengths are in stem widths, so an end fits any stem and never makes a letter taller.

import { inkSpans } from './stems';
import { cornerPoints } from './corners';

const r = Math.round;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const a = (d) => ({ side: 'a', d }); const b = (d) => ({ side: 'b', d });
const at = (u, o, v, on = true) => ({ u, o, v, on });
const mirrored = (pts) => pts.slice().reverse().map(q => (q.side ? { ...q, side: q.side === 'a' ? 'b' : 'a' } : { ...q, u: 1 - q.u }));
const both = (left) => [...left, ...mirrored(left)];

export const ENDS = [
  { id: 'slab', name: 'Slab', about: 'A block as wide as a slab serif', path: both([a(0.32), at(0, 0.5, 0.32), at(0, 0.5, 0)]) },
  { id: 'bracket', name: 'Bracketed serif', about: 'The serif of book types, curving into the stem', path: both([a(0.95), { side: 'a', d: 0.42, on: false }, at(0, 0.28, 0.24, false), at(0, 0.62, 0.17), at(0, 0.62, 0)]) },
  { id: 'hairline', name: 'Hairline serif', about: 'Thin and flat, as in Didot and Bodoni', path: both([a(0.1), at(0, 0.6, 0.1), at(0, 0.6, 0)]) },
  { id: 'wedge', name: 'Wedge', about: 'A triangle, sharp at the tips', path: both([a(0.7), at(0, 0.45, 0)]) },
  { id: 'flare', name: 'Flare', about: 'The stem widens softly', path: both([a(1.6), { side: 'a', d: 0.7, on: false }, at(0, 0.1, 0.25, false), at(0, 0.28, 0)]) },
  { id: 'round', name: 'Round', about: 'Half a circle', path: both([a(0.5), { side: 'a', d: 0.224, on: false }, at(0.224, 0, 0, false), at(0.5, 0, 0)]) },
  { id: 'soft', name: 'Soft corners', about: 'Only the corners are rounded', path: both([a(0.22), { side: 'a', d: 0.1, on: false }, at(0.1, 0, 0, false), at(0.22, 0, 0)]) },
  { id: 'cut', name: 'Slanted cut', about: 'As a flat pen leaves it', path: [a(0), b(0.55)] },
  { id: 'point', name: 'Point', about: 'Runs out to a tip', path: [a(0.7), at(0.5, 0, 0), b(0.7)] },
  { id: 'hollow', name: 'Hollow', about: 'The end is cupped a little', path: [a(0), at(0.3, 0, 0.13, false), at(0.7, 0, 0.13, false), b(0)] },
  { id: 'fish', name: 'Forked', about: 'Split like a fishtail, for display', path: [a(1.1), { side: 'a', d: 0.5, on: false }, at(0, 0.15, 0.2, false), at(0, 0.5, 0), at(0.5, 0, 0.4), at(1, 0.5, 0), at(1, 0.15, 0.2, false), { side: 'b', d: 0.5, on: false }, b(1.1)] },
  { id: 'hook', name: 'Brush lift', about: 'One side runs on, as when a brush is lifted', path: [a(0.75), { side: 'a', d: 0.3, on: false }, at(0.2, 0, 0.05, false), at(0.75, 0, 0), at(0.95, 0, 0, false), { side: 'b', d: 0.02, on: false }, b(0.3)] },
];

/** A glyph drawn standing on the baseline, as an end: the stretch on y = 0 is where the stem comes in. */
const endFrom = (contours) => {
  const c = (contours || []).reduce((best, q) => (q.length > (best?.length || 0) ? q : best), null); if (!c) return null;
  let base = null;
  c.forEach((p, i) => { const q = c[(i + 1) % c.length]; if (p.on && q.on && Math.abs(p.y) <= 2 && Math.abs(q.y) <= 2 && (!base || Math.abs(p.x - q.x) > base.w)) base = { i, w: Math.abs(p.x - q.x), right: q.x > p.x, x: Math.min(p.x, q.x) }; });
  if (!base || base.w < 4) return null;
  const n = c.length; let rest = Array.from({ length: n - 2 }, (_, k) => c[(base.i + 2 + k) % n]);
  const high = Math.max(...c.map(p => p.y)); if (!rest.length || high <= 0) return null;
  if (!base.right) rest = rest.slice().reverse(); // now it runs from the right of the base to the left…
  const pts = rest.reverse().map((p) => { const u = (p.x - base.x) / base.w; const v = (high - p.y) / base.w; const over = u < 0 ? -u : u > 1 ? u - 1 : 0; return { u: u < 0 ? 0 : u > 1 ? 1 : u, o: over, v, on: !!p.on, cubic: !!p.cubic }; });
  return [a(high / base.w), ...pts, b(high / base.w)];
};

/** Put ends on a contour. `ends`: [{ i: index of A, end: id or 'glyph:name', size %, flip }]. */
export const putEnds = (contour, ends, shapeOf = () => []) => {
  const n = contour.length; const put = new Map(); const skip = new Set();
  ends.filter(e => e.corner).forEach((e) => { const made = cornerPoints(contour, e, shapeOf); if (made) put.set(e.i, made); });
  ends.forEach(({ i, end, size = 100, flip, corner }) => {
    if (corner) return;
    const j = (i + 1) % n; const A = contour[i]; const B = contour[j]; const before = contour[(i - 1 + n) % n]; const after = contour[(j + 1) % n];
    if (!A?.on || !B?.on) return;
    let path = String(end).startsWith('glyph:') ? endFrom(shapeOf(end.slice(6))) : ENDS.find(e => e.id === end)?.path;
    if (!path) return;
    if (flip) path = mirrored(path);
    const W = dist(A, B) || 1; const k = size / 100; const t = { x: (B.x - A.x) / W, y: (B.y - A.y) / W };
    const way = (from, to) => { const L = dist(from, to) || 1; return { x: (to.x - from.x) / L, y: (to.y - from.y) / L, L }; };
    const sa = way(A, before); const sb = way(B, after); const inL = { x: (sa.x + sb.x) / 2, y: (sa.y + sb.y) / 2 }; const m = Math.hypot(inL.x, inL.y) || 1; inL.x /= m; inL.y /= m;
    // on a short side an end is made smaller rather than running past the next point
    const deep = Math.max(...path.map(q => q.d ?? 0), 0.01); const fit = Math.min(k, (Math.min(before.on ? sa.L : sa.L * 1.5, after.on ? sb.L : sb.L * 1.5) * 0.92) / (deep * W));
    const spot = (q) => {
      if (q.side) { const [P, s] = q.side === 'a' ? [A, sa] : [B, sb]; return { x: P.x + s.x * q.d * W * fit, y: P.y + s.y * q.d * W * fit }; }
      const u = q.u * W + (q.u < 0.5 ? -1 : 1) * (q.o || 0) * W * k * (q.o ? 1 : 0);
      return { x: A.x + t.x * u + inL.x * q.v * W * fit, y: A.y + t.y * u + inL.y * q.v * W * fit };
    };
    put.set(i, path.map(q => { const { x, y } = spot(q); const on = q.on !== false; return { x: r(x), y: r(y), on, ...(!on && (q.cubic ?? true) ? { cubic: true } : {}) }; }).filter((q, k2, l) => !k2 || !q.on || !l[k2 - 1].on || q.x !== l[k2 - 1].x || q.y !== l[k2 - 1].y));
    skip.add(j);
  });
  const out = [];
  contour.forEach((p, i) => { if (put.has(i)) out.push(...put.get(i)); else if (!skip.has(i)) out.push(p); });
  return out;
};

/**
 * The ends of stems in an outline: short straight stretches with a corner of about 90° at both
 * points, both turning the same way, and ink behind them. → [[contour, point], …]
 * @param widest  wider than this is the side of a shape, not an end
 */
export const findEnds = (contours, { widest = Infinity, narrowest = 6 } = {}) => {
  const out = [];
  contours.forEach((c, ci) => {
    const n = c.length; if (n < 4) return;
    c.forEach((A, i) => {
      const B = c[(i + 1) % n]; if (!A.on || !B.on) return;
      const P = c[(i - 1 + n) % n]; const Q = c[(i + 2) % n]; const w = dist(A, B);
      if (w > widest || w < narrowest) return;
      const turn = (o, p, q) => { const x1 = p.x - o.x; const y1 = p.y - o.y; const x2 = q.x - p.x; const y2 = q.y - p.y; const L = Math.hypot(x1, y1) * Math.hypot(x2, y2) || 1; return { sin: (x1 * y2 - y1 * x2) / L, cos: (x1 * x2 + y1 * y2) / L }; };
      const s = turn(P, A, B); const e = turn(A, B, Q);
      if (Math.sign(s.sin) !== Math.sign(e.sin) || Math.abs(s.cos) > 0.62 || Math.abs(e.cos) > 0.62) return;
      if (dist(P, A) < w * 0.55 || dist(B, Q) < w * 0.55) return;
      // ink lies on the side the stem runs back to
      const bx = (P.x - A.x) / dist(P, A) + (Q.x - B.x) / dist(B, Q); const by = (P.y - A.y) / dist(P, A) + (Q.y - B.y) / dist(B, Q); const L = Math.hypot(bx, by) || 1;
      const m = { x: (A.x + B.x) / 2 + (bx / L) * w * 0.2, y: (A.y + B.y) / 2 + (by / L) * w * 0.2 };
      if (inkSpans(contours, 'x', m.y).some(([lo, hi]) => m.x >= lo && m.x <= hi)) out.push([ci, i]);
    });
  });
  return out;
};
