// Fourth round of the deep audit, second reading: a Bold written with a thicker pen, in a font with a design on.
import { describe, it, expect, beforeAll } from 'vitest';
import { FONTS } from './designs-hand.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { addMaster } from '../src/fontlab/engine/masters.js';
import { penFor } from '../src/fontlab/engine/family.js';
import { penMaster } from '../src/fontlab/engine/penWeight.js';
import { setOutline, setSpacing } from '../src/fontlab/engine/edits.js';
import { designedBase, dropDesign, useDesign as putDesign } from '../src/fontlab/engine/designs.js';

beforeAll(async () => { await loadPathOps(); });
const step = (p, fn) => followAll(p, fn(p));
const font = (name) => { const p = step({ names: [], raw: {}, ...FONTS[name]() }, x => addMaster(x, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }).project); return step(p, x => penMaster(x, 'Bold', penFor(x, 700))); };
const bold = (g) => g.meta.masters.Bold; const left = (g) => Math.min(...g.contours.flat().map(q => q.x)); const moved = (cs, dx) => cs.map(c => c.map(q => ({ ...q, x: q.x + dx, y: q.y + 0 }))); // (−0 is 0)
const wider = (p, i) => step(p, x => setSpacing(x, i, { lsb: Math.round(left(x.glyphs[i])) + 20 }));

describe('a letter with a design, and its Bold written with a thicker pen', () => {
  for (const [name, i] of [['Beng', 1], ['Latn', 1], ['Arab', 1]]) for (const id of ['hollow', 'shadow', 'wear']) it(`${name}, ${id}: another side bearing moves both, with the design`, () => {
    const p = font(name); const q = step(p, x => putDesign(x, id, {}).project); const r = wider(q, i); const dx = r.glyphs[i].contours[0][0].x - q.glyphs[i].contours[0][0].x; expect(dx).toBeGreaterThan(15);
    expect(moved(bold(r.glyphs[i]).contours, 0)).toEqual(moved(bold(q.glyphs[i]).contours, dx)); expect(bold(r.glyphs[i]).advance).toBe(bold(q.glyphs[i]).advance + dx); expect(moved(designedBase(r.glyphs[i], 'Bold').contours, 0)).toEqual(moved(bold(p.glyphs[i]).contours, dx));
    const back = step(r, x => dropDesign(x, id).project); expect(moved(back.glyphs[i].contours, 0)).toEqual(moved(p.glyphs[i].contours, dx)); expect(bold(back.glyphs[i]).advance).toBe(bold(p.glyphs[i]).advance + dx);
  });
  it('a shape drawn into a hollow letter comes into the Bold, whose own shapes stay as they are', () => {
    const q = step(font('Beng'), x => putDesign(x, 'hollow', {}).project); const dot = [[700, 0], [700, 60], [760, 60], [760, 0]].map(([x, y]) => ({ x, y, on: true }));
    const r = step(q, x => setOutline(x, 1, { contours: [...x.glyphs[1].contours, dot] })); expect(bold(r.glyphs[1]).contours).toHaveLength(bold(q.glyphs[1]).contours.length + 1); expect(bold(r.glyphs[1]).contours.slice(0, -1)).toEqual(bold(q.glyphs[1]).contours);
  });
});
