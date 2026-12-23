// Font files and saved projects: what is kept, and whether the written tables are right.
import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject, compileProject, resolveContours, glyphBounds } from '../src/fontlab/engine/project.js';
import * as E from '../src/fontlab/engine/edits.js';
import { readSfnt, writeSfnt } from '../src/fontlab/engine/sfnt.js';
import { Writer } from '../src/fontlab/engine/binary.js';
import { setMeta, setSource } from '../src/fontlab/engine/source.js';
import { addMaster, glyphMasterStatus } from '../src/fontlab/engine/masters.js';
import { getName, setName, readName, writeName, psName, familyNames, MAX_NAME } from '../src/fontlab/engine/tables/name.js';
import { readCmap, writeCmap } from '../src/fontlab/engine/tables/cmap.js';
import { applyBatch } from '../src/fontlab/engine/batch.js';
import { unicodeRangeWords, codePageWords } from '../src/fontlab/engine/unicodeRanges.js';

const parseCff = (b) => opentype.parse(b);
const open = (b) => openProject(b, { parseCff });
const font = () => open(makeTestFontBuffer());
const saved = (p) => open(compileProject(p, { forStorage: true }));
const sq = (x, y, w, h) => [{ x, y, on: true }, { x, y: y + h, on: true }, { x: x + w, y: y + h, on: true }, { x: x + w, y, on: true }];
const cubic = [[{ x: 0, y: 0, on: true, smooth: true }, { x: 0, y: 301, on: false, cubic: true }, { x: 200, y: 503, on: false, cubic: true }, { x: 400, y: 500, on: true }, { x: 400, y: 0, on: true }]];
const part = (glyph, o = {}) => ({ glyph, dx: 0, dy: 0, a: 1, b: 0, c: 0, d: 1, flags: 0, match: null, ...o });
const u16 = (b, at) => (b[at] << 8) | b[at + 1];
const view = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const [A, V, B, FI] = [2, 3, 4, 7];

