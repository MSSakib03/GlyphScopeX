import { describe, expect, it } from 'vitest';
import { makeTestFontBuffer } from './fixture.js';
import { readSfnt, writeSfnt } from '../src/fontlab/engine/sfnt';
import { readCmap, writeCmap } from '../src/fontlab/engine/tables/cmap';
import { charactersSet, wrapLines } from '../src/utils/typeTester';
import { getHarfBuzz, layoutLine, subsetFont } from '../src/utils/hb';
import * as compare from '../src/utils/compare';

describe('wrapping in the Type Tester', () => {
  it('makes no empty lines of the spaces where one character is wider than the line', () => {
    const measure = (t) => t.length * 100;
    expect(wrapLines('To be', 60, measure)).toEqual(['T', 'o', 'b', 'e']);
    expect(wrapLines('  To  be', 60, measure)).toEqual(['T', 'o', 'b', 'e']);
    expect(wrapLines('To be', 200, measure)).toEqual(['To', 'be']);
  });
});

describe('Type Tester files', () => {
  it('an SVG with live text carries the letters of a symbol font (old Bijoy fonts), whose codes begin at U+F020', async () => {
    const { tables, flavor } = readSfnt(makeTestFontBuffer());
    tables.set('cmap', writeCmap(new Map([[0xF041, 2], [0xF056, 3]]), { symbol: true }));
    const buffer = writeSfnt(tables, flavor); const hb = await getHarfBuzz(); const at = { fontSize: 1000 };
    const shown = layoutLine(hb, buffer, 'AV', at); expect(shown.glyphs.map(g => g.id)).toEqual([2, 3]);
    const cut = await subsetFont(buffer, { unicodes: charactersSet(['AV']) });
    const set = layoutLine(hb, cut, 'AV', at);
    expect(set.glyphs.every(g => g.id > 0)).toBe(true); expect(set.width).toBe(shown.width);
    expect([...readCmap(readSfnt(cut).tables.get('cmap')).map.keys()]).toEqual([0xF041, 0xF056]);
  });
});

describe('Compare, Text', () => {
  it('has the baseline among its guide lines, as the downloads do', () => {
    expect(compare.guideLines({ xHeight: 20, capHeight: 0, ascender: 40, descender: -10 })).toEqual([['baseline', 0], ['x-height', 20], ['ascender', 40], ['descender', -10]]);
  });
  it('gives letters that reach out of their line the room they need', () => {
    expect(compare.roomFor([{ d: 'M0 -5L100 60Z', width: 100 }], 60)).toEqual({ left: 12, right: 12, top: 12, bottom: 12 });
    expect(compare.roomFor([{ d: 'M-15.5 -27.84Q10 20 130 95Z', width: 100 }, { d: '', width: 0 }], 60)).toEqual({ left: 18, right: 32, top: 30, bottom: 37 });
  });
});
