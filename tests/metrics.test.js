import { describe, it, expect } from 'vitest';
import { capAndXHeight } from '../src/utils/utils';

const fakeFont = (os2, tops) => ({
  tables: { os2 },
  charToGlyphIndex: (ch) => (tops[ch] !== undefined ? 1 + Object.keys(tops).indexOf(ch) : 0),
  glyphs: { get: (i) => ({ getBoundingBox: () => ({ y2: Object.values(tops)[i - 1] }) }) },
});

describe('capAndXHeight', () => {
  it('uses the OS/2 values when the font has them', () => {
    const r = capAndXHeight(fakeFont({ sCapHeight: 700, sxHeight: 500 }, { H: 710, x: 520 }));
    expect(r).toEqual({ capHeight: 700, xHeight: 500, measured: { cap: false, x: false } });
  });
  it('measures H and x when OS/2 leaves them out', () => {
    const r = capAndXHeight(fakeFont({ version: 1 }, { H: 1493.4, x: 1120 }));
    expect(r).toEqual({ capHeight: 1493, xHeight: 1120, measured: { cap: true, x: true } });
  });
  it('gives nothing when the glyphs are missing too', () => {
    const r = capAndXHeight(fakeFont({ sCapHeight: 0 }, {}));
    expect(r.capHeight).toBeUndefined();
    expect(r.xHeight).toBeUndefined();
  });
});
