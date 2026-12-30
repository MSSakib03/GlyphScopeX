// Fifth round of the deep audit: a letter that comes to show another one's design by a paste, or a letter built of others that is made
// plain and tidied at once, knows the drawing under it as well: the design comes off it with the others.
import { it, expect, beforeAll } from 'vitest';
import { FONTS } from './designs-hand.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { inkOff } from '../src/fontlab/engine/conjunctBuilder.js';
import { resolveContours } from '../src/fontlab/engine/project.js';
import { setOutline } from '../src/fontlab/engine/edits.js';
import { dropDesign, useDesign as putDesign } from '../src/fontlab/engine/designs.js';
import { copyGlyphs, pasteGlyphs } from '../src/studio/commands.js';
import { addPenMaster, runInMasters } from '../src/studio/masterTools.js';

beforeAll(async () => { await loadPathOps(); });
const step = (p, fn) => followAll(p, fn(p)); const put = (p, id) => step(p, x => putDesign(x, id, {}).project); const drop = (p, id) => step(p, x => dropDesign(x, id).project);
const master = (p) => step(p, x => addPenMaster(x, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }, 700).project);
const pts = (cs) => cs.map(c => c.map(q => [q.x, q.y])); const paste = (p) => step(p, x => pasteGlyphs(x, [2], copyGlyphs(x, [1], 'd'), { doc: 'd' }));
it('pasted over a letter that shows the design too; and the letter it came from drawn on afterwards', () => {
  const p0 = master({ names: [], raw: {}, ...FONTS.Beng() }); const p = paste(put(p0, 'inline')); const want = paste(p0).glyphs[2];
  for (const q of [drop(p, 'inline'), drop(step(p, x => setOutline(x, 1, { contours: x.glyphs[1].contours.slice(1) })), 'inline')]) { expect(pts(q.glyphs[2].contours)).toEqual(pts(want.contours)); expect(pts(q.glyphs[2].meta.masters.Bold.contours)).toEqual(pts(want.meta.masters.Bold.contours)); }
});
it('a letter built of two others, made plain by an action that tidies points', () => {
  const own = FONTS.Beng(); const part = (glyph, dx) => ({ glyph, a: 1, b: 0, c: 0, d: 1, dx, dy: 0 }); const p0 = master({ names: [], raw: {}, ...own, glyphs: [...own.glyphs, { name: 'two', unicodes: [0xE001], advance: 1160, contours: [], components: [part(1, 0), part(2, 600)] }] });
  const q = drop(step(put(p0, 'shadow'), x => runInMasters(x, [{ id: 'cleanup', settings: {} }], [6]).project), 'shadow'); expect(q.glyphs[6].contours.length).toBeGreaterThan(0); expect(inkOff(resolveContours(p0, 6), q.glyphs[6].contours)).toBeLessThan(0.004);
});
