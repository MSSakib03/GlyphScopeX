// Seventh round of the deep audit: a list of actions, "Slanted, to begin an italic", with a design on. Without one the Bold was slanted with the
// main master, for points came on the curves; with one the slant was done by itself beneath the design, and the Bold stayed upright.
import { it, expect, beforeAll } from 'vitest';
import { FONTS } from './designs-hand.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { addMaster } from '../src/fontlab/engine/masters.js';
import { runInMasters } from '../src/studio/masterTools.js';
import { inkOff } from '../src/fontlab/engine/conjunctBuilder.js';
import { dropDesign, useDesign as putDesign } from '../src/fontlab/engine/designs.js';

beforeAll(async () => { await loadPathOps(); });
const step = (p, fn) => followAll(p, fn(p)); const SLANT = { id: 'slant', settings: { angle: 10 } }; const TIDY = [{ id: 'extrema', settings: {} }, { id: 'roundpts', settings: {} }];
const font = () => step({ names: [], raw: {}, ...FONTS.Arab() }, x => addMaster(x, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }).project);
const both = (list) => {
  const p = font(); const ids = p.glyphs.flatMap((g, k) => (g.contours.length ? [k] : [])); const plain = runInMasters(p, list, ids); const on = step(p, x => putDesign(x, 'corners', {}).project); const under = runInMasters(on, list, ids);
  return { p, ids, plain, under, a: followAll(p, plain.project), b: step(followAll(on, under.project), x => dropDesign(x, 'corners').project) };
};
it('a slant and then points at the extremes: the Bold leans under a design as it does without one', () => {
  const { ids, plain, under, a, b } = both([SLANT, ...TIDY]); expect(plain.also).toEqual(['Bold']); expect(under.also).toEqual(['Bold']); expect(under.not).toEqual([]);
  ids.forEach((i) => { const [x, y] = [a, b].map(q => q.glyphs[i].meta.masters.Bold); expect(Math.abs(x.advance - y.advance)).toBeLessThan(3); expect(inkOff(x.contours, y.contours)).toBeLessThan(0.05); });
});
it('a slant alone leaves the Bold as it was, with a design or without', () => { const { p, ids, plain, under, b } = both([SLANT]); expect(plain.not).toEqual(['Bold']); expect(under.not).toEqual(['Bold']); ids.forEach(i => expect(b.glyphs[i].meta.masters.Bold.advance).toBe(p.glyphs[i].meta.masters?.Bold?.advance ?? p.glyphs[i].advance)); });
