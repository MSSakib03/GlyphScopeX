// The Studio's window, fourth look.
import { beforeAll, describe, expect, it } from 'vitest';
import * as opentype from 'opentype.js';
import { compileProject, openProject } from '../src/fontlab/engine/project.js';
import { createFont } from '../src/fontlab/engine/newFont.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { setOutline } from '../src/fontlab/engine/edits.js';
import { addMaster, masterGlyph } from '../src/fontlab/engine/masters.js';
import { addLayer, layersOf, onGlyph } from '../src/fontlab/engine/layers.js';
import { setKern } from '../src/fontlab/engine/kerning.js';
import { sourceOf } from '../src/fontlab/engine/source.js';
import { deleteGlyphs } from '../src/studio/commands.js';
import { packSteps, unpackSteps } from '../src/studio/keptSteps.js';
import { undoStep, withStep } from '../src/studio/useProjectDoc.js';

const parseCff = b => opentype.parse(b);
const box = (x, y, s) => [{ x, y, on: true }, { x, y: y + s, on: true }, { x: x + s, y: y + s, on: true }, { x: x + s, y, on: true }];
const wave = (x) => [{ x, y: 0, on: true }, { x: x + 10.5, y: 200, on: false, cubic: true }, { x: x + 100, y: 300, on: false, cubic: true }, { x: x + 200, y: 300, on: true, smooth: true }, { x: x + 250, y: 0, on: true }];
/** Written to the device and read again, as useProjectDoc.js does. */
const reload = async (d) => { const steps = structuredClone(packSteps(d)); const project = { ...await openProject(compileProject(d.project, { forStorage: true }), { parseCff }), id: d.project.id }; return { project, past: unpackSteps(project, steps), future: [] }; };
const said = (v) => JSON.parse(JSON.stringify(v));
let font; const KA = () => font.glyphs.findIndex(g => g.unicodes.includes(0x995)); const step = (d, fn, label) => withStep(d, followAll(d.project, fn(d.project)), fn, label);

describe('undo after the browser was closed, in a font a glyph was deleted from', () => {
  beforeAll(async () => {
    font = await createFont({ family: 'T', metrics: { ascender: 900, descender: -350, lineGap: 0, xHeight: 500, capHeight: 700 }, cps: [...'কতন'].map(c => c.codePointAt(0)), opentype, parseCff });
    font.glyphs.forEach((g, i) => { if (g.unicodes[0] > 0x900) font = setOutline(font, i, { contours: [wave(i * 10), box(300, 0, 100)] }); });
    font = addMaster(font, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }).project;
    font = onGlyph(font, KA(), g => { const r = addLayer(g, { kind: 'sketch' }); return r.g || r.glyph || r; });
    const [ka, ta] = [font.glyphs[KA()].name, font.glyphs.find(g => g.unicodes.includes(0x9A4)).name]; font = setKern(font, ka, ta, -40);
    font = { ...font, rules: [{ id: 'r1', kind: 'sub', feature: 'liga', input: [ka, ta], output: ta }] };
  }, 60000);
  it('the letter comes back as it was: drawing, layers, masters, code point, kerning and rules', async () => {
    let d = { project: font, past: [], future: [] }; d = step(d, p => deleteGlyphs(p, [KA()]), 'Deleted 1 glyph'); expect(d.project.glyphs[KA()].removed).toBe(true);
    let again = await reload(await reload(d)); expect(again.project.glyphs[KA()].removed).toBe(true); expect(again.past.map(s => s.label)).toEqual(['Deleted 1 glyph']);
    again = undoStep(again); const g = again.project.glyphs[KA()]; expect(said(g)).toEqual(said(font.glyphs[KA()])); expect(g.unicodes).toEqual([0x995]); expect(layersOf(g).map(l => l.kind)).toEqual(layersOf(font.glyphs[KA()]).map(l => l.kind)); expect(layersOf(g).length).toBeGreaterThan(1);
    expect(masterGlyph(again.project, KA(), 'Bold').contours).toEqual(masterGlyph(font, KA(), 'Bold').contours); expect(sourceOf(again.project).kerning).toEqual(sourceOf(font).kerning); expect(again.project.rules).toEqual(font.rules);
    const was = { ...font, head: { ...font.head, modified: 0 } }; const now = { ...again.project, head: { ...again.project.head, modified: 0 } }; expect(new Uint8Array(compileProject(now, { forStorage: true }))).toEqual(new Uint8Array(compileProject(was, { forStorage: true })));
  });
  it('steps before and after it are kept too', async () => {
    const other = font.glyphs.findIndex(g => g.unicodes.includes(0x9A4)); let d = { project: font, past: [], future: [] };
    d = step(d, p => setOutline(p, other, { contours: [box(0, 0, 50)] }), 'Drew'); d = step(d, p => deleteGlyphs(p, [KA()]), 'Deleted 1 glyph'); d = step(d, p => setOutline(p, other, { contours: [box(0, 0, 70)] }), 'Drew again');
    let again = await reload(d); expect(again.past.map(s => s.label)).toEqual(['Drew', 'Deleted 1 glyph', 'Drew again']); again = undoStep(undoStep(undoStep(again))); expect(said(again.project.glyphs.map(g => [g.name, g.unicodes, g.contours]))).toEqual(said(font.glyphs.map(g => [g.name, g.unicodes, g.contours])));
  });
  it('many letters deleted at once have room of their own; ordinary steps keep theirs', () => {
    const many = { id: 'p', upm: 1000, raw: {}, glyphs: Array.from({ length: 900 }, (_, i) => ({ name: `g${i}`, unicodes: [i + 1], components: [], advance: 500, meta: {}, contours: Array.from({ length: 12 }, (_, k) => Array.from({ length: 20 }, (_, j) => ({ x: i + k * j, y: 1000 + j, on: j % 2 === 0 }))) })) };
    const gone = { ...many, glyphs: many.glyphs.map((g, i) => (i ? { ...g, contours: [], unicodes: [], had: g.unicodes, removed: true } : g)) }; const past = [{ project: many, label: 'Deleted 899 glyphs', at: 1 }]; const kept = packSteps({ project: gone, past });
    expect(JSON.stringify(kept).length).toBeGreaterThan(1500000); const [back] = unpackSteps(gone, structuredClone(kept)); expect(back.project).toEqual(many);
    const redrawn = { ...many, glyphs: many.glyphs.map(g => ({ ...g, contours: [] })) }; expect(packSteps({ project: redrawn, past })).toBeUndefined();
  });
  it('a history written before opens as it did', () => {
    const now = { id: 'p', upm: 1000, raw: {}, glyphs: [{ name: 'a', unicodes: [97], contours: [], components: [], advance: 500 }] }; let h = 5381; for (const c of 'a') h = ((h * 33) ^ c.charCodeAt(0)) >>> 0;
    const kept = { names: h.toString(36), steps: [{ label: 'Drew a', at: 1, sel: null, was: JSON.stringify({ glyphs: [[0, { ...now.glyphs[0], contours: [box(0, 0, 9)], instructions: { 0: 7, 1: 8 } }]], rest: {} }) }] };
    const [s] = unpackSteps(now, kept); expect(s.project.glyphs[0].contours).toEqual([box(0, 0, 9)]); expect(s.project.glyphs[0].instructions).toEqual(Uint8Array.from([7, 8]));
  });
});
