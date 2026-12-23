import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import * as opentype from 'opentype.js';
import { makeTestFont, makeTestFontBuffer } from './fixture';
import { openProject, compileProject } from '../src/fontlab/engine/project';
import { buildVariable } from '../src/fontlab/engine/variable';
import { setGlyphProps, setPost, setOS2 } from '../src/fontlab/engine/edits';
import { readSfnt, writeSfnt, tableChecksum } from '../src/fontlab/engine/sfnt';
import { getHarfBuzz, glyphPathData, layoutLine } from '../src/utils/hb';
import {
  parseFontBuffer, createInstanceEntries, getVariationAxes, getNamedInstances, getInstanceName, axisStep, axisValue, renameSfnt, sfntToWoff, woffToSfnt,
  generateCSS, getFontName, fontVersion, getSpriteCells, computeSpriteLayout, DEFAULT_SETTINGS, FILENAME_PRESETS, buildGlyphFileName, isDamagedGlyph, computeGlyphLayout,
} from '../src/utils/utils';
import { searchGlyphs } from '../src/utils/glyphSearch';
import { applyCase } from '../src/utils/typeTester';
import { signedPercent, widestRatio, missingInLine, scriptNamesOf } from '../src/utils/compare';
import { sampleTexts } from '../src/utils/specimen';
import { extractKerningPairs } from '../src/utils/kerning';
import { notdefFont } from '../src/utils/notdefFont';
import { joinedFamily, variableFamily } from '../src/fontlab/builtNames';
import { keysToClear } from '../src/components/ErrorBoundary';

const parseCff = (b) => opentype.parse(b);
const points = (path) => path.commands.flatMap(c => [[c.x1, c.y1], [c.x2, c.y2], [c.x, c.y]].filter(([x]) => x !== undefined));
const hbPoints = (d) => [...d.matchAll(/[MLQC]([^MLQCZ]*)/g)].flatMap(m => { const n = m[1].trim().split(/\s+/).map(Number); return n.flatMap((x, i) => (i % 2 ? [] : [[x, -n[i + 1]]])); });
/** The furthest any point of one outline is from the nearest of the other. */
const apart = (a, b) => Math.max(0, ...a.map(p => Math.min(1e9, ...b.map(q => Math.max(Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1]))))));
const sameAsHarfBuzz = async (buffer, coordsList, step = 1) => {
  const hb = await getHarfBuzz(); const font = parseFontBuffer(buffer);
  coordsList.forEach((coords) => {
    for (let i = 0; i < font.glyphs.length; i += step) {
      const base = font.glyphs.get(i);
      const g = coords ? createInstanceEntries([{ index: i, glyph: base }], font, coords)[0].glyph : base;
      const mine = points(g.path); const theirs = hbPoints(glyphPathData(hb, buffer, i, { fontSize: font.unitsPerEm, coords }));
      expect(Math.max(apart(mine, theirs), apart(theirs, mine)), `glyph ${i} at ${JSON.stringify(coords)}`).toBeLessThan(1);
    }
  });
  return font;
};

const master = async (wide, weight) => {
  const f = makeTestFont(); f.unitsPerEm = 2048;
  let p = await openProject(f.toArrayBuffer(), { parseCff });
  const square = (x2) => [[{ x: 100, y: 0, on: true }, { x: 100, y: 700, on: true }, { x: x2, y: 700, on: false }, { x: x2, y: 0, on: true }]];
  p = setGlyphProps(p, 4, { contours: square(wide), advance: wide + 100, edited: true });
  p = setGlyphProps(p, 7, { contours: [], components: [{ glyph: 4, dx: wide, dy: 20, a: 1, b: 0, c: 0, d: 1, flags: 0 }, { glyph: 4, dx: 0, dy: 0, a: 0.5, b: 0, c: 0, d: 0.5, flags: 0 }], advance: wide * 2, edited: true });
  return setOS2(p, { usWeightClass: weight });
};
const variable = async () => {
  const axes = [{ tag: 'wght', name: 'Weight', min: 100, default: 400, max: 900 }];
  const masters = [await master(300, 100), await master(500, 400), await master(900, 900)];
  const { project } = buildVariable(masters, { axes, locations: [{ wght: 100 }, { wght: 400 }, { wght: 900 }], defaultIndex: 1, instances: [{ name: 'Regular', location: { wght: 400 } }, { name: 'Black', location: { wght: 900 } }], family: 'Vary' });
  return compileProject(project);
};