describe('a saved project opens as it was', () => {
  it('keeps deleted and changed glyphs, cubic curves, smooth points and any glyph name', async () => {
    let p = await font();
    p = E.setOutline(p, A, { contours: cubic });
    p = E.renameGlyph(E.clearGlyphs(p, [B]), V, 'ক form');
    p = setMeta(p, [V], { note: 'mine' });
    let q = await saved(p);
    for (let i = 0; i < 2; i++) {
      expect(q.glyphs[A].contours).toEqual(p.glyphs[A].contours);
      expect(q.glyphs.map(g => !!g.removed)).toEqual(p.glyphs.map(g => !!g.removed));
      expect(q.glyphs[V].name).toBe('ক form');
      expect(q.glyphs[V].meta.note).toBe('mine');
      expect(q.glyphs[A].edited).toBe(true);
      expect(!!q.glyphs[FI].edited).toBe(false);
      q = await saved(q);
    }
  });
  it('keeps masters matching a cubic outline', async () => {
    let p = E.setOutline(await font(), A, { contours: cubic });
    p = addMaster(p, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', default: 400 } }).project;
    expect(glyphMasterStatus(await saved(p), A).Bold).toBe('same');
  });
  it('saves targets on their own, and a part of a letter not drawn yet', async () => {
    let p = setSource(await font(), { targets: ['bangla'] });
    p = E.addGlyph(p, { name: 'empty' });
    p = E.setOutline(p, FI, { contours: [], components: [part(p.glyphs.length - 1)] });
    const q = await saved(p);
    expect(q.design.targets).toEqual(['bangla']);
    expect(q.glyphs[FI].components).toHaveLength(1);
  });
  it('puts nothing private into a download', async () => {
    const p = setMeta(E.setOutline(await font(), A, { contours: cubic }), [A], { note: 'x' });
    expect(readSfnt(compileProject(p)).tables.has('GSXr')).toBe(false);
  });
});

describe('written tables', () => {
  it('draws a part out when its scale does not fit the file', async () => {
    let p = E.setOutline(await font(), FI, { contours: [], components: [part(B, { a: 3, d: 3 })] });
    p = await open(compileProject(p));
    expect(glyphBounds(p, FI)).toMatchObject({ xMin: 300, xMax: 1500, yMax: 2100 });
  });
  it('places a part by matching points', async () => {
    const p = E.setOutline(await font(), FI, { contours: [], components: [part(B), part(B, { match: [2, 0] })] });
    const [one, two] = resolveContours(p, FI);
    expect([two[0].x, two[0].y]).toEqual([one[2].x, one[2].y]);
  });
  it('opens a font with one damaged glyph', async () => {
    const { tables, flavor } = readSfnt(compileProject(await font()));
    const glyf = tables.get('glyf').slice(); const loca = tables.get('loca');
    const long = u16(tables.get('head'), 50); const at = long ? view(loca).getUint32(A * 4) : u16(loca, A * 2) * 2;
    view(glyf).setInt16(at, 3000); tables.set('glyf', glyf);
    const p = await open(writeSfnt(tables, flavor));
    expect(p.unreadable).toEqual(['A']);
    expect(p.glyphs[B].contours).toHaveLength(1);
  });
  it('works out the average width, and never writes an empty glyf table', async () => {
    let p = E.setSpacing(await font(), A, { advance: 5000 });
    expect((await open(compileProject(p))).os2.xAvgCharWidth).toBeGreaterThan(900);
    p = { ...p, glyphs: p.glyphs.map(g => ({ ...g, contours: [], components: [], edited: true })) };
    expect(readSfnt(compileProject(p)).tables.get('glyf').length).toBe(1);
  });
  it('keeps a font\'s own vertical metrics when one glyph changes', async () => {
    let p = await font(); const n = p.glyphs.length;
    const vhea = new Writer(36); vhea.u32(0x00011000).i16(500).i16(-500).i16(0).u16(1000); while (vhea.pos < 34) vhea.u16(0); vhea.u16(n);
    const vmtx = new Writer(n * 4); for (let i = 0; i < n; i++) vmtx.u16(900 + i).i16(100 + i);
    const { tables, flavor } = readSfnt(compileProject(p));
    tables.set('vhea', vhea.toBytes()); tables.set('vmtx', vmtx.toBytes());
    p = await open(writeSfnt(tables, flavor));
    p = E.setOutline(p, B, { contours: [sq(100, 0, 400, 800)] }); // 100 taller
    const out = readSfnt(compileProject(p)).tables; const v = view(out.get('vmtx')); const long = u16(out.get('vhea'), 34);
    expect(long).toBe(n);
    const got = Array.from({ length: n }, (_, i) => [v.getUint16(i * 4), v.getInt16(i * 4 + 2)]);
    expect(got).toEqual(Array.from({ length: n }, (_, i) => [900 + i, i === B ? 100 + i - 100 : 100 + i]));
  });
  it('stops using a part\'s width once the glyph has its own', async () => {
    let p = E.setOutline(await font(), FI, { contours: [], components: [part(B, { flags: 0x0200 })] });
    p = E.setGlyphProps(p, FI, { advance: 777 });
    const q = await open(compileProject(p));
    expect(q.glyphs[FI].advance).toBe(777);
    expect(q.glyphs[FI].components[0].flags & 0x0200).toBe(0);
  });
  it('gives sbix room for new glyphs and drops old bitmaps', async () => {
    let p = await font(); const n = p.glyphs.length;
    const w = new Writer(64); w.u16(1).u16(1).u32(1).u32(12).u16(20).u16(72); for (let i = 0; i <= n; i++) w.u32(4 + (n + 1) * 4);
    p.raw.sbix = w.toBytes(); p.raw.EBDT = new Uint8Array(8); p.raw.EBLC = new Uint8Array(8);
    p = E.addGlyph(p, { name: 'new' });
    const { tables } = readSfnt(compileProject(p)); const s = tables.get('sbix');
    expect(view(s).getUint32(view(s).getUint32(8) + 4)).toBe(4 + (n + 2) * 4);
    expect(tables.has('EBDT')).toBe(false);
  });
});

describe('names', () => {
  it('gives every family a PostScript name of its own', () => {
    expect(psName('Test Sans', 'Bold Italic')).toBe('TestSans-BoldItalic');
    expect(psName('কলমি', 'Bold')).toMatch(/^Font[0-9A-Z]+-Bold$/);
    expect(psName('কলমি')).not.toBe(psName('নকশা'));
    expect(psName('X'.repeat(90), 'Bold')).toHaveLength(63);
  });
  it('links styles as they are named', () => {
    expect(familyNames('Fam', 'Oblique').names[1]).toBe('Fam');
    const c = familyNames('Fam', 'Condensed Bold');
    expect([c.names[1], c.names[2], c.bold]).toEqual(['Fam Condensed', 'Bold', true]);
    expect(familyNames('Fam', 'SemiBold')).toMatchObject({ bold: false, names: { 1: 'Fam SemiBold', 2: 'Regular' } });
  });
  it('clears a name in every language', () => {
    const recs = [0x409, 0x407].map(languageID => ({ platformID: 3, encodingID: 1, languageID, nameID: 16, value: 'Old' }));
    expect(getName(setName(recs, 16, ''), 16)).toBeFalsy();
  });
  it('keeps long texts within what the table can hold, and reads Mac Roman', () => {
    const win = (nameID, value) => ({ platformID: 3, encodingID: 1, languageID: 0x409, nameID, value });
    const back = readName(writeName([win(13, 'a'.repeat(40000)), win(1, 'Fam'), win(10, 'b'.repeat(30000))]));
    expect(getName(back, 1)).toBe('Fam');
    expect(getName(back, 13)).toHaveLength(MAX_NAME);
    const mac = readName(writeName([{ platformID: 1, encodingID: 0, languageID: 0, nameID: 1, value: 'Café™' }]));
    expect(mac[0].value).toBe('Café™');
  });
  it('writes version and vendor into the unique name, and keeps the other embedding bits', async () => {
    const p = E.setOS2(await font(), { fsType: 0x108 });
    const { project: q } = applyBatch(p, { family: 'New', version: '2.5', vendor: 'ABCD', fsType: 4 });
    expect(getName(q.names, 3)).toMatch(/^2\.500;ABCD;/);
    expect(q.os2.fsType).toBe(0x104);
  });
});

describe('character map', () => {
  it('holds thousands of characters in mixed order in the plain Unicode table', () => {
    const map = new Map(); for (let i = 0; i < 9000; i++) map.set(0x4E00 + i, 1 + ((i * 7919) % 9001));
    const bytes = writeCmap(map);
    const at = view(bytes).getUint32(8); // the first subtable
    expect(u16(bytes, at)).toBe(4);
    expect(u16(bytes, at + 2)).toBeGreaterThan(18000);
    // read format 4 by itself: drop every other record
    const only = bytes.slice(); view(only).setUint16(2, 1);
    expect(readCmap(only).map ?? readCmap(only)).toEqual(map);
  });
});

describe('OS/2 bits', () => {
  it('knows every range and typical code pages', () => {
    const has = (cp, bit) => !!((unicodeRangeWords([cp])[bit >> 5] >>> (bit & 31)) & 1);
    [[0x2D30, 98], [0x3400, 59], [0x2B00, 37], [0xAA00, 118], [0x1F000, 122], [0x1F000, 57], [0xFE00, 91]].forEach(([cp, bit]) => expect(has(cp, bit)).toBe(true));
    expect(has(0x0E81, 91)).toBe(false);
    expect(codePageWords(new Set([0x0411, 0x0E05]))[0]).toBe((1 << 2) | (1 << 16));
  });
});

describe('edits', () => {
  const composed = async () => E.setOutline(await font(), FI, { contours: [], components: [part(B), part(A, { dy: 100 })] });
  it('changes a letter and what is built from it once', async () => {
    let p = E.transformGlyphs(await composed(), [B, FI], { dy: 100 });
    expect(glyphBounds(p, B).yMin).toBe(100);
    expect(resolveContours(p, FI)[0].map(pt => pt.y).sort()[0]).toBe(100);
    p = E.transformGlyphs(await composed(), [B, A, FI], { sx: 1.5, sy: 1.5 });
    expect(p.glyphs[FI].components.map(c => [c.a, c.dy])).toEqual([[1, 0], [1, 150]]);
  });
  it('takes the accents along when a left side changes', async () => {
    let p = await composed(); p = E.setGlyphProps(p, FI, { advance: p.glyphs[B].advance });
    p = E.setSpacing(p, B, { lsb: 200 });
    expect(p.glyphs[FI].components.map(c => c.dx)).toEqual([0, 100]);
    expect(p.glyphs[FI].advance).toBe(p.glyphs[B].advance);
  });
  it('keeps the look of glyphs built from a deleted one, and gives its name back', async () => {
    const p = await composed(); const was = resolveContours(p, FI).length;
    let q = E.clearGlyphs(p, [A]);
    expect(resolveContours(q, FI)).toHaveLength(was);
    q = E.addGlyph(q, { name: 'A', unicodes: [65] });
    expect(q.glyphs[q.glyphs.length - 1].name).toBe('A');
    expect(q.glyphs[A].name).not.toBe('A');
  });
  it('does not give two glyphs one name', async () => {
    const p = await font();
    expect(E.renameGlyph(p, A, 'B')).toBe(p);
  });
});
