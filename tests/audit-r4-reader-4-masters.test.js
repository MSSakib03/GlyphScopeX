// Fourth round of the deep audit, second reading: all masters written as UFO files and read back, with a design and a headline style on.
import { describe, it, expect, beforeAll } from 'vitest';
import * as opentype from 'opentype.js';
import { FONTS } from './designs-hand.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { addMaster } from '../src/fontlab/engine/masters.js';
import { penFor } from '../src/fontlab/engine/family.js';
import { penMaster } from '../src/fontlab/engine/penWeight.js';
import { setHeadline } from '../src/fontlab/engine/headStyle.js';
import { inkOff } from '../src/fontlab/engine/conjunctBuilder.js';
import { dropDesign, useDesign as putDesign } from '../src/fontlab/engine/designs.js';
import { buildDesignspaceZip, readUfo } from '../src/fontlab/labExport.js';
import { masterFont } from '../src/studio/masterTools.js';

const parseCff = b => opentype.parse(b); beforeAll(async () => { await loadPathOps(); });
const step = (p, fn) => followAll(p, fn(p)); const style = (p, how) => step(p, x => setHeadline(x, { style: how, amount: 40 }).project);
const font = async () => {
  const own = FONTS.Beng(); const frame = await createFont({ family: 'Hand', upm: 1000, metrics: METRIC_PRESETS.bangla, cps: [65], opentype, parseCff });
  const p = step({ ...frame, glyphs: own.glyphs, design: { ...frame.design, settings: { ...frame.design?.settings, ...own.design.settings } } }, x => addMaster(x, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }).project); return step(p, x => penMaster(x, 'Bold', penFor(x, 700)));
};

describe('all masters as UFO files, with a design and a headline style on', () => {
  for (const id of ['hollow', 'shadow']) it(`${id} and Double: read back every master looks as it did, and both can be taken off in each`, async () => {
    const p0 = await font(); const p = style(step(p0, x => putDesign(x, id, {}).project), 'double'); const made = await buildDesignspaceZip(p, masterFont); const { project: q } = await readUfo([new File([await made.blob.arrayBuffer()], made.fileName)], { createFont, opentype, parseCff });
    const both = (a, b, most) => b.glyphs.forEach((g) => { if (!g.contours.length || !g.unicodes.length) return; const h = a.glyphs.find(x => x.name === g.name); const off = [inkOff(h.contours, g.contours), inkOff(h.meta.masters.Bold.contours, g.meta.masters.Bold.contours)]; expect([g.name, off.every(v => v < most), off]).toEqual([g.name, true, off]); });
    both(q, p, 0.01); both(step(style(q, 'plain'), x => dropDesign(x, id).project), p0, 0.002);
  });
});
