import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import React from 'react';
import { renderToString } from 'react-dom/server';
import JSZip from 'jszip';
import { makeTestFontBuffer } from './fixture.js';
import { openProject, compileProject } from '../src/fontlab/engine/project.js';
import { addGlyph, clearGlyphs } from '../src/fontlab/engine/edits.js';
import { setMeta, setSource } from '../src/fontlab/engine/source.js';
import { mergeFonts } from '../src/fontlab/engine/merge.js';
import { chainSubtable, layoutReads, mergeGdef, mergeLayout, readGdef, readKernPairs, readLayout, singleSubtable, writeGdef, writeLayout } from '../src/fontlab/engine/layoutMerge.js';
import { readCoverage } from '../src/fontlab/engine/layout.js';
import { gdefWithDesign, readCarets } from '../src/fontlab/engine/gdef.js';
import { gdefWithMarks } from '../src/fontlab/engine/anchors.js';
import { applyFea, fontToFea, parseFea, projectToFea } from '../src/fontlab/engine/fea.js';
import { projectToUfo } from '../src/fontlab/engine/ufo.js';
import { fixAllProblems } from '../src/fontlab/engine/batch.js';
import { fixOutline, outlineProblems } from '../src/fontlab/engine/outlineChecks.js';
import { accentsToLook } from '../src/fontlab/engine/fixList.js';
import { checkProject } from '../src/fontlab/engine/health.js';
import { unicodeRangeWords } from '../src/fontlab/engine/unicodeRanges.js';
import { putRule } from '../src/fontlab/engine/variants.js';
import { readSfnt, writeSfnt } from '../src/fontlab/engine/sfnt.js';
import { autoFeatureRules } from '../src/fontlab/engine/autoFeatures.js';
import { buildFamilyZip, buildFontFile } from '../src/fontlab/labExport.js';
import AnchorsMode from '../src/fontlab/AnchorsMode.jsx';
import CheckMode from '../src/fontlab/CheckMode.jsx';
import RulesMode from '../src/fontlab/RulesMode.jsx';
import FeaturesTab from '../src/studio/FeaturesTab.jsx';
import { getHarfBuzz, layoutLine, subsetFont } from '../src/utils/hb.js';
import { parseFontBuffer } from '../src/utils/utils.js';

const parseCff = (b) => opentype.parse(b);
const open = (b) => openProject(b, { parseCff });
const at = (p, name) => p.glyphs.findIndex(g => !g.removed && g.name === name);
const box = (x, y, w, h) => [[[x, y], [x, y + h], [x + w, y + h], [x + w, y]].map(([a, b]) => ({ x: a, y: b, on: true }))];
/** The test font with thousands of Chinese characters in it. */
const large = async (n) => { const p = await open(makeTestFontBuffer()); return { ...p, glyphs: [...p.glyphs, ...Array.from({ length: n }, (_, i) => ({ ...p.glyphs[at(p, 'B')], name: `han${i}`, unicodes: [0x4E00 + i], edited: true }))] }; };
const shaped = async (p, text) => { const line = layoutLine(await getHarfBuzz(), compileProject(p), text, { fontSize: p.upm }); return line.glyphs.map(g => p.glyphs[g.id].name); };
const featuresOf = (p) => { const { data } = projectToUfo(p).files.find(f => f.path.endsWith('features.fea')); return typeof data === 'string' ? data : new TextDecoder().decode(data); };
const u16 = (...l) => l.flatMap(x => [(x >> 8) & 0xFF, x & 0xFF]);

