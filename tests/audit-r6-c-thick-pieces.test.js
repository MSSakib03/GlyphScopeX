// Sixth round of the deep audit: a design put on a real Bengali font with a Bold held the page for 60-65 ms at a time, twice over: one part of a
// conjunct made thicker in one go, and a conjunct under a design that hollows letters taken to the Bold in one go. Both give way between their steps.
import { it, expect, beforeAll } from 'vitest';
import { FONTS } from './designs-hand.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { composing, composeConjunct, followingConjuncts, makeConjuncts, resolveConjunct } from '../src/fontlab/engine/conjunctBuilder.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { replaceGlyphs } from '../src/fontlab/engine/edits.js';
import { drawnOf, dressing, onDrawings, setHeadline } from '../src/fontlab/engine/headStyle.js';
import { underDesigns, useDesign as putDesign } from '../src/fontlab/engine/designs.js';
import { addPenMaster } from '../src/studio/masterTools.js';

beforeAll(async () => { await loadPathOps(); });
const step = (p, fn) => followAll(p, fn(p));
const font = () => { const own = FONTS.Beng(); return step({ names: [], raw: {}, ...own, glyphs: [...own.glyphs, { name: 'uni09CD', unicodes: [0x9CD], advance: 0, contours: [], components: [] }] }, x => makeConjuncts(x, ['ন্ব', 'ক্ত']).project); };
const count = (gen) => { let n = 0; let r = gen.next(); while (!r.done) { n++; r = gen.next(); } return [n, r.value]; };
// (the same letters as new outlines: nothing that was worked out from them is known)
const afresh = (p, k = 1) => replaceGlyphs(p, new Map([1, 2, 3, 4, 5].map(i => [i, { ...p.glyphs[i], contours: p.glyphs[i].contours.map(c => c.map(o => ({ ...o, y: Math.round(o.y * k) }))) }])));

it('a part made thicker: between its steps too, and it comes out the same', () => {
  const p = afresh(font()); for (const g of p.glyphs.filter(x => x.meta?.conjunct)) {
    const conj = g.meta.conjunct; const small = resolveConjunct(p, conj).items.filter(x => Math.sqrt(Math.abs(x.part.sx * x.part.sy)) < 0.97).length; expect(small).toBeGreaterThan(0);
    const [n] = count(composing(afresh(p), [conj])); const plain = 1 + 2 * conj.parts.length; expect(n).toBeGreaterThanOrEqual(plain + 2 * small);
    expect(composeConjunct(p, conj).contours).toEqual(g.contours);
  }
});
it('under Hollow, with a Bold: between the parts on the way to the Bold, and the conjuncts are those made all at once', () => {
  const b = step(font(), x => addPenMaster(x, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }, 700).project); const on = step(b, x => putDesign(x, 'hollow', {}).project);
  const parts = on.glyphs.reduce((s, g) => s + (g.meta?.conjunct?.parts.length || 0), 0); const next = underDesigns(on, d => afresh(d, 1.02)).project; const [n, q] = count(followingConjuncts(on, next));
   expect(n).toBeGreaterThan(8 * parts); const again = followAll(on, next); q.glyphs.forEach((g, i) => { if (g.meta?.conjunct) expect(g.contours).toEqual(again.glyphs[i].contours); });
});
it('the headline of new letters, which both look for first, is looked for in a step of its own', () => {
  const p = step(font(), x => setHeadline(x, { style: 'double', amount: 40 }).project); const d = drawnOf(p); const made = replaceGlyphs(d, new Map([[1, { ...d.glyphs[1], contours: d.glyphs[1].contours.map(c => c.map(o => ({ ...o, x: o.x + (o.y < 300 ? 9 : 0) }))) }]]));
  const gen = dressing(made, p, d); const [n, q] = count(gen); expect(n).toBeGreaterThan(1);
  expect(q.glyphs[1].contours).toEqual(onDrawings(p, () => made).glyphs[1].contours);
});
