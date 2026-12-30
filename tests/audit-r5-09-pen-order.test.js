// Fifth round of the deep audit: designs on a font whose Bold is written with a thicker pen. Each design is put on the drawing of the
// Bold, once, whatever order they were chosen in.
import { it, expect, beforeAll } from 'vitest';
import { FONTS } from './designs-hand.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { inkOff } from '../src/fontlab/engine/conjunctBuilder.js';
import { designedBase, dropDesign, useDesign as putDesign } from '../src/fontlab/engine/designs.js';
import { addPenMaster } from '../src/studio/masterTools.js';

beforeAll(async () => { await loadPathOps(); });
const step = (p, fn) => followAll(p, fn(p)); const put = (p, id) => step(p, x => putDesign(x, id, {}).project);
const font = (name) => step({ names: [], raw: {}, ...FONTS[name]() }, x => addPenMaster(x, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }, 700).project);
const pts = (cs) => cs.map(c => c.map(q => [q.x, q.y]));
for (const [name, one, two] of [['Beng', 'ends', 'hollow'], ['Beng', 'pen', 'corners'], ['Arab', 'pen', 'hollow'], ['Arab', 'pen', 'shadow'], ['Latn', 'ends', 'shadow']]) it(`${name}: ${one} and then ${two}, or the other way round, give the same Bold, and both come off it`, () => {
  const p0 = font(name); const a = put(put(p0, one), two); const b = put(put(p0, two), one);
  p0.glyphs.forEach((g, i) => { if (!g.contours.length) return; const [m, n] = [a, b].map(p => p.glyphs[i].meta.masters.Bold.contours); expect([g.name, inkOff(m, n) < 0.003]).toEqual([g.name, true]); expect(pts(designedBase(a.glyphs[i], 'Bold').contours)).toEqual(pts(g.meta.masters.Bold.contours)); });
  const off = [one, two].reduce((p, id) => step(p, x => dropDesign(x, id).project), a); off.glyphs.forEach((g, i) => { const m = p0.glyphs[i].meta?.masters?.Bold; if (m) expect([g.name, pts(g.meta.masters.Bold.contours), g.meta.masters.Bold.advance]).toEqual([g.name, pts(m.contours), m.advance]); });
});
it('another pen for the strokes is another pen in the Bold as well, also under a design that is on already', () => {
  const p = put(font('Arab'), 'corners'); const q = put(p, 'pen'); const alef = (x) => x.glyphs[3]; expect(inkOff(alef(q).contours, alef(p).contours)).toBeGreaterThan(0.1); expect(inkOff(alef(q).meta.masters.Bold.contours, alef(p).meta.masters.Bold.contours)).toBeGreaterThan(0.1);
});
