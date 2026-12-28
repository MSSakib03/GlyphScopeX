// A fault of a curve at its top, bottom or side (P22), with a way to mend it: a pointed top. The handles at the extreme are
// so short that the curve comes to a point there, like the top of an egg pinched between two fingers, where the rest is round.
//
// The other fault one reads of, an inner edge whose extreme stands a few units beside that of the outer edge, is not looked
// for on purpose: measured on fonts of the best makers, a third of the letters have it, because a round stroke with any
// stress in it needs it. A list that called it a fault would be wrong nearly every time.
//
// Contours are the editor's: points { x, y, on, cubic?, smooth? }.

const r = Math.round;

/**
 * The extremes of a contour that are points of it: [{ i, axis, out, way }]. `axis`: 'y' for a top or a bottom, 'x' for a
 * side; `out`: 1 where the curve lies below (or to the left of) it, −1 above (right); `way`: the way it is run through there.
 */
export const extremesAt = (c) => {
  const n = c.length; const found = []; if (n < 4) return found;
  for (let i = 0; i < n; i++) {
    const p = c[i]; const a = c[(i - 1 + n) % n]; const b = c[(i + 1) % n]; if (!p.on || a.on || b.on) continue;
    ['y', 'x'].forEach((axis) => {
      const u = axis === 'y' ? 'x' : 'y'; const da = p[u] - a[u]; const db = b[u] - p[u];
      if (Math.abs(a[axis] - p[axis]) > 1 || Math.abs(b[axis] - p[axis]) > 1 || da * db <= 0 || Math.abs(da) < 2 || Math.abs(db) < 2) return;
      const a2 = c[(i - 2 + n) % n]; const b2 = c[(i + 2) % n]; const sa = p[axis] - a2[axis]; const sb = p[axis] - b2[axis]; if (Math.abs(sa) < 2 || Math.abs(sb) < 2 || sa * sb <= 0) return; // (an S turns over there)
      found.push({ i, axis, out: Math.sign(sa), way: Math.sign(db) });
    });
  }
  return found;
};

const ROUND = 0.5523; // the handle of a quarter of a circle, as a share of the way to the corner of its box
const SHORT = 0.36; // from here on a curve is more than twice as sharp at its extreme as an oval of the same size
/** One side of an extreme: the handle there and how far it could go, to where the two handles' lines cross; null when it is no cubic curve that bends one way. */
const sideOf = (c, i, dir, axis) => {
  const n = c.length; const at = (k) => c[(i + dir * k + n * 3) % n]; const [p, h1, h2, q] = [0, 1, 2, 3].map(at); if (h1.on || h2.on || !h1.cubic || !h2.cubic || !q.on) return null;
  const u = axis === 'y' ? 'x' : 'y'; const deep = h2[axis] - q[axis]; const all = p[axis] - q[axis]; if (!all) return null;
  let cross; // where the far handle's line meets the level of the extreme
  if (Math.abs(deep) < 1e-6) return null; else cross = q[u] + ((h2[u] - q[u]) * (p[axis] - q[axis])) / deep;
  const room = (cross - p[u]) * Math.sign(h1[u] - p[u]); const len = Math.abs(h1[u] - p[u]); if (!(room > 12) || Math.sign(deep) !== Math.sign(all)) return null;
  return { h: (i + dir + n) % n, room, len, share: len / room, far: Math.abs(deep / all) };
};
/** The extremes where a round curve comes to a point: [{ i, axis, x, y }]. */
export const pointedTops = (c) => extremesAt(c).flatMap(({ i, axis }) => {
  const A = sideOf(c, i, -1, axis); const B = sideOf(c, i, 1, axis); if (!A || !B || A.share > SHORT || B.share > SHORT) return [];
  // (the far ends must be round: where they are short too the whole shape is meant to be a lens or a diamond)
  if (A.far < 0.42 || B.far < 0.42) return [];
  return [{ i, axis, x: c[i].x, y: c[i].y }];
});
/** The point at `i` rounded: its handles as long as those of an oval. */
export const roundTop = (c, i) => {
  const e = extremesAt(c).find(x => x.i === i); if (!e) return c; const u = e.axis === 'y' ? 'x' : 'y'; const next = c.slice(); let any = false;
  [-1, 1].forEach((dir) => { const s = sideOf(c, i, dir, e.axis); if (!s || s.share > SHORT) return; const h = c[s.h]; any = true; next[s.h] = { ...h, [u]: r(c[i][u] + Math.sign(h[u] - c[i][u]) * s.room * ROUND), [e.axis]: c[i][e.axis] }; });
  return any ? next : c;
};
