// Sixth round of the deep audit: the shared dot of a font (Forms > Shared shapes) given another shape or size while a design is on. A dot made
// larger was made larger with the design in it, which then never came off; one of another shape did not show the design at all.
import { it, expect, beforeAll } from 'vitest';
import { FONTS } from './designs-hand.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { inkOff } from '../src/fontlab/engine/conjunctBuilder.js';
import { ensureMark, setDot } from '../src/fontlab/engine/families.js';
import { designedCount, dropDesign, useDesign as putDesign } from '../src/fontlab/engine/designs.js';
import { addPenMaster } from '../src/studio/masterTools.js';

beforeAll(async () => { await loadPathOps(); });
const step = (p, fn) => followAll(p, fn(p)); const put = (p, id) => step(p, x => putDesign(x, id, {}).project); const drop = (p, id) => step(p, x => dropDesign(x, id).project);
const one = () => step({ names: [], raw: {}, ...FONTS.Arab() }, x => setDot(x, { shape: 'round', size: 180 })); const two = () => step(one(), x => addPenMaster(x, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }, 700).project);
for (const [kind, font] of [['one master', one], ['a Bold', two]]) for (const [what, how] of [['larger', { size: 260 }], ['square', { shape: 'square', size: 200 }]]) it(`${what}, ${kind}: the design is on the new dot, and comes off it`, () => {
  for (const id of ['hollow', 'corners']) {
    const p = font(); const i = ensureMark(p, 'dot').gid; const on = put(p, id); if (!on.glyphs[i].meta?.designed) { expect(id).toBe('corners'); continue; }
    const q = step(on, x => setDot(x, how)); const want = step(p, x => setDot(x, how)); expect(designedCount(q).stale).toBe(0); const off = drop(q, id);
    const pair = (g, n) => (n ? g.meta.masters[n].contours : g.contours); for (const n of kind === 'a Bold' ? [null, 'Bold'] : [null]) expect([id, n, inkOff(pair(off.glyphs[i], n), pair(want.glyphs[i], n)) < 0.01]).toEqual([id, n, true]);
  }
});
