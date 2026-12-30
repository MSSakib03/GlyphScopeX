// Fifth round of the deep audit: tidying the points of a letter that shows a design (points at extremes, needless points, overlaps)
// changes nothing one sees, so the letter goes on knowing its drawing. It was forgotten: the design stayed for good, and the next came on top of it.
import { it, expect, beforeAll } from 'vitest';
import { FONTS } from './designs-hand.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { inkOff } from '../src/fontlab/engine/conjunctBuilder.js';
import { setOutline, setSpacing } from '../src/fontlab/engine/edits.js';
import { setHeadline } from '../src/fontlab/engine/headStyle.js';
import { fixInMasters } from '../src/fontlab/engine/tidyMasters.js';
import { designedCount, dropDesign, useDesign as putDesign } from '../src/fontlab/engine/designs.js';
import { addPenMaster, runInMasters } from '../src/studio/masterTools.js';

beforeAll(async () => { await loadPathOps(); });
const step = (p, fn) => followAll(p, fn(p)); const put = (p, id) => step(p, x => putDesign(x, id, {}).project); const drop = (p, id) => step(p, x => dropDesign(x, id).project);
const font = () => step({ names: [], raw: {}, ...FONTS.Beng() }, x => addPenMaster(x, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }, 700).project);
const all = [1, 2, 3, 4, 5]; const look = (p) => all.map((i) => { const g = p.glyphs[i]; return [g.name, g.advance, g.contours, g.meta.masters.Bold.advance, g.meta.masters.Bold.contours].map(x => (Array.isArray(x) ? x.map(c => c.map(q => [q.x, q.y])) : x)); });
const near = (a, b) => all.forEach((i) => { const [g, h] = [a.glyphs[i], b.glyphs[i]]; expect([g.name, inkOff(g.contours, h.contours) < 0.003, inkOff(g.meta.masters.Bold.contours, h.meta.masters.Bold.contours) < 0.003]).toEqual([g.name, true, true]); });
const TOOLS = { extremes: p => fixInMasters(p, all, 'extrema'), 'needless points': p => runInMasters(p, [{ id: 'cleanup', settings: {} }], all).project };
for (const id of ['hollow', 'shadow', 'corners']) for (const [name, tool] of Object.entries(TOOLS)) it(`${id}, ${name}: the design comes off again, and another one goes on beside it once`, () => {
  const p0 = font(); const p = put(p0, id); const q = step(p, tool); expect(q.glyphs.some((g, i) => g.contours !== p.glyphs[i].contours)).toBe(true); expect(designedCount(q)).toEqual({ shown: 5, stale: 0 });
  near(drop(q, id), p0); near(put(q, 'wear'), put(p, 'wear'));
});
it('overlaps removed, in a font with one master', () => {
  const p0 = { names: [], raw: {}, ...FONTS.Beng() }; for (const id of ['hollow', 'shadow', 'corners']) { const p = put(p0, id); const q = step(p, x => runInMasters(x, [{ id: 'overlaps', settings: {} }], all).project); expect(q.glyphs[1].contours).not.toBe(p.glyphs[1].contours); expect(designedCount(q)).toEqual({ shown: 5, stale: 0 }); drop(q, id).glyphs.forEach((g, i) => { if (i) expect([g.name, g.contours.map(c => c.map(o => [o.x, o.y]))]).toEqual([g.name, p0.glyphs[i].contours.map(c => c.map(o => [o.x, o.y]))]); }); }
});
it('under a headline style as well, and after the letter was moved', () => {
  const p0 = step(font(), x => setSpacing(x, 1, { lsb: 60 })); const p = step(put(font(), 'shadow'), x => setHeadline(x, { style: 'double', amount: 40 }).project); const q = step(step(p, x => setSpacing(x, 1, { lsb: 60 })), TOOLS['needless points']);
  near(drop(step(q, x => setHeadline(x, { style: 'plain' }).project), 'shadow'), p0);
});
it('a point moved by hand is a drawing still, however little', () => {
  const p = put(font(), 'shadow'); const moved = step(p, x => setOutline(x, 1, { contours: x.glyphs[1].contours.map((c, k) => (k ? c : c.map((o, j) => (j === 1 ? { ...o, y: o.y + 1 } : o)))) })); expect(designedCount(moved)).toEqual({ shown: 4, stale: 1 });
  expect(look(moved)[0][2]).not.toEqual(look(p)[0][2]);
});
