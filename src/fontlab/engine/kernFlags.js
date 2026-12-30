// Which glyphs count as marks for kerning, and whether kerning looks past them.

import { markGlyphs } from './anchors';

/**
 * `any`: the font has marks and none of them takes up room, so kerning looks past them. `of(l, r)`: the lookup flag a new pair of
 * two glyphs (by gid) gets: 8 looks past marks between them, 0 where a mark is one of the two or marks take up room of their own.
 */
export const kernFlags = (p) => {
  const marks = markGlyphs(p); (p.anchors || []).forEach(c => Object.keys(c.marks || {}).forEach(n => marks.add(n)));
  const isMark = (gid) => { const g = p.glyphs[gid]; return g.meta?.gdef ? g.meta.gdef === 'mark' : marks.has(gid) || marks.has(g.name); };
  const over = !p.glyphs.some((g, i) => !g.removed && g.advance > 0 && isMark(i)); const any = over && p.glyphs.some((g, i) => !g.removed && isMark(i));
  return { any, isMark, of: (l, r) => (over && !isMark(l) && !isMark(r) ? 8 : 0) };
};
