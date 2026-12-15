import { describe, it, expect } from 'vitest';
import JSZip from 'jszip';
import { splitScriptRuns, visualRunOrder } from '../src/utils/scriptRuns';
import { buildIconPack } from '../src/utils/iconPack';
import { parseFontBuffer, renameSfnt, generateCSS, buildGlyphFileName, DEFAULT_SETTINGS } from '../src/utils/utils';
import { makeTestFontBuffer } from './fixture';

const styleBits = (buffer) => {
  const font = parseFontBuffer(buffer);
  return { fsSelection: font.tables.os2.fsSelection & 0x61, macStyle: font.tables.head.macStyle & 0x3, font };
};

describe('script runs for shaping', () => {
  it('splits Latin and Bengali so each gets its own shaper', () => {
    expect(splitScriptRuns('A কি ক্ষ').map(r => r.text)).toEqual(['A ', 'কি ক্ষ']);
  });
  it('keeps spaces, digits and punctuation with the run around them', () => {
    expect(splitScriptRuns('  12, abc').map(r => r.text)).toEqual(['  12, abc']);
    expect(splitScriptRuns('日本語のテキスト')).toHaveLength(1);
  });
  it('marks right-to-left runs and gives UTF-16 offsets', () => {
    const runs = splitScriptRuns('😀 مرحبا world');
    expect(runs.map(r => [r.start, r.rtl])).toEqual([[0, true], [9, false]]);
  });
  it('gives the space between directions to the line\'s own direction', () => {
    const runs = splitScriptRuns('Hello مرحبا world');
    expect(runs.map(r => r.text)).toEqual(['Hello ', 'مرحبا', ' world']);
    expect(runs.map(r => r.start)).toEqual([0, 6, 11]);
    expect(visualRunOrder(runs).map(r => r.text)).toEqual(['Hello ', 'مرحبا', ' world']);
  });
  it('orders runs right to left on a right-to-left line, keeping Latin in reading order', () => {
    // Drawn from the left: "عالم", a space, "hello", a space, "مرحبا"
    const runs = splitScriptRuns('مرحبا hello عالم');
    expect(runs.map(r => r.text)).toEqual(['مرحبا ', 'hello', ' عالم']);
    expect(visualRunOrder(runs).map(r => r.text)).toEqual([' عالم', 'hello', 'مرحبا ']);
  });
  it('keeps numbers in right-to-left text reading left to right', () => {
    const runs = splitScriptRuns('عدد 123 hello');
    expect(runs.map(r => [r.text, r.start, r.rtl])).toEqual([['عدد ', 0, true], ['123', 4, false], [' ', 7, true], ['hello', 8, false]]);
    expect(visualRunOrder(runs).map(r => r.text)).toEqual(['hello', ' ', '123', 'عدد ']);
    expect(visualRunOrder(splitScriptRuns('Hello مرحبا 12,5 world')).map(r => r.text)).toEqual(['Hello ', '12,5', 'مرحبا ', ' world']);
  });
  it('keeps signs and Arabic separators with the number', () => {
    expect(visualRunOrder(splitScriptRuns('הנחה 50%')).map(r => r.text)).toEqual(['50%', 'הנחה ']);
    expect(visualRunOrder(splitScriptRuns('מחיר ₪50')).map(r => r.text)).toEqual(['₪50', 'מחיר ']);
    expect(visualRunOrder(splitScriptRuns('عدد ١٢٫٥')).map(r => r.text)).toEqual(['١٢٫٥', 'عدد ']);
    // After Arabic letters a percent sign or a minus stays on its own
    expect(visualRunOrder(splitScriptRuns('عدد 50%')).map(r => r.text)).toEqual(['%', '50', 'عدد ']);
    expect(visualRunOrder(splitScriptRuns('عدد 3-4')).map(r => r.text)).toEqual(['4', '-', '3', 'عدد ']);
    // ...but before the first Arabic letter they are ordinary numbers
    expect(visualRunOrder(splitScriptRuns('50% خصم')).map(r => r.text)).toEqual([' خصم', '50%']);
    // Arabic digits, ٪ and separators are not letters
    expect(visualRunOrder(splitScriptRuns('12٫5 خصم')).map(r => r.text)).toEqual([' خصم', '12٫5']);
    expect(visualRunOrder(splitScriptRuns('50٪ خصم')).map(r => r.text)).toEqual([' خصم', '50٪']);
    expect(visualRunOrder(splitScriptRuns('١٬٠٠٠ ريال')).map(r => r.text)).toEqual([' ريال', '١٬٠٠٠']);
  });
  it('keeps a closing bracket with the left-to-right text it closes', () => {
    expect(visualRunOrder(splitScriptRuns('مرحبا hello (x)')).map(r => r.text)).toEqual(['hello (x)', 'مرحبا ']);
    expect(visualRunOrder(splitScriptRuns('مرحبا hello (x).')).map(r => r.text)).toEqual(['.', 'hello (x)', 'مرحبا ']);
  });
  it('puts punctuation at the end of the line on the line\'s own side', () => {
    const runs = splitScriptRuns('Hello مرحبا!');
    expect(visualRunOrder(runs).map(r => r.text)).toEqual(['Hello ', 'مرحبا', '!']);
  });
});

