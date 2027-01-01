// Sixth round of the deep audit: a font with a design on. (1) Actions that reshape letters (Slant, Scale, Bolder …) were done to what the letters
// show: the design stayed in them for good, and the next one came on top of it. (2) Letters made larger or put on their lines: one that was
// drawn on since the design was put on got the design a second time over, which nobody had asked for.
import { it, expect, beforeAll } from 'vitest';
import { FONTS } from './designs-hand.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { inkOff, makeConjuncts } from '../src/fontlab/engine/conjunctBuilder.js';
import { setOutline } from '../src/fontlab/engine/edits.js';
import { nudgeLetters, resizeAll } from '../src/fontlab/engine/lineUp.js';
import { designedCount, dropDesign, useDesign as putDesign } from '../src/fontlab/engine/designs.js';
import { setHeadline } from '../src/fontlab/engine/headStyle.js';
import { drawnInMasters } from '../src/studio/beneathDesigns.js';
import { addPenMaster, runInMasters } from '../src/studio/masterTools.js';

beforeAll(async () => { await loadPathOps(); });
const step = (p, fn) => followAll(p, fn(p)); const put = (p, id) => step(p, x => putDesign(x, id, {}).project); const drop = (p, id) => step(p, x => dropDesign(x, id).project);
const plain = () => ({ names: [], raw: {}, ...FONTS.Beng() }); const wide = () => step(plain(), x => addPenMaster(x, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }, 700).project);
const all = [1, 2, 3, 4, 5]; const act = (...steps) => p => runInMasters(p, steps, all).project;
const near = (a, b) => all.forEach((i) => { const [g, h] = [a.glyphs[i], b.glyphs[i]]; const bold = (x) => x.meta?.masters?.Bold?.contours; expect([g.name, Math.abs(g.advance - h.advance) <= 1, inkOff(g.contours, h.contours) < 0.003, !bold(h) || inkOff(bold(g), bold(h)) < 0.006]).toEqual([g.name, true, true, true]); });
const ACTIONS = { slant: [{ id: 'slant', settings: { angle: 10 } }], scale: [{ id: 'scale', settings: { x: 90, y: 104 } }], 'bolder, then tidied': [{ id: 'weight', settings: { amount: 6, keepHeight: true } }, { id: 'extrema', settings: {} }, { id: 'roundpts', settings: {} }] };
for (const [name, steps] of Object.entries(ACTIONS)) for (const [kind, font] of [['one master', plain], ['a Bold', wide]]) it(`${name}, ${kind}: the design is on what the action made, and comes off again`, () => {
  for (const id of ['hollow', 'shadow']) {
    const p0 = font(); const q = step(put(p0, id), act(...steps)); const want = step(p0, act(...steps)); expect(designedCount(q)).toEqual({ shown: 5, stale: 0 });
    near(drop(q, id), want); if (steps.length === 1) near(q, put(want, id));
  }
});
it('under a headline style too', () => {
  const p0 = plain(); const p = step(put(p0, 'hollow'), x => setHeadline(x, { style: 'double', amount: 40 }).project); const q = step(p, act(...ACTIONS.slant));
  near(drop(step(q, x => setHeadline(x, { style: 'plain' }).project), 'hollow'), step(p0, act(...ACTIONS.slant)));
});
const moved = (p) => step(p, x => setOutline(x, 1, { contours: x.glyphs[1].contours.map((c, k) => (k ? c : c.map((o, j) => (j === 1 ? { ...o, y: o.y + 30 } : o)))) }));
const TOOLS = { larger: p => drawnInMasters(p, (_, q) => resizeAll(q, 1.1)), 'put higher': p => drawnInMasters(p, (_, q) => nudgeLetters(q, [1], { up: 10, size: 1.02 })), slanted: act(...ACTIONS.slant) };
for (const [name, tool] of Object.entries(TOOLS)) it(`${name}: a letter drawn on since the design was put on shows what was drawn, and is still known for that`, () => {
  for (const id of ['hollow', 'shadow']) for (const font of [plain, wide]) {
    const hand = moved(put(font(), id)); expect(designedCount(hand)).toEqual({ shown: 4, stale: 1 }); const q = step(hand, tool);
    const count = (g) => g.contours.length; expect(count(q.glyphs[1])).toBe(count(hand.glyphs[1])); expect(q.glyphs[1].contours).not.toBe(hand.glyphs[1].contours); expect(designedCount(q)).toEqual({ shown: 4, stale: 1 });
    const b = (g) => g.meta.masters?.Bold?.contours.length; expect(b(q.glyphs[1])).toBe(b(hand.glyphs[1]));
  }
});
it('corners rounded: a conjunct that is a drawing of its own from then on has the design on it too, and it comes off there', () => {
  const own = FONTS.Beng(); const p0 = { names: [], raw: {}, ...own, glyphs: [...own.glyphs, { name: 'uni09CD', unicodes: [0x9CD], advance: 0, contours: [], components: [] }] }; const base = step(p0, x => makeConjuncts(x, ['ন্ব', 'ক্ত']).project);
  const every = base.glyphs.flatMap((g, i) => (i ? [i] : [])); const made = every.filter(i => base.glyphs[i].meta?.conjunct); expect(made).toHaveLength(2); const round = (p) => step(p, x => runInMasters(x, [{ id: 'round', settings: { radius: 12 } }], every).project); const want = round(base);
  for (const id of ['width', 'hollow']) { const q = round(put(base, id)); const on = put(want, id); const off = drop(q, id); made.forEach((i) => { expect(q.glyphs[i].meta.conjunct.live).toBe(false); expect([q.glyphs[i].advance, q.glyphs[i].contours]).toEqual([on.glyphs[i].advance, on.glyphs[i].contours]); expect([off.glyphs[i].advance, off.glyphs[i].contours]).toEqual([want.glyphs[i].advance, want.glyphs[i].contours]); }); }
});