describe('outlines as browsers draw them', () => {
  it('draws a variable font like HarfBuzz at any position, also with 2048 units per em', async () => {
    const buffer = await variable();
    const font = await sameAsHarfBuzz(buffer, [null, { wght: 100 }, { wght: 250 }, { wght: 633 }, { wght: 900 }]);
    const [e] = createInstanceEntries([{ index: 4, glyph: font.glyphs.get(4) }], font, { wght: 900 });
    expect(e.glyph.advanceWidth).toBe(1000);
    expect(e.glyph.getPath(0, 0, 2048).getBoundingBox().y1).toBeCloseTo(-700); // drawn against its own em, not 1,000
    expect(font.glyphs.get(4).advanceWidth).toBe(600); // the default is left as it was
  });
  const real = ['bahnschrift.ttf', 'SegUIVar.ttf', 'SitkaVF-Italic.ttf'].map(f => `C:/Windows/Fonts/${f}`).filter(f => fs.existsSync(f));
  it.runIf(real.length)('and real fonts with sparse deltas and composites', async () => {
    for (const f of real) {
      const b = fs.readFileSync(f); const buffer = b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
      const axes = getVariationAxes(parseFontBuffer(buffer));
      await sameAsHarfBuzz(buffer, [0, 0.37, 1].map(k => Object.fromEntries(axes.map(a => [a.tag, a.minValue + (a.maxValue - a.minValue) * k]))), 7);
    }
  }, 60000);
  it('starts an outline at its left side bearing', async () => {
    const p = await openProject(makeTestFontBuffer(), { parseCff });
    const { tables, flavor } = readSfnt(compileProject(p));
    const hmtx = tables.get('hmtx').slice(); new DataView(hmtx.buffer).setInt16(4 * 4 + 2, 190); tables.set('hmtx', hmtx);
    const font = await sameAsHarfBuzz(writeSfnt(tables, flavor), [null]);
    expect(font.glyphs.get(4).getBoundingBox().x1).toBe(190);
  });
  it('marks a glyph whose outline cannot be read', async () => {
    const { tables, flavor } = readSfnt(compileProject(await openProject(makeTestFontBuffer(), { parseCff })));
    const glyf = tables.get('glyf').slice(); const loca = new DataView(tables.get('loca').slice().buffer);
    const long = new DataView(tables.get('head').slice().buffer).getInt16(50) === 1; const at = long ? loca.getUint32(16) : loca.getUint16(8) * 2;
    new DataView(glyf.buffer).setUint16(at, 9999); tables.set('glyf', glyf);
    const font = parseFontBuffer(writeSfnt(tables, flavor)); const g = { glyph: font.glyphs.get(4), fontMetrics: { ascender: 800, descender: -200, unitsPerEm: 1000 } };
    expect(computeGlyphLayout(g, DEFAULT_SETTINGS)).toBeNull();
    expect(isDamagedGlyph(g)).toBe(true);
    expect(isDamagedGlyph({ glyph: font.glyphs.get(1) })).toBe(false);
  });
});

describe('axis values', () => {
  it('come out of the file without rounding noise', async () => {
    const { tables, flavor } = readSfnt(await variable());
    const fvar = tables.get('fvar').slice(); const v = new DataView(fvar.buffer); v.setInt32(20, 62.5 * 65536); v.setInt32(24, 87.5 * 65536); tables.set('fvar', fvar);
    const font = parseFontBuffer(writeSfnt(tables, flavor));
    expect(getVariationAxes(font)[0]).toMatchObject({ minValue: 62.5, defaultValue: 87.5 });
  });
  it('can all be reached with the slider', () => {
    const axis = { minValue: 62.5, maxValue: 125, defaultValue: 100 };
    expect(axisStep(axis)).toBe(0.1);
    expect(axisStep({ min: 100, max: 900, default: 400 })).toBe(1);
    expect(axisValue(axis, 124.995)).toBe(125); expect(axisValue(axis, 124.9)).toBe(124.9); expect(axisValue(axis, 3)).toBe(62.5);
  });
  it('name the CSS class after the chosen style', async () => {
    const font = parseFontBuffer(await variable());
    expect(getInstanceName(font, getNamedInstances(font)[1].coordinates)).toBe('Black');
    expect(generateCSS(font, 'x', { wght: 900 })).toContain('.font-vary-black {');
    expect(generateCSS(font, 'x', { wght: 650 })).toContain('.font-vary-wght650 {');
    expect(generateCSS(font, 'x', { wght: 400 })).toContain('.font-vary-regular {');
  });
});

