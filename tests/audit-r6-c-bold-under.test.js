// Sixth round of the deep audit: a Bold made by a thicker pen while a design is on, in a font with conjuncts. The stems were measured on the
// conjuncts as well, which showed the design: with Line inside on, half a stem was taken for the stem, and the whole Bold came out too light.
import { it, expect, beforeAll } from 'vitest';
import { FONTS } from './designs-hand.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { inkOff, makeConjuncts } from '../src/fontlab/engine/conjunctBuilder.js';
import { penFor } from '../src/fontlab/engine/family.js';
import { dropDesign, useDesign as putDesign } from '../src/fontlab/engine/designs.js';
import { addPenMaster, plainFont } from '../src/studio/masterTools.js';

beforeAll(async () => { await loadPathOps(); });
const step = (p, fn) => followAll(p, fn(p)); const font = () => { const own = FONTS.Beng(); return step({ names: [], raw: {}, ...own, glyphs: [...own.glyphs, { name: 'uni09CD', unicodes: [0x9CD], advance: 0, contours: [], components: [] }] }, x => makeConjuncts(x, ['ন্ব', 'ক্ত', 'ন্ত', 'ক্ব', 'ব্ব', 'ন্ন']).project); };
const bold = (p) => step(p, x => addPenMaster(x, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }, 700).project);
for (const id of ['hollow', 'inline', 'shadow', 'weight']) it(`${id}: the Bold is the one the font gets without it`, () => {
  const p0 = font(); const on = step(p0, x => putDesign(x, id, {}).project); expect(penFor(plainFont(on), 700)).toEqual(penFor(plainFont(p0), 700));
  const want = bold(p0); const off = step(bold(on), x => dropDesign(x, id).project);
  want.glyphs.forEach((g, i) => { if (!g.contours.length || g.meta?.conjunct) return; const [a, b] = [off.glyphs[i], g].map(x => x.meta.masters.Bold); expect([g.name, a.advance, inkOff(a.contours, b.contours) < 0.002]).toEqual([g.name, b.advance, true]); });
});
