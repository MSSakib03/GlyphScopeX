// Fifth round of the deep audit: a Bold written with a thicker pen, whose letters got sides of their own. A change of the main letter,
// or a design put on and taken off, set them back; and once its left side was changed, the Bold no longer followed the strokes.
import { it, expect, beforeAll } from 'vitest';
import { FONTS } from './designs-hand.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { exactBounds } from '../src/fontlab/engine/outline.js';
import { setOutline, setSpacing } from '../src/fontlab/engine/edits.js';
import { designedCount, dropDesign, useDesign as putDesign } from '../src/fontlab/engine/designs.js';
import { editMaster } from '../src/studio/commands.js';
import { drawnInMasters } from '../src/studio/beneathDesigns.js';
import { addPenMaster } from '../src/studio/masterTools.js';

beforeAll(async () => { await loadPathOps(); });
const step = (p, fn) => followAll(p, fn(p)); const put = (p, id) => step(p, x => putDesign(x, id, {}).project); const drop = (p, id) => step(p, x => dropDesign(x, id).project);
const font = (own = FONTS.Latn()) => step({ names: [], raw: {}, ...own }, x => addPenMaster(x, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }, 700).project);
const bold = (p, i = 1) => p.glyphs[i].meta.masters.Bold; const sides = (m) => { const b = exactBounds(m.contours); return [Math.round(b.xMin), Math.round(m.advance - b.xMax)]; };
const inBold = (p, to) => step(p, x => editMaster(x, 'Bold', q => setSpacing(q, 1, to)).project);
const taller = (p) => step(p, x => setOutline(x, 1, { contours: x.glyphs[1].contours.map(c => c.map(q => ({ ...q, y: q.y > 400 ? q.y + 40 : q.y }))) }));
for (const [name, to] of [['right', { rsb: 95 }], ['left', { lsb: 20 }]]) {
  it(`a ${name} side given to the Bold stays when the main letter is drawn on, and the Bold follows the drawing`, () => {
    const p = font(); const q = inBold(p, to); const r = taller(q); const want = taller(p); expect(sides(bold(r))).toEqual(sides(bold(q)));
    const [a, b] = [bold(r), bold(want)].map(m => exactBounds(m.contours)); expect(a.yMax).toBe(b.yMax); expect(a.yMax).toBeGreaterThan(exactBounds(bold(q).contours).yMax + 20);
  });
  it(`…and when a design is put on and taken off`, () => { for (const id of ['ends', 'inline', 'corners', 'width']) { const q = inBold(font(), to); const r = drop(put(q, id), id); expect([id, sides(bold(r)), bold(r).contours.map(c => c.map(o => [o.x, o.y]))]).toEqual([id, sides(bold(q)), bold(q).contours.map(c => c.map(o => [o.x, o.y]))]); } });
}
it('letters changed under a design: the Bold is written anew from the drawing and has the design once', () => {
  const p = font(); const change = (x) => ({ ...x, glyphs: x.glyphs.map((g, i) => (i === 1 ? { ...g, contours: g.contours.map(c => c.map(q => ({ ...q, y: q.y > 400 ? q.y + 40 : q.y }))) } : g)) });
  const q = step(put(p, 'hollow'), x => drawnInMasters(x, (_, d) => (d.glyphs[1].contours === p.glyphs[1].contours || exactBounds(d.glyphs[1].contours).yMax < 545 ? change(d) : d))); const back = drop(q, 'hollow'); const want = step(p, x => change(x));
  expect(designedCount(q).stale).toBe(0); expect(back.glyphs[1].contours.map(c => c.map(o => [o.x, o.y]))).toEqual(want.glyphs[1].contours.map(c => c.map(o => [o.x, o.y])));
});