describe('font files', () => {
  it('keeps an italic font italic at a position without a name', async () => {
    let p = await openProject(makeTestFontBuffer(), { parseCff });
    p = setPost(setOS2(p, { fsSelection: 1 }), { italicAngle: -12 });
    const italic = compileProject(p);
    const at = (style, b = italic) => { const f = parseFontBuffer(renameSfnt(b, 'Fam', style)); return [getFontName(f, 'fontSubfamily'), f.tables.os2.fsSelection & 0x41, f.tables.head.macStyle & 2]; };
    expect(at('opsz11 wght550')).toEqual(['Italic', 1, 2]);
    expect(at('ital0 wght550')).toEqual(['Regular', 0x40, 0]);
    expect(at('Bold')[0]).toBe('Bold'); // a named style says what it is
    expect(at('wght550', makeTestFontBuffer())).toEqual(['Regular', 0x40, 0]);
  });
  it('taken out of a WOFF have a checksum that adds up, and no signature', async () => {
    const { tables, flavor } = readSfnt(makeTestFontBuffer()); tables.set('DSIG', new Uint8Array(8));
    const back = await woffToSfnt(await sfntToWoff(writeSfnt(tables, flavor)));
    expect(tableChecksum(new Uint8Array(back))).toBe(0xB1B0AFBA);
    expect(readSfnt(back).tables.has('DSIG')).toBe(false);
  });
  it('counts a name of spaces as none, and drops the word Version', () => {
    const font = { names: { windows: { license: { en: ' ' }, version: { en: 'Version 7.07' } } } };
    expect(getFontName(font, 'license')).toBe(''); expect(fontVersion(font)).toBe('7.07');
  });
  it('the box font has every visible character and no presentation forms', () => {
    const cmap = readSfnt(notdefFont()).tables.get('cmap'); const v = new DataView(cmap.buffer, cmap.byteOffset);
    const ranges = Array.from({ length: v.getUint32(24) }, (_, i) => [v.getUint32(28 + i * 12), v.getUint32(32 + i * 12)]);
    const has = (cp) => ranges.some(([a, b]) => cp >= a && cp <= b);
    expect([0x41, 0x995, 0x645, 0x4E00, 0x1F600].every(has)).toBe(true);
    expect([0x20, 0x200D, 0xFE0F, 0xFEFF, 0xFE8D, 0xFB50].some(has)).toBe(false);
  });
});

describe('finding glyphs', () => {
  const g = (index, unicode, name, unicodeName, seq) => ({ index, name, unicodeName, ...(unicode === undefined ? { seq, seqKind: 'ligature' } : { unicode }) });
  const list = [...'hypen'].map((c, i) => g(i + 1, c.codePointAt(0), c, `Latin Small Letter ${c.toUpperCase()}`)).concat(g(10, 0x2D, 'hyphen', 'Hyphen-Minus'), g(11, 0x995, 'ka', 'Bengali Letter Ka'), g(12, undefined, 'k_ssa', 'Ligature', 'ক্ষ'));
  const by = { unicode: true, character: true, name: true };
  const ids = (q, conf = by, asText) => searchGlyphs(list, q, conf, asText).glyphs.map(x => x.index);
  it('takes a word as a name first, its letters on request', () => {
    expect(ids('hyphen')).toEqual([10]);
    expect(searchGlyphs(list, 'hyphen', by).named).toBe(true);
    expect(ids('hyphen', by, true)).toEqual([1, 2, 3, 4, 5]);
    expect(ids('hyphen', { ...by, name: false })).toEqual([1, 2, 3, 4, 5]);
    expect(ids('Letter Ka')).toEqual([11]);
  });
  it('still finds single characters, codes, ranges and pasted text', () => {
    expect(ids('e')).toEqual([4]); expect(ids('U+0995')).toEqual([11]); expect(ids('0061-0070')).toEqual([1, 3, 4, 5]);
    expect(ids('hey')).toEqual([1, 2, 4]); expect(ids('ক্ষমা')).toEqual([11, 12]);
  });
});

