import { describe, it, expect } from 'vitest';
import { computeGlyphLayout, DEFAULT_SETTINGS, isGlyphClipping, parseFontBuffer, applyPositioning, positionOffset } from '../src/utils/utils';
import { makeTestFontBuffer } from './fixture';

const font = parseFontBuffer(makeTestFontBuffer());
const fontMetrics = { ascender: font.ascender, descender: font.descender, unitsPerEm: font.unitsPerEm };
const entry = (ch) => {
  const index = font.charToGlyphIndex(ch);
  const glyph = font.glyphs.get(index);
  return { index, glyph, unicode: glyph.unicode, name: glyph.name, unicodeName: ch, fontMetrics };
};
const base = { ...DEFAULT_SETTINGS, positioning: 'baseline', translateX: 0, translateY: positionOffset('baseline') };

describe('Base positioning', () => {
  it('puts the baseline at three quarters of the canvas at any size', () => {
    for (const size of [24, 32, 100, 512]) {
      const layout = computeGlyphLayout(entry('B'), { ...base, canvasWidth: size, canvasHeight: size });
      expect(layout.yPos).toBeCloseTo(size * 0.75, 5);
    }
  });
  it('keeps a capital letter inside a 24 px canvas', () => {
    expect(isGlyphClipping(entry('B'), { ...base, canvasWidth: 24, canvasHeight: 24 })).toBe(false);
  });
});

describe('applyPositioning', () => {
  const global = { ...base };
  it('moves the shared Move Y and the glyphs that follow the shared positioning by the same step', () => {
    const overrides = { 3: { translateX: 4, translateY: 15, dragFrom: { translateX: 0, translateY: 10 } }, 4: { positioning: 'metrics', translateY: 2 } };
    const out = applyPositioning({ global, overrides, mode: 'center' });
    expect(out.global).toMatchObject({ positioning: 'center', translateY: 0 });
    expect(out.overrides[3]).toEqual({ translateX: 4, translateY: 5, dragFrom: { translateX: 0, translateY: 0 } });
    expect(out.overrides[4]).toBe(overrides[4]); // a positioning of its own: not touched
  });
  it('keeps the visible move of each selected glyph', () => {
    const overrides = { 1: { translateY: 15, dragFrom: { translateX: undefined, translateY: undefined } } };
    const out = applyPositioning({ global, overrides, indices: [1, 2], mode: 'center' });
    expect(out.overrides[1]).toMatchObject({ positioning: 'center', translateY: 5 });
    expect(out.overrides[1].dragFrom.translateY).toBe(0); // Reset brings it back to the centre, as it was at the baseline
    expect(out.overrides[2]).toEqual({ positioning: 'center', translateY: 0 });
    expect(out.global).toBe(global);
  });
  it('round-trips back to Base', () => {
    const a = applyPositioning({ global, overrides: {}, indices: [7], mode: 'metrics' });
    const b = applyPositioning({ global, overrides: a.overrides, indices: [7], mode: 'baseline' });
    expect(b.overrides[7]).toEqual({ positioning: 'baseline', translateY: 10 });
  });
});

describe('applyPositioning after a drag from the shared settings', () => {
  it('writes in the shared Move Y, so Reset Position returns the glyph to the new mode’s rest', () => {
    const global = { ...DEFAULT_SETTINGS, positioning: 'baseline', translateY: 10 };
    // Dragged 10 px down from the shared settings: dragFrom holds no Move Y of its own
    const overrides = { 5: { translateX: 0, translateY: 20, dragFrom: { translateX: undefined, translateY: undefined } } };
    const out = applyPositioning({ global, overrides, indices: [5], mode: 'center' });
    expect(out.overrides[5]).toMatchObject({ positioning: 'center', translateY: 10, dragFrom: { translateY: 0 } });
  });
});
