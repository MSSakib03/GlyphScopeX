import { describe, it, expect } from 'vitest';
import { DEFAULT_SETTINGS, isGlyphClipping, clippedSides, glyphOverflow, fitScale, moveInside, parseFontBuffer } from '../src/utils/utils';
import { startClipSession, advanceClipSession, addToClipHistory, earlierFixes, withoutIndices } from '../src/utils/clipSession';
import { makeTestFontBuffer } from './fixture';

const font = parseFontBuffer(makeTestFontBuffer());
const fontMetrics = { ascender: font.ascender, descender: font.descender, unitsPerEm: font.unitsPerEm };
const entry = (ch) => {
  const index = font.charToGlyphIndex(ch);
  const glyph = font.glyphs.get(index);
  return { index, glyph, unicode: glyph.unicode, name: glyph.name, unicodeName: '', fontMetrics };
};
const B = entry('B');

describe('clipped sides', () => {
  it('names no side for a glyph that fits', () => {
    expect(clippedSides(B, DEFAULT_SETTINGS)).toEqual([]);
    const o = glyphOverflow(B, DEFAULT_SETTINGS);
    expect(Object.values(o).every(v => v === 0)).toBe(true);
  });
  it('names the side a moved glyph runs off', () => {
    expect(clippedSides(B, { ...DEFAULT_SETTINGS, translateX: 80 })).toEqual(['right']);
    expect(clippedSides(B, { ...DEFAULT_SETTINGS, translateX: -80 })).toEqual(['left']);
  });
  it('follows a horizontal flip', () => {
    expect(clippedSides(B, { ...DEFAULT_SETTINGS, translateX: 80, flipH: true })).toEqual(['left']);
  });
  it('agrees with the clipping check', () => {
    for (const st of [DEFAULT_SETTINGS, { ...DEFAULT_SETTINGS, scale: 4 }, { ...DEFAULT_SETTINGS, rotate: 45, scale: 1.2 }]) {
      expect(clippedSides(B, st).length > 0).toBe(isGlyphClipping(B, st));
    }
  });
});

describe('fit scale', () => {
  it('keeps the scale of a glyph that fits', () => {
    expect(fitScale(B, DEFAULT_SETTINGS)).toBe(DEFAULT_SETTINGS.scale);
  });
  it('finds the largest scale that fits', () => {
    const st = { ...DEFAULT_SETTINGS, scale: 4 };
    const scale = fitScale(B, st);
    expect(scale).toBeGreaterThan(0.1);
    expect(scale).toBeLessThan(4);
    expect(isGlyphClipping(B, { ...st, scale })).toBe(false);
    expect(isGlyphClipping(B, { ...st, scale: scale + 0.02 })).toBe(true);
  });
  it('gives up on a glyph that sits outside the canvas', () => {
    expect(fitScale(B, { ...DEFAULT_SETTINGS, translateX: 500 })).toBeNull();
  });
});

describe('clipping session', () => {
  const set = (...a) => new Set(a);
  it('moves glyphs that stop clipping to the fixed list, newest last', () => {
    let s = startClipSession('f1', set(1, 2, 3));
    let r = advanceClipSession(s, set(1, 3));
    expect(r.newlyFixed).toEqual([2]);
    s = r.session;
    r = advanceClipSession(s, set(3));
    expect(r.newlyFixed).toEqual([1]);
    expect(r.session.fixed).toEqual([2, 1]);
  });
  it('returns the same session when nothing changed', () => {
    const clip = set(1);
    const s = startClipSession('f1', clip);
    expect(advanceClipSession(s, clip).session).toBe(s);
  });
  it('puts a glyph back when it clips again, and fixes it again later', () => {
    let s = advanceClipSession(startClipSession('f1', set(1, 2)), set(1)).session;
    s = advanceClipSession(s, set(1, 2)).session;
    expect(s.fixed).toEqual([]);
    const r = advanceClipSession(s, set(1));
    expect(r.newlyFixed).toEqual([2]);
  });
  it('takes in glyphs that start clipping during the visit', () => {
    let s = advanceClipSession(startClipSession('f1', set(1)), set(1, 5)).session;
    const r = advanceClipSession(s, set(1));
    expect(r.newlyFixed).toEqual([5]);
  });
  it('keeps every fix per font and shows the earlier ones apart', () => {
    let h = new Map();
    h = addToClipHistory(h, 'f1', [2, 4]);
    expect(addToClipHistory(h, 'f1', [2])).toBe(h);
    h = addToClipHistory(h, 'f1', [6]);
    h = addToClipHistory(h, 'f2', [9]);
    const session = { fixed: [6] };
    expect(earlierFixes(h, 'f1', session, set(4)).sort()).toEqual([2]);
    expect(earlierFixes(h, 'f2', null, set())).toEqual([9]);
    expect(earlierFixes(h, 'f3', null, set())).toEqual([]);
  });
  it('drops indices from a selection', () => {
    const sel = set(1, 2, 3);
    expect(withoutIndices(sel, [9])).toBe(sel);
    expect([...withoutIndices(sel, [2])]).toEqual([1, 3]);
  });
});

describe('move inside', () => {
  it('leaves a glyph that fits where it is', () => {
    expect(moveInside(B, DEFAULT_SETTINGS)).toEqual({ translateX: DEFAULT_SETTINGS.translateX, translateY: DEFAULT_SETTINGS.translateY });
  });
  it('moves a glyph back inside without changing its size', () => {
    for (const st of [
      { ...DEFAULT_SETTINGS, translateX: 80 },
      { ...DEFAULT_SETTINGS, translateX: -80 },
      { ...DEFAULT_SETTINGS, translateY: 90 },
      { ...DEFAULT_SETTINGS, translateX: 80, flipH: true },
      { ...DEFAULT_SETTINGS, translateX: 70, translateY: -60, rotate: 30 },
      { ...DEFAULT_SETTINGS, translateY: 70, flipV: true, rotate: 90 },
    ]) {
      expect(isGlyphClipping(B, st)).toBe(true);
      const move = moveInside(B, st);
      expect(move).not.toBeNull();
      expect(isGlyphClipping(B, { ...st, ...move })).toBe(false);
    }
  });
  it('moves only as far as needed', () => {
    const st = { ...DEFAULT_SETTINGS, translateX: 80 };
    const move = moveInside(B, st);
    expect(move.translateX).toBeLessThan(80);
    expect(isGlyphClipping(B, { ...st, translateX: move.translateX + 3 })).toBe(true);
  });
  it('gives up when the glyph is too big for the canvas', () => {
    expect(moveInside(B, { ...DEFAULT_SETTINGS, scale: 6 })).toBeNull();
  });
});
