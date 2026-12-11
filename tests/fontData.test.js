import { describe, it, expect } from 'vitest';
import { buildGlyphSources } from '../src/utils/ligatures';
import { extractKerningPairs } from '../src/utils/kerning';
import { sfntToWoff, woffToSfnt, parseFontBuffer } from '../src/utils/utils';
import { sfntToWoff2, woff2ToSfnt, isWoff2 } from '../src/utils/woff2';
import { decodeFontFile, parseFontFile } from '../src/utils/fontLoader';
import { makeTestFont, makeTestFontBuffer } from './fixture';

describe('ligature sources', () => {
  it('traces the unencoded fi ligature back to its characters', () => {
    const font = parseFontBuffer(makeTestFontBuffer());
    const src = buildGlyphSources(font).get(7);
    expect(src).toMatchObject({ seq: 'fi', kind: 'ligature', feature: 'liga' });
  });
});

describe('kerning', () => {
  it('reads the legacy kern pairs when there is no GPOS kerning', () => {
    const font = makeTestFont();
    const { pairs, source } = extractKerningPairs(font, makeTestFontBuffer());
    expect(source).toBe("legacy 'kern' table");
    expect(pairs).toEqual([{ left: 2, right: 3, value: -80 }]);
  });
  it('reports nothing for a font without kerning', () => {
    expect(extractKerningPairs(makeTestFont({ kerning: false })).pairs).toEqual([]);
  });
});

describe('web font containers', () => {
  const sfnt = makeTestFontBuffer();
  it('round-trips WOFF', async () => {
    const woff = await sfntToWoff(sfnt);
    expect(String.fromCharCode(...new Uint8Array(woff, 0, 4))).toBe('wOFF');
    const back = parseFontBuffer(await woffToSfnt(woff));
    const orig = parseFontBuffer(sfnt);
    expect(back.glyphs.length).toBe(orig.glyphs.length);
    expect(back.glyphs.get(4).path.toPathData()).toBe(orig.glyphs.get(4).path.toPathData());
  });
  it('round-trips WOFF2 and decodes it on load', async () => {
    const w2 = await sfntToWoff2(sfnt);
    expect(isWoff2(w2)).toBe(true);
    expect(w2.byteLength).toBeLessThan(sfnt.byteLength);
    const faces = await decodeFontFile(w2, 'woff2');
    expect(faces).toHaveLength(1);
    expect(faces[0].sourceFormat).toBe('WOFF2');
    expect(parseFontBuffer(faces[0].buffer).charToGlyphIndex('B')).toBe(4);
    const back = await woff2ToSfnt(w2);
    expect(parseFontBuffer(back).glyphs.length).toBe(8);
  }, 30000);
});

describe('font entries', () => {
  it('lists glyphs with names and ligature labels', async () => {
    const names = (hex) => ({ '0041': 'Latin Capital Letter A' })[hex];
    const entry = await parseFontFile({ buffer: makeTestFontBuffer(), fileName: 'test.otf', fileSize: 1, sourceFormat: 'OTF' }, 1, names);
    expect(entry.name).toBe('Test Sans');
    expect(entry.glyphs).toHaveLength(8);
    expect(entry.glyphs[2]).toMatchObject({ hex: 'U+0041', unicodeName: 'Latin Capital Letter A' });
    expect(entry.glyphs[7]).toMatchObject({ seq: 'fi', hex: 'No Unicode' });
    expect(entry.color).toBeNull();
  });
});
