// What a click with the Anchor tool will do, worked out before it is made, so that it can be said beside the pointer (C21):
// which group of places it belongs to, and whether this glyph is the one that carries a mark or the mark itself.

const charOf = (p, name) => { const g = p.glyphs.find(x => x.name === name && !x.removed); return g?.unicodes?.length ? String.fromCodePoint(g.unicodes[0]) : null; };
/** @returns {{ role: 'marks'|'bases', cls: object|null, where: 'top'|'bottom', name: string, moves: boolean, says: string }} */
export const anchorPlan = (p, g, pt, wanted = null) => {
  const ch = g.unicodes[0] !== undefined ? String.fromCodePoint(g.unicodes[0]) : ''; const role = wanted || ((ch ? /\p{M}/u.test(ch) : /comb|mark|sign/i.test(g.name)) ? 'marks' : 'bases'); const classes = p.anchors || [];
  // the group of the side clicked, by where its letters have their places; one this glyph has no place in yet comes first
  const half = (p.os2?.sxHeight || p.upm * 0.5) / 2; const where = pt.y > half ? 'top' : 'bottom';
  const sideOf = (c) => { const ys = Object.values(Object.keys(c.bases || {}).length ? c.bases : c.marks || {}).map(a => a[1]).sort((a, b) => a - b); return ys.length ? (ys[ys.length >> 1] > half ? 'top' : 'bottom') : where; };
  const free = (c) => !c[role]?.[g.name]; const here = classes.filter(c => sideOf(c) === where); const cls = here.find(free) || here[0] || classes.find(free) || null; const moves = !!cls && !free(cls); const name = String(cls?.name || where).replace(/^.*:\s+(?=\S)/, '');
  const marks = Object.keys(cls?.marks || {}).map(n => charOf(p, n)).filter(Boolean).slice(0, 3).map(c => (/\p{M}/u.test(c) ? `◌${c}` : c)).join(' ');
  return { role, cls, where, name, moves, says: moves ? `Moves “${name}”` : role === 'marks' ? `Where this mark holds on: ${name}` : marks ? `Place for ${marks} (${name})` : `New place: ${name}` };
};
