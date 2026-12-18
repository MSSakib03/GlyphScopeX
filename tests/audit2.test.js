import { describe, it, expect } from 'vitest';
import { DEFAULT_SETTINGS, clippedSides, screenToMove, buildGlyphExport, parseFontBuffer } from '../src/utils/utils';
import { makeTestFontBuffer } from './fixture';

const font = parseFontBuffer(makeTestFontBuffer());
const fontMetrics = { ascender: font.ascender, descender: font.descender, unitsPerEm: font.unitsPerEm };
const entry = (ch) => {
  const index = font.charToGlyphIndex(ch);
  const glyph = font.glyphs.get(index);
  return { index, glyph, unicode: glyph.unicode, name: glyph.name, unicodeName: '', fontMetrics };
};
const B = entry('B');

describe('dragging a turned or flipped glyph', () => {
  for (const extra of [{}, { flipH: true }, { flipV: true }, { rotate: 90 }, { rotate: 180, flipH: true }, { rotate: -90, flipV: true }]) {
    it(`moves it the way the pointer goes (${JSON.stringify(extra)})`, () => {
      const st = { ...DEFAULT_SETTINGS, ...extra };
      const right = screenToMove(80, 0, st);
      expect(clippedSides(B, { ...st, translateX: right.dx, translateY: right.dy })).toEqual(['right']);
      const down = screenToMove(0, 80, st);
      expect(clippedSides(B, { ...st, translateX: down.dx, translateY: down.dy })).toEqual(['bottom']);
    });
  }
});

describe('currentColor exports', () => {
  it('keeps the chosen colour in the copy used for PNGs and previews', () => {
    const st = { ...DEFAULT_SETTINGS, color: '#ff0000' };
    const out = buildGlyphExport(B, st, { currentColor: true });
    expect(out.svg).toContain('currentColor');
    expect(out.rasterSvg).not.toContain('currentColor');
    expect(out.rasterSvg).toContain('#ff0000');
  });
  it('uses the same SVG for both when currentColor is off', () => {
    const out = buildGlyphExport(B, DEFAULT_SETTINGS, {});
    expect(out.rasterSvg).toBe(out.svg);
  });
});

import { loadFontEdits, saveFontEdits } from '../src/utils/fontEdits';

describe('removed glyphs are kept with the font', () => {
  it('saves and loads the removed glyph indices on their own', () => {
    const m = new Map();
    const s = { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) };
    saveFontEdits([{ key: 'C.ttf|1|', overrides: {}, history: [], removed: [3, 7, 7, -1] }], s);
    expect(loadFontEdits(s).get('C.ttf|1|')).toEqual({ overrides: {}, history: [], removed: [3, 7], variations: {} });
  });
});
