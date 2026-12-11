import { describe, it, expect } from 'vitest';
import JSZip from 'jszip';
import { buildIconPack } from '../src/utils/iconPack';
import { buildSpecimenHtml } from '../src/utils/specimen';
import { DEFAULT_SETTINGS, parseFontBuffer } from '../src/utils/utils';
import { makeTestFontBuffer } from './fixture';

const buffer = makeTestFontBuffer();
const font = parseFontBuffer(buffer);
const fontMetrics = { ascender: font.ascender, descender: font.descender, unitsPerEm: font.unitsPerEm };
const entryOf = (i, extra = {}) => ({ index: i, glyph: font.glyphs.get(i), unicode: font.glyphs.get(i).unicode, name: font.glyphs.get(i).name, fontMetrics, ...extra });

describe('icon pack', () => {
  it('writes SVGs, sprite, components, index and demo', async () => {
    const glyphs = [entryOf(2), entryOf(4, { name: 'uniE700', unicode: 0xE700, unicodeName: 'Private Use' })];
    const blob = await buildIconPack({ glyphs, getSettings: () => DEFAULT_SETTINGS, fontName: 'Test', family: 'Test Icons', woff2: null });
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const files = Object.keys(zip.files).filter(f => !f.endsWith('/'));
    expect(files).toEqual(expect.arrayContaining(['Test icons/svg/a.svg', 'Test icons/svg/ue700.svg', 'Test icons/sprite.svg', 'Test icons/icons.jsx', 'Test icons/icons.json', 'Test icons/demo.html']));
    const jsx = await zip.file('Test icons/icons.jsx').async('string');
    expect(jsx).toContain('export const A =');
    expect(jsx).toContain('export const IconUE700 =');
    const svg = await zip.file('Test icons/svg/a.svg').async('string');
    expect(svg).toContain('currentColor');
    expect(svg).not.toMatch(/<svg width=/);
  });
});

describe('specimen', () => {
  it('embeds the font and shows the character set', () => {
    const html = buildSpecimenHtml({ fontEntry: { name: 'Test Sans', buffer, fontObj: font }, meta: [['Family', 'Test Sans']], features: ['liga'] });
    expect(html).toContain('format(\'opentype\')');
    expect(html).toContain('Character set (5)');
    expect(html).toContain('Aa Gg Rr 123');
    expect(html).toContain('<span>liga</span>');
  });
});
