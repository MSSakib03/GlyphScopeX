import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject, compileProject } from '../src/fontlab/engine/project.js';
import { transformGlyphs, setOS2 } from '../src/fontlab/engine/edits.js';
import { buildVariable } from '../src/fontlab/engine/variable.js';
import { styleExtent } from '../src/fontlab/engine/styleExtent.js';
import { SCRIPT_BY_ID } from '../src/fontlab/engine/scripts.js';

import { wrapLines, applyCase, plainText, parseSizes, unusedSizes, featureString, spacedFeatures } from '../src/utils/typeTester.js';
import { splitScriptRuns } from '../src/utils/scriptRuns.js';
import { cacheFor, cached, forgetClosedFonts } from '../src/utils/testerFaces.js';

import { coverageByBlock, inBlock, widthDifferences, compareReportCsv, compareReportJson } from '../src/utils/compare.js';
import { buildSpecimenHtml } from '../src/utils/specimen.js';
import { extractKerningPairs } from '../src/utils/kerning.js';
import { makeTestFont } from './fixture.js';

const open = (b) => openProject(b, { parseCff: (x) => opentype.parse(x) });

describe('line metrics', () => {
  it('measures the ink of every style of a variable font', async () => {
    const light = await open(makeTestFontBuffer());
    expect(styleExtent(light)).toBe(null);
    const ids = light.glyphs.map((_, i) => i);
    const bold = setOS2(transformGlyphs(light, ids, () => ({ sx: 1, sy: 1.2, dy: -50 })), { usWeightClass: 700 });
    const { project } = buildVariable([light, bold], { axes: [{ tag: 'wght', name: 'Weight', min: 400, default: 400, max: 700 }], locations: [{ wght: 400 }, { wght: 700 }], defaultIndex: 0, instances: [{ name: 'Regular', location: { wght: 400 } }] });
    const own = await open(compileProject(bold));
    const top = Math.max(...own.glyphs.flatMap(g => g.contours.flat().map(p => p.y))); const low = Math.min(...own.glyphs.flatMap(g => g.contours.flat().map(p => p.y)));
    expect(top).toBeGreaterThan(700); expect(low).toBeLessThan(0);
    const e = styleExtent(await open(compileProject(project)));
    expect(Math.abs(e.yMax - top)).toBeLessThanOrEqual(1);
    expect(Math.abs(e.yMin - low)).toBeLessThanOrEqual(1);
  });
  it('has a sample line for every script', () => { expect(Object.values(SCRIPT_BY_ID).filter(s => !s.sample).map(s => s.id)).toEqual([]); });
});

describe('Type Tester text', () => {
  const chars = (s) => [...s.replace(/\u200B/g, '')].length;
  it('breaks lines at spaces and zero-width spaces, not at no-break spaces', () => {
    expect(wrapLines('from 100\u00A0km on', 8, chars)).toEqual(['from', '100\u00A0km', 'on']);
    expect(wrapLines('ខ្ញុំ\u200Bស្រលាញ់\u200Bភាសា', 7, chars)).toEqual(['ខ្ញុំ', 'ស្រលាញ់', 'ភាសា']);
  });
  it('makes no empty line of the spaces before a long word', () => {
    expect(wrapLines('  abcdefghijkl', 6, chars)).toEqual(['  abcd', 'efghij', 'kl']);
    expect(wrapLines('   abcd ef', 5, chars)).toEqual(['abcd', 'ef']);
  });
  it('gives capitals to quoted words but not to Georgian ones or after an apostrophe', () => {
    expect(applyCase('‘hello’ \'world\' don’t 3d', 'title')).toBe('‘Hello’ \'World\' Don’t 3d');
    expect(applyCase('გამარჯობა', 'title')).toBe('გამარჯობა');
  });
  it('leaves no control characters', () => { expect(plainText('a\tb\u000Bc\r\nd\u0001')).toBe('a b\nc\nd '); });
  it('reads sizes with px and counts what it leaves out', () => {
    expect(parseSizes('12px, 24 px 36')).toEqual([12, 24, 36]);
    expect(unusedSizes('12px, 24 px 36,')).toBe(0);
    expect(unusedSizes('12, big, 5000')).toBe(2);
  });
  it('knows rvrn is on, and turns ligatures off with letter spacing', () => {
    expect(featureString({ rvrn: 1 })).toBe('');
    expect(spacedFeatures('ss01=1', 0)).toBe('ss01=1');
    expect(spacedFeatures('ss01=1', 2)).toBe('liga=0 clig=0 ss01=1');
  });
  it('gives every script its own run and direction', () => {
    expect(splitScriptRuns('ꯃꯩ বাংলা').map(r => r.text)).toEqual(['ꯃꯩ ', 'বাংলা']);
    expect(splitScriptRuns('𐤀𐤁𐤂').map(r => r.rtl)).toEqual([true]);
    expect(splitScriptRuns('ᱚᱞ', false).map(r => r.rtl)).toEqual([false]);
  });
  it('drops the oldest measurement only, and those of closed fonts', () => {
    const { lines } = cacheFor(1); ['a', 'b', 'c'].forEach(k => cached(lines, k, () => k, 2));
    expect([...lines.keys()]).toEqual(['b', 'c']);
    forgetClosedFonts([2]);
    expect(cacheFor(1).lines.size).toBe(0);
  });
});