describe('file names', () => {
  it('every preset that names characters names conjuncts by their text', () => {
    const c = { index: 9, name: 'uni0995.a', seq: 'ক্ষ', seqKind: 'ligature' };
    expect(buildGlyphFileName(FILENAME_PRESETS[0].other, c)).toBe('ক্ষ');
    expect(buildGlyphFileName(FILENAME_PRESETS.find(p => p.label.startsWith('0065')).other, c)).toBe('0009_ক্ষ');
    expect(buildGlyphFileName(FILENAME_PRESETS.find(p => p.label === 'Glyph name').other, c)).toBe('uni0995.a');
  });
});

describe('small things', () => {
  it('title case has one capital', () => {
    expect(applyCase('ﬁne ǆep ßa hello', 'title')).toBe('Fine ǅep Ssa Hello');
  });
  it('sprites keep the layers of colour glyphs', () => {
    const font = makeTestFont(); font.glyphs.get(4).path.unitsPerEm = 1000; const glyph = font.glyphs.get(4);
    const g = { index: 4, glyph, fontMetrics: { unitsPerEm: 1000 }, palettes: [['#ff000080']], colorLayers: [{ glyph, paletteIndex: 0 }, { glyph, paletteIndex: 0xFFFF }] };
    const [cell] = getSpriteCells([g], computeSpriteLayout(1), () => DEFAULT_SETTINGS);
    expect(cell.layers.map(l => [l.color, l.opacity])).toEqual([['#ff0000', 0.502], [null, 1]]);
    expect(getSpriteCells([g], computeSpriteLayout(1), () => ({ ...DEFAULT_SETTINGS, colorLayers: false }))[0].layers).toBeUndefined();
  });
  it('compares only lines both fonts can set, and writes no −0.0%', async () => {
    expect(signedPercent(0.9999)).toBe('0.0%'); expect(signedPercent(0.7)).toBe('−30.0%'); expect(signedPercent(1.042)).toBe('+4.2%');
    const row = (width, missing = []) => ({ width, missing });
    expect(widestRatio([row(411, ['ক']), row(200)], [row(242), row(100)])).toEqual({ ratio: 0.5, all: false });
    expect(widestRatio([row(9, ['ক'])], [row(5)])).toBeNull();
    const hb = await getHarfBuzz(); const line = 'Aক B';
    expect(missingInLine(line, layoutLine(hb, makeTestFontBuffer(), line, { fontSize: 10 }))).toEqual(['ক']);
    expect([...scriptNamesOf({ tables: { gsub: { scripts: [{ tag: 'DFLT' }, { tag: 'grek' }] } } })]).toEqual(['Greek']);
  });
  it('gives sample texts in the scripts of the font', () => {
    const has = (s) => Object.fromEntries([...s].map(c => [c.codePointAt(0), 1]));
    expect(sampleTexts({ tables: { cmap: { glyphIndexMap: has('ABC') } }, glyphs: [] })[0].text).toBe('A B C');
  });
  it('lists kerning with glyphs that have no character when asked', () => {
    const font = { glyphs: { length: 3, get: (i) => [{}, { unicode: 65, unicodes: [65], name: 'A' }, { name: 'f_i', unicodes: [] }][i] }, kerningPairs: { '1,2': -50 } };
    expect(extractKerningPairs(font, null).pairs).toEqual([]);
    expect(extractKerningPairs(font, null, () => 'fi').pairs).toEqual([{ left: 1, right: 2, value: -50 }]);
  });
  it('names made fonts apart from their sources', () => {
    expect(joinedFamily('Arial', 'Kolmi')).toBe('Arial Kolmi'); expect(joinedFamily('Kolmi', 'kolmi')).toBe('Kolmi Joined');
    expect(variableFamily('Bahnschrift')).toBe('Bahnschrift Variable'); expect(variableFamily('Inter Variable')).toBe('Inter Variable');
  });
  it('a start without saved data clears the Studio settings, not the work', () => {
    const keys = ['glyphscopex-prefs-v1', 'gsx-studio-view', 'gsx.lab.keys', 'gsx-brushes', 'gsx.lab.parts', 'other'];
    expect(keysToClear(keys)).toEqual(['glyphscopex-prefs-v1', 'gsx-studio-view', 'gsx.lab.keys']);
    expect(keysToClear(keys, true)).toHaveLength(5);
  });
});
