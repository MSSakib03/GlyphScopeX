// Variable fonts, joined fonts, subsets, colour tables and downloads.
import { describe, it, expect, beforeAll } from 'vitest';
import * as opentype from 'opentype.js';
import JSZip from 'jszip';
import { makeTestFontBuffer } from './fixture.js';
import { openProject, compileProject, resolveContours, glyphBounds } from '../src/fontlab/engine/project.js';
import * as E from '../src/fontlab/engine/edits.js';
import { readSfnt, writeSfnt } from '../src/fontlab/engine/sfnt.js';
import { Writer } from '../src/fontlab/engine/binary.js';
import { getName } from '../src/fontlab/engine/tables/name.js';
import { buildVariable, checkMasters, nameInstance, readFvar } from '../src/fontlab/engine/variable.js';
import { buildMvar } from '../src/fontlab/engine/varStore.js';
import { addMaster, removeMaster, mastersOf, masterGlyph, masterProjects, interpolateGlyph, buildFromMasters } from '../src/fontlab/engine/masters.js';
import { readLayout, mergeLayout, mergeGdef, readGdef, writeGdef, writeLayout, singleSubtable, ligatureSubtable, kernAsGposFile } from '../src/fontlab/engine/layoutMerge.js';
import { mergeFonts, matchHeight } from '../src/fontlab/engine/merge.js';
import { subsetFont, getHarfBuzz, layoutLine } from '../src/utils/hb.js';
import { buildFontFile, buildWebKit } from '../src/fontlab/labExport.js';
import { buildOtf } from '../src/fontlab/engine/otf.js';
import { setSource, setMeta, metaOf } from '../src/fontlab/engine/source.js';
import { ensurePalette, addColorLayer, addShadowLayer, setLayerPaint, setColorLayers, removePaletteColor, colorLayersOf, readColrV0, writeColorTables, colorDrawing } from '../src/fontlab/engine/color.js';
import { colorGlyphs, colorParts } from '../src/fontlab/engine/colorGradients.js';
import { familyExtent } from '../src/fontlab/engine/batch.js';
import { flattenVariations } from '../src/fontlab/engine/gvar.js';
import { makeStyle } from '../src/fontlab/engine/family.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { badRangeTokens } from '../src/utils/fontBuild.js';

const parseCff = (b) => opentype.parse(b);
const open = (b) => openProject(b, { parseCff });
const font = () => open(makeTestFontBuffer());
const part = (glyph, o = {}) => ({ glyph, dx: 0, dy: 0, a: 1, b: 0, c: 0, d: 1, flags: 0, match: null, ...o });
const [A, V, B, F, FI] = [2, 3, 4, 5, 7];
const composed = (p, o) => E.setOutline(p, FI, { contours: [], components: [part(B), part(A, { dx: 50, ...o })] });
const kernTable = (l, r, v) => { const w = new Writer(32); w.u16(0).u16(1).u16(0).u16(20).u16(1).u16(1).u16(6).u16(0).u16(0).u16(l).u16(r).i16(v); return w.toBytes(); };
// the test font with an old 'kern' table next to a GPOS that has no kerning
const kernFont = async () => {
  const p = await font(); const { tables, flavor } = readSfnt(compileProject(p));
  tables.set('kern', kernTable(A, V, -80));
  tables.set('GPOS', writeLayout('GPOS', ['latn'], [], []));
  return writeSfnt(tables, flavor);
};
let hb;
beforeAll(async () => { hb = await getHarfBuzz(); await loadPathOps(); });
const width = (b, t) => Math.round(layoutLine(hb, b, t, { fontSize: 1000 }).width);
const wght = [{ tag: 'wght', name: 'Weight', min: 400, default: 400, max: 700 }];
const two = { axes: wght, locations: [{ wght: 400 }, { wght: 700 }], defaultIndex: 0, instances: [{ name: 'Regular', location: { wght: 400 } }, { name: 'Bold', location: { wght: 700 } }] };

