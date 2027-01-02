// Seventh round of the deep audit: a letter emptied while a design that widens it is on kept the wider width for good, for the design has
// nothing to come off any more (550 units for 540).
import { it, expect, beforeAll } from 'vitest';
import { FONTS } from './designs-hand.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { dropDesign, useDesign as putDesign } from '../src/fontlab/engine/designs.js';
import { emptyGlyph } from '../src/studio/commands.js';

beforeAll(async () => { await loadPathOps(); });
const step = (p, fn) => followAll(p, fn(p));
for (const id of ['weight', 'width']) it(`${id}: a letter emptied under it is as wide as it was drawn`, () => {
  const p = { names: [], raw: {}, ...FONTS.Beng() }; const i = p.glyphs.findIndex(g => g.contours.length); const on = step(p, x => putDesign(x, id, {}).project); expect(on.glyphs[i].advance).not.toBe(p.glyphs[i].advance);
  const off = step(step(on, x => emptyGlyph(x, i).project), x => dropDesign(x, id).project);
  expect(off.glyphs[i].contours).toEqual([]); expect(off.glyphs[i].advance).toBe(p.glyphs[i].advance);
});
