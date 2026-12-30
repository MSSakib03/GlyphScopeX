// Feature code beyond plain rules: lookups called from rules, contextual positions, marks, kerning of one language,
// value records and included files. What is read has to act as in other font programs: tests/fixtures/fea-shapes.json holds,
// for each piece of code, what HarfBuzz makes of texts with a font whose tables fontTools (feaLib) compiled from that code.

import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'fs';
import * as opentype from 'opentype.js';
import { boxFont, shaperOf, spelled } from './fea-font.helper.js';
import { compileProject, openProject } from '../src/fontlab/engine/project.js';
import { applyFea, filesMissing, joinFiles, joinIncludes, parseFea, projectToFea } from '../src/fontlab/engine/fea.js';
import { addMaster, buildFromMasters, masterAsProject, placesResized } from '../src/fontlab/engine/masters.js';
import { projectToUfo, ufoToProject } from '../src/fontlab/engine/ufo.js';
import { createFont } from '../src/fontlab/engine/newFont.js';
import { renameInSource } from '../src/fontlab/engine/source.js';
import { pairsShadowed } from '../src/fontlab/engine/compileLookups.js';
import { getHarfBuzz } from '../src/utils/hb.js';

const parseCff = (b) => opentype.parse(b); const FIXTURE = JSON.parse(readFileSync(new URL('./fixtures/fea-shapes.json', import.meta.url), 'utf8'));
let hb; const fonts = {}; const read = (p, fea) => applyFea(p, parseFea(fea, p)); const shaper = (p) => shaperOf(hb, compileProject(p));
beforeAll(async () => { hb = await getHarfBuzz(); for (const s of ['latn', 'beng', 'arab']) fonts[s] = await boxFont(s); });

describe('feature code acts as other compilers have it', () => {
  it.each(Object.keys(FIXTURE))('%s', (name) => {
    const { fea, shapes } = FIXTURE[name]; const p = fonts[name.split('-')[0]]; expect(shapes.length).toBeGreaterThan(2);
    const bare = shaper(p); expect(shapes.some(([t, f, l, want]) => JSON.stringify(bare(t, f, l)) !== JSON.stringify(want))).toBe(true);
    const q = read(p, fea); const shape = shaper(q); shapes.forEach(([t, f, l, want]) => expect([t, f, l, shape(t, f, l)]).toEqual([t, f, l, want]));
    // written and read again: the same rules, lookups, kerning and marks, and the same code
    const code = projectToFea(q); const parsed = parseFea(code, q); expect(parsed.problems.filter(x => !/acts only in part/.test(x.message))).toEqual([]); const again = applyFea(q, parsed);
    expect([again.rules, again.design.lookups, again.design.kerning, again.anchors]).toEqual([q.rules, q.design.lookups, q.design.kerning, q.anchors]); expect(projectToFea(again)).toBe(code);
    // and read into the font without it, as somebody else would
    const other = shaper(read(p, code)); shapes.forEach(([t, f, l, want]) => expect([t, f, l, other(t, f, l)]).toEqual([t, f, l, want]));
  });
});

