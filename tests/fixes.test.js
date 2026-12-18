import { describe, it, expect } from 'vitest';
import { parseSubsetCodePoints } from '../src/utils/fontBuild';
import {
  parseFontBuffer, renameSfnt, getFontName, generateCSS, webfontFileBase, extractCollectionFaces, isLightColor, dragGlyphPatch, resetGlyphPatch, isMovedOnItsOwn, DEFAULT_SETTINGS, isStaleChunkError,
} from '../src/utils/utils';
import { makeTestFontBuffer } from './fixture';

describe('subset ranges', () => {
  it('keeps a range written with spaces around the dash', () => {
    const cps = parseSubsetCodePoints('', '0041 - 0043, U+0061 .. U+0062');
    expect([...cps].sort((a, b) => a - b)).toEqual([0x41, 0x42, 0x43, 0x61, 0x62]);
  });
  it('limits a reversed range like a normal one', () => {
    expect(parseSubsetCodePoints('', '10FFFF-0000').size).toBe(0x30000);
  });
});

describe('webfont CSS', () => {
  it('names the sfnt file after its real format and the sanitised family', () => {
    const font = parseFontBuffer(makeTestFontBuffer()); // CFF outlines
    const css = generateCSS(font, webfontFileBase(font));
    expect(css).toContain("url('TestSans.otf') format('opentype')");
    expect(css).not.toContain('.ttf');
  });
  it('keeps file names in the CSS and in the kit identical', () => {
    const font = parseFontBuffer(renameSfnt(makeTestFontBuffer(), 'Foo: Bar', 'Regular'));
    const base = webfontFileBase(font);
    expect(base).toBe('Foo-Bar');
    expect(generateCSS(font, base)).toContain("url('Foo-Bar.woff2')");
  });
});

describe('name table', () => {
  it('never leaves the PostScript name without a family part', () => {
    const font = parseFontBuffer(renameSfnt(makeTestFontBuffer(), 'হিন্দ', 'Bold'));
    expect(getFontName(font, 'postScriptName')).toBe('Font-Bold');
  });
});

describe('damaged files', () => {
  it('reports a collection whose face lies outside the file', () => {
    const buf = new ArrayBuffer(16);
    const v = new DataView(buf);
    v.setUint32(0, 0x74746366); // 'ttcf'
    v.setUint32(8, 1);
    v.setUint32(12, 9999);
    expect(() => extractCollectionFaces(buf)).toThrow(/damaged/);
  });
});

describe('colours', () => {
  it('tells light from dark', () => {
    expect(isLightColor('#FFFFFF')).toBe(true);
    expect(isLightColor('#000000')).toBe(false);
    expect(isLightColor('transparent')).toBe(false);
  });
});

describe('reset position', () => {
  const global = { ...DEFAULT_SETTINGS, positioning: 'center', translateX: 20, translateY: 0 };
  it('puts a dragged glyph back exactly where it was, Base offset included', () => {
    const own = { positioning: 'baseline', translateY: 10 };
    const dragged = dragGlyphPatch(dragGlyphPatch(own, 5, 30), 8, 40);
    expect(isMovedOnItsOwn(dragged, global)).toBe(true);
    expect(resetGlyphPatch(dragged)).toEqual(own);
    expect(isMovedOnItsOwn(resetGlyphPatch(dragged), global)).toBe(false);
  });
  it('offers no reset for glyphs that were only set, not dragged', () => {
    expect(isMovedOnItsOwn({ positioning: 'center', translateX: 0, translateY: 0 }, global)).toBe(false);
    expect(isMovedOnItsOwn(undefined, global)).toBe(false);
  });
  it('lets a glyph without a move of its own follow the shared move again', () => {
    expect(resetGlyphPatch(dragGlyphPatch({ scale: 2 }, 3, 4))).toEqual({ scale: 2 });
    // dragged back to where it started: nothing to reset
    expect(isMovedOnItsOwn(dragGlyphPatch({}, 20, 0), global)).toBe(false);
  });
});

describe('isStaleChunkError', () => {
  it('spots a part of the app that is gone after an update', () => {
    expect(isStaleChunkError(new TypeError('Failed to fetch dynamically imported module: https://x/assets/hb-1.js'))).toBe(true);
    expect(isStaleChunkError(new TypeError('Importing a module script failed.'))).toBe(true);
    expect(isStaleChunkError(new Error('Unable to preload CSS for /assets/a.css'))).toBe(true);
    expect(isStaleChunkError(new Error('Glyph 12 has no outline'))).toBe(false);
    expect(isStaleChunkError(null)).toBe(false);
  });
});
