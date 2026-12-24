// Files, exports and imports: faults of the third hunt.
import { describe, it, expect, beforeAll } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject, compileProject } from '../src/fontlab/engine/project.js';
import * as E from '../src/fontlab/engine/edits.js';
import { readSfnt, writeSfnt } from '../src/fontlab/engine/sfnt.js';
import { addMaster, buildFromMasters, glyphMasterStatus, mastersOf, setMasterGlyph } from '../src/fontlab/engine/masters.js';
import { makeForms, makeWordForms } from '../src/fontlab/engine/variants.js';
import { addShadowLayer, colorMany, followColours, palettesOf, readPaletteInfo, setPalettes, splitIntoColorLayers } from '../src/fontlab/engine/color.js';
import { writeFvar } from '../src/fontlab/engine/variable.js';
import { StoreBuilder, readStore, readIndexMap } from '../src/fontlab/engine/varStore.js';
import { readKernPairs } from '../src/fontlab/engine/layoutMerge.js';
import { subsetFont, getHarfBuzz, layoutLine } from '../src/utils/hb.js';
import { buildFontFile, buildWebKit } from '../src/fontlab/labExport.js';
import { mergeFonts } from '../src/fontlab/engine/merge.js';
import { getName } from '../src/fontlab/engine/tables/name.js';
import { loadFontEdits, saveFontEdits, clearFontEdits } from '../src/utils/fontEdits.js';

const parseCff = (b) => opentype.parse(b);
const open = (b) => openProject(b, { parseCff });
const font = () => open(makeTestFontBuffer());
const [A, V, B] = [2, 3, 4];
const u16 = (...v) => v.flatMap(x => [(x >> 8) & 255, x & 255]);
const u32 = (...v) => v.flatMap(x => [(x >>> 24) & 255, (x >>> 16) & 255, (x >>> 8) & 255, x & 255]);
const withTables = (buffer, more) => { const { tables, flavor } = readSfnt(buffer); Object.entries(more).forEach(([t, b]) => (b ? tables.set(t, new Uint8Array(b)) : tables.delete(t))); return writeSfnt(tables, flavor); };
const plain = async () => withTables(compileProject(await font()), { GSUB: null, GPOS: null, GDEF: null, kern: null });
let hb;
beforeAll(async () => { hb = await getHarfBuzz(); });
const line = (buffer, text) => layoutLine(hb, buffer, text, { fontSize: 1000 });

describe('fonts that open', () => {
  it('gives glyphs named by a number the name of a CID', async () => {
    const buffer = withTables(await plain(), { glyf: null, loca: null, 'CFF ': [1, 0, 4, 1] });
    const p = await openProject(buffer, { parseCff: () => ({ glyphs: { get: (i) => ({ name: i ? 33 + i : '.notdef', path: { commands: [] } }) } }) });
    expect(p.glyphs.slice(0, 3).map(g => g.name)).toEqual(['.notdef', 'cid00034', 'cid00035']);
    expect(compileProject(p).byteLength).toBeGreaterThan(0);
  });
  it('reads class kerning of an old kern table', () => {
    // left: glyph 2 is class 1, 3 class 2; right: glyph 4 class 1
    const body = [...u16(4, 14, 22, 28), ...u16(2, 2, 32, 36), ...u16(4, 1, 2), ...u16(0, 0, 0, -150, 0, 70)];
    const pairs = readKernPairs(new Uint8Array([...u16(0, 1), ...u16(0, 6 + body.length, 0x0201), ...body]));
    expect([...pairs]).toEqual([[(2 << 16) | 4, -150], [(3 << 16) | 4, 70]]);
  });
});

describe('kerning in right-to-left text', () => {
  it('moves the two letters of the pair together', async () => {
    let p = await font(); p = E.setUnicodes(p, A, [0x05DC]); p = E.setUnicodes(p, V, [0x05D5]); p = E.setUnicodes(p, B, [0x05E9]); p = E.setUnicodes(p, 5, [0x05D0]);
    const bare = withTables(compileProject(p), { GSUB: null, GPOS: null, GDEF: null });
    const kern = [...u16(0, 1), ...u16(0, 20, 1), ...u16(1, 6, 0, 0), ...u16(A, V, -100)];
    const places = (b) => Object.fromEntries(line(b, 'שלו').glyphs.map(g => [g.id, Math.round(g.x)]));
    const a = places(withTables(bare, { kern: null })); const k = places(withTables(bare, { kern }));
    expect((k[A] - k[V]) - (a[A] - a[V])).toBe(-100);
    expect((k[B] - k[A]) - (a[B] - a[A])).toBe(0);
  });
});

