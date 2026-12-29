// What a click with the Anchor tool will do, worked out before it is made, so that it can be said beside the pointer (C21):
// which group of places it belongs to, and whether this glyph is the one that carries a mark or the mark itself.

import { mainScriptOf } from './scripts';

const charOf = (p, name) => { const g = p.glyphs.find(x => x.name === name && !x.removed); return g?.unicodes?.length ? String.fromCodePoint(g.unicodes[0]) : null; };
/** @returns {{ role: 'marks'|'bases', kind: 'base'|'mark', cls: object|null, where: 'top'|'bottom', name: string, moves: boolean, says: string }} */
export const anchorPlan = (p, g, pt, wanted = null) => {
  const ch = g.unicodes[0] !== undefined ? String.fromCodePoint(g.unicodes[0]) : ''; const isMark = ch ? /[\p{Mn}\p{Me}]/u.test(ch) || (/\p{Mc}/u.test(ch) && !g.advance) : /comb|mark|sign/i.test(g.name); /* (a vowel sign that stands beside its letter, া, carries marks as a letter does) */ const role = wanted || (isMark ? 'marks' : 'bases'); const has = (c) => !!c[role]?.[g.name];
  // (a letter stands in the groups of marks on letters, a mark that carries others in those of marks on marks)
  const kind = role === 'bases' && isMark ? 'mark' : 'base'; const classes = (p.anchors || []).filter(c => role === 'marks' || (c.kind === 'mark') === (kind === 'mark'));
  // the group of the side clicked, by where its letters have their places; one this glyph has no place in yet comes first
  const half = (p.os2?.sxHeight || p.upm * 0.5) / 2; const where = pt.y > half ? 'top' : 'bottom';
  const sideOf = (c) => { const ys = Object.values(Object.keys(c.bases || {}).length ? c.bases : c.marks || {}).map(a => a[1]).sort((a, b) => a - b); return ys.length ? (ys[ys.length >> 1] > half ? 'top' : 'bottom') : where; };
  const here = classes.filter(c => sideOf(c) === where);
  // (the groups the Studio made hold all that belongs in them: one of those is free only for what was taken out of it by hand)
  const free = (c) => !has(c) && (!c.auto || !!c.own?.[role]?.includes(g.name)); const far = (c) => Math.hypot(c[role][g.name][0] - pt.x, c[role][g.name][1] - pt.y); const near = (role === 'marks' ? classes : here).filter(has).sort((a, b) => (role === 'marks' && (a.kind === 'mark') - (b.kind === 'mark')) || far(a) - far(b))[0]; // (a mark holds on in one place, wherever it is clicked: the one for letters)
  const main = mainScriptOf(p); const usual = here.filter(c => !c.auto?.place);
  const cls = here.find(free) || near || usual.find(c => c.auto?.scripts.includes(main)) || usual[0] || here[0] || classes.find(free) || null; const moves = !!cls && has(cls); const name = String(cls?.name || where).replace(/^.*:\s+(?=\S)/, '');
  const marks = Object.keys(cls?.marks || {}).map(n => charOf(p, n)).filter(Boolean).slice(0, 3).map(c => (/\p{M}/u.test(c) ? `◌${c}` : c)).join(' ');
  return { role, kind, cls, where, name, moves, says: moves ? `Moves “${name}”` : role === 'marks' ? `Where this mark holds on: ${name}` : marks ? `Place for ${marks} (${name})` : `New place: ${name}` };
};
