import { describe, it, expect } from 'vitest';
import { getHarfBuzz, layoutLine, fontFeatures, linePathData, shapeToPath } from '../src/utils/hb.js';
import { makeTestFontBuffer } from './fixture.js';

describe('HarfBuzz line layout for the Type Tester', () => {
  it('applies or turns off ligatures as asked', async () => {
    const hb = await getHarfBuzz();
    const buffer = makeTestFontBuffer({ kerning: false });
    const on = layoutLine(hb, buffer, 'fi', { fontSize: 1000 });
    expect(on.glyphs.map(g => g.id)).toEqual([7]);
    expect(on.width).toBeCloseTo(600);
    const off = layoutLine(hb, buffer, 'fi', { fontSize: 1000, features: 'liga=0' });
    expect(off.glyphs.map(g => g.id)).toEqual([5, 6]);
    expect(off.width).toBeCloseTo(650);
  });

  it('adds letter spacing between characters but not after the last one', async () => {
    const hb = await getHarfBuzz();
    const buffer = makeTestFontBuffer({ kerning: false });
    const plain = layoutLine(hb, buffer, 'AB', { fontSize: 100 });
    const spaced = layoutLine(hb, buffer, 'AB', { fontSize: 100, letterSpacing: 10 });
    expect(spaced.width).toBeCloseTo(plain.width + 10);
    expect(spaced.glyphs[1].x).toBeCloseTo(plain.glyphs[1].x + 10);
    // A ligature is one cluster: no spacing inside it
    const lig = layoutLine(hb, buffer, 'fi', { fontSize: 1000, letterSpacing: 50 });
    expect(lig.width).toBeCloseTo(600);
  });

  it('adds word spacing after spaces only, and takes a language', async () => {
    const hb = await getHarfBuzz();
    const buffer = makeTestFontBuffer({ kerning: false });
    const plain = layoutLine(hb, buffer, 'A B A', { fontSize: 100 });
    const spaced = layoutLine(hb, buffer, 'A B A', { fontSize: 100, wordSpacing: 20 });
    expect(spaced.width).toBeCloseTo(plain.width + 40);
    expect(spaced.glyphs[2].x).toBeCloseTo(plain.glyphs[2].x + 20);
    // A trailing space adds nothing, as with letter spacing
    expect(layoutLine(hb, buffer, 'A ', { fontSize: 100, wordSpacing: 20 }).width).toBeCloseTo(layoutLine(hb, buffer, 'A ', { fontSize: 100 }).width);
    expect(layoutLine(hb, buffer, 'AB', { fontSize: 100, language: 'tr' }).width).toBeCloseTo(layoutLine(hb, buffer, 'AB', { fontSize: 100 }).width);
  });

  it('lists the font\'s features and draws outlines', async () => {
    const hb = await getHarfBuzz();
    const buffer = makeTestFontBuffer({ kerning: false });
    expect(fontFeatures(hb, buffer).map(f => f.tag)).toContain('liga');
    const layout = layoutLine(hb, buffer, 'B', { fontSize: 100 });
    const d = linePathData(hb, buffer, layout, { fontSize: 100, x: 10, baselineY: 100 });
    expect(d).toMatch(/^M/);
    expect(d).toContain('20 100'); // left edge of the box at x 10 + 100 units * 0.1
    const shaped = await shapeToPath(buffer, 'AB', { fontSize: 100, letterSpacing: 5, align: 'center', x: 0 });
    expect(shaped.width).toBeCloseTo(125);
  });
});
