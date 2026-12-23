import { describe, it, expect, beforeAll } from 'vitest';
import * as opentype from 'opentype.js';
import { createFont, makeMonospaced } from '../src/fontlab/engine/newFont.js';
import { addGlyph, clearGlyphs, setOS2, setOutline } from '../src/fontlab/engine/edits.js';
import { inkBounds, openProject } from '../src/fontlab/engine/project.js';
import { autoSides } from '../src/fontlab/engine/autoSides.js';
import { addMaster, glyphMasterStatus, setMasterGlyph } from '../src/fontlab/engine/masters.js';
import { actionById, runAction } from '../src/fontlab/engine/effects.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { projectToUfo, ufoToProject } from '../src/fontlab/engine/ufo.js';
import { subsetFont } from '../src/utils/hb.js';
import { makeTestFontBuffer } from './fixture.js';

const box = (x0, y0, x1, y1) => [[x0, y0], [x0, y1], [x1, y1], [x1, y0]].map(([x, y]) => ({ x, y, on: true }));
const METRICS = { ascender: 800, descender: -200, lineGap: 0, xHeight: 500, capHeight: 700 };
const blank = (text) => createFont({ family: 'T', metrics: METRICS, cps: [...text].map(c => c.codePointAt(0)), opentype });
const at = (p, ch) => p.glyphs.findIndex(g => !g.removed && g.unicodes.includes(ch.codePointAt(0)));
beforeAll(() => loadPathOps());

it('automatic spacing keeps the one width of a monospaced font', async () => {
  let p = await blank('noi'); [['n', 50, 450], ['o', 20, 480], ['i', 200, 300]].forEach(([ch, a, b]) => { p = setOutline(p, at(p, ch), { contours: [box(a, 0, b, 500)] }); });
  p = makeMonospaced(p, 600); const res = autoSides(p, ['o', 'i'].map(ch => at(p, ch)));
  expect(res.changed.length).toBe(2);
  ['n', 'o', 'i'].forEach((ch) => { const g = res.project.glyphs[at(p, ch)]; const b = inkBounds(res.project, at(p, ch)); expect(g.advance).toBe(600); if (ch !== 'n') expect(Math.abs(b.xMin - (600 - b.xMax))).toBeLessThanOrEqual(1); });
});

describe('the action Remove overlaps in a font with a second master', () => {
  const two = [box(0, 0, 100, 500), box(50, 200, 250, 280)];
  const font = async () => {
    let p = await openProject(makeTestFontBuffer(), { parseCff: (b) => opentype.parse(b) }); p = addGlyph(p, { name: 'cross', advance: 300, contours: two });
    return { p: addMaster(p, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', default: 400 } }).project, id: p.glyphs.length - 1 };
  };
  it('joins the shapes in every master', async () => {
    const { p, id } = await font(); const r = runAction(p, actionById('overlaps'), {}, [id]);
    expect(r.changed).toEqual([id]); expect(r.project.glyphs[id].contours.length).toBe(1); expect(glyphMasterStatus(r.project, id)).toEqual({ Bold: 'same' });
  });
  it('leaves a glyph whose masters would no longer fit', async () => {
    const { p, id } = await font(); const q = setMasterGlyph(p, id, 'Bold', { contours: [two[0], box(150, 200, 350, 280)], advance: 400 });
    expect(runAction(q, actionById('overlaps'), {}, [id])).toEqual({ project: q, changed: [], failed: [id] });
  });
});

it('a UFO keeps the sizes of superscripts and subscripts', async () => {
  const p = setOS2(await blank('A'), { ySubscriptXSize: 611, ySubscriptYOffset: 77, ySuperscriptYSize: 599, ySuperscriptXOffset: 13 });
  const files = new Map(projectToUfo(p).files.map(f => [f.path, typeof f.data === 'string' ? new TextEncoder().encode(f.data) : f.data]));
  const { project: q } = await ufoToProject(files, { createFont, opentype, parseCff: (b) => opentype.parse(b) });
  expect(q.os2).toMatchObject({ ySubscriptXSize: 611, ySubscriptYOffset: 77, ySuperscriptYSize: 599, ySuperscriptXOffset: 13 });
});

it('a subset can keep the glyph numbers', async () => {
  const deps = { parseCff: (b) => opentype.parse(b) }; const buffer = makeTestFontBuffer(); const p = await openProject(buffer, deps); const last = p.glyphs.length - 1; const q = clearGlyphs(p, [1]);
  const count = async (opts) => (await openProject(await subsetFont(buffer, { glyphIds: q.glyphs.flatMap((g, i) => (g.removed ? [] : [i])), closure: false, split: false, ...opts }), deps)).glyphs.length;
  expect(await count({ keepIds: true })).toBe(last + 1); expect(await count({})).toBeLessThan(last + 1);
});