describe('rules in a font with very many glyphs', () => {
  it('uses the forms of a letter in turn, with one or two of the other glyphs between them', async () => {
    let p = await large(20000); p = addGlyph(p, { name: 'A.var1', advance: 500, contours: box(0, 0, 300, 300) });
    p = putRule(p, () => false, { kind: 'cycle', feature: 'calt', sets: [['A', 'A.var1']], input: ['A'], output: '' });
    expect(layoutReads(readSfnt(compileProject(p)).tables.get('GSUB'), 'GSUB')).toBe(true);
    expect(await shaped(p, 'AVBAVA')).toEqual(['A', 'V', 'B', 'A.var1', 'V', 'A']);
  });
  it('writes thousands of rules that take a glyph apart, or give a choice', async () => {
    const p = await large(12000); const lines = (f) => Array.from({ length: 11500 }, (_, i) => f(`han${i}`, `han${i + 1}`, `han${i + 2}`)).join('\n');
    const q = applyFea(p, parseFea(`feature ccmp {\n${lines((a, b, c) => `sub ${a} by ${b} ${c} A;`)}\n} ccmp;\nfeature salt {\n${lines((a, b, c) => `sub ${a} from [${b} ${c}];`)}\n} salt;`, p));
    expect(await shaped(q, String.fromCodePoint(0x4E00, 0x4E00 + 11499))).toEqual(['han1', 'han2', 'A', 'han11500', 'han11501', 'A']);
  });
  it('keeps the glyphs of a rule in context, listed or in runs', () => {
    const v = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);
    [[[3, 4, 5, 6, 7, 8, 9], [40], [2, 4, 6, 8]], [[1], [5, 3, 5, 4], [70, 10, 11, 12, 13, 14, 15, 16, 17, 18]]].forEach(([before, input, after]) => {
      const b = chainSubtable({ backtrack: [before], input: [input], lookahead: [after, before], records: [] });
      expect([4, 8, 12, 14].map(o => readCoverage(b, v(b).getUint16(o)))).toEqual([before, input, after, before].map(l => [...new Set(l)].sort((x, y) => x - y)));
    });
  });
  it('tells at once that a rule has too many combinations', async () => {
    const p = await large(300); const list = Array.from({ length: 300 }, (_, i) => `han${i}`).join(' '); const from = performance.now();
    const { rules, problems } = parseFea(`@h = [${list}];\nfeature liga {\n  sub @h @h @h @h by A;\n} liga;`, p);
    expect(rules).toEqual([]); expect(problems.map(x => x.line)).toEqual([3]); expect(performance.now() - from).toBeLessThan(2000);
  });
});

describe('glyph classes of a font whose GDEF is large', () => {
  // (a variable font keeps the data of its kerning and marks there)
  const heavy = () => { const small = writeGdef({ glyphClasses: new Map([[3, 1]]), markAttach: new Map([[3, 2]]), markSets: [[3]], carets: new Map([[3, [{ at: 77 }]]]) }); const w = new Uint8Array(small.length + 4 + 70000); w.set(small.subarray(0, 14)); w.set(small.subarray(14), 18); const v = new DataView(w.buffer); v.setUint16(2, 3); [4, 6, 8, 10, 12].forEach(o => v.getUint16(o) && v.setUint16(o, v.getUint16(o) + 4)); v.setUint32(14, small.length + 4); w[w.length - 1] = 9; w[small.length + 4] = 7; return w; };
  const store = (b) => { const o = new DataView(b.buffer).getUint32(14); return [b[o], b[b.length - 1], b.length - o]; };
  it('takes the classes and carets set in the Studio, and those of the mark groups', async () => {
    const p = await open(makeTestFontBuffer()); const gdef = heavy(); expect(readGdef(gdef)).toMatchObject({ markSets: [[3]] });
    const own = gdefWithDesign(setMeta(setMeta(p, [2], { gdef: 'mark' }), [4], { carets: [120] }), gdef);
    expect([...readGdef(own).glyphClasses]).toEqual([[2, 3], [3, 1], [4, 2]]); expect([...readCarets(own)]).toEqual([[3, [77]], [4, [120]]]); expect(readGdef(own).markAttach.get(3)).toBe(2); expect(readGdef(own).markSets).toEqual([[3]]); expect(store(own)).toEqual(store(gdef));
    const marks = gdefWithMarks(p, gdef, new Set([5]), new Set([1])); expect([...readGdef(marks).glyphClasses]).toEqual([[1, 1], [3, 1], [5, 3]]); expect([...readCarets(marks)]).toEqual([[3, [77]]]); expect(store(marks)).toEqual(store(gdef));
  });
});

