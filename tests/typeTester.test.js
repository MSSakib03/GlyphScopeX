import { describe, it, expect } from 'vitest';
import { safeCanvasScale, wrapLines, cleanTesterPrefs, TESTER_DEFAULTS, MAX_CANVAS_AREA, MAX_CANVAS_SIDE } from '../src/utils/typeTester';

// Every character 10 units wide
const measure = (s) => s.length * 10;

describe('safeCanvasScale', () => {
  it('keeps the wanted scale for a small canvas', () => {
    expect(safeCanvasScale(1000, 200, 3)).toBe(3);
  });
  it('lowers the scale so the canvas stays under the area limit', () => {
    const s = safeCanvasScale(6500, 420, 3);
    expect(s).toBeLessThan(3);
    expect(6500 * s * 420 * s).toBeLessThanOrEqual(MAX_CANVAS_AREA + 1);
  });
  it('lowers the scale so no side passes the side limit', () => {
    const s = safeCanvasScale(16000, 10, 4);
    expect(16000 * s).toBeLessThanOrEqual(MAX_CANVAS_SIDE);
  });
});

describe('wrapLines', () => {
  it('leaves a line that fits as it is', () => {
    expect(wrapLines('one two', 200, measure)).toEqual(['one two']);
  });
  it('wraps at spaces', () => {
    expect(wrapLines('one two three', 80, measure)).toEqual(['one two', 'three']);
  });
  it('keeps line breaks the user typed', () => {
    expect(wrapLines('a\nb c', 1000, measure)).toEqual(['a', 'b c']);
  });
  it('breaks a word that is wider than a whole line', () => {
    expect(wrapLines('abcdefgh', 30, measure)).toEqual(['abc', 'def', 'gh']);
  });
  it('keeps Bengali conjuncts and vowel signs together when breaking a word', () => {
    const lines = wrapLines('ক্ষণস্থায়ী', 30, (s) => Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(s)).length * 10);
    expect(lines.join('')).toBe('ক্ষণস্থায়ী');
    lines.forEach(l => expect(l.startsWith('্')).toBe(false));
  });
  it('does not wrap when there is no width to wrap to', () => {
    expect(wrapLines('one two three', 0, measure)).toEqual(['one two three']);
  });
});

describe('cleanTesterPrefs', () => {
  it('falls back to the defaults for nothing saved', () => {
    expect(cleanTesterPrefs(null)).toEqual(TESTER_DEFAULTS);
  });
  it('keeps valid values and drops wrong ones', () => {
    const p = cleanTesterPrefs({ fontSize: 72, align: 'right', fitMode: 'wrap', pngScale: 9, lineHeight: 'x', textColor: '#112233', viewMode: 'grid' });
    expect(p.fontSize).toBe(72);
    expect(p.align).toBe('right');
    expect(p.fitMode).toBe('wrap');
    expect(p.pngScale).toBe(TESTER_DEFAULTS.pngScale);
    expect(p.lineHeight).toBe(TESTER_DEFAULTS.lineHeight);
    expect(p.textColor).toBe('#112233');
    expect(p.viewMode).toBe(TESTER_DEFAULTS.viewMode);
  });
  it('drops a font size out of range', () => {
    expect(cleanTesterPrefs({ fontSize: 99999 }).fontSize).toBe(TESTER_DEFAULTS.fontSize);
  });
});

