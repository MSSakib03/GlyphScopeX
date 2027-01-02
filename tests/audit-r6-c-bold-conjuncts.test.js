// Sixth round of the deep audit: a Bold made by a thicker pen in a font that has conjuncts already. Every conjunct counted as drawn by hand in
// the Bold: a design put on later was not on it there (Hollow in the Regular, solid in the Bold), one that was on when the Bold was made never
// came off it, and it did not follow its letters in the Bold. A conjunct built after the Bold had none of this.
import { it, expect, beforeAll } from 'vitest';
import { FONTS } from './designs-hand.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { inkOff, makeConjuncts } from '../src/fontlab/engine/conjunctBuilder.js';
import { setMasterGlyph } from '../src/fontlab/engine/masters.js';
import { dropDesign, useDesign as putDesign } from '../src/fontlab/engine/designs.js';
import { addPenMaster } from '../src/studio/masterTools.js';

let none; beforeAll(async () => { await loadPathOps(); const own = FONTS.Beng(); none = { names: [], raw: {}, ...own, glyphs: [...own.glyphs, { name: 'uni09CD', unicodes: [0x9CD], advance: 0, contours: [], components: [] }] }; });
const step = (p, fn) => followAll(p, fn(p)); const put = (p, id) => step(p, x => putDesign(x, id, {}).project); const drop = (p, id) => step(p, x => dropDesign(x, id).project);
const conj = (p) => step(p, x => makeConjuncts(x, ['ন্ব', 'ক্ত']).project); const bold = (p) => step(p, x => addPenMaster(x, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }, 700).project);
const same = (a, b) => { const list = b.glyphs.filter(g => g.meta?.conjunct); expect(list).toHaveLength(2); list.forEach((g) => { const [x, y] = [a.glyphs.find(h => h.name === g.name), g].map(h => h.meta.masters.Bold); expect([g.name, x.advance, inkOff(x.contours, y.contours) < 0.002]).toEqual([g.name, y.advance, true]); }); };

it('is made of its letters there, as one built after the Bold', () => { const p = bold(conj(none)); same(p, conj(bold(none))); p.glyphs.forEach(g => expect(g.meta?.conjunct?.masters?.Bold?.hand).toBeUndefined()); });
for (const id of ['hollow', 'slant']) it(`${id}, before the Bold or after it: it is on the conjuncts of the Bold, and comes off them`, () => {
  const plain = conj(bold(none)); const want = put(plain, id); const before = bold(put(conj(none), id)); const after = put(bold(conj(none)), id);
  same(before, want); same(after, want); same(drop(before, id), plain); same(drop(after, id), plain);
});
it('a letter drawn on in the Bold: its conjunct goes along', () => {
  const change = (p) => step(p, x => { const m = x.glyphs[2].meta.masters.Bold; return setMasterGlyph(x, 2, 'Bold', { advance: m.advance, contours: m.contours.map(c => c.map(q => ({ ...q, y: q.y < 100 ? q.y - 60 : q.y }))) }); });
  const p = bold(conj(none)); const q = change(p); same(q, change(conj(bold(none)))); expect(q.glyphs.some((g, i) => g.meta?.conjunct && inkOff(g.meta.masters.Bold.contours, p.glyphs[i].meta.masters.Bold.contours) > 0.01)).toBe(true);
});