describe('subsets keep the pictures', () => {
  const N = 8;
  const cut = async (more) => { const buffer = withTables(await plain(), more); return [readSfnt(await subsetFont(buffer, { unicodes: [66] })).tables, buffer]; };
  it('of sbix', async () => {
    const offs = []; let at = 4 + 4 * (N + 1); const data = [];
    for (let i = 0; i < N; i++) { offs.push(at); if (i === A || i === B) { const d = [...u16(0, 0), 0x70, 0x6E, 0x67, 0x20, i, 9]; data.push(...d); at += d.length; } }
    const [out] = await cut({ sbix: [...u16(1, 1), ...u32(1, 12), ...u16(100, 72), ...u32(...offs, at), ...data] });
    const t = out.get('sbix'); const v = new DataView(t.buffer, t.byteOffset); const n = out.get('maxp')[5];
    expect(v.getUint32(12 + 4)).toBe((n + 2) * 4);
    expect(t[12 + v.getUint32(12 + 4 + 4) + 8]).toBe(B);
  });
  it('of CBDT and SVG, also after a glyph is deleted in the Studio', async () => {
    const g17 = (k) => [10, 10, 0, 10, 12, ...u32(1), k];
    const CBDT = [...u16(3, 0), ...g17(A), ...g17(V), ...g17(B)]; const L = 10;
    const ist = [...u16(A, B), ...u32(8), ...u16(1, 17), ...u32(4), ...u32(0, L, 2 * L, 3 * L)]; const m = [10, 0xF6, 10, 0, 0, 0, 0, 10, 0, 0, 0, 0];
    const CBLC = [...u16(3, 0), ...u32(1), ...u32(56, ist.length, 1, 0), ...m, ...m, ...u16(A, B), 100, 100, 32, 1, ...ist];
    const doc = [...new TextEncoder().encode(`<svg><g id="glyph${A}"/><g id="glyph${B}"/></svg>`)];
    const svg = [...u16(0), ...u32(10, 0), ...u16(1), ...u16(A, B), ...u32(14, doc.length), ...doc];
    const [out, buffer] = await cut({ CBDT, CBLC, 'SVG ': svg });
    expect(out.get('CBDT').at(-1)).toBe(B); expect(out.get('CBDT').length).toBe(4 + L);
    expect(new TextDecoder().decode(out.get('SVG ')).slice(-doc.length - 1)).toMatch(/id="gone2".*id="glyph1"/);
    const p = await open(buffer); const made = readSfnt(await buildFontFile(E.clearGlyphs(p, [5]), { compact: true })).tables;
    expect(['CBDT', 'CBLC', 'SVG '].every(t => made.has(t))).toBe(true);
  });
});

describe('colours that vary', () => {
  const store = (() => { const s = new StoreBuilder(1); s.add(new Map([[s.region([[0, 1, 1]]), 1000]])); return [...s.write()]; })();
  const solid = [2, ...u16(0), ...u16(16384)]; const paint = [15, 0, 0, 12, ...u16(0, 0), ...u32(0), 10, 0, 0, 6, ...u16(B), ...solid];
  const base = [...u32(1), ...u16(A), ...u32(10), ...paint];
  const COLR = [...u16(1, 0), ...u32(0, 0), ...u16(0), ...u32(34, 0, 0, 0, 34 + base.length), ...base, ...store];
  const CPAL = [...u16(0, 1, 1, 1), ...u32(14), ...u16(0), 0, 0, 255, 255];
  const buffer = async () => withTables(await plain(), { COLR, CPAL, fvar: writeFvar([{ tag: 'wght', min: 100, default: 400, max: 900, nameID: 2 }], []) });
  const read = (b) => { const t = readSfnt(b).tables.get('COLR'); const v = new DataView(t.buffer, t.byteOffset); const p = v.getUint32(14) + v.getUint32(v.getUint32(14) + 6); return { t, v, p, format: v.getUint8(p), dx: v.getInt16(p + 4), store: v.getUint32(30), map: v.getUint32(26) }; };
  it('are those of a style made static', async () => {
    const r = read(await subsetFont(await buffer(), { all: true, pin: { wght: 900 } }));
    expect([r.format, r.dx, r.store]).toEqual([14, 1000, 0]);
  });
  it.each([[[400, 650, 400], 0, 500], [[500, 900, 650], 500, 1000]])('go on over a narrower axis %j', async (wght, dx, end) => {
    const r = read(await subsetFont(await buffer(), { all: true, ranges: { wght } }));
    expect([r.format, r.dx]).toEqual([15, dx]);
    const [o, i] = readIndexMap(r.t, r.map)(r.v.getUint32(r.p + 8));
    expect(Math.round(r.dx + readStore(r.t, r.store)(o, i, [1]))).toBe(end);
  });
});

