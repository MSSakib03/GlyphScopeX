// Undo after the browser was closed: a step that put glyphs in the font is kept like the others, and so are those before it.
import { beforeAll, describe, expect, it } from 'vitest';
import * as opentype from 'opentype.js';
import { addGlyph, setOutline } from '../src/fontlab/engine/edits.js';
import { addMaster, masterGlyph } from '../src/fontlab/engine/masters.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { makeSmallCaps } from '../src/fontlab/engine/generators.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { compileProject, openProject } from '../src/fontlab/engine/project.js';
import { deleteGlyphs } from '../src/studio/commands.js';
import { packSteps, unpackSteps } from '../src/studio/keptSteps.js';
import { redoStep, undoStep, withStep } from '../src/studio/useProjectDoc.js';

const parseCff = b => opentype.parse(b); const box = (x0, y0, x1, y1) => [[x0, y0], [x0, y1], [x1, y1], [x1, y0]].map(([x, y]) => ({ x, y, on: true }));
const at = (p, ch) => p.glyphs.findIndex(g => g.unicodes.includes(ch.codePointAt(0)));
/** Written to the device and read again, as useProjectDoc.js does. */
const reload = async (d) => { const steps = structuredClone(packSteps(d)); const project = { ...await openProject(compileProject(d.project, { forStorage: true }), { parseCff }), id: d.project.id }; return { project, past: unpackSteps(project, steps), future: [] }; };
const step = (d, fn, label) => withStep(d, followAll(d.project, fn(d.project)), null, label);
const bytes = (p) => new Uint8Array(compileProject({ ...p, head: { ...p.head, modified: 0 } }, { forStorage: true })); const labels = d => d.past.map(s => s.label);
let font;

describe('undo after the browser was closed, in a font glyphs were added to', () => {
  beforeAll(async () => {
    await loadPathOps(); font = await createFont({ family: 'T', upm: 1000, metrics: METRIC_PRESETS.latin, cps: [...'ABCabc'].map(c => c.codePointAt(0)), opentype, parseCff });
    [...'ABCabc'].forEach((c, i) => { font = setOutline(font, at(font, c), { contours: [box(60, 0, 140 + i * 5, 700), box(300, 0, 380, 700)] }); }); font = addMaster(font, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }).project;
    font = (await reload({ project: { ...font, id: 'p' }, past: [], future: [] })).project;
  }, 60000);
  it('every step comes back, and undone the font is as it was', async () => {
    const n = font.glyphs.length; let d = { project: font, past: [], future: [] }; const states = [font];
    [[p => setOutline(p, at(p, 'a'), { contours: [box(0, 0, 50, 50)] }), 'Drew'], [p => addGlyph(p, { name: 'more', unicodes: [0xE001], contours: [box(0, 0, 90, 90)] }), 'Added'], [p => makeSmallCaps(p).project, 'Generated glyphs'], [p => deleteGlyphs(p, [at(p, 'b')]), 'Deleted'], [p => setOutline(p, at(p, 'c'), { contours: [box(0, 0, 70, 70)] }), 'Drew again']].forEach(([fn, l]) => { d = step(d, fn, l); states.push(d.project); });
    expect(d.project.glyphs.length).toBe(n + 4); let again = await reload(await reload(d)); expect(labels(again)).toEqual(['Drew', 'Added', 'Generated glyphs', 'Deleted', 'Drew again']);
    for (let i = states.length - 2; i >= 0; i--) { again = undoStep(again); expect(again.project.glyphs.map(g => g.name)).toEqual(states[i].glyphs.map(g => g.name)); expect(again.project.glyphs.map(g => g.contours)).toEqual(states[i].glyphs.map(g => g.contours)); }
    expect(again.project.glyphs).toHaveLength(n); expect(again.project.rules || []).toEqual(font.rules || []); expect(masterGlyph(again.project, at(again.project, 'A'), 'Bold').contours).toEqual(masterGlyph(font, at(font, 'A'), 'Bold').contours); expect(bytes(again.project)).toEqual(bytes(font));
    // half way back, closed and opened once more
    let half = undoStep(undoStep(undoStep(await reload(d)))); expect(half.project.glyphs).toHaveLength(n + 1); half = await reload(half); expect(labels(half)).toEqual(['Drew', 'Added']); expect(bytes(undoStep(undoStep(half)).project)).toEqual(bytes(font)); expect(redoStep(undoStep(half)).project.glyphs).toHaveLength(n + 1);
  });
  it('an older app does not take such a list for its own', () => {
    const d = step({ project: font, past: [], future: [] }, p => addGlyph(p, { name: 'x' }), 'Added'); const plain = step({ project: font, past: [], future: [] }, p => setOutline(p, at(p, 'a'), { contours: [] }), 'Drew');
    expect(packSteps(d).names).toMatch(/^3:/); expect(packSteps(plain).names).toMatch(/^2:/);
  });
});