describe('joining two fonts', () => {
  const apple = (A, V, B) => { // a kern table of Apple's kind: a list of pairs, and values by class
    const list = u16(1, 0, 0, 0, A, V, -90); const byClass = u16(4, 16, 22, 28, V, 1, 32, B, 1, 2, 0, 0, 0, -40);
    return new Uint8Array([...u16(1, 0, 0, 3), ...u16(0, 8 + list.length, 0, 0), ...list, ...u16(0, 8 + byClass.length, 2, 0), ...byClass, ...u16(0, 8 + list.length, 0x8000, 0), ...list]);
  };
  it('keeps the kerning of a font from a Mac, whose kern table has another header', async () => {
    const p = await open(makeTestFontBuffer()); const [A, V, B] = ['A', 'V', 'B'].map(n => at(p, n)); const kern = apple(A, V, B);
    expect([...readKernPairs(kern)]).toEqual([[(A << 16) | V, -90], [(V << 16) | B, -40]]);
    const a = { ...p, raw: { ...p.raw, kern, GPOS: undefined } }; delete a.raw.GPOS;
    const { project } = await mergeFonts(a, makeTestFontBuffer(), { take: [0x66], parseCff, subsetFont });
    const line = layoutLine(await getHarfBuzz(), compileProject(project), 'AV', { fontSize: p.upm }); expect(line.glyphs[1].x).toBe(p.glyphs[A].advance - 90);
  });
  it('keeps marks and carets when the glyph classes of both fonts fill more than 64 KB', () => {
    const part = (n) => writeGdef({ glyphClasses: new Map(Array.from({ length: 30000 }, (_, i) => [i, 1 + (i % 2)])), markAttach: new Map([[n, 1]]), markSets: [], carets: new Map([[n, [{ at: n }]]]) });
    const g = readGdef(mergeGdef(part(7), part(9), 30000).bytes); expect([...g.markAttach]).toEqual([[7, 1], [30009, 2]]); expect([...g.carets]).toEqual([[7, [{ at: 7 }]], [30009, [{ at: 9 }]]]); expect(g.glyphClasses.size).toBe(60000);
  });
  it('keeps the newest tag of an Indic script with the font that shapes it', () => {
    const table = (tags, out) => writeLayout('GSUB', tags, [{ tag: 'akhn', lookups: [0] }], [{ type: 1, subtables: [singleSubtable(new Map([[1, out]]))] }]);
    const tags = (a, b, owners) => readLayout(mergeLayout('GSUB', table(a, 2), table(b, 3), { glyphOffset: 10, owners }), 'GSUB').scripts.map(s => s.tag);
    expect(tags(['DFLT', 'beng', 'bng2'], ['DFLT', 'bng2', 'bng3'], {})).toEqual(['DFLT', 'beng', 'bng2']);
    expect(tags(['DFLT', 'beng', 'bng2'], ['DFLT', 'bng2', 'bng3'], { Bengali: 'b' })).toEqual(['DFLT', 'bng2', 'bng3']);
  });
});

describe('problems', () => {
  it('Fix all also fixes what the fixes bring up', async () => {
    // Khmer and Thai letters alone: the characters that are added want a Unicode range the font does not tell of
    const p = await open(makeTestFontBuffer()); const cps = Array.from({ length: 50 }, (_, i) => (i < 25 ? 0x1780 : 0x0E01 - 25) + i); const letters = cps.map(cp => ({ ...p.glyphs[at(p, 'B')], name: `l${cp}`, unicodes: [cp], edited: true }));
    const q = compileProject({ ...p, glyphs: [...p.glyphs.slice(0, 1), ...letters], raw: {}, os2: { ...p.os2, ulUnicodeRange: unicodeRangeWords(new Set(cps)) }, rules: [] });
    const done = fixAllProblems(await open(q)); expect(checkProject(done).filter(i => i.severity !== 'info' && i.fixes?.length).map(i => i.id)).toEqual([]);
  });
  it('straightens a side drawn as several lines in one go', () => {
    const side = [[[0, 0], [3, 200], [6, 400], [200, 400], [200, 0]].map(([x, y]) => ({ x, y, on: true }))]; expect(outlineProblems(side).filter(x => x.kind === 'straight')).toHaveLength(2);
    const done = fixOutline(side, 'straight'); expect(outlineProblems(done).filter(x => x.kind === 'straight')).toEqual([]); done[0].forEach((pt, i) => expect(Math.abs(pt.x - side[0][i].x)).toBeLessThan(5));
  });
  it('sees an accent that is a scaled part where it stands', async () => {
    let p = await open(makeTestFontBuffer()); p = addGlyph(p, { name: 'dot', advance: 300, contours: box(0, 500, 100, 100) }); p = addGlyph(p, { name: 'base', advance: 500, contours: box(0, 0, 400, 500) });
    const part = (glyph, o = {}) => ({ glyph, a: 1, b: 0, c: 0, d: 1, dx: 0, dy: 0, ...o });
    const made = (accent) => { const q = addGlyph(p, { name: 'aacute', unicodes: [0xE1], advance: 500, components: [part(at(p, 'base')), part(at(p, 'dot'), accent)] }); return accentsToLook(q).map(x => x.why); };
    expect(made({ dx: 100, dy: 60 })).toEqual([]); expect(made({ a: 0.5, d: 0.5, dx: 100, dy: 310 })).toEqual([]); expect(made({ a: 0.5, d: 0.5, dx: 100, dy: 60 })).toEqual(['touch']);
  });
});

