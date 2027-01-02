// "Make the forms again" on the Designs page, and the forms an opened font has already.
import { beforeAll, expect, it } from 'vitest';
import * as opentype from 'opentype.js';
import { METRIC_PRESETS, createFont } from '../src/fontlab/engine/newFont.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { setOutline, setSpacing } from '../src/fontlab/engine/edits.js';
import { compileProject, openProject } from '../src/fontlab/engine/project.js';
import { dropDesign, useDesign } from '../src/fontlab/engine/designs.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { waysHere } from '../src/studio/waysHere.js';

beforeAll(() => loadPathOps());
const box = (x0, y0, x1, y1) => [[x0, y0], [x0, y1], [x1, y1], [x1, y0]].map(([x, y]) => ({ x, y, on: true }));
const parseCff = (b) => opentype.parse(b);
const at = (p, name) => p.glyphs.findIndex(g => !g.removed && g.name === name);
const names = (p) => p.glyphs.filter(g => !g.removed).map(g => g.name);
const draw = (p, cp, x) => { const i = p.glyphs.findIndex(g => g.unicodes.includes(cp)); return followAll(p, setSpacing(setOutline(p, i, { contours: [box(50, 0, x, 600)] }), i, { advance: x + 50 })); };
const make = (p, which = 'marathi') => { const res = useDesign(p, 'deva-forms', { which }); return { ...res, project: followAll(p, res.project) }; };
const font = async () => { let p = await createFont({ family: 'M', upm: 1000, metrics: METRIC_PRESETS.latin, cps: [0x915, 0x932, 0x936], opentype, parseCff }); [[0x915, 450], [0x932, 550], [0x936, 650]].forEach(([cp, x]) => { p = draw(p, cp, x); }); return p; };
const LA = 'uni0932.mar'; const SHA = 'uni0936.mar';

it('a width given to a form stays when the forms are made again, and when the design goes', async () => {
  const q = make(await font()).project; expect(q.glyphs[at(q, LA)].advance).toBe(600);
  const wide = followAll(q, setSpacing(q, at(q, LA), { advance: 660 })); const again = make(wide).project;
  expect(again.glyphs[at(again, LA)].advance).toBe(660); expect(again.rules).toEqual(wide.rules);
  expect(names(dropDesign(wide, 'deva-forms').project)).toContain(LA); expect(names(dropDesign(wide, 'deva-forms').project)).not.toContain(SHA);
});
it('a form nobody touched is made again from its letter as it is now', async () => {
  const q = draw(make(await font()).project, 0x932, 500); const again = make(q).project;
  expect(again.glyphs[at(again, LA)].advance).toBe(550); expect(again.glyphs[at(again, LA)].contours[0].some(pt => pt.x === 500)).toBe(true);
});
it('a font that has the forms by its own rules gets no second ones, which would never be met', async () => {
  let q = make(await font()).project; [LA, SHA].forEach((n) => { q = setOutline(q, at(q, n), { contours: [box(50, 0, 400, 700)] }); }); const bytes = compileProject(q); const p = await openProject(bytes.buffer || bytes, { parseCff }); expect(p.rules || []).toEqual([]);
  expect(waysHere(await font()).gives.marathi).toBe('ल श'); expect(waysHere(p).gives.marathi).toBeUndefined();
  const res = make(p); expect(res.made).toBe(0); expect(names(res.project)).toEqual(names(p));
  expect(make(p, 'nepali').made).toBe(0); // (it has none of those letters)
});
