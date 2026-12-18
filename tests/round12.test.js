import { describe, it, expect } from 'vitest';
import { missingChars } from '../src/utils/typeTester';
import { mainCode } from '../src/utils/codepoints';
import { buildSpecimenHtml } from '../src/utils/specimen';
import { makeTestFontBuffer } from './fixture';

describe('round 12', () => {
  it('does not list invisible characters as missing', () => {
    expect(missingChars('A\uFE0F B\u034F', ch => ch === 'A' || ch === 'B')).toEqual([]);
  });
  it('shows a glyph under a code point outside the Private Use Area', () => {
    expect(mainCode({ unicode: 0xF001, unicodes: [0xF001, 0xFB01] })).toBe(0xFB01);
    expect(mainCode({ unicode: 0xE000, unicodes: [0xE000] })).toBe(0xE000);
    expect(mainCode({})).toBeUndefined();
  });
  it('leaves characters mapped to .notdef out of the specimen', () => {
    const map = { 0x41: 1, 0x42: 2, 0x2203: 0 };
    const html = buildSpecimenHtml({ fontEntry: { name: 'T', buffer: makeTestFontBuffer(), fontObj: { tables: { cmap: { glyphIndexMap: map } }, glyphs: { length: 3 } } } });
    expect(html).toContain('Character set (2)');
  });
});
