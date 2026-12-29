import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import * as opentype from 'opentype.js';
import JSZip from 'jszip';
import { makeTestFontBuffer } from './fixture.js';
import { openProject, compileProject, familyName } from '../src/fontlab/engine/project.js';
import { addGlyph, clearGlyphs, renameFamily, setVerticalMetrics } from '../src/fontlab/engine/edits.js';
import { setMeta, setSource } from '../src/fontlab/engine/source.js';
import { mergeFonts } from '../src/fontlab/engine/merge.js';
import { placedAlike, readGdef, readLayout, singleSubtable, writeGdef, writeLayout } from '../src/fontlab/engine/layoutMerge.js';
import { withSetNames } from '../src/fontlab/engine/setNames.js';
import { addToSet, dropFromSet, freeSet, nameSet } from '../src/fontlab/engine/stylisticSets.js';
import { autoFeatureRules } from '../src/fontlab/engine/autoFeatures.js';
import { parseFea } from '../src/fontlab/engine/fea.js';
import { checkProject } from '../src/fontlab/engine/health.js';
import { applyBatch, familyExtent } from '../src/fontlab/engine/batch.js';
import { readSfnt } from '../src/fontlab/engine/sfnt.js';
import { buildFamilyZip } from '../src/fontlab/labExport.js';
import { lettersOf, ruleGlyphName } from '../src/fontlab/labUtils.js';
import { getHarfBuzz, layoutLine, subsetFont } from '../src/utils/hb.js';
import CheckMode from '../src/fontlab/CheckMode.jsx';

