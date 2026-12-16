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
