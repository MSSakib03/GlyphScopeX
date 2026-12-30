// Fifth round of the deep audit: how heavy a font is, for the designs that ask, is read from its letters. The conjuncts that follow
// them show the designs that are on, and were measured with them: the same design made again gave other strokes each time.
import { it, expect, beforeAll } from 'vitest';
import { FONTS } from './designs-hand.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { makeConjuncts } from '../src/fontlab/engine/conjunctBuilder.js';
import { useDesign as putDesign, withDesigns } from '../src/fontlab/engine/designs.js';

beforeAll(async () => { await loadPathOps(); });
const step = (p, fn) => followAll(p, fn(p)); const put = (p, id) => step(p, x => putDesign(x, id, {}).project);
const font = () => { const own = FONTS.Beng(); return step({ names: [], raw: {}, ...own, glyphs: [...own.glyphs, { name: 'uni09CD', unicodes: [0x9CD], advance: 0, contours: [], components: [] }] }, x => makeConjuncts(x, ['ন্ব', 'ক্ত', 'ব্ব', 'ন্ন', 'ক্ক', 'ত্ত', 'ন্ত', 'ত্ব']).project); };
const letters = (p) => p.glyphs.slice(1, 6).map(g => [g.name, g.advance, g.contours.map(c => c.map(q => [q.x, q.y]))]);
it('Lighter or bolder made again is the same, and so whether it or another design was put on first', () => {
  for (const other of ['pen', 'hollow']) { const p = put(put(font(), 'weight'), other); expect(letters(step(p, x => withDesigns(x).project))).toEqual(letters(p)); expect(letters(put(put(font(), other), 'weight'))).toEqual(letters(p)); }
});