describe('a family in one ZIP', () => {
  it('has a file for each style, also when two names give one file name', async () => {
    const p = await open(makeTestFontBuffer()); const { blob } = await buildFamilyZip([{ project: p, name: 'Semi Bold' }, { project: p, name: 'SemiBold' }, { project: p, name: 'Semibold' }], { family: 'T', format: 'ttf', hinting: 'keep' });
    expect(Object.keys((await JSZip.loadAsync(await blob.arrayBuffer())).files).sort()).toEqual(['T-SemiBold-2.ttf', 'T-SemiBold.ttf', 'T-Semibold-3.ttf']);
  });
});

describe('the rules as feature code for other font apps', () => {
  const font = async (rules, more = {}) => {
    let p = await open(makeTestFontBuffer()); [['ka-deva', 0x915], ['virama-deva', 0x94D], ['one', 0x31], ['two', 0x32]].forEach(([name, cp]) => { p = addGlyph(p, { name, unicodes: [cp], advance: 500, contours: box(0, 0, 400, 500) }); });
    ['k-deva', 'A.TRK', 'one.x'].forEach((name) => { p = addGlyph(p, { name, advance: 500, contours: box(0, 0, 300, 500) }); }); return { ...p, ...more, raw: { ...p.raw, GSUB: undefined, ...more.raw }, rules };
  };
  const HALF = { kind: 'sub', feature: 'half', input: ['ka-deva', 'virama-deva'], output: 'k-deva' }; const TRK = { kind: 'sub', feature: 'locl', input: ['A'], output: 'A.TRK', lang: 'TRK' };
  const systems = (code) => [...code.matchAll(/^languagesystem (\S+) (\S+);$/gm)].map(m => `${m[1]} ${m[2]}`);
  it('names the scripts and languages they act in', async () => {
    // (without them a compiler puts all under the default, where Devanagari is not shaped, and Turkish text has nothing but its own rule)
    expect(systems(projectToFea(await font([HALF, TRK])))).toEqual(['DFLT dflt', 'latn dflt', 'dev2 dflt', 'deva dflt', 'latn TRK']);
    const latin = await open(makeTestFontBuffer()); expect(systems(projectToFea({ ...latin, rules: [{ kind: 'sub', feature: 'liga', input: ['f', 'i'], output: 'A' }] }))).toEqual([]); expect(projectToFea(await font([]))).toBe('');
    expect(systems(featuresOf(await font([HALF])))).toEqual(['DFLT dflt', 'latn dflt', 'dev2 dflt', 'deva dflt']);
  });
  it('names the newest tag of the script before a language, and every script for figures, which come back as one rule', async () => {
    const p = await font([{ ...HALF, lang: 'MAR' }, { kind: 'ctx', feature: 'locl', backtrack: [['two']], input: [['one']], lookahead: [], output: 'one.x', lang: 'HIN' }]); const code = projectToFea(p);
    expect(code).toContain('script dev2;\n  language MAR;'); expect(code).toMatch(/script latn;\n {2}language HIN;\n.*\n {2}script dev2;\n {2}language HIN;/);
    const parsed = parseFea(code, p); expect(parsed.problems).toEqual([]); const key = (r) => JSON.stringify([r.kind, r.feature, r.input, r.output, r.lang]); expect(applyFea(p, parsed).rules.map(key).sort()).toEqual(p.rules.map(key).sort()); expect(projectToFea(applyFea(p, parsed))).toBe(code);
  });
  it('has the features in the order they act in the font, and the pairs that win first', async () => {
    const sub = (feature, a, b) => ({ kind: 'sub', feature, input: [a], output: b }); let p = await font([sub('calt', 'B', 'V'), sub('ccmp', 'A', 'B'), sub('liga', 'V', 'one')]);
    expect([...projectToFea(p).matchAll(/^feature (\w+)/gm)].map(m => m[1])).toEqual(['ccmp', 'calt', 'liga']);
    p = setSource(p, { groups: { '@kern1.x': ['A', 'B'], '@kern2.y': ['V', 'one'] }, kerning: { '@kern1.x|V': 30, 'A|@kern2.y': -20, '@kern1.x|@kern2.y': -50, 'A|B': 5 } });
    expect(projectToFea(p).split('\n').filter(l => /pos /.test(l)).map(l => l.trim())).toEqual(['pos A B 5;', 'enum pos A @kern2.y -20;', 'enum pos @kern1.x V 30;', 'pos @kern1.x @kern2.y -50;']);
  });
  it('gives a script that is new to an opened font its features too, in a UFO', async () => {
    const GSUB = writeLayout('GSUB', ['DFLT', 'latn'], [{ tag: 'ccmp', lookups: [0] }], [{ type: 1, subtables: [singleSubtable(new Map([[1, 2]]))] }]); const code = featuresOf(await font([HALF, TRK], { raw: { GSUB } }));
    expect(systems(code)).toEqual(expect.arrayContaining(['dev2 dflt', 'latn TRK'])); ['script dev2;\n  language dflt;\n    lookup L0;', 'script latn;\n  language TRK exclude_dflt;\n    lookup L0;'].forEach(x => expect(code).toContain(x));
    expect(systems(featuresOf(await font([], { raw: { GSUB } })))).toEqual(['DFLT dflt', 'latn dflt']);
  });
});