describe('a letter moved in the main master', () => {
  const part = (glyph, dx = 0) => ({ glyph, dx, dy: 0, a: 1, b: 0, c: 0, d: 1, flags: 0, match: null });
  const setup = async (own) => {
    let p = await font(); p = E.setOutline(p, B, { contours: [], components: [part(A), part(V, 300)] });
    p = addMaster(p, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }).project;
    if (own) p = setMasterGlyph(p, A, 'Bold', { contours: p.glyphs[A].contours, advance: 700 }); else p = { ...p, glyphs: p.glyphs.map(g => ({ ...g, meta: undefined })) };
    return p;
  };
  it('leaves the accents where they are in a master with its own drawing of it', async () => {
    const q = E.setSpacing(await setup(true), A, { lsb: 80 });
    expect(q.glyphs[B].components[1].dx).toBe(330);
    expect(q.glyphs[B].meta.masters.Bold.parts[1].dx).toBe(300);
  });
  it('takes them along in a master that uses the main drawing', async () => {
    const p = setMasterGlyph(await setup(false), B, 'Bold', { contours: [], advance: 650, parts: [{ dx: 0, dy: 0 }, { dx: 310, dy: 0 }] });
    expect(E.setSpacing(p, A, { lsb: 80 }).glyphs[B].meta.masters.Bold.parts[1].dx).toBe(340);
  });
});

describe('what must not stop the work', () => {
  it('opens fonts where the browser blocks site data', () => {
    const had = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('SecurityError'); } });
    try { expect(loadFontEdits().size).toBe(0); expect(saveFontEdits([])).toBe(false); expect(() => clearFontEdits()).not.toThrow(); }
    finally { if (had) Object.defineProperty(globalThis, 'localStorage', had); else delete globalThis.localStorage; }
  });
  it('writes a font whose rule tables are damaged, and names them', async () => {
    const GPOS = [0, 1, 0, 0, 0, 10, 0, 12, 0xFF, 0xF0, 0, 0, 0, 0];
    const p = await open(withTables(compileProject(await font()), { GPOS }));
    expect(p.damagedTables).toEqual(['GPOS']);
    expect(readSfnt(compileProject(p)).tables.get('GPOS').length).toBe(GPOS.length);
    const kerned = { ...p, rules: [{ kind: 'kern', feature: 'kern', input: ['A', 'V'], value: -50 }] };
    expect(line(compileProject(kerned), 'AV').glyphs[1].x).toBe(550);
  });
});

describe('joined fonts', () => {
  it('keep both notices and the stricter embedding rights', async () => {
    const a = E.setNames(E.setOS2(await font(), { fsType: 0 }), { 0: 'A 2020', 13: 'OFL' });
    const b = E.setNames(E.setOS2(await font(), { fsType: 4 }), { 0: 'B 2021', 13: 'OFL', 14: 'https://b.example' });
    const { project, report } = await mergeFonts(a, compileProject(b), { take: [66], parseCff, subsetFont });
    expect([0, 13, 14].map(id => getName(project.names, id))).toEqual(['A 2020; B 2021', 'OFL', 'https://b.example']);
    expect([project.os2.fsType, report.stricter]).toEqual([4, true]);
  });
});