describe('variable fonts', () => {
  it('scales masters of another em, and leaves one style\'s hinting out', async () => {
    const p = await font(); const k = (v) => v * 2;
    const big = { ...p, upm: 2000, glyphs: p.glyphs.map(g => ({ ...g, advance: g.advance * 2, contours: g.contours.map(c => c.map(pt => ({ ...pt, x: k(pt.x), y: k(pt.y) }))) })) };
    const base = { ...p, raw: { ...p.raw, prep: new Uint8Array([1]), 'cvt ': new Uint8Array(2) } };
    const { project, report } = buildVariable([base, big], two);
    const bold = await subsetFont(compileProject(project), { all: true, pin: { wght: 700 } });
    expect((await open(bold)).glyphs[B].advance).toBe(600);
    expect(report.hinting).toBe(true);
    expect(project.raw.prep).toBeUndefined();
  });
  it('refuses two masters in one place and names parts of another size', async () => {
    const p = await font();
    expect(() => buildVariable([p, p, p], { ...two, locations: [{ wght: 400 }, { wght: 700 }, { wght: 700 }] })).toThrow(/same place/);
    expect(checkMasters([composed(p), composed(p, { a: 0.5, d: 0.5 })]).problems).toMatchObject([{ gid: FI, kind: 'components' }]);
  });
  it('names a Bangla family for PDFs and lets Light keep its name', async () => {
    const p = await font();
    const { project } = buildVariable([p, p], { ...two, family: 'কলমি', axes: [{ ...wght[0], min: 300, default: 300 }], locations: [{ wght: 300 }, { wght: 700 }], instances: [{ name: 'Light', location: { wght: 300 } }, { name: 'Bold', location: { wght: 700 } }] });
    const ps = readFvar(project.raw.fvar).instances.map(i => getName(project.names, i.psNameID));
    expect(ps[1]).toMatch(/^Font\w+-Bold$/);
    const s = project.raw.STAT; const v = new DataView(s.buffer, s.byteOffset); const at = v.getUint32(14);
    expect(v.getUint16(at + v.getUint16(at) + 4)).toBe(0); // the 300 value is not elidable
  });
  it('keeps the names of style sets in a static font', async () => {
    const p = await font();
    const g = writeLayout('GSUB', ['latn'], [{ tag: 'ss01', lookups: [0] }], [{ type: 1, subtables: [singleSubtable(new Map([[A, V]]))] }]);
    // give ss01 parameters: version 0, name 300
    const L = readLayout(g, 'GSUB'); expect(L.features[0].tag).toBe('ss01');
    const v = new DataView(g.buffer, g.byteOffset); const fl = v.getUint16(6); const f = fl + v.getUint16(fl + 6);
    const out = new Uint8Array(g.length + 4); out.set(g); const w = new DataView(out.buffer); w.setUint16(f, g.length - f); w.setUint16(g.length + 2, 300);
    const q = nameInstance({ ...p, raw: { ...p.raw, GSUB: out }, names: [...p.names, { platformID: 3, encodingID: 1, languageID: 0x409, nameID: 300, value: 'Round a' }, { platformID: 3, encodingID: 1, languageID: 0x409, nameID: 301, value: 'Weight' }] }, 'Fam', 'Oblique', {});
    expect(getName(q.names, 300)).toBe('Round a');
    expect(getName(q.names, 301)).toBeFalsy();
    expect(getName(q.names, 1)).toBe('Fam');
  });
  it('varies the OS/2 line metrics under registered tags only', async () => {
    const p = await font(); const q = { ...p, os2: { ...p.os2, sTypoAscender: 990 } };
    const model = { supports: [{}, { wght: [0, 1, 1] }], getDeltas: ([a, b]) => [a, b - a] };
    const m = buildMvar([p, q], model, ['wght']);
    expect(String.fromCharCode(...m.subarray(12, 16))).toBe('hasc');
    expect((m[8] << 8) | m[9]).toBe(1);
  });
  it('keeps the variation of a glyph drawn out of its parts, and measures every style', async () => {
    const p = composed(await font());
    const bold = E.transformGlyphs(p, [B], { sy: 1.5 });
    const { project } = buildVariable([p, bold], two);
    expect(flattenVariations(project, FI)).toBeTruthy();
    const q = E.decompose(project, FI);
    const at700 = await open(await subsetFont(compileProject(q), { all: true, pin: { wght: 700 } }));
    expect(glyphBounds(at700, FI).yMax).toBe(1050);
    expect(familyExtent([project]).top).toBeGreaterThanOrEqual(1050);
  });
});