describe('a font whose own layout tables are damaged', () => {
  // places of marks that lie past the end of the table: such a font opens, and the Studio says that its GPOS can't be read
  const GPOS = new Uint8Array([...u16(1, 0, 10, 12, 14), ...u16(0), ...u16(0), ...u16(1, 4), ...u16(4, 0, 1, 9000)]);
  const pages = (p) => { const props = { project: p, apply: () => {}, onShowGlyphs: () => {} }; [RulesMode, CheckMode, AnchorsMode].forEach(View => renderToString(React.createElement(View, props))); ['code', 'gdef'].forEach(page => renderToString(React.createElement(FeaturesTab, { ...props, compiled: {}, tab: { page }, setTab: () => {}, onEditGlyph: () => {}, fileBase: 'x' }))); };
  it('opens every page of rules, and can be joined, and written without the glyphs that were deleted', async () => {
    const { tables, flavor } = readSfnt(makeTestFontBuffer()); tables.set('GPOS', GPOS); const file = writeSfnt(tables, flavor); expect(parseFontBuffer(file).numGlyphs).toBeGreaterThan(5);
    const p = await open(file); const q = { ...p, raw: { ...p.raw, GPOS: undefined, GSUB: GPOS }, damagedTables: ['GSUB'] }; expect(p.damagedTables).toEqual(['GPOS']); delete q.raw.GPOS; // (a project file can have a damaged GSUB)
    for (const x of [p, q]) {
      pages(x); expect(() => [fontToFea(x), autoFeatureRules(x)]).not.toThrow();
      const { project } = await mergeFonts(x, file, { take: [0x41], parseCff, subsetFont }); expect(project.glyphs.filter(g => g.unicodes.includes(0x41))).toHaveLength(1); expect(project.damagedTables).toBeUndefined();
      const cut = await open(await buildFontFile(clearGlyphs(x, [at(x, 'B')]), { compact: true })); expect(cut.glyphs).toHaveLength(p.glyphs.length - 1);
    }
  });
});
