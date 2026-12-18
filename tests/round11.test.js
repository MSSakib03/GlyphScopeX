import { describe, it, expect } from 'vitest';
import { codesOf } from '../src/utils/utils';
import { codepointsOfGlyphs } from '../src/utils/fontBuild';

describe('glyphs mapped from several code points', () => {
  it('lists the main code point first, then the others', () => {
    expect(codesOf({ unicode: 0xFB01, alts: [0xF001] })).toEqual([0xFB01, 0xF001]);
    expect(codesOf({ unicode: 0x41 })).toEqual([0x41]);
    expect(codesOf({ unicode: undefined, glyph: { unicodes: [0x1F5A] } })).toEqual([]);
  });
  it('subsets every code point of a glyph but none of .notdef', () => {
    const cps = codepointsOfGlyphs([{ unicode: 0xFB01, alts: [0xF001], glyph: {} }, { index: 0, unicode: undefined, glyph: { unicodes: [0x2203] } }]);
    expect([...cps].sort()).toEqual([0xF001, 0xFB01].sort());
  });
});
