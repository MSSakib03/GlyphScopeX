import { describe, it, expect } from 'vitest';
import { parseSubsetCodePoints, getLicenseProblems, isCffData, buildSubset } from '../src/utils/fontBuild';
import { parseFontBuffer, renameSfnt, getFontName } from '../src/utils/utils';
import { makeTestFontBuffer } from './fixture';

describe('parseSubsetCodePoints', () => {
  it('reads text, single code points and ranges', () => {
    const cps = parseSubsetCodePoints('Ab ক', 'U+2013, 0030-0032; 41..42');
    expect([...cps].sort((a, b) => a - b)).toEqual([0x20, 0x30, 0x31, 0x32, 0x41, 0x42, 0x62, 0x995, 0x2013]);
  });
  it('ignores rubbish and whitespace', () => {
    expect(parseSubsetCodePoints('  \n', 'hello, zz-01')).toEqual(new Set());
  });
});

describe('licence check', () => {
  const fontWith = (fsType) => ({ tables: { os2: { fsType } } });
  it('flags restricted and no-subsetting fonts', () => {
    expect(getLicenseProblems(fontWith(0), 'subset')).toEqual([]);
    expect(getLicenseProblems(fontWith(8), 'subset')).toEqual([]);
    expect(getLicenseProblems(fontWith(2), 'webfont')).toHaveLength(1);
    expect(getLicenseProblems(fontWith(0x100), 'subset')).toHaveLength(1);
    expect(getLicenseProblems(fontWith(0x100), 'instance')).toHaveLength(0);
  });
});

describe('font files', () => {
  it('renames a font and keeps a valid checksum', () => {
    const out = renameSfnt(makeTestFontBuffer(), 'My Family', 'Semi Bold');
    const font = parseFontBuffer(out);
    expect(getFontName(font, 'preferredFamily')).toBe('My Family');
    expect(getFontName(font, 'preferredSubfamily')).toBe('Semi Bold');
    expect(getFontName(font, 'postScriptName')).toBe('MyFamily-SemiBold');
    // whole-file checksum must equal the magic number once checkSumAdjustment is set
    const pad = new Uint8Array((out.byteLength + 3) & ~3); pad.set(new Uint8Array(out));
    const v = new DataView(pad.buffer); let sum = 0;
    for (let i = 0; i < pad.length; i += 4) sum = (sum + v.getUint32(i)) >>> 0;
    expect(sum).toBe(0xB1B0AFBA);
  });

  it('subsets with HarfBuzz and keeps the ligature', async () => {
    const buffer = makeTestFontBuffer();
    const font = parseFontBuffer(buffer);
    const { sfnt, engine } = await buildSubset({ buffer, font, unicodes: new Set([0x66, 0x69]) });
    expect(engine).toBe('HarfBuzz');
    expect(isCffData(sfnt)).toBe(true); // opentype.js writes CFF fonts
    const sub = parseFontBuffer(sfnt);
    expect(sub.charToGlyphIndex('A')).toBe(0);
    expect(sub.charToGlyphIndex('f')).toBeGreaterThan(0);
    const lig = sub.tables.gsub.lookups.some(l => l.lookupType === 4);
    expect(lig).toBe(true);
    expect(sfnt.byteLength).toBeLessThan(buffer.byteLength);
  });
});
