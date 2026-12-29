// The letters of a few words with other designs on, for DesignLine.jsx: which drawings they are made from, and the words made of them.

import { designsOn, partsPlaced } from '../fontlab/engine/designs';
import { refreshConjuncts } from '../fontlab/engine/conjunctBuilder';

const conjunctOf = (g) => (g?.meta?.conjunct && g.meta.conjunct.live !== false ? g.meta.conjunct : null);
/** These glyphs and every glyph they are made from: the parts of accented letters, the letters of conjuncts, and what those are made from. */
export const withTheirParts = (p, gids) => {
  const at = new Map(p.glyphs.flatMap((g, i) => (g.removed ? [] : [[g.name, i]]))); const all = new Set();
  const add = (i) => { const g = p.glyphs[i]; if (all.has(i) || !g) return; all.add(i); g.components?.forEach(c => add(c.glyph)); conjunctOf(g)?.parts.forEach(x => add(at.get(x.glyph))); }; gids.forEach(add); return [...all];
};
/** `next` (a font as drawn, the designs noted in it) with the glyphs `made` (number → glyph, or null for one that stays) in it, and what is built from them put together again. `list`: those that are looked at. */
export const wordsMade = (next, made, list) => {
  const glyphs = next.glyphs.slice(); made.forEach((g, id) => { if (g) glyphs[id] = g; }); const seen = new Set(list); const q = partsPlaced({ ...next, glyphs }, designsOn(next), list);
  return refreshConjuncts(q, { only: (g, i) => seen.has(i) && conjunctOf(g) });
};
