// Seventh round of the deep audit: side bearings given to a conjunct by hand, and a design put on, changed or taken off after it. The sides
// stayed the same numbers while a slant (or another width) moved everything else: taken off, the conjunct stood 94 units to the right of its place.
import { it, expect, beforeAll } from 'vitest';
import { FONTS } from './designs-hand.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { setSpacing } from '../src/fontlab/engine/edits.js';
import { inkBounds } from '../src/fontlab/engine/project.js';
import { makeConjuncts, inkOff } from '../src/fontlab/engine/conjunctBuilder.js';
import { dropDesign, useDesign as putDesign } from '../src/fontlab/engine/designs.js';
import { addMaster } from '../src/fontlab/engine/masters.js';

beforeAll(async () => { await loadPathOps(); });
const step = (p, fn) => followAll(p, fn(p)); const put = (p, id, s = {}) => step(p, x => putDesign(x, id, s).project); const drop = (p, id) => step(p, x => dropDesign(x, id).project);
const font = (bold) => { const own = FONTS.Beng(); const p = { names: [], raw: {}, ...own, glyphs: [...own.glyphs, { name: 'uni09CD', unicodes: [0x9CD], advance: 0, contours: [], components: [] }] }; const q = bold ? step(p, x => addMaster(x, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }).project) : p; return step(q, x => makeConjuncts(x, ['ন্ব']).project); };
const wider = (p) => { const i = p.glyphs.length - 1; return step(p, x => setSpacing(x, i, { advance: x.glyphs[i].advance + 14 })); }; const last = (p) => p.glyphs.at(-1);
const alike = (a, b) => { expect(last(a).advance).toBe(last(b).advance); expect(inkOff(last(a).contours, last(b).contours)).toBeLessThan(0.002); };
for (const bold of [false, true]) for (const id of ['slant', 'width', 'weight', 'shadow', 'inline', 'hollow']) it(`${id}${bold ? ', with a Bold' : ''}: a conjunct made wider under the design, or before it, stands where it should`, () => {
  const p = font(bold); const plain = wider(p); const on = put(p, id);
  const under = drop(wider(on), id); alike(under, plain); alike(drop(put(plain, id), id), plain); alike(put(plain, id), wider(on));
  const i = p.glyphs.length - 1; expect(Math.round(inkBounds(put(plain, id), i).xMin)).toBe(Math.round(inkBounds(on, i).xMin));
  if (bold) { const b = (x) => last(x).meta.masters.Bold; expect(Math.abs(b(under).advance - b(plain).advance)).toBeLessThan(2); expect(inkOff(b(under).contours, b(plain).contours)).toBeLessThan(0.02); }
});
it('slant taken from 8 to 14 degrees: it goes with the letters', () => { const p = font(); const q = put(put(wider(p), 'slant', { angle: 8 }), 'slant', { angle: 14 }); alike(q, wider(put(p, 'slant', { angle: 14 }))); alike(drop(q, 'slant'), wider(p)); });
