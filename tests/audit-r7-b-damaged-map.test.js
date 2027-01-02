// A character map that was damaged: the font opens with what can be read of it, and the page never stands still over it.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { parseFontBuffer } from '../src/utils/utils.js';
import { readSfnt, writeSfnt } from '../src/fontlab/engine/sfnt.js';
import { Writer } from '../src/fontlab/engine/binary.js';
import { readCmap } from '../src/fontlab/engine/tables/cmap.js';

/** Kolmi with a map of format 12 that says this: [first character, last, its glyph]. */
const font = (groups) => {
  const k = fs.readFileSync('fonts/kolmi/dist/Kolmi-Regular.ttf'); const { tables, flavor } = readSfnt(k.buffer.slice(k.byteOffset, k.byteOffset + k.length));
  const w = new Writer(64); w.u16(0).u16(1).u16(3).u16(10).u32(12).u16(12).u16(0).u32(16 + groups.length * 12).u32(0).u32(groups.length); groups.forEach(g => g.forEach(x => w.u32(x)));
  const cmap = w.toBytes(); tables.set('cmap', cmap); const out = writeSfnt(tables, flavor); return { cmap, buffer: out.buffer || out };
};
const ids = (f, text) => [...text].map(c => f.charToGlyphIndex(c));

describe('A damaged character map', () => {
  it('that runs to the end of all numbers is read as far as there are characters', () => {
    const { buffer, cmap } = font([[0x41, 0x43, 3], [0x61, 0xFFFFFFFF, 6]]); const from = Date.now(); const f = parseFontBuffer(buffer);
    expect(ids(f, 'ABCab')).toEqual([3, 4, 5, 6, 7]); expect(Date.now() - from).toBeLessThan(5000); expect(readCmap(cmap).map.size).toBeLessThan(0x10000);
  });
  it('that names glyphs the font does not have leaves only those out', () => {
    const f = parseFontBuffer(font([[0x41, 0x43, 3], [0x61, 0x62, 60000]]).buffer); expect(ids(f, 'ABCab')).toEqual([3, 4, 5, 0, 0]);
  });
  it('a sound one is read as it is', () => { expect(ids(parseFontBuffer(font([[0x41, 0x43, 3], [0x1F600, 0x1F601, 6]]).buffer), 'ABC\u{1F601}')).toEqual([3, 4, 5, 7]); });
});
