// Seventh round of the deep audit: in projects saved by older versions the conjuncts that were there when a Bold was written with a thicker pen are
// marked as drawn by hand in it. No design reaches them there and they do not follow their letters. The mark comes off when such a project is opened.
import { it, expect, beforeAll } from 'vitest';
import * as opentype from 'opentype.js';
import { FONTS } from './designs-hand.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { createFont } from '../src/fontlab/engine/newFont.js';
import { inkOff, makeConjuncts } from '../src/fontlab/engine/conjunctBuilder.js';
import { dropDesign, useDesign as putDesign } from '../src/fontlab/engine/designs.js';
import { shapeKey } from '../src/fontlab/engine/outline.js';
import { addPenMaster } from '../src/studio/masterTools.js';
import { readGsx, writeGsx } from '../src/studio/gsxFile.js';

beforeAll(async () => { await loadPathOps(); });
const parseCff = b => opentype.parse(b); const step = (p, fn) => followAll(p, fn(p)); const last = (p) => p.glyphs.at(-1); const bold = (p) => last(p).meta.masters.Bold;
/** A font as an older version left it: `by` what the hand did to the conjunct in the Bold after the pen wrote it. */
const old = async (by = 0) => {
  const own = FONTS.Beng(); const frame = await createFont({ family: 'Zed', upm: 1000, metrics: { ascender: 850, descender: -300, xHeight: 500, capHeight: 700, lineGap: 0 }, cps: [65], opentype, parseCff });
  let p = { ...frame, ...own, os2: { ...frame.os2, ...own.os2 }, design: { ...frame.design, ...own.design }, glyphs: [...own.glyphs, { name: 'uni09CD', unicodes: [0x9CD], advance: 0, contours: [], components: [] }] };
  p = step(p, x => makeConjuncts(x, ['ন্ব']).project); p = step(p, x => addPenMaster(x, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }, 700).project);
  const g = last(p); const m = g.meta.masters.Bold; const contours = by ? m.contours.map((c, i) => (i ? c : c.map((q, k) => (k ? q : { ...q, x: q.x + by })))) : m.contours;
  return { ...p, glyphs: [...p.glyphs.slice(0, -1), { ...g, meta: { ...g.meta, penMade: { Bold: shapeKey(m.contours) }, masters: { Bold: { ...m, contours } }, conjunct: { ...g.meta.conjunct, masters: { Bold: { hand: true } } } } }] };
};
const saved = async (p) => readGsx(new Blob([writeGsx({ name: 'T', project: p })]), { parseCff });
it('the conjunct is as it was, and a design goes on and comes off in the Bold too', async () => {
  const p = await old(); const q = await saved(p); expect(last(q).meta.conjunct.masters.Bold.hand).toBeUndefined(); expect(inkOff(bold(q).contours, bold(p).contours)).toBeLessThan(0.001); expect(bold(q).advance).toBe(bold(p).advance);
  for (const id of ['hollow', 'slant']) {
    const on = step(q, x => putDesign(x, id, {}).project); expect(inkOff(bold(on).contours, bold(q).contours)).toBeGreaterThan(0.1);
    const off = step(on, x => dropDesign(x, id).project); expect(inkOff(bold(off).contours, bold(q).contours)).toBeLessThan(0.02); expect(Math.abs(bold(off).advance - bold(q).advance)).toBeLessThan(2);
  }
});
it('one that was drawn on in the Bold keeps its mark, and so does any while a design is on', async () => {
  expect(last(await saved(await old(30))).meta.conjunct.masters).toEqual({ Bold: { hand: true } });
  const p = await old(); expect(last(await saved(step(p, x => putDesign(x, 'slant', {}).project))).meta.conjunct.masters).toEqual({ Bold: { hand: true } });
});