const parseCff = (b) => opentype.parse(b);
const open = (b) => openProject(b, { parseCff });
const box = (x, y, w, h) => [[[x, y], [x, y + h], [x + w, y + h], [x + w, y]].map(([a, b]) => ({ x: a, y: b, on: true }))];
const add = (p, name, o = {}) => addGlyph(p, { name, advance: 500, contours: box(50, 0, 400, 500), ...o });
const at = (p, name) => p.glyphs.findIndex(g => !g.removed && g.name === name);
const kolmi = () => { const b = readFileSync('fonts/kolmi/dist/Kolmi-Regular.ttf'); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const single = (tag, from, to) => writeLayout('GSUB', ['DFLT', 'latn'], [{ tag, lookups: [0] }], [{ type: 1, subtables: [singleSubtable(new Map([[from, to]]))] }]);
const issue = (p, id) => checkProject(p).find(i => i.id === id);

describe('line spacing that no letter is cut by', () => {
  it('counts marks where they stand on their letters, in the batch as in the list of problems', async () => {
    const p = await open(kolmi()); const extent = familyExtent([p]);
    const { project } = applyBatch(p, { fixProblems: true, names: {}, spacing: { ...extent, lineGap: 0, upm: p.upm } });
    expect(checkProject(project).filter(i => i.id === 'win-clip' || i.id === 'line-clip')).toEqual([]);
  });
  it('raises the height limits of a joined font for the marks that came with it', async () => {
    const a = setVerticalMetrics(await open(makeTestFontBuffer()), { usWinAscent: 700, usWinDescent: 100 }); const b = await open(kolmi());
    const { project, report } = await mergeFonts(a, kolmi(), { take: b.glyphs.flatMap(g => g.unicodes).filter(c => c >= 0x980 && c < 0xA00), parseCff, subsetFont });
    expect(report.taller).toBe(true); expect(issue(project, 'win-clip')).toBeUndefined();
  });
});

describe('joining two fonts', () => {
  it('tells which glyphs are marks when only one of the fonts lists them', async () => {
    const marked = (await open(makeTestFontBuffer())); const plain = add(marked, 'acutecomb', { unicodes: [0x301], advance: 0 });
    const listed = setMeta(add(marked, 'gravecomb', { unicodes: [0x300], advance: 0 }), [marked.glyphs.length], { gdef: 'mark' });
    const classes = async (a, b, take) => { const { project } = await mergeFonts(a, compileProject(b), { take, parseCff, subsetFont }); const c = readGdef(project.raw.GDEF).glyphClasses; const of = (cp) => c.get(project.glyphs.findIndex(g => g.unicodes.includes(cp))); return [of(0x301), of(0x300), of(0x56)]; };
    expect(await classes(plain, listed, [0x300])).toEqual([3, 3, 1]);
    expect(await classes(await open(compileProject(listed)), plain, [0x301])).toEqual([3, 3, 1]);
  });
  it('leaves the colours of the second font behind and says so', async () => {
    const plain = await open(makeTestFontBuffer()); const q = add(plain, 'layer1'); const A = at(q, plain.glyphs[2].name);
    const coloured = setSource(setMeta(q, [A], { colorLayers: [{ glyph: 'layer1', color: 0 }] }), { palettes: [[{ r: 255, g: 0, b: 0, a: 255 }]] });
    const { project, report } = await mergeFonts(plain, compileProject(coloured), { take: plain.glyphs[2].unicodes, parseCff, subsetFont });
    expect(report.colours).toBe(1); expect(project.glyphs.some(g => g.meta?.colorLayers)).toBe(false);
    expect(readSfnt(compileProject(project)).tables.has('COLR')).toBe(false);
  });
  it('does not report glyphs that are in no file', async () => {
    const a = await open(makeTestFontBuffer()); const { project } = await mergeFonts(a, makeTestFontBuffer(), { take: [0x41], parseCff, subsetFont });
    const low = setVerticalMetrics(project, { usWinAscent: 1, usWinDescent: 0 }); const gone = project.glyphs.findIndex(g => g.removed);
    expect(gone).toBeGreaterThan(0); expect(issue(low, 'win-clip').glyphs).not.toContain(gone);
  });
});

describe('style sets', () => {
  it('a new set is none of the font’s own', async () => {
    const p = await open(makeTestFontBuffer()); expect(freeSet(p)).toBe('ss01');
    expect(freeSet({ ...p, raw: { ...p.raw, GSUB: single('ss01', 2, 3) } })).toBe('ss02');
  });
  it('names a set in a font that has settings of other features, and in one with very long rules', async () => {
    const named = async (GSUB) => { const p = await open(makeTestFontBuffer()); const buf = compileProject(nameSet(addToSet({ ...p, raw: { ...p.raw, GSUB } }, [2], 'ss05').project, 'ss05', 'Other A')); const { tables } = readSfnt(buf); const L = readLayout(tables.get('GSUB'), 'GSUB'); return { p: await open(buf), of: (t) => L.features.find(f => f.tag === t)?.params, L, buf }; };
    // a character variant with settings: its own name is number 256
    const cv = single('cv01', 3, 4); const v = new DataView(cv.buffer); const list = v.getUint16(6); const own = new Uint8Array(cv.length + 18); own.set(cv); // the list again at the end, with room for the settings
    const o = new DataView(own.buffer); const end = cv.length; o.setUint16(6, end); o.setUint16(end, 1); own.set(cv.subarray(list + 2, list + 6), end + 2); const grown = new Uint8Array(end + 14 + 14); grown.set(own.subarray(0, end + 8)); const g = new DataView(grown.buffer);
    g.setUint16(end + 6, 8); g.setUint16(end + 8, 6); g.setUint16(end + 10, 1); g.setUint16(end + 12, 0); g.setUint16(end + 16, 256); // feature: settings after its one lookup
    expect(readLayout(grown, 'GSUB').features[0].params).toHaveLength(14);
    const a = await named(grown); expect(new DataView(a.of('cv01').buffer).getUint16(2)).toBe(256);
    const id = new DataView(a.of('ss05').buffer).getUint16(2); expect(a.p.names.find(r => r.nameID === id).value).toBe('Other A');
    const long = new Uint8Array(70000); long.set(single('liga', 3, 4)); const b = await named(long);
    expect(b.of('ss05')).toBeTruthy(); expect(b.L.features.map(f => f.tag).sort()).toEqual([...new Set(['liga', 'ss05'])]);
    const hb = await getHarfBuzz(); expect(layoutLine(hb, b.buf, 'A', { fontSize: 1000, features: 'ss05' }).glyphs[0].id).toBe(at(b.p, `${b.p.glyphs[2].name}.ss05`));
    expect(layoutLine(hb, b.buf, 'V', { fontSize: 1000 }).glyphs[0].id).toBe(4);
  });
  it('writes nothing when there is no set to name', () => { expect(withSetNames(single('liga', 2, 3), [], { ss01: 'x' })).toBe(null); });
  it('keeps a shape that another rule uses when it is taken out of its set', async () => {
    const got = addToSet(await open(makeTestFontBuffer()), [2], 'ss01'); const [alt] = got.made; const { name } = got.project.glyphs[alt]; const [a, v] = [2, 3].map(i => got.project.glyphs[i].name);
    const using = (rule) => dropFromSet({ ...got.project, rules: [...got.project.rules, rule] }, 'ss01', alt).glyphs[alt].removed;
    expect(using({ kind: 'ctx', feature: 'calt', backtrack: [], input: [[a]], lookahead: [[v]], output: [name] })).toBeFalsy();
    expect(using({ kind: 'alt', feature: 'salt', input: [a], alternates: [name] })).toBeFalsy();
    expect(dropFromSet(got.project, 'ss01', alt).glyphs[alt].removed).toBe(true);
  });
});

describe('feature code', () => {
  it('says that the name of a set is not read, and reads the rule after it', async () => {
    const p = await open(makeTestFontBuffer()); const parsed = parseFea('feature ss01 {\n  featureNames {\n    name "Other A";\n  };\n  sub A by V;\n} ss01;\n', p);
    expect(parsed.problems.map(x => x.line)).toEqual([2]); expect(parsed.problems[0].message).toContain('name a set in Design'); expect(parsed.rules).toEqual([{ kind: 'sub', feature: 'ss01', input: ['A'], output: 'V' }]);
  });
});

describe('rules from glyph names', () => {
  it('half forms, reph and below forms take the hasanta with them', async () => {
    let p = await open(makeTestFontBuffer()); [['ka', 0x995], ['ta', 0x9A4], ['ra', 0x9B0], ['hasanta', 0x9CD]].forEach(([n, cp]) => { p = add(p, n, { unicodes: [cp] }); });
    ['ka.half', 'ra.rphf', 'ra.blwf'].forEach((n) => { p = add(p, n); });
    const { rules } = autoFeatureRules(p); expect(rules.map(r => [r.feature, r.input.join(' '), r.output])).toEqual([['half', 'ka hasanta', 'ka.half'], ['blwf', 'hasanta ra', 'ra.blwf'], ['rphf', 'ra hasanta', 'ra.rphf']]);
    const buf = compileProject({ ...p, rules }); const hb = await getHarfBuzz(); const set = (t) => layoutLine(hb, buf, t, { fontSize: 1000 }).glyphs.map(g => p.glyphs[g.id].name);
    expect(set('ক্ত')).toEqual(['ka.half', 'ta']); expect(set('র্ক')).toEqual(['ka', 'ra.rphf']); expect(set('ক্র')).toEqual(['ka', 'ra.blwf']);
  });
  it('are left alone in a font without the sign', async () => {
    const p = add(add(await open(makeTestFontBuffer()), 'ka', { unicodes: [0x995] }), 'ka.half'); expect(autoFeatureRules(p).rules).toEqual([]);
  });
  it('a rule for one letter gets a glyph of its own, not the letter itself', () => {
    expect(ruleGlyphName(['a'], 'smcp')).toBe('a.smcp'); expect(ruleGlyphName(['i'], 'locl', 'TRK')).toBe('i.loclTRK'); expect(ruleGlyphName(['f', 'i'], 'liga')).toBe('f_i');
  });
});

describe('the list of problems', () => {
  it('numbers copies without a name another glyph has', async () => {
    let p = await open(makeTestFontBuffer()); p = add(add(p, 'x'), 'y'); const i = at(p, 'y'); p = add(p, 'x.1'); p = { ...p, glyphs: p.glyphs.map((g, k) => (k === i ? { ...g, name: 'x' } : g)) };
    const q = issue(p, 'dup-names').fixes[0].apply(p); expect(q.glyphs.slice(-3).map(g => g.name)).toEqual(['x', 'x.2', 'x.1']);
  });
  it('says nothing of the width of a mark that was deleted', async () => {
    const p = await open(makeTestFontBuffer()); const q = { ...p, raw: { ...p.raw, GDEF: writeGdef({ glyphClasses: new Map([[4, 3]]), markAttach: new Map(), markSets: [] }) } };
    expect(issue(q, 'mark-width').glyphs).toEqual([4]); expect(issue(clearGlyphs(q, [4]), 'mark-width')).toBeUndefined();
  });
  it('stands when a glyph it names was undone a moment ago', async () => {
    const p = await open(makeTestFontBuffer()); expect(lettersOf(p, [2, 3, 999])).toBe('A V'); expect(lettersOf(p, [2, 3, 4], 2)).toBe('A V …');
  });
  it('counts what is solved for each style of a family by itself', async () => {
    const p = renameFamily(await open(makeTestFontBuffer()), 'Audit Family', 'Regular'); const bad = setVerticalMetrics(p, { usWinAscent: 1, usWinDescent: 0 }); expect(familyName(bad)).toBe('Audit Family');
    const page = (q) => renderToString(<CheckMode project={q} apply={() => {}} onShowGlyphs={() => {}} />).replace(/<!-- -->/g, '');
    expect(page(bad)).toMatch(/0 of \d+ solved/); expect(page(renameFamily(p, 'Audit Family', 'Bold'))).not.toContain('cut off on Windows');
  });
});

describe('tables written again', () => {
  it('a caret in one ligature leaves the font’s own in the others', async () => {
    let p = add(await open(makeTestFontBuffer()), 'f_f'); const [a, b] = [p.glyphs.length - 2, p.glyphs.length - 1];
    p = { ...p, raw: { ...p.raw, GDEF: writeGdef({ glyphClasses: new Map([[a, 2], [b, 2]]), markAttach: new Map(), markSets: [], carets: new Map([[a, [{ at: 250 }, { point: 2 }]], [b, [{ at: 9 }]]]) }) } };
    const { carets } = readGdef(readSfnt(compileProject(setMeta(p, [b], { carets: [300, 200] }))).tables.get('GDEF'));
    expect([...carets]).toEqual([[a, [{ at: 250 }, { point: 2 }]], [b, [{ at: 200 }, { at: 300 }]]]);
  });
  it('the design size of a font stays when forms are placed as their letters', () => {
    const pos = writeLayout('GPOS', ['DFLT'], [{ tag: 'size', lookups: [] }], []); const v = new DataView(pos.buffer); const list = v.getUint16(6); const f = list + v.getUint16(list + 6);
    const sized = new Uint8Array(pos.length + 10); sized.set(pos); const s = new DataView(sized.buffer); s.setUint16(f, pos.length - f); s.setUint16(pos.length, 120);
    const params = readLayout(placedAlike(sized, new Map()), 'GPOS').features[0].params; expect(params).toHaveLength(10); expect(new DataView(params.buffer).getUint16(0)).toBe(120);
  });
  it('a style name with a slash makes no folder in the ZIP of a family', async () => {
    const project = await open(makeTestFontBuffer()); const { blob } = await buildFamilyZip([{ project, name: 'Text/Caption' }], { family: 'Fam', format: 'web', hinting: 'none' });
    const zip = await JSZip.loadAsync(await blob.arrayBuffer()); const files = Object.keys(zip.files); const font = files.find(n => n.endsWith('.woff2'));
    expect(files.some(n => n.includes('/'))).toBe(false); expect(await zip.file('Fam.css').async('string')).toContain(`url("${encodeURIComponent(font)}")`);
  });
});
