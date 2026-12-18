import { describe, it, expect } from 'vitest';
import {
  codepointsOf, splitSets, coverageByBlock, matchScales, glyphMeasures, glyphForCodepoint,
  cleanComparePrefs, COMPARE_DEFAULTS, compareReportCsv, compareReportJson, toCsv,
} from '../src/utils/compare';
import { pageOfLocation, addressForPage } from '../src/utils/route';
import { makeTestFont } from './fixture';

const blocks = [
  { name: 'Basic Latin', start: 0x0000, end: 0x007f },
  { name: 'Latin-1 Supplement', start: 0x0080, end: 0x00ff },
];
const loc = (pathname, hash = '', protocol = 'https:', search = '') => ({ pathname, hash, protocol, search });

describe('compare utils', () => {
  it('lists mapped characters and leaves the missing-glyph box out', () => {
    expect([...codepointsOf(makeTestFont())].sort((a, b) => a - b)).toEqual([32, 65, 66, 86, 102, 105]);
    expect(codepointsOf(null).size).toBe(0);
  });

  it('splits two sets three ways', () => {
    expect(splitSets(new Set(['a', 'b']), new Set(['b', 'c']))).toEqual({ onlyA: ['a'], onlyB: ['c'], both: ['b'] });
  });

  it('counts coverage per block, with what each font lacks', () => {
    const rows = coverageByBlock(new Set([65, 66, 0xe9]), new Set([65, 67]), blocks);
    expect(rows.map(r => r.name)).toEqual(['Basic Latin', 'Latin-1 Supplement']);
    expect(rows[0]).toMatchObject({ a: 2, b: 2, onlyA: [66], onlyB: [67] });
    expect(rows[1]).toMatchObject({ a: 1, b: 0, onlyA: [0xe9], onlyB: [] });
    expect(coverageByBlock(new Set([65]), new Set(), [])).toEqual([]);
  });

  it('sets every font at one size when matching the em', () => {
    const f = makeTestFont();
    expect(matchScales([f, f], 'em')).toEqual([1, 1]);
    expect(matchScales([], 'x')).toEqual([]);
  });

  it('measures a glyph on a 1000-unit em', () => {
    const f = makeTestFont();
    const m = glyphMeasures(f, glyphForCodepoint(f, 65));
    expect(m.advance).toBe(f.glyphs.get(f.charToGlyphIndex('A')).advanceWidth);
    expect(m.contours).toBeGreaterThan(0);
    expect(glyphForCodepoint(f, 0x4e00)).toBeNull();
    expect(glyphMeasures(f, null)).toBeNull();
  });

  it('cleans saved settings', () => {
    expect(cleanComparePrefs(null)).toEqual({ ...COMPARE_DEFAULTS });
    const p = cleanComparePrefs({ mode: 'glyphs', size: 9999, layout: 'nope', guides: false, text: 'x'.repeat(3000) });
    expect(p.mode).toBe('glyphs');
    expect(p.size).toBe(240);
    expect(p.layout).toBe(COMPARE_DEFAULTS.layout);
    expect(p.guides).toBe(false);
    expect(p.text.length).toBe(2000);
    expect(cleanComparePrefs({ blockOrder: 'gap' }).blockOrder).toBe('gap');
    expect(cleanComparePrefs({ blockOrder: 'size' }).blockOrder).toBe('unicode');
  });

  it('quotes CSV cells that need it', () => {
    expect(toCsv([['a', 'b,c', 'd"e']])).toBe('a,"b,c","d""e"');
  });

  it('writes CSV and JSON reports', () => {
    const a = { name: 'A', fileName: 'a.ttf', fontObj: makeTestFont() };
    const b = { name: 'B', fileName: 'b.ttf', fontObj: makeTestFont({ kerning: true }) };
    const csv = compareReportCsv([a, b], blocks);
    expect(csv).toContain('Coverage by Unicode block');
    expect(csv).toContain('Basic Latin');
    const json = JSON.parse(compareReportJson([a, b], blocks));
    expect(json.fonts).toHaveLength(2);
    expect(json.characters.onlyA).toEqual([]);
    expect(JSON.parse(compareReportJson([a], blocks)).characters).toBeUndefined();
  });
});

describe('page addresses', () => {
  it('reads the page from a path or a hash', () => {
    expect(pageOfLocation(loc('/compare'))).toBe('compare');
    expect(pageOfLocation(loc('/compare/'))).toBe('compare');
    expect(pageOfLocation(loc('/typetester'))).toBe('tester');
    expect(pageOfLocation(loc('/'))).toBeNull();
    expect(pageOfLocation(loc('/app/index.html', '#compare', 'file:'))).toBe('compare');
    expect(pageOfLocation(loc('/compare', '', 'file:'))).toBeNull();
    expect(pageOfLocation(null)).toBeNull();
  });

  it('builds a page address and keeps the query', () => {
    expect(addressForPage(loc('/', '', 'https:', '?x=1'), 'compare')).toBe('/compare?x=1');
    expect(addressForPage(loc('/compare'), null)).toBe('/');
    expect(addressForPage(loc('/a/index.html', '', 'file:'), 'compare')).toBe('/a/index.html#compare');
  });
});

describe('compare summaries', () => {
  it('lists the key differences, biggest news first', async () => {
    const { keyDifferences } = await import('../src/utils/compare');
    const items = keyDifferences({
      names: ['Alpha', 'Beta'], onlyA: 2, onlyB: 5, widthRatio: 0.91,
      metrics: [{ upm: 1000, xHeight: 500, capHeight: 700, weightClass: 400 }, { upm: 2000, xHeight: 1100, capHeight: 1400, weightClass: 700 }],
      features: [new Set(['kern', 'liga']), new Set(['kern', 'ss01'])], scripts: [new Set(['latn']), new Set(['latn', 'beng'])], axes: [['wght'], []],
    });
    expect(items.map(i => i.id)).toEqual(['onlyB', 'onlyA', 'width', 'xHeight', 'weight', 'featA', 'featB', 'scrB', 'variable']);
    expect(items[2].text).toBe('Beta sets 9.0% narrower than Alpha in shared Latin letters.');
    expect(items[3].text).toContain('10.0% taller');
    expect(items.find(i => i.id === 'variable').text).toBe('Alpha is a variable font (wght); Beta is static.');
  });
  it('says when the characters are the same', async () => {
    const { keyDifferences } = await import('../src/utils/compare');
    expect(keyDifferences({ names: ['A', 'B'] }).map(i => i.id)).toEqual(['sameChars']);
  });
  it('picks a sample both fonts can draw', async () => {
    const { sharedSample } = await import('../src/utils/compare');
    const latin = Array.from('Hamburgefonstiv').map(c => c.codePointAt(0));
    expect(sharedSample(latin)).toBe('Hamburgefonstiv');
    expect(sharedSample([0x995, 0x996, 0x9BE, 0x997])).toBe('কখগ');
  });
});