describe('static instance names', () => {
  it('sets the bold and italic bits for Bold Italic', () => {
    const { fsSelection, macStyle } = styleBits(renameSfnt(makeTestFontBuffer(), 'Fam', 'Bold Italic'));
    expect(fsSelection).toBe(0x21);
    expect(macStyle).toBe(0x3);
  });
  it('keeps the weight in the family for Light Italic and marks it italic', () => {
    const { fsSelection, macStyle, font } = styleBits(renameSfnt(makeTestFontBuffer(), 'Fam', 'Light Italic'));
    expect(font.names.windows?.fontFamily?.en ?? font.names.fontFamily?.en).toBe('Fam Light');
    expect(font.names.windows?.fontSubfamily?.en ?? font.names.fontSubfamily?.en).toBe('Italic');
    expect(fsSelection).toBe(0x01);
    expect(macStyle).toBe(0x2);
  });
  it('keeps Oblique apart from Italic', () => {
    const { fsSelection, font } = styleBits(renameSfnt(makeTestFontBuffer(), 'Fam', 'Oblique'));
    expect(font.names.windows?.fontFamily?.en ?? font.names.fontFamily?.en).toBe('Fam Oblique');
    expect(fsSelection & 0x01).toBe(0);
  });
  it('marks a plain weight as regular', () => {
    expect(styleBits(renameSfnt(makeTestFontBuffer(), 'Fam', 'Semi Bold')).fsSelection).toBe(0x40);
  });
});

describe('file names', () => {
  const dot = { index: 15, unicode: 0x2E, unicodeName: 'Full Stop', name: 'period' };
  it('does not turn "." into an empty name', () => {
    expect(buildGlyphFileName('{char}', dot)).toBe('U+002E');
  });
  it('pads the glyph index to the width the font needs', () => {
    expect(buildGlyphFileName('{index}', dot)).toBe('0015');
    expect(buildGlyphFileName('{index}', dot, { indexWidth: 5 })).toBe('00015');
  });
});

describe('webfont CSS escaping', () => {
  it('escapes quotes and backslashes in the family and keeps a class name', () => {
    const css = generateCSS(parseFontBuffer(renameSfnt(makeTestFontBuffer(), "O'Brien\\Sans", 'Regular')), 'x');
    expect(css).toContain("font-family: 'O\\'Brien\\\\Sans';");
    const bn = generateCSS(parseFontBuffer(renameSfnt(makeTestFontBuffer(), 'হিন্দ', 'Regular')), 'x');
    expect(bn).not.toMatch(/\.font-\s*\{/);
  });
  it('escapes # in the file name', () => {
    expect(generateCSS(parseFontBuffer(makeTestFontBuffer()), 'C#Mono')).toContain("url('C%23Mono.");
  });
});

describe('icon pack ids', () => {
  it('avoids Windows device names for files', async () => {
    const font = parseFontBuffer(makeTestFontBuffer());
    const fontMetrics = { ascender: font.ascender, descender: font.descender, unitsPerEm: font.unitsPerEm };
    const glyphs = [{ index: 2, glyph: font.glyphs.get(2), unicode: 0x41, name: 'aux', fontMetrics }];
    const blob = await buildIconPack({ glyphs, getSettings: () => DEFAULT_SETTINGS, fontName: 'T', family: 'T', woff2: null });
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    expect(Object.keys(zip.files).some(f => f.endsWith('svg/icon-aux.svg'))).toBe(true);
  });
});

describe('damaged or wrong files', () => {
  it('says plainly when a file is empty, cut off or not a font', async () => {
    const { decodeFontFile } = await import('../src/utils/fontLoader');
    const full = new Uint8Array(makeTestFontBuffer());
    await expect(decodeFontFile(new ArrayBuffer(0), 'ttf')).rejects.toThrow('empty or too short');
    await expect(decodeFontFile(full.slice(0, 40).buffer, 'otf')).rejects.toThrow('damaged');
    await expect(decodeFontFile(new TextEncoder().encode('<html>no font here</html>').buffer, 'ttf')).rejects.toThrow('not a TrueType or OpenType font');
    await expect(decodeFontFile(full.buffer, 'otf')).resolves.toHaveLength(1);
  });
});

describe('subset ranges', () => {
  it('keeps the font\'s own code points from a range of any width', async () => {
    const { parseSubsetCodePoints } = await import('../src/utils/fontBuild');
    const cps = parseSubsetCodePoints('', '0-10FFFF', new Set([0x41, 0x1F600, 0xE0001]));
    expect([...cps].sort((a, b) => a - b)).toEqual([0x41, 0x1F600, 0xE0001]);
  });
});

describe('saved preferences', () => {
  it('ignores saved values of the wrong type', async () => {
    const { mergeSaved } = await import('../src/utils/utils');
    expect(mergeSaved({ a: 1, b: 'x', c: { d: true } }, { a: null, b: 5, c: { d: 'yes' }, e: 1 })).toEqual({ a: 1, b: 'x', c: { d: true } });
    expect(mergeSaved({ a: 1, b: 'x' }, { a: 2, b: 'y' })).toEqual({ a: 2, b: 'y' });
    expect(mergeSaved({ a: 1 }, 'broken')).toEqual({ a: 1 });
  });
});