describe('what stays with a lookup of code', () => {
  const CODE = `lookup NEAR { pos a -30; } NEAR;
feature kern { pos V a' lookup NEAR comma; pos A' -12 b c; } kern;
feature calt { sub d a' lookup SWAP b; } calt;`.replace(/^/, 'lookup SWAP { sub a by a.alt; } SWAP;\n');
  const widths = (p, text, how) => shaper(p)(text, ...(how || [])).map(g => g[1]);

  it('goes by a new name of a glyph, and through saving and opening', async () => {
    const p = read(fonts.latn, CODE); const a = p.glyphs.findIndex(g => g.name === 'a'); const was = widths(p, 'Va,Abc dab');
    const renamed = renameInSource({ ...p, glyphs: p.glyphs.map((g, i) => (i === a ? { ...g, name: 'alpha' } : g)) }, 'a', 'alpha');
    expect(JSON.stringify(renamed.design.lookups)).not.toMatch(/"a"/); expect(widths(renamed, 'Va,Abc dab')).toEqual(was);
    const back = await openProject(compileProject(p, { forStorage: true }), { parseCff }); expect(back.design.lookups).toEqual(p.design.lookups); expect(widths(back, 'Va,Abc dab')).toEqual(was);
  });

  it('is left out where a glyph of it was deleted, and never breaks the font', () => {
    const p = read(fonts.latn, CODE); const gone = (n) => ({ ...p, glyphs: p.glyphs.map(g => (g.name === n ? { ...g, removed: true, unicodes: [] } : g)) });
    expect(widths(gone('a.alt'), 'Va,')).toEqual(widths(p, 'Va,')); expect(widths(gone('a.alt'), 'dab')).toEqual(widths(fonts.latn, 'dab')); expect(widths(gone('comma'), 'dab')).toEqual(widths(p, 'dab'));
  });

  it('grows with the letters, and varies with the kerning between masters', () => {
    const p = read(fonts.latn, CODE); const by = (n) => p.glyphs.findIndex(g => g.name === n); const plain = p.glyphs[by('a')].advance;
    const twice = placesResized(p, 2); expect(widths(twice, 'Va,')[1]).toBe(plain - 60); expect(widths(twice, 'Abc')[0]).toBe(p.glyphs[by('A')].advance - 24);
    // a master brought from another font has positions of its own
    const bold = applyFea(fonts.latn, parseFea(CODE.replace('-30', '-90').replace('-12', '-52'), fonts.latn));
    const two = addMaster(p, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', default: 400 }, source: bold }).project; expect(widths(masterAsProject(two, 'Bold', { layout: true }), 'Va,')[1]).toBe(plain - 90);
    const { project, report } = buildFromMasters(two, { family: 'T' }); const font = new hb.Font(new hb.Face(new hb.Blob(compileProject(project))));
    const at = (wght, text) => { font.setVariations([new hb.Variation('wght', wght)]); const u = new hb.Buffer(); u.addText(text); u.guessSegmentProperties(); hb.shape(font, u); return u.getGlyphPositions().map(x => x.xAdvance); };
    expect(report.layout.skipped).toEqual([]); expect(at(400, 'Va,')[1]).toBe(plain - 30); expect(at(700, 'Va,')[1]).toBe(plain - 90); expect(at(550, 'Va,')[1]).toBe(plain - 60); expect(at(700, 'Abc')[0]).toBe(p.glyphs[by('A')].advance - 52);
  });

  it('goes into a UFO as feature code, and comes back from one that another app changed', async () => {
    const p = { ...read(fonts.latn, CODE) }; const { files } = projectToUfo(p); const at = files.findIndex(f => f.path.endsWith('features.fea')); const fea = files[at].data;
    expect(fea).toMatch(/lookup NEAR \{/); expect(fea).toMatch(/pos V a' lookup NEAR comma;/); expect(fea).toMatch(/feature kern \{\n {2}# Automatic Code\n/);
    const back = async (list) => (await ufoToProject(new Map(list.map(f => [f.path, typeof f.data === 'string' ? new TextEncoder().encode(f.data) : f.data])), { createFont, opentype, parseCff }));
    const same = await back(files); expect(widths(same.project, 'Va,Abc dab')).toEqual(widths(p, 'Va,Abc dab'));
    const changed = await back(files.map((f, i) => (i === at ? { ...f, data: fea.replace('pos a -30', 'pos a -44') } : f))); expect(changed.notes.join(' ')).not.toMatch(/left out \(line/);
    expect(widths(changed.project, 'Va,')[1]).toBe(widths(p, 'Va,')[1] - 14); expect(widths(changed.project, 'dab')).toEqual(widths(p, 'dab'));
  });

  it('is taken away by code without it, while marks stay where code says nothing of them', () => {
    const marks = read(fonts.latn, 'markClass acutecomb <anchor 0 500> @T; feature mark { pos base a <anchor 200 500> mark @T; } mark;'); expect(marks.anchors).toHaveLength(1);
    const p = read(marks, CODE); expect(p.anchors).toBe(marks.anchors); expect(p.design.lookups.length).toBeGreaterThan(1);
    const q = read(p, 'feature kern { pos A V -9; } kern;'); expect(q.design.lookups).toBeUndefined(); expect(q.anchors).toBe(marks.anchors); expect(q.design.kerning).toEqual({ 'A|V': -9 });
  });
});

describe('kerning in one language', () => {
  it('Bengali: a pair for Assamese alone, beside those for every language', () => {
    const p = read(fonts.beng, spelled('languagesystem DFLT dflt; languagesystem bng2 dflt; languagesystem bng2 ASM; languagesystem beng dflt; languagesystem beng ASM;\nfeature kern { pos ka kha -30; script bng2; language ASM; pos ka ta -21; script beng; language ASM; pos ka ta -21; } kern;'));
    const shape = shaper(p); const ka = p.glyphs.find(g => g.name === 'uni0995').advance; expect(['', 'as', 'bn'].map(l => [shape('কখ', '', l)[0][1], shape('কত', '', l)[0][1]])).toEqual([[ka - 30, ka], [ka - 30, ka - 21], [ka - 30, ka]]);
    expect(p.design.kerning).toEqual({ 'uni0995|uni0996': -30 });
  });
});

describe('files that code includes', () => {
  it('names a file that is not there with its line, and reads files given together as one', () => {
    const main = 'feature liga {\n  sub f f by f_f;\n} liga;\ninclude(parts/kern.fea);\nfeature ss01 { sub b by b.alt; } ss01;\n'; const kern = '@A = [A];\nfeature kern {\n  pos @A V -40;\n} kern;\n';
    const alone = parseFea(main, fonts.latn); expect(alone.problems).toEqual([{ line: 4, message: 'The file parts/kern.fea is not here.' }]); expect(alone.rules).toHaveLength(2);
    expect(filesMissing(main)).toEqual(['parts/kern.fea']); const all = joinFiles({ 'kern.fea': kern, 'main.fea': main }); expect(filesMissing(all)).toEqual([]);
    const got = parseFea(all, fonts.latn); expect(got.problems).toEqual([]); expect(got.kerning).toEqual({ 'A|V': -40 }); expect(got.rules).toEqual(alone.rules);
    expect(joinIncludes(main, { 'kern.fea': kern })).toBe(all); expect(joinFiles({ 'a.fea': 'include(b.fea);', 'b.fea': 'include(a.fea);' }).length).toBeLessThan(200);
    expect(filesMissing('# include(x.fea)\n')).toEqual([]);
  });
});

describe('what cannot be read is named with its line', () => {
  it.each([
    ['feature calt {\n  sub a\' lookup NONE b;\n} calt;', 2, /Unknown lookup NONE/],
    ['feature mark {\n  pos base a <anchor 1 2> mark @NO;\n} mark;', 2, /Mark class @NO is not known here/],
    ['lookup X { sub a by b; } X;', 1, /No feature calls the lookup X/],
    ['feature kern {\n  pos A <1 2 3> V;\n} kern;', 2, /four/],
    ['feature kern {\n  pos [A B] [V T] -10;\n  pos [A a] [d e] -20;\n} kern;', 3, /acts only in part/],
    ['table GDEF { } GDEF;', 1, /kept out/],
    ['feature liga {\n  sub f f by nothere;\n} liga;', 2, /Not in the font: nothere/],
    ['feature liga {\n  sub f f by f_f;\n', 1, /not closed/],
  ])('%s', (code, line, message) => { const { problems } = parseFea(code, fonts.latn); expect(problems).toHaveLength(1); expect(problems[0].line).toBe(line); expect(problems[0].message).toMatch(message); });

  it('tells the pairs that never act: a table of classes above has their first glyph', () => {
    const pair = (left, right, more) => ({ k: 'pair', left, right, value: [0, 0, 1, 0], classes: true, ...more }); const x = pair(['A', 'a'], ['d']);
    expect([...pairsShadowed([pair(['A', 'B'], ['V']), x])]).toEqual([x]); expect([...pairsShadowed([pair(['A', 'B'], ['V']), pair(['a'], ['d'])])]).toEqual([]);
    expect([...pairsShadowed([pair(['A', 'B'], ['V']), pair(['A'], ['d'], { sure: true })])]).toEqual([]); const after = pair(['A'], ['d']); const behind = (x) => [...pairsShadowed([pair(['A', 'B'], ['V']), { k: 'break' }, x])]; expect(behind(after)).toEqual([after]);
    expect(behind({ ...after, sure: true })).toEqual([]); // (a break parts the classes only: fontTools puts single pairs before all of them, and HarfBuzz shows -44 for such a pair, see audit-r5-04)
  });
});
