// How far a variable font's ink reaches in all its styles, not only the default one.

import { exactBounds } from './outline';
import { resolveContours } from './project';
import { expandGlyphVariations } from './gvar';
import { readFvar, supportScalar } from './variable';

/** The ends of the axes (-1, 0, 1 for each) that a style can sit at. */
const corners = (axes) => {
  const ends = axes.map(a => [...(a.min < a.default ? [-1] : []), 0, ...(a.max > a.default ? [1] : [])]);
  // every combination for a few axes; for many, one axis at a time
  if (ends.reduce((n, e) => n * e.length, 1) <= 27) return ends.reduce((acc, e) => acc.flatMap(c => e.map(v => [...c, v])), [[]]);
  return ends.flatMap((e, i) => e.filter(v => v).map(v => axes.map((_, k) => (k === i ? v : 0))));
};

/** @returns {{ yMin: number, yMax: number }|null} the lowest and highest ink at the ends of the axes; null for a static font */
export const styleExtent = (p) => {
  if (!p.raw.fvar || !p.gvarInfo) return null;
  const { axes } = readFvar(p.raw.fvar);
  const { axisCount, shared } = p.gvarInfo;
  const deltas = p.glyphs.map(g => {
    if (!g.vars) return null;
    const coords = g.components?.length ? g.components.map(c => ({ x: c.dx, y: c.dy })) : g.contours.flat();
    let e = -1; const ends = g.components?.length ? [] : g.contours.map(c => (e += c.length));
    return expandGlyphVariations(g.vars, axisCount, shared, coords.length + 4, coords, ends).map(t => ({
      ...t, support: Object.fromEntries(t.peak.map((v, i) => [i, t.start ? [t.start[i], v, t.end[i]] : [Math.min(v, 0), v, Math.max(v, 0)]])),
    }));
  });
  let yMin = Infinity; let yMax = -Infinity;
  corners(axes).forEach(at => {
    const loc = Object.fromEntries(at.map((v, i) => [i, v]));
    const q = { ...p, glyphs: p.glyphs.map((g, gid) => {
      const on = (deltas[gid] || []).map(t => [t, supportScalar(loc, t.support)]).filter(([, k]) => k);
      if (!on.length) return g;
      const move = (axis, i) => on.reduce((s, [t, k]) => s + t[axis][i] * k, 0);
      if (g.components?.length) return { ...g, components: g.components.map((c, i) => ({ ...c, dx: c.dx + move('x', i), dy: c.dy + move('y', i) })) };
      let n = 0;
      return { ...g, contours: g.contours.map(c => c.map(pt => { const i = n++; return { ...pt, x: pt.x + move('x', i), y: pt.y + move('y', i) }; })) };
    }) };
    const cache = new Map();
    q.glyphs.forEach((g, gid) => {
      const b = g.removed ? null : exactBounds(resolveContours(q, gid, 0, cache));
      if (b) { yMin = Math.min(yMin, b.yMin); yMax = Math.max(yMax, b.yMax); }
    });
  });
  return yMax >= yMin ? { yMin: Math.floor(yMin), yMax: Math.ceil(yMax) } : null;
};
