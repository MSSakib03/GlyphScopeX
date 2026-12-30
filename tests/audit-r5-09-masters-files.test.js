// Fifth round of the deep audit: all masters written as UFO files and read back. A design that makes letters wider had moved the parts of
// letters built from others, and in the Bold that stayed when it was taken off; and a Bold written with a thicker pen was one no longer.
import { it, expect, beforeAll } from 'vitest';
import * as opentype from 'opentype.js';
import { FONTS } from './designs-hand.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { inkOff } from '../src/fontlab/engine/conjunctBuilder.js';
import { setOutline } from '../src/fontlab/engine/edits.js';
import { masterDrawnOut } from '../src/fontlab/engine/masters.js';
import { dropDesign, useDesign as putDesign, withDesigns } from '../src/fontlab/engine/designs.js';
import { buildDesignspaceZip, readUfo } from '../src/fontlab/labExport.js';
import { addPenMaster, masterFont } from '../src/studio/masterTools.js';

const parseCff = b => opentype.parse(b); beforeAll(async () => { await loadPathOps(); });
const step = (p, fn) => followAll(p, fn(p)); const put = (p, id) => step(p, x => putDesign(x, id, {}).project);
const font = async () => {
  const own = FONTS.Beng(); const frame = await createFont({ family: 'Hand', upm: 1000, metrics: METRIC_PRESETS.bangla, cps: [65], opentype, parseCff }); const part = (glyph, dx) => ({ glyph, a: 1, b: 0, c: 0, d: 1, dx, dy: 0 });
  return step({ ...frame, glyphs: [...own.glyphs, { name: 'two', unicodes: [0xE001], advance: 1160, contours: [], components: [part(1, 0), part(2, 600)] }], design: { ...frame.design, settings: { ...frame.design?.settings, ...own.design.settings } } }, x => addPenMaster(x, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }, 700).project);
};
const back = async (p) => { const made = await buildDesignspaceZip(p, masterFont); return (await readUfo([new File([await made.blob.arrayBuffer()], made.fileName)], { createFont, opentype, parseCff })).project; };
const at = (p, name) => p.glyphs.findIndex(g => g.name === name); const near = (a, b, name) => { const [x, y] = [a, b].map(p => masterDrawnOut(p, at(p, name), 'Bold')); expect([name, x.advance, inkOff(x.contours, y.contours) < 0.004]).toEqual([name, y.advance, true]); };
it('a design that makes letters wider comes off a letter built from others in the Bold too', async () => { const p0 = await font(); const q = step(await back(put(p0, 'weight')), x => dropDesign(x, 'weight').project); near(q, p0, 'two'); });
it('the Bold goes on being written with its pen: another pen made again is the same, and it follows the strokes', async () => {
  const p = put(await font(), 'pen'); const q = await back(p); expect(q.design.pens).toBeUndefined(); near(step(q, x => withDesigns(x).project), p, p.glyphs[1].name);
  const p1 = await font(); const change = (x) => step(x, y => setOutline(y, at(y, p1.glyphs[1].name), { contours: y.glyphs[at(y, p1.glyphs[1].name)].contours.slice(0, 2) })); near(change(await back(p1)), change(p1), p1.glyphs[1].name);
});
