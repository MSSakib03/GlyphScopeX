// Fonts the viewer read wrongly or not at all: found in the third round.
import { describe, expect, it } from 'vitest';
import { parseFontBuffer, getVariedGlyph } from '../src/utils/utils.js';
import { extractKerningPairs } from '../src/utils/kerning.js';
import { readSfnt, writeSfnt } from '../src/fontlab/engine/sfnt.js';
import { makeTestFontBuffer } from './fixture.js';

const u16 = (...l) => l.flatMap(v => [(v >> 8) & 255, v & 255]); const u32 = (...l) => l.flatMap(v => u16(v >>> 16, v & 0xFFFF));
const withTable = (buffer, tag, bytes) => { const { tables, flavor } = readSfnt(buffer); tables.set(tag, new Uint8Array(bytes)); tables.delete('GPOS'); return writeSfnt(tables, flavor); };
const cmap = (p, e, sub) => [...u16(0, 1, p, e), ...u32(12), ...sub];

describe('character maps opentype.js does not know (2024)', () => {
  it('opens fonts with only a format 6 or 10 map', () => {
    const plain = makeTestFontBuffer({ kerning: false }); const a = parseFontBuffer(plain).charToGlyphIndex('A');
    [cmap(3, 1, [...u16(6, 12, 0, 65, 1), ...u16(a)]), cmap(1, 0, [...u16(6, 12, 0, 65, 1), ...u16(a)]), cmap(3, 10, [...u16(10, 0), ...u32(22, 0, 65, 1), ...u16(a)])].forEach((table) => {
      const font = parseFontBuffer(withTable(plain, 'cmap', table)); expect(font.charToGlyphIndex('A')).toBe(a); expect(font.charToGlyphIndex('B')).toBe(0);
    });
  });
});

describe('old kern tables (2025)', () => {
  it('lists the pairs of every horizontal subtable, and none of the others', () => {
    const plain = makeTestFontBuffer({ kerning: false }); const base = parseFontBuffer(plain); const [a, b] = ['A', 'B'].map(c => base.charToGlyphIndex(c));
    const sub = (l, r, v, coverage) => u16(0, 20, coverage, 1, 6, 0, 0, l, r, v & 0xFFFF);
    const buffer = withTable(plain, 'kern', [...u16(0, 3), ...sub(b, b, -7, 0), ...sub(a, b, -150, 1), ...sub(b, a, -99, 1)]);
    const { pairs, source } = extractKerningPairs(parseFontBuffer(buffer), buffer);
    expect(pairs).toEqual([{ left: a, right: b, value: -150 }, { left: b, right: a, value: -99 }]); expect(source).toContain('kern');
  });
});

describe('variable CFF2 fonts (2002)', () => {
  it('reads the default outline before it asks for another one', () => {
    let read = false; const varied = { path: {} };
    const glyph = { index: 1, advanceWidth: 500, leftSideBearing: 0, get path() { read = true; return {}; } };
    const font = { unitsPerEm: 1000, outlinesFormat: 'cff', tables: { fvar: { axes: [{ tag: 'wght' }] }, cff2: {} }, variation: { getTransform: (g) => (read ? varied : g) } };
    expect(getVariedGlyph(font, glyph, { wght: 900 })).toBe(varied);
  });
});