describe('masters', () => {
  const src = async () => {
    let s = composed(await font(), { dx: 120 });
    s = E.setGlyphProps(s, 1, { advance: 400 }); return E.setGlyphProps(s, FI, { advance: 900 });
  };
  const withBold = async () => addMaster(composed(await font()), { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', default: 400 }, source: await src() }).project;
  it('keep the widths of spaces and the places of parts', async () => {
    const p = await withBold();
    expect(masterGlyph(p, 1, 'Bold').advance).toBe(400);
    const saved = await open(compileProject(p, { forStorage: true }));
    const bold = masterProjects(saved)[1].glyphs[FI];
    expect([bold.advance, bold.components[1].dx]).toEqual([900, 120]);
    const mid = interpolateGlyph(saved, FI, { wght: 550 });
    expect([mid.advance, mid.contours.length]).toEqual([750, 2]);
    const { project } = buildFromMasters(saved);
    const at700 = await open(await subsetFont(compileProject(project), { all: true, pin: { wght: 700 } }));
    expect([at700.glyphs[1].advance, at700.glyphs[FI].advance]).toEqual([400, 900]);
  });
  it('end the axis at the outermost master left', async () => {
    let p = await withBold();
    p = addMaster(p, { name: 'Black', location: { wght: 900 } }).project;
    p = removeMaster(p, 'Black');
    expect(mastersOf(p).axes[0]).toMatchObject({ min: 400, max: 700 });
    expect(mastersOf(removeMaster(p, 'Bold')).axes).toEqual([]);
  });
});

describe('joined layout tables', () => {
  const sub = (from, to) => ({ type: 1, subtables: [singleSubtable(new Map([[from, to]]))] });
  // GSUB 1.1: 'rvrn' with no lookup, and lookup 0 above half of the first axis
  const varied = () => {
    const g = writeLayout('GSUB', ['latn'], [{ tag: 'rvrn', lookups: [] }], [sub(A, V)]);
    const w = new Writer(g.length + 64); const at = g.length + 4;
    w.u16(1).u16(1); [4, 6, 8].forEach(o => w.u16(((g[o] << 8) | g[o + 1]) + 4)); w.u32(at); w.bytes(g.subarray(10));
    w.u16(1).u16(0).u32(1).u32(16).u32(30).u16(1).u32(6).u16(1).u16(0).f2dot14(0.5).f2dot14(1).u16(1).u16(0).u16(1).u16(0).u32(12).u16(0).u16(1).u16(0);
    return w.toBytes();
  };
  it('keep feature variations', () => {
    const src = varied(); expect(readLayout(src, 'GSUB').variations).toHaveLength(1);
    const out = mergeLayout('GSUB', src, writeLayout('GSUB', ['latn'], [{ tag: 'ss01', lookups: [0] }, { tag: 'aaaa', lookups: [0] }], [sub(B, V)]), { glyphOffset: 0 });
    const L = readLayout(out, 'GSUB');
    expect(L.variations[0].conditions[0]).toEqual(readLayout(src, 'GSUB').variations[0].conditions[0]);
    expect(L.variations[0].subs.map(s => [L.features[s.feature].tag, s.lookups])).toEqual([['rvrn', [0]]]);
  });
  it('split a feature of thousands of ligatures', () => {
    const ligs = Array.from({ length: 9000 }, (_, i) => ({ input: [1 + i, 5], out: 6 }));
    const parts = ligatureSubtable(ligs);
    expect(parts.length).toBeGreaterThan(1);
    parts.forEach(b => expect(b.length).toBeLessThan(0x10000));
    expect(readLayout(writeLayout('GSUB', ['latn'], [{ tag: 'liga', lookups: [0] }], [{ type: 4, subtables: [parts] }]), 'GSUB').lookups[0].subtables).toHaveLength(parts.length);
    expect(ligatureSubtable(ligs.slice(0, 3))).toBeInstanceOf(Uint8Array);
  });
  it('keep ligature carets', () => {
    const make = (g, at) => writeGdef({ glyphClasses: new Map([[g, 2]]), markAttach: new Map(), markSets: [], carets: new Map([[g, [{ at }]]]), attach: new Map([[g, [3]]]) });
    const back = readGdef(mergeGdef(make(4, 100), make(2, 200), 10, 0.5).bytes);
    expect([...back.carets]).toEqual([[4, [{ at: 100 }]], [12, [{ at: 100 }]]]);
    expect([...back.attach]).toEqual([[4, [3]], [12, [3]]]);
  });
});

describe('joining fonts', () => {
  it('keeps kerning in a kern table beside a GPOS, in either font', async () => {
    const f = await kernFont(); const other = compileProject(E.addGlyph(await font(), { name: 'ka', unicodes: [0x995], contours: resolveContours(await font(), B) }));
    const want = width(f, 'AV'); expect(want).toBe(1120);
    const a = await mergeFonts(await open(f), other, { take: [0x995], parseCff, subsetFont });
    expect(width(compileProject(a.project), 'AV')).toBe(want);
    const b = await mergeFonts(E.clearGlyphs(await font(), [A]), f, { take: [65, 86], parseCff, subsetFont });
    expect(width(compileProject(b.project), 'AV')).toBe(want);
    expect(readSfnt(kernAsGposFile(f)).tables.has('kern')).toBe(false);
  });
  it('raises flipped parts with the rest and widens the clipping limits', async () => {
    let b = await font();
    b = E.setGlyphProps(E.setOutline(b, FI, { contours: [], components: [part(B, { d: -1, dy: 700 })] }), FI, { unicodes: [0xE9] });
    const { project, report } = await mergeFonts(await font(), compileProject(b), { take: [0xE9], dy: 400, parseCff, subsetFont });
    const gid = project.glyphs.findIndex(g => g.unicodes.includes(0xE9));
    expect(glyphBounds(project, gid)).toMatchObject({ yMin: 400, yMax: 1100 });
    expect(project.os2.usWinAscent).toBeGreaterThanOrEqual(1100);
    expect(report).toMatchObject({ taller: true, colours: 0 });
  });
  it('knows when a font has no height to match', async () => {
    const p = E.clearGlyphs(E.setOS2(await font(), { sCapHeight: 0, sxHeight: 0 }), []);
    expect([matchHeight(p, 'cap'), matchHeight(p, 'x')]).toEqual([0, 0]);
  });
});

describe('colour', () => {
  const coloured = async (paint) => {
    let p = ensurePalette(await font());
    p = addColorLayer(p, A, { color: 1 }).project; p = addColorLayer(p, A, { color: 2 }).project;
    return paint ? setLayerPaint(p, A, colorLayersOf(p, A)[0].glyph, paint, 0) : p;
  };
  for (const [what, paint] of [['plain', null], ['with a gradient', { type: 'linear', to: 3 }]]) {
    it(`stays in a download after a glyph is deleted: ${what}`, async () => {
      const p = E.clearGlyphs(await coloured(paint), [V]);
      const { tables } = readSfnt(await buildFontFile(p, { compact: true })); const colr = tables.get('COLR');
      const n = (tables.get('maxp')[4] << 8) | tables.get('maxp')[5];
      expect(n).toBe(p.glyphs.length - 1);
      expect([...colorGlyphs(colr)]).toEqual([A]);
      expect([...colorParts(colr, [A])]).toEqual([n - 2, n - 1]);
      expect(tables.has('CPAL')).toBe(true);
      const small = readSfnt(await subsetFont(compileProject(p), { unicodes: [65] })).tables; // the letter brings its layers
      expect([...colorParts(small.get('COLR'), colorGlyphs(small.get('COLR')))]).toEqual([2, 3]);
    });
  }
  it('copies and shades glyphs made of parts, and fits a gradient to them', async () => {
    let p = composed(await font());
    p = addColorLayer(p, FI, { color: 0 }).project;
    expect(p.glyphs[p.glyphs.length - 1].contours).toHaveLength(2);
    const s = addShadowLayer(composed(await font()), FI);
    expect(s.project.glyphs[s.gid].contours).toHaveLength(2);
    p = setColorLayers(p, FI, [{ glyph: 'f_i', color: 0, paint: { type: 'linear', to: 1, angle: 0 } }]);
    expect(colorDrawing(p, FI)[0].paint.line.x1).toBeGreaterThan(400);
  });
  it('moves the ends of gradients when a palette colour goes', async () => {
    const p = await coloured({ type: 'linear', to: 5 });
    expect(colorLayersOf(removePaletteColor(p, 1), A).map(l => [l.color, l.paint?.to])).toEqual([[-1, 4], [1, undefined]]);
    const old = setLayerPaint(await coloured(), A, 'A.layer1', { type: 'linear', to: 5 });
    expect(metaOf(removePaletteColor(old, 5).glyphs[A]).paints['A.layer1'].to).toBe(-1);
    expect(readColrV0(writeColorTables(await coloured()).COLR).size).toBe(1);
  });
});

describe('downloads', () => {
  it('keep glyphs without a character or a rule', async () => {
    const p = E.clearGlyphs(E.addGlyph(await font(), { name: 'logo' }), [B]);
    const names = (await open(await buildFontFile(p, { compact: true }))).glyphs.map(g => g.name);
    expect(names).toEqual(['.notdef', 'space', 'A', 'V', 'f', 'i', 'f_i', 'logo']);
  });
  it('leave a deleted form out though a feature still names it', async () => {
    let p = await font();
    p.raw.GSUB = writeLayout('GSUB', ['latn'], [{ tag: 'ss01', lookups: [0] }], [{ type: 1, subtables: [singleSubtable(new Map([[A, V], [B, F]]))] }]);
    p = E.clearGlyphs(E.setGlyphProps(p, V, { unicodes: [] }), [V]);
    const q = await open(await buildFontFile(p, { compact: true }));
    expect(q.glyphs).toHaveLength(p.glyphs.length - 1);
    expect(readLayout(q.raw.GSUB, 'GSUB').features.map(f => f.tag)).toEqual(['ss01']);
  });
  it('subset keeps old kerning', async () => {
    expect(width(await subsetFont(await kernFont(), { unicodes: [65, 86] }), 'AV')).toBe(1120);
  });
  it('makes a web kit for a variable font with a quote in its name and a font log', async () => {
    const p = await font();
    const { project } = buildVariable([p, p], { ...two, family: 'My "X"' });
    const { blob } = await buildWebKit(setSource(project, { fontlog: 'First.' }), { stem: 'x' });
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const css = await zip.file('x.css').async('string');
    expect(css).toContain('font-family: "My \\"X\\"";');
    expect(css).toContain('font-weight: 400 700;');
    expect(await zip.file('FONTLOG.txt').async('string')).toBe('First.\n');
  });
  it('writes an OTF with a Bangla glyph name and odd line metrics', async () => {
    let p = E.renameGlyph(await font(), A, 'ক'); p = E.renameFamily(p, 'কলমি', 'Regular');
    p = { ...p, hhea: { ...p.hhea, ascender: 0, descender: 20 } };
    const names = (await open(buildOtf(p, opentype))).glyphs.map(g => g.name);
    expect(names[A]).toBe('glyph2');
  });
  it('tells which typed ranges are not ranges', () => {
    expect(badRangeTokens('0980-09FG, 41-5A U+0041 41-5Z')).toEqual(['0980-09FG', '41-5Z']);
  });
});

describe('made styles', () => {
  it('move joining points and carets with the outline', async () => {
    const p = setMeta(await font(), [B], { curs: { entry: [300, 700], exit: [500, 0] }, carets: [300] });
    const { project: q } = await makeStyle(p, { weight: 700, italic: true });
    const m = metaOf(q.glyphs[B]);
    expect(m.curs.entry[0]).toBeGreaterThan(m.carets[0]);
    expect(m.curs.exit[0]).toBeGreaterThan(500);
    expect(q.glyphs[F].meta).toBeUndefined();
  });
});
