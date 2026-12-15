import { describe, it, expect } from 'vitest';
import { buildGlyphExport, DEFAULT_SETTINGS, splitHexAlpha, isGlyphClipping, parseFontBuffer, buildGlyphFileName } from '../src/utils/utils';
import { makeTestFontBuffer } from './fixture';

const font = parseFontBuffer(makeTestFontBuffer());
const fontMetrics = { ascender: font.ascender, descender: font.descender, unitsPerEm: font.unitsPerEm };
const entry = (ch) => {
  const index = font.charToGlyphIndex(ch);
  const glyph = font.glyphs.get(index);
  return { index, glyph, unicode: glyph.unicode, name: glyph.name, unicodeName: 'Latin Capital Letter B', fontMetrics };
};

describe('glyph export', () => {
  const B = entry('B');
  it('matches the card canvas by default', () => {
    const out = buildGlyphExport(B, DEFAULT_SETTINGS);
    expect([out.width, out.height]).toEqual([100, 100]);
    expect(out.svg).toMatch(/^<svg width="100" height="100" viewBox="0 0 100 100"/);
    expect(out.svg).toContain('fill="#000000"');
  });
  it('trims to the ink with padding', () => {
    const out = buildGlyphExport(B, DEFAULT_SETTINGS, { trim: true, trimPadding: 2 });
    expect(out.width).toBeLessThan(100);
    expect(out.height).toBeLessThan(100);
    expect(out.svg).toContain(`width="${out.width}" height="${out.height}"`);
  });
  it('keeps a bolder stroke and an outline inside the trimmed canvas', () => {
    const plain = buildGlyphExport(B, DEFAULT_SETTINGS, { trim: true });
    const bold = buildGlyphExport(B, { ...DEFAULT_SETTINGS, strokeWidth: 4 }, { trim: true });
    const outline = buildGlyphExport(B, { ...DEFAULT_SETTINGS, renderMode: 'outline', strokeWidth: 4 }, { trim: true });
    expect(bold.width).toBeGreaterThanOrEqual(plain.width + 6);
    expect(outline.width).toBeGreaterThanOrEqual(plain.width + 4);
  });
  it('uses currentColor and drops defaults when optimizing', () => {
    const out = buildGlyphExport(B, DEFAULT_SETTINGS, { currentColor: true, optimize: true });
    expect(out.svg).toContain('fill="currentColor"');
    expect(out.svg).not.toContain('paint-order');
    expect(out.svg).not.toContain('<g transform');
  });
  it('rounds path data to the chosen precision', () => {
    const out = buildGlyphExport(entry('A'), DEFAULT_SETTINGS, { precision: 0 });
    const d = /d="([^"]+)"/.exec(out.svg)[1];
    expect(d).not.toMatch(/\d\.\d/);
  });
  it('detects clipping when the glyph is scaled up', () => {
    expect(isGlyphClipping(B, DEFAULT_SETTINGS)).toBe(false);
    expect(isGlyphClipping(B, { ...DEFAULT_SETTINGS, scale: 4 })).toBe(true);
  });
});

describe('colour helpers and file names', () => {
  it('splits #rrggbbaa', () => {
    expect(splitHexAlpha('#ff000080')).toEqual({ color: '#ff0000', opacity: 0.502 });
    expect(splitHexAlpha('#123456')).toEqual({ color: '#123456', opacity: 1 });
  });
  it('builds file names from tokens', () => {
    const name = buildGlyphFileName('{hex} {char} {uniname}', entry('B'), { fontName: 'Test', blockName: 'Basic Latin' });
    expect(name).toBe('0042 B Latin Capital Letter B');
  });
});
