// Seventh round of the deep audit: a letter built from parts, in a font with a headline style and a design on. An action that gives it another shape
// draws it out, and its headline was then worked out backwards from what was shown: the design stayed in the letter for good.
import { it, expect, beforeAll } from 'vitest';
import { FONTS } from './designs-hand.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { inkOff } from '../src/fontlab/engine/conjunctBuilder.js';
import { dropDesign, useDesign as putDesign } from '../src/fontlab/engine/designs.js';
import { setHeadline } from '../src/fontlab/engine/headStyle.js';
import { addMaster, masterDrawnOut, setMasterGlyph } from '../src/fontlab/engine/masters.js';
import { runInMasters } from '../src/studio/masterTools.js';

beforeAll(async () => { await loadPathOps(); });
const step = (p, fn) => followAll(p, fn(p)); const part = (glyph, dx) => ({ glyph, a: 1, b: 0, c: 0, d: 1, dx, dy: 0 });
const heavier = (x) => x.glyphs.reduce((q, g, i) => (g.contours.length ? setMasterGlyph(q, i, 'Bold', { contours: g.contours.map(c => c.map(t => ({ ...t, x: Math.round(t.x * 1.08), y: Math.round(t.y * 1.03) }))), advance: Math.round(g.advance * 1.08) }) : q), x);
const font = () => { const own = FONTS.Beng(); const two = { name: 'two', unicodes: [0xE001], advance: own.glyphs[1].advance + own.glyphs[2].advance, contours: [], components: [part(1, 0), part(2, own.glyphs[1].advance)] }; return step(step({ names: [], raw: {}, ...own, glyphs: [...own.glyphs, two] }, x => addMaster(x, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }).project), heavier); };
const ACTS = [{ id: 'xheight', settings: { from: 500, to: 520 } }, { id: 'weight', settings: { amount: 8, keepHeight: true } }, { id: 'round', settings: { radius: 12 } }];
for (const act of ACTS) it(`${act.id}: the style and the design come off it again, in every master`, () => {
  const p = font(); const i = p.glyphs.length - 1; const run = (x) => step(x, y => runInMasters(y, [act], [i]).project); const want = run(p);
  const on = run(step(step(p, x => setHeadline(x, { style: 'double', amount: 40 }).project), x => putDesign(x, 'weight', {}).project)); expect(on.glyphs[i].meta.headed.style).toBe('double'); expect(on.glyphs[i].meta.designed).toBeTruthy();
  const off = step(step(on, x => dropDesign(x, 'weight').project), x => setHeadline(x, { style: 'plain' }).project); const [a, b] = [off.glyphs[i], want.glyphs[i]];
  expect(a.advance).toBe(b.advance); expect(inkOff(a.contours, b.contours)).toBeLessThan(0.001); const [A, B] = [off, want].map(x => masterDrawnOut(x, i, 'Bold')); expect(A.advance).toBe(B.advance); expect(inkOff(A.contours, B.contours)).toBeLessThan(0.001);
});