describe('the web kit', () => {
  it('explains itself in a plain font and shows what the font writes', async () => {
    const { default: JSZip } = await import('jszip');
    let p = await font(); p = E.setUnicodes(p, A, [0x05D0]);
    const { blob } = await buildWebKit(p); const html = await (await JSZip.loadAsync(await blob.arrayBuffer())).file('index.html').async('string');
    expect(html).toMatch(/body\{font-family:system-ui/);
    expect(html).not.toMatch(/quick brown fox|ABCDEF/);
    expect(html).toContain('<p class="f">B V f i א</p>');
  });
});

const part = (glyph, dx = 0) => ({ glyph, dx, dy: 0, a: 1, b: 0, c: 0, d: 1, flags: 0, match: null });
const WGHT = { tag: 'wght', name: 'Weight', default: 400 };
const kernedFont = async (v) => open(compileProject({ ...await font(), rules: [{ kind: 'kern', feature: 'kern', input: ['A', 'V'], value: v }] }));

describe('forms of letters', () => {
  it('kern and carry marks as their letter does', async () => {
    const own = { id: 'a', name: 'top', kind: 'base', marks: { i: [150, 0] }, bases: { A: [300, 700] } };
    // once as the font's own, once as the project's
    const made = async (inFont) => {
      let p = await kernedFont(-90); p = E.setUnicodes(p, 6, [0x0301]); p = E.setGlyphProps(p, 6, { advance: 0 });
      const q = { ...p, anchors: [own] };
      return inFont ? open(compileProject(q)) : q;
    };
    for (const inFont of [true, false]) {
      const p = await made(inFont); const plain0 = line(compileProject(p), 'AVA\u0301VA');
      const forms = line(compileProject(makeForms(p, [A, V], { count: 2, amount: 5 }).project), 'AVA\u0301VA');
      expect(forms.glyphs.map(g => g.id)).not.toEqual(plain0.glyphs.map(g => g.id));
      expect(forms.glyphs.map(g => [Math.round(g.x), Math.round(g.y)])).toEqual(plain0.glyphs.map(g => [Math.round(g.x), Math.round(g.y)]));
      const start = line(compileProject(makeWordForms(p, [A, V], 'start').project), 'A\u0301V');
      expect(start.glyphs.map(g => Math.round(g.x))).toEqual(line(compileProject(p), 'A\u0301V').glyphs.map(g => Math.round(g.x)));
    }
  });
});

describe('masters', () => {
  it('bring the kerning of their font, which then varies', async () => {
    const p = addMaster(await kernedFont(-40), { name: 'Bold', location: { wght: 700 }, axis: WGHT, source: await kernedFont(-120) }).project;
    const saved = await open(compileProject(p, { forStorage: true }));
    const vf = compileProject(buildFromMasters(saved).project);
    const gap = (wght) => { const [a, v] = layoutLine(hb, vf, 'AV', { fontSize: 1000, coords: { wght } }).glyphs; return Math.round(v.x - a.x); };
    expect([gap(400), gap(700), gap(550)]).toEqual([560, 480, 520]);
  });
  it('call the main one as its font is, and count letters of other parts as different', async () => {
    let p = await font(); p = E.renameFamily(p, 'Test', 'Black'); p = E.setOutline(p, B, { contours: [], components: [part(A), part(V, 300)] });
    const other = E.setOutline(p, B, { contours: [], components: [part(A)] });
    const r = addMaster(p, { name: 'Light', location: { wght: 300 }, axis: { ...WGHT, default: 900 }, source: other });
    expect(mastersOf(r.project).mainName).toBe('Black');
    expect([r.differs, glyphMasterStatus(r.project, B).Light, glyphMasterStatus(r.project, A).Light]).toEqual([['B'], 'differs', 'same']);
  });
});

describe('colour layers', () => {
  it('are made for letters built from parts', async () => {
    const p = E.setOutline(await font(), B, { contours: [], components: [part(A), part(V, 700)] });
    const { project, count, left } = colorMany(p, [A, B], splitIntoColorLayers);
    expect([count, left, project.glyphs[B].meta.colorLayers.length]).toEqual([2, 0, 2]);
    expect(colorMany(project, [A, B], splitIntoColorLayers).left).toBe(2);
  });
  it('follow their letter until they are drawn on', async () => {
    const shift = (p, i, dx) => E.setOutline(p, i, { contours: p.glyphs[i].contours.map(c => c.map(q => ({ ...q, x: q.x + dx }))) });
    const p = addShadowLayer(await font(), A, { dx: 40, dy: -40 }).project; const at = (q, k) => q.glyphs.findIndex(g => g.name === q.glyphs[A].meta.colorLayers[k].glyph);
    const x = (q, i) => Math.min(...q.glyphs[i].contours.flat().map(o => o.x));
    const q = followColours(p, shift(p, A, 80));
    expect([x(q, at(q, 0)), x(q, at(q, 1))]).toEqual([170, 130]);
    const drawn = shift(q, at(q, 0), 5); const again = followColours(drawn, shift(drawn, A, 10));
    expect([x(again, at(again, 0)), x(again, at(again, 1))]).toEqual([175, 140]);
  });
  it('keep what each palette is for', async () => {
    const COLR = [...u16(0, 1), ...u32(14, 20), ...u16(1), ...u16(A, 0, 1), ...u16(B, 0)];
    const CPAL = [...u16(1, 1, 2, 2), ...u32(28), ...u16(0, 1), ...u32(36, 0, 0), 0, 0, 255, 255, 255, 255, 255, 255, ...u32(1, 2)];
    const p = await open(withTables(await plain(), { COLR, CPAL }));
    const types = (q) => readPaletteInfo(readSfnt(compileProject(q)).tables.get('CPAL'))?.types;
    expect(types(p)).toEqual([1, 2]); expect(types(setPalettes(p, palettesOf(p).slice(1)))).toEqual([2]);
    expect(types(await open(compileProject(p, { forStorage: true })))).toEqual([1, 2]);
  });
});
