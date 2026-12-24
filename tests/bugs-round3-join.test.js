// What the groups of the third round asked of each other: marks on ligatures and copies, a master's own kerning, damaged projects.
import { beforeAll, describe, expect, it } from 'vitest';
import * as opentype from 'opentype.js';
import { existsSync, readFileSync } from 'node:fs';
import { createFont } from '../src/fontlab/engine/newFont.js';
import { compileProject, openProject } from '../src/fontlab/engine/project.js';
import { addGlyph, duplicateGlyphs, renameGlyph, setUnicodes } from '../src/fontlab/engine/edits.js';
import { addMaster, buildFromMasters, masterAsProject } from '../src/fontlab/engine/masters.js';
import { anchorsFromGlyphs, projectToUfo } from '../src/fontlab/engine/ufo.js';
import { ligPlaces, setAnchors } from '../src/fontlab/engine/anchors.js';
import { makeSmallCaps } from '../src/fontlab/engine/generators.js';
import { setKerning } from '../src/fontlab/engine/kerning.js';
import { SCRIPT_BY_ID } from '../src/fontlab/engine/scripts.js';
import { keptWhile } from '../src/fontlab/engine/keep.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { getHarfBuzz, layoutLine } from '../src/utils/hb.js';

let hb; beforeAll(async () => { hb = await getHarfBuzz(); await loadPathOps(); });
const parseCff = (b) => opentype.parse(b); const ARIAL = 'C:/Windows/Fonts/arial.ttf';
const box = (x0, y0, x1, y1) => [{ x: x0, y: y0, on: true }, { x: x0, y: y1, on: true }, { x: x1, y: y1, on: true }, { x: x1, y: y0, on: true }];
const shape = (p, text, o) => layoutLine(hb, compileProject(p), text, { fontSize: p.upm, ...o }).glyphs.map(g => [p.glyphs[g.id].name, Math.round(g.x), Math.round(-g.y) || 0]);
const of = (p, n) => p.glyphs.findIndex(g => !g.removed && g.name === n);
/** f, i, a ligature that steps over marks, and an acute. */
const ligFont = async () => {
  let p = await createFont({ family: 'T', metrics: SCRIPT_BY_ID.Latn.metrics, cps: [0x66, 0x69, 0x301], opentype });
  const draw = (cp, contours, advance) => { p = { ...p, glyphs: p.glyphs.map(g => (g.unicodes.includes(cp) ? { ...g, contours, advance } : g)) }; };
  draw(0x66, [box(0, 0, 200, 700)], 300); draw(0x69, [box(0, 0, 200, 500)], 300); draw(0x301, [box(-100, 550, 0, 650)], 0);
  p = addGlyph(p, { name: 'f_i', advance: 600, contours: [box(0, 0, 500, 700)] });
  const [f, i, acute] = [0x66, 0x69, 0x301].map(cp => p.glyphs.find(g => g.unicodes.includes(cp)).name);
  const glifs = (dx = 0) => new Map([['f_i', { anchors: [{ name: 'top_1', x: 100 + dx, y: 700 }, { name: 'top_2', x: 400 + dx, y: 600 }] }], [f, { anchors: [{ name: 'top', x: 100, y: 700 }] }], [i, { anchors: [{ name: 'top', x: 100, y: 500 }] }], [acute, { anchors: [{ name: '_top', x: -60, y: 500 }] }]]);
  p = { ...p, anchors: anchorsFromGlyphs(p.glyphs.map(g => g.name), glifs()), rules: [{ kind: 'sub', feature: 'liga', input: [f, i], output: 'f_i', flag: 8 }] };
  return { p, f, i, acute, glifs };
};
const BOLD = { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', default: 400 } };

describe('marks on ligatures (2008)', () => {
  it('stand on the letter they were typed after', async () => {
    const { p, acute } = await ligFont();
    expect(shape(p, 'f\u0301i\u0301')).toEqual([['f_i', 0, 0], [acute, 160, 200], [acute, 460, 100]]);
    // the one place in the group moves them all
    const c = p.anchors[0]; const q = setAnchors(p, c.id, 'bases', [['f_i', [410, 620]]]);
    expect(ligPlaces(q.anchors[0], 'f_i')).toEqual([[110, 720], [410, 620]]);
    expect(renameGlyph(p, of(p, 'f_i'), 'fi.x').anchors[0].ligs['fi.x']).toHaveLength(2);
  });
  it('are kept by a saved project and written to a UFO by number', async () => {
    const { p, acute } = await ligFont();
    const again = await openProject(compileProject(p, { forStorage: true }), { parseCff });
    expect(shape(again, 'f\u0301i')[1]).toEqual([acute, 160, 200]);
    const glif = projectToUfo(p).files.map(f => f.data).find(d => typeof d === 'string' && d.includes('name="top_2"'));
    expect(glif).toContain('name="top_1"');
  });
  it('vary between masters', async () => {
    const { p, glifs } = await ligFont();
    const layout = { ...p, anchors: anchorsFromGlyphs(p.glyphs.map(g => g.name), glifs(50)) };
    const vf = compileProject(buildFromMasters(addMaster(p, { ...BOLD, layout }).project).project);
    const at = (wght) => Math.round(layoutLine(hb, vf, 'f\u0301i', { fontSize: 1000, coords: { wght } }).glyphs[1].x);
    expect([at(400), at(700)]).toEqual([160, 210]);
  });
});

describe('copies and small capitals keep their places for marks (2085)', () => {
  it('from groups of the project', async () => {
    const { p, acute } = await ligFont(); const q = duplicateGlyphs(p, [of(p, 'f_i'), of(p, acute)]); const [c] = q.anchors;
    expect(c.bases['f_i.copy']).toEqual([400, 600]); expect(c.ligs['f_i.copy']).toHaveLength(2); expect(c.marks[`${acute}.copy`]).toEqual([-60, 500]);
  });
  it.skipIf(!existsSync(ARIAL))('from the tables a font came with', async () => {
    const file = readFileSync(ARIAL); const p = await openProject(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), { parseCff });
    const by = (cp) => p.glyphs.findIndex(g => g.unicodes.includes(cp)); const acute = by(0x302);
    let q = duplicateGlyphs(p, [by(0x78), acute]); const n = q.glyphs.length; q = setUnicodes(setUnicodes(q, n - 2, [0xE000]), n - 1, [0xE001]);
    const want = shape(p, 'x\u0302')[1].slice(1);
    expect(shape(q, '\uE000\u0302')[1].slice(1)).toEqual(want); expect(shape(q, 'x\uE001')[1].slice(1)).toEqual(want);
    const { project: sc } = makeSmallCaps(p); const X = of(sc, `${p.glyphs[by(0x78)].name}.sc`);
    expect(sc.glyphs[X].meta.like.glyph).toBe(p.glyphs[by(0x58)].name);
    const y = shape(setUnicodes(sc, X, [0xE000]), '\uE000\u0302')[1][2]; expect(y).toBeLessThan(shape(p, 'X\u0302')[1][2]); expect(y).not.toBe(0);
  }, 60000);
});

