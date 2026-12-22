import { describe, it, expect } from 'vitest';
import { setMeta } from '../src/fontlab/engine/source';
import { setSpacing } from '../src/fontlab/engine/edits';
import { hasStartWidth } from '../src/studio/ghost';

const box = [{ x: 100, y: 0, on: true }, { x: 300, y: 0, on: true }, { x: 300, y: 500, on: true }, { x: 100, y: 500, on: true }];
const font = () => ({ upm: 1000, glyphs: [{ name: 'a', unicodes: [97], contours: [box], components: null, advance: 550 }] });

describe('the pale letter to draw over', () => {
  it('is remembered with the glyph, at the origin too', () => {
    expect(setMeta(font(), [0], { guide: { x: 0 } }).glyphs[0].meta.guide).toEqual({ x: 0 });
  });
  it('moves with the letter when the left side changes', () => {
    const p = setSpacing(setMeta(font(), [0], { guide: { x: 0 } }), 0, { lsb: 140 });
    expect(p.glyphs[0].contours[0][0].x).toBe(140);
    expect(p.glyphs[0].meta.guide.x).toBe(40);
  });
  it('gives its width only to a glyph nobody has set the width of', () => {
    const p = font();
    expect(hasStartWidth(p, p.glyphs[0])).toBe(true);
    expect(hasStartWidth(p, { ...p.glyphs[0], advance: 612 })).toBe(false);
  });
});