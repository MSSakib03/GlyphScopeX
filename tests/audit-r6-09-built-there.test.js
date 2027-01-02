// Sixth round of the deep audit: letters built from others (é on e) in another master, when a side of the letter they stand on is set.
// (1) A Bold written with a thicker pen takes the new side for e, but é kept its old width and the old place of its accent there.
// (2) A Bold that is drawn by hand keeps its sides, and so does é there; with Bolder or Narrower on, é kept what that design had added to it for good.
import { it, expect, beforeAll } from 'vitest';
import { FONTS } from './designs-hand.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { dropDesign, useDesign as putDesign } from '../src/fontlab/engine/designs.js';
import { addMaster, masterDrawnOut } from '../src/fontlab/engine/masters.js';
import { inkBounds } from '../src/fontlab/engine/project.js';
import { setSpacing } from '../src/fontlab/engine/edits.js';
import { addPenMaster } from '../src/studio/masterTools.js';

beforeAll(async () => { await loadPathOps(); });
const step = (p, fn) => followAll(p, fn(p)); const B = { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }; const comp = (glyph, dx) => ({ glyph, a: 1, b: 0, c: 0, d: 1, dx, dy: 0 });
const font = () => { const own = FONTS.Latn(); const g = own.glyphs; return { E: g.length, p: { names: [], raw: {}, ...own, glyphs: [...g, { name: 'uniE001', unicodes: [0xE001], advance: g[1].advance, contours: [], components: [comp(1, 0), comp(2, 200)] }] } }; };
const there = (p, E) => { const { advance, parts } = p.glyphs[E].meta.masters.Bold; return [advance, ...parts.map(c => c.dx)]; }; const closer = (p) => step(p, x => setSpacing(x, 1, { lsb: Math.round(inkBounds(x, 1).xMin) - 13 }));
for (const id of [null, 'weight', 'width']) {
  const on = (p) => (id ? step(p, x => putDesign(x, id, {}).project) : p); const off = (p) => (id ? step(p, x => dropDesign(x, id).project) : p);
  it(`${id || 'no design'}: what is built on a letter goes along with it in the Bold of a pen`, () => {
    const { E, p: p0 } = font(); const p = on(step(p0, x => addPenMaster(x, B, 700).project)); const q = closer(p); const [w, a, b] = there(p, E); expect(there(q, E)).toEqual([w - 13, a, b - 13]);
    expect(masterDrawnOut(q, E, 'Bold').advance).toBe(masterDrawnOut(q, 1, 'Bold').advance); const bare = closer(off(p)); expect(there(off(q), E)).toEqual(there(bare, E)); expect(off(q).glyphs[E].advance).toBe(bare.glyphs[E].advance);
  });
  it(`${id || 'no design'}: in a Bold that keeps its sides it stays, and the design comes off it there`, () => {
    const { E, p: p0 } = font(); const s = step(p0, x => addMaster(x, B).project); const q = off(closer(on(s))); expect(there(q, E)).toEqual(there(closer(s), E)); expect(there(q, E)[0]).toBe(s.glyphs[1].advance);
  });
}