describe('Compare', () => {
  const blocks = [{ name: 'Capitals', start: 0x41, end: 0x5A }];
  it('lists the characters of the Other row', () => {
    const cps = new Set([0x41, 0x61, 0x2B]);
    const other = coverageByBlock(cps, cps, blocks).find(r => r.name === 'Other');
    expect(inBlock([...cps], other, blocks)).toEqual([0x61, 0x2B]);
  });
  it('measures widths at the chosen axis values', async () => {
    const light = await open(makeTestFontBuffer());
    const wide = { ...light, glyphs: light.glyphs.map(g => ({ ...g, advance: g.advance + 100 })) };
    const { project } = buildVariable([light, wide], { axes: [{ tag: 'wght', name: 'Weight', min: 400, default: 400, max: 700 }], locations: [{ wght: 400 }, { wght: 700 }], defaultIndex: 0, instances: [{ name: 'Regular', location: { wght: 400 } }] });
    const font = opentype.parse(compileProject(project));
    expect(widthDifferences(font, font, [0x41])[0].diff).toBe(0);
    expect(widthDifferences(font, font, [0x41], [null, { wght: 700 }])[0].diff).toBe(100);
  });
  it('reports the coverage of every font', () => {
    const entries = ['One', 'Two', 'Three'].map(name => ({ name, fileName: `${name}.ttf`, fontObj: makeTestFont() }));
    expect(compareReportCsv(entries, blocks)).toContain('Block,One characters,Two characters,Three characters,Only in One,Only in Two,Only in Three\nCapitals,3,3,3,,,');
    const json = JSON.parse(compareReportJson(entries, blocks));
    expect(json.compared).toEqual(['One', 'Two']);
    expect(json.blocksOfAll[0]).toEqual({ name: 'Capitals', counts: [3, 3, 3], only: [[], [], []] });
  });
});

describe('specimen and kerning', () => {
  it('opens the specimen of a font without a full alphabet with letters, in the chosen style', () => {
    const buffer = makeTestFontBuffer(); const fontObj = opentype.parse(buffer);
    const map = fontObj.tables.cmap.glyphIndexMap; [...'!"#$%&'].forEach((c) => { map[c.codePointAt(0)] = 4; });
    const html = buildSpecimenHtml({ fontEntry: { name: 'Test', buffer, fontObj }, coords: { wght: 700 } });
    expect(/<div class="hero f">([^<]*)</.exec(html)[1]).toMatch(/^A B V/);
    expect(html).toContain("font-variation-settings: 'wght' 700;");
  });

  // An sfnt with only a GPOS table: DFLT script, one kern feature, one pair lookup
  const gposFont = (subtables, cut = 0) => {
    const w = [];
    w.push(1, 0, 10, 30, 44); // header (5 words): script, feature and lookup lists
    w.push(1, 0x4446, 0x4C54, 8, 4, 0, 0, 0xFFFF, 1, 0); // script list, 20 bytes
    w.push(1, 0x6B65, 0x726E, 8, 0, 1, 0); // feature list, 14 bytes
    const at = []; let off = 6 + subtables.length * 2; subtables.forEach((s) => { at.push(off); off += s.length * 2; });
    w.push(1, 4, 2, 0, subtables.length, ...at, ...subtables.flat());
    const bytes = w.length * 2 - cut; const buffer = new ArrayBuffer(28 + bytes); const v = new DataView(buffer);
    v.setUint32(0, 0x00010000); v.setUint16(4, 1); [...'GPOS'].forEach((c, i) => v.setUint8(12 + i, c.charCodeAt(0)));
    v.setUint32(20, 28); v.setUint32(24, bytes);
    w.forEach((x, i) => { if (i * 2 + 2 <= bytes) v.setUint16(28 + i * 2, x & 0xFFFF); });
    return buffer;
  };
  // glyphs 2 = A, 3 = V, 4 = B, 7 = the unencoded ligature
  const pairs = (first, fmt, list) => [1, 12, fmt, 0, 1, 18, 1, 1, first, list.length, ...list.flat()];
  const font = opentype.parse(makeTestFontBuffer());
  const read = (buffer, kern = {}) => { font.kerningPairs = kern; return extractKerningPairs(font, buffer); };

  it('lets a pair without an advance end the lookup for that pair', () => {
    const placed = pairs(2, 1, [[3, 5]]); const kerned = pairs(2, 4, [[3, -80], [4, -40]]);
    expect(read(gposFont([kerned])).pairs.map(p => p.value)).toEqual([-80, -40]);
    expect(read(gposFont([placed, kerned])).pairs).toEqual([{ left: 2, right: 4, value: -40 }]);
  });
  it('leaves the old kern table out when GPOS has kerning, and says when GPOS is damaged', () => {
    expect(read(gposFont([pairs(7, 4, [[3, -80]])]), { '2,3': -10 }).pairs).toEqual([]);
    const cut = read(gposFont([pairs(2, 4, [[3, -80], [4, -40]])], 4), { '2,3': -10 });
    expect(cut).toMatchObject({ source: 'GPOS', partial: true, pairs: [{ left: 2, right: 3, value: -80 }] });
  });
});
