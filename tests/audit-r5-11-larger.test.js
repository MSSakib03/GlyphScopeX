// Fifth round of the deep audit: every letter made larger or smaller in one step (Letters side by side). The conjuncts went on standing as
// they were: they were taken for drawn by hand and no longer followed their letters, and a design that was on stayed in them for good.
import { it, expect, beforeAll } from 'vitest';
import { FONTS } from './designs-hand.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { exactBounds } from '../src/fontlab/engine/outline.js';
import { inkOff, makeConjuncts } from '../src/fontlab/engine/conjunctBuilder.js';
import { setOutline, setSpacing } from '../src/fontlab/engine/edits.js';
import { resizeAll } from '../src/fontlab/engine/lineUp.js';
import { dropDesign, useDesign as putDesign } from '../src/fontlab/engine/designs.js';
import { deleteGlyphs, editMaster } from '../src/studio/commands.js';
import { drawnInMasters } from '../src/studio/beneathDesigns.js';
import { addPenMaster } from '../src/studio/masterTools.js';

beforeAll(async () => { await loadPathOps(); });
const step = (p, fn) => followAll(p, fn(p)); const larger = (p, k) => step(p, x => drawnInMasters(x, (_, q) => resizeAll(q, k)));
const font = () => { const own = FONTS.Beng(); const p = step({ names: [], raw: {}, ...own, glyphs: [...own.glyphs, { name: 'uni09CD', unicodes: [0x9CD], advance: 0, contours: [], components: [] }] }, x => addPenMaster(x, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }, 700).project); return step(p, x => makeConjuncts(x, ['ন্ব', 'ক্ত']).project); };
const conj = (p) => p.glyphs.find(g => g.meta?.conjunct); const bold = (g) => g.meta.masters.Bold; const high = (cs) => exactBounds(cs).yMax - exactBounds(cs).yMin;
it('conjuncts grow with their letters and go on following them', () => {
  const p = font(); const q = larger(p, 1.12); const k = conj(q).meta.conjunct; expect(k.live).not.toBe(false); [x => x.contours, x => bold(x).contours].forEach(of => expect(high(of(conj(q))) / high(of(conj(p)))).toBeCloseTo(1.12, 1));
  const r = step(q, x => setOutline(x, 2, { contours: x.glyphs[2].contours.slice(0, 1) })); expect(inkOff(conj(q).contours, conj(r).contours)).toBeGreaterThan(0.05);
});
it('the sides one was given by itself grow too, in each master', () => {
  let p = font(); const i = p.glyphs.indexOf(conj(p)); p = step(p, x => setSpacing(x, i, { rsb: 100 })); p = step(p, x => editMaster(x, 'Bold', q => setSpacing(q, i, { rsb: 150 })).project); const q = larger(p, 1.2); const right = (m) => m.advance - exactBounds(m.contours).xMax;
  expect(Math.abs(right(q.glyphs[i]) - 120)).toBeLessThan(3); expect(Math.abs(right(bold(q.glyphs[i])) - 180)).toBeLessThan(3);
});
it('a design that was on comes off them again', () => {
  for (const id of ['shadow', 'slant', 'wear']) { const p = font(); const q = step(larger(step(p, x => putDesign(x, id, {}).project), 1.12), x => dropDesign(x, id).project); const want = larger(p, 1.12); expect([id, inkOff(conj(want).contours, conj(q).contours) < 0.006]).toEqual([id, true]); }
});
it('a conjunct whose letter is deleted goes in the Bold as well', () => { const p = font(); const q = step(p, x => deleteGlyphs(x, [2])); const i = p.glyphs.indexOf(conj(p)); expect(q.glyphs[i].contours).toEqual([]); expect(q.glyphs[i].meta.masters?.Bold?.contours?.length || 0).toBe(0); });
