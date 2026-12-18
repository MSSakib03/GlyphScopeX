import { describe, it, expect } from 'vitest';
import { isMostlyPua, mainCode } from '../src/utils/codepoints';

const fontWith = (codes) => ({ tables: { cmap: { glyphIndexMap: Object.fromEntries(codes.map((c, i) => [c, i + 1])) } } });

describe('round 13', () => {
  it('tells an icon font by its Private Use Area codes', () => {
    expect(isMostlyPua(fontWith([0xE000, 0xE001, 0x41]))).toBe(true);
    expect(isMostlyPua(fontWith([0x41, 0x42, 0xF001]))).toBe(false);
    expect(isMostlyPua(null)).toBe(false);
  });
  it('shows an icon under its Private Use Area code in an icon font', () => {
    const glyph = { unicode: 0x2605, unicodes: [0x2605, 0xE001] };
    expect(mainCode(glyph, fontWith([0xE000, 0xE001, 0x2605]))).toBe(0xE001);
    expect(mainCode(glyph, fontWith([0x41, 0x2605, 0xE001]))).toBe(0x2605);
    expect(mainCode(glyph)).toBe(0x2605);
  });
});
