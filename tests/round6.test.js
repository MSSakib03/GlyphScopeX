import { describe, it, expect } from 'vitest';
import { takeStoredEdits } from '../src/utils/fontEdits';
import { plural, sanitizeFileName } from '../src/utils/utils';

const fvar = { axes: [{ tag: 'wght', minValue: 100, defaultValue: 400, maxValue: 900 }] };
const makeFont = () => ({
  id: 'f1', fileName: 'A.ttf', fileSize: 10, sourceFormat: '',
  fontObj: { tables: { fvar } },
  glyphs: [{ index: 1 }, { index: 2 }, { index: 3 }],
});

describe('edits kept for a font opened again', () => {
  it('brings back changes, fixes, removed glyphs and the axis positions', () => {
    const f = makeFont();
    const edits = new Map([['A.ttf|10|', { overrides: { 2: { scale: 0.5 } }, history: [2], removed: [3], variations: { wght: 2000, wdth: 80 } }]]);
    const { overrides, fixes, axes } = takeStoredEdits([f], edits);
    expect(overrides).toEqual([['f1', { 2: { scale: 0.5 } }]]);
    expect(fixes[0][1]).toEqual(new Set([2]));
    expect(axes).toEqual([['f1', { wght: 900 }]]);
    expect(f.glyphs.map(g => g.index)).toEqual([1, 2]);
    expect(f.removed.map(g => g.index)).toEqual([3]);
  });

  it('leaves a font with nothing stored alone', () => {
    const f = makeFont();
    expect(takeStoredEdits([f], new Map())).toEqual({ overrides: [], fixes: [], axes: [] });
    expect(f.glyphs).toHaveLength(3);
  });
});

describe('counts in messages', () => {
  it('uses the singular for one and group separators for big numbers', () => {
    expect(plural(1, 'glyph')).toBe('1 glyph');
    expect(plural(0, 'glyph')).toBe('0 glyphs');
    expect(plural(12345, 'glyph')).toBe(`${(12345).toLocaleString()} glyphs`);
    expect(plural(2, 'box', 'boxes')).toBe('2 boxes');
  });
  it('does not make hidden files', () => {
    expect(sanitizeFileName('..hidden.ttf')).toBe('hidden.ttf');
  });
});

import { parseFontBuffer, renameSfnt, generateCSS, webfontFileBase } from '../src/utils/utils';
import { makeTestFontBuffer } from './fixture';

describe('webfont names per style', () => {
  it('adds the style to file names unless it is Regular', () => {
    expect(webfontFileBase(parseFontBuffer(renameSfnt(makeTestFontBuffer(), 'Foo Sans', 'Bold Italic')))).toBe('FooSans-BoldItalic');
    expect(webfontFileBase(parseFontBuffer(renameSfnt(makeTestFontBuffer(), 'Foo Sans', 'Regular')))).toBe('FooSans');
  });
  it('gives the CSS class the face weight and style', () => {
    const font = parseFontBuffer(makeTestFontBuffer());
    const cls = generateCSS(font, 'x').split('/* 2.')[1];
    expect(cls).toMatch(/font-weight: \d+;/);
    expect(cls).toMatch(/font-style: (normal|italic);/);
  });
});

import { applyCase } from '../src/utils/typeTester';
import { splitScriptRuns, isRtlParagraph } from '../src/utils/scriptRuns';

describe('round 8', () => {
  it('uses the language rules for case', () => {
    expect(applyCase('istanbul', 'upper', 'tr')).toBe('İSTANBUL');
    expect(applyCase('IŞIK', 'lower', 'tr')).toBe('ışık');
    expect(applyCase('istanbul', 'upper', '')).toBe('ISTANBUL');
  });
  it('keeps a wrapped line in its paragraph direction', () => {
    expect(isRtlParagraph('مرحبا iPhone')).toBe(true);
    expect(isRtlParagraph('iPhone مرحبا')).toBe(false);
    const runs = splitScriptRuns('iPhone جديد', true);
    expect(runs.find(r => /iPhone/.test(r.text)).level).toBe(2);
  });
  it('knows right-to-left Adlam', () => {
    expect(isRtlParagraph('𞤀𞤣𞤤𞤢𞤥')).toBe(true);
  });
});

import { cleanTesterPrefs } from '../src/utils/typeTester';

describe('round 9', () => {
  it('keeps the Type Tester "shrink wide previews" choice', () => {
    expect(cleanTesterPrefs({ fitPreview: true }).fitPreview).toBe(true);
    expect(cleanTesterPrefs({}).fitPreview).toBe(false);
  });
});