describe('Type Tester features, case and waterfall helpers', () => {
  it('builds feature strings only for choices that differ from the default', async () => {
    const { featureString, featureCss, featureOn, featureLabel, isShapingFeature } = await import('../src/utils/typeTester.js');
    const choices = { liga: 0, ss01: 1, kern: 1, smcp: 0 };
    expect(featureString(choices)).toBe('liga=0 ss01=1');
    expect(featureString(choices, new Set(['ss01']))).toBe('ss01=1');
    expect(featureCss(choices)).toBe("'liga' 0, 'ss01' 1");
    expect(featureOn('liga', {})).toBe(true);
    expect(featureOn('ss02', {})).toBe(false);
    expect(featureLabel('ss03')).toBe('Stylistic set 3');
    expect(featureLabel('ss03', 'Round dots')).toBe('Round dots');
    expect(featureLabel('onum')).toBe('Oldstyle figures');
    expect(isShapingFeature('akhn')).toBe(true);
    expect(isShapingFeature('liga')).toBe(false);
    expect(featureString({ 'a b;': 1 })).toBe('');
  });

  it('changes case and finds missing characters', async () => {
    const { applyCase, missingChars } = await import('../src/utils/typeTester.js');
    expect(applyCase('hello wORLD', 'upper')).toBe('HELLO WORLD');
    expect(applyCase('Hello', 'lower')).toBe('hello');
    expect(applyCase("the fox's den", 'title')).toBe("The Fox's Den");
    expect(applyCase('বাংলা text', 'title')).toBe('বাংলা Text');
    expect(applyCase('As typed', 'none')).toBe('As typed');
    expect(missingChars('ab c‌ক a', ch => ch === 'a' || ch === 'b')).toEqual(['c', 'ক']);
  });

  it('reads waterfall sizes and places rows of different sizes', async () => {
    const { parseSizes, rowBaselines } = await import('../src/utils/typeTester.js');
    expect(parseSizes('12, 16 24;0, -3, abc, 3000, 9.25')).toEqual([12, 16, 24, 9.3]);
    expect(parseSizes(Array(30).fill(10).join(','))).toHaveLength(20);
    const m = { ascent: 0.8, descent: 0.2 };
    const same = rowBaselines([10, 10, 10], 1.5, m);
    expect(same.baselines).toEqual([8, 23, 38]);
    expect(same.height).toBeCloseTo(40);
    const mixed = rowBaselines([10, 40], 1, m);
    // At least the descent of the small row and the ascent of the big one
    expect(mixed.baselines[1] - mixed.baselines[0]).toBeCloseTo(34);
    expect(rowBaselines([], 1, m).height).toBe(0);
  });

  it('keeps only valid saved values for the new settings', async () => {
    const { cleanTesterPrefs } = await import('../src/utils/typeTester.js');
    const out = cleanTesterPrefs({ letterSpacing: 12, features: { liga: 0, ss01: 1, bad: 1, kern: 5 }, textCase: 'upper', viewMode: 'waterfall', waterfallSizes: '10, 20', showGuides: true });
    expect(out.letterSpacing).toBe(12);
    expect(out.features).toEqual({ liga: 0, ss01: 1 });
    expect(out.textCase).toBe('upper');
    expect(out.viewMode).toBe('waterfall');
    expect(out.waterfallSizes).toBe('10, 20');
    expect(out.showGuides).toBe(true);
    const bad = cleanTesterPrefs({ letterSpacing: 9999, features: [1], textCase: 'shout' });
    expect(bad.letterSpacing).toBe(0);
    expect(bad.features).toEqual({});
    expect(bad.textCase).toBe('none');
  });
});

describe('colour font check', () => {
  it('finds COLR, CBDT, sbix or SVG tables', async () => {
    const { isColorFont } = await import('../src/utils/typeTester.js');
    const { makeTestFontBuffer } = await import('./fixture.js');
    expect(isColorFont(makeTestFontBuffer())).toBe(false);
    const fake = new Uint8Array(12 + 16);
    new DataView(fake.buffer).setUint16(4, 1);
    fake.set([...'COLR'].map(c => c.charCodeAt(0)), 12);
    expect(isColorFont(fake.buffer)).toBe(true);
    expect(isColorFont(new ArrayBuffer(2))).toBe(false);
  });
});

describe('canvas size preference', () => {
  it('wraps to the page width by default', () => {
    expect(TESTER_DEFAULTS.fitMode).toBe('page');
  });
  it('moves the old saved default to the new one', () => {
    expect(cleanTesterPrefs({ fitMode: 'together' }).fitMode).toBe('page');
  });
  it('keeps a choice saved by this version', () => {
    expect(cleanTesterPrefs({ v: 2, fitMode: 'together' }).fitMode).toBe('together');
    expect(cleanTesterPrefs({ fitMode: 'wrap' }).fitMode).toBe('wrap');
  });
});

describe('feature tags that can be toggled', () => {
  it('leaves out private tags with spaces, which HarfBuzz could not be given', async () => {
    const { isToggleableFeature, featureString } = await import('../src/utils/typeTester.js');
    expect(isToggleableFeature('liga')).toBe(true);
    expect(isToggleableFeature('ss01')).toBe(true);
    expect(isToggleableFeature('RQD ')).toBe(false);
    expect(isToggleableFeature('')).toBe(false);
    expect(featureString({ 'RQD ': 1, dlig: 1 })).toBe('dlig=1');
  });
});

describe('word spacing, language and background preferences', () => {
  it('keeps valid values and drops the rest', () => {
    const ok = cleanTesterPrefs({ wordSpacing: 25, language: 'sr', bgColor: '#fafafa' });
    expect(ok.wordSpacing).toBe(25);
    expect(ok.language).toBe('sr');
    expect(ok.bgColor).toBe('#fafafa');
    const bad = cleanTesterPrefs({ wordSpacing: 5000, language: 'xx-evil', bgColor: 'red' });
    expect(bad.wordSpacing).toBe(TESTER_DEFAULTS.wordSpacing);
    expect(bad.language).toBe('');
    expect(bad.bgColor).toBe(null);
  });
});