describe('one master as a font (2077)', () => {
  it('has the kerning and marks of its own', async () => {
    const { p, f, i, glifs } = await ligFont();
    const main = setKerning({ ...p, rules: [] }, { [`${i}|${f}`]: -30 });
    const layout = setKerning({ ...main, anchors: anchorsFromGlyphs(p.glyphs.map(g => g.name), glifs(50)) }, { [`${i}|${f}`]: -90 });
    const alone = (l, o = { layout: true }) => masterAsProject(addMaster(main, { ...BOLD, layout: l }).project, 'Bold', o);
    const gap = (x) => shape(x, 'if')[1][1]; const mark = (x) => shape(x, '\uFB01\u0301');
    expect(gap(main)).toBe(270); expect(gap(alone(layout, {}))).toBe(270); expect(gap(alone(layout))).toBe(210);
    // glyphs numbered otherwise in that font are read by name; a letter it lacks keeps the project's pairs
    const turned = { ...layout, glyphs: [layout.glyphs[0], ...layout.glyphs.slice(1).reverse()] };
    expect(gap(alone(turned))).toBe(210); expect(mark(alone(turned))).toBeTruthy();
    expect(gap(alone(setKerning({ ...layout, glyphs: layout.glyphs.filter(g => g.name !== f) }, {})))).toBe(270);
  });
});

describe('answers kept while nothing they go by changed (2127)', () => {
  it('are worked out again for another glyph, argument or drawing', async () => {
    const { p } = await ligFont(); let n = 0; const count = keptWhile([g => g.unicodes, g => g.contours.length > 0], () => ++n);
    expect([count(p, 1), count({ ...p, glyphs: p.glyphs.map(g => ({ ...g, advance: 9 })) }, 1), count(p, 2)]).toEqual([1, 1, 2]);
    expect(count({ ...p, glyphs: p.glyphs.map(g => ({ ...g, contours: [] })) }, 2)).toBe(3);
  });
});
