import { describe, it, expect } from 'vitest';
import { boundsOfKeys, keyOf } from '../src/fontlab/editorOps';
import { scaleFromMiddle } from '../src/fontlab/engine/canvasOps';
import { atWidth, inWidths, steadyWord, toWidth, widthRange } from '../src/studio/sliderScale';

const on = (x, y) => ({ x, y, on: true }); const h = (x, y) => ({ x, y, on: false, cubic: true });
// a bulge: a level line and one curve over it whose handles stand at 400 while the ink reaches 300
const bulge = [on(0, 0), h(0, 400), h(200, 400), on(200, 0)];
const square = [on(0, 0), on(100, 0), on(100, 100), on(0, 100)];
const all = (c, ci = 0) => new Set(c.map((_, i) => keyOf(ci, i)));

describe('the size of a selection', () => {
  it('is the size of the ink, not of the handles', () => { expect(boundsOfKeys([bulge], all(bulge))).toEqual({ xMin: 0, xMax: 200, yMin: 0, yMax: 300 }); });
  it('of points alone is where they lie', () => { expect(boundsOfKeys([bulge], new Set(['0:0', '0:3']))).toEqual({ xMin: 0, xMax: 200, yMin: 0, yMax: 0 }); });
  it('of one handle is where the handle is', () => { expect(boundsOfKeys([bulge], new Set(['0:1']))).toEqual({ xMin: 0, xMax: 0, yMin: 400, yMax: 400 }); });
  it('counts the bulge of a curve chosen with its handles in a longer contour', () => { const c = [...bulge, on(200, -50), on(0, -50)]; expect(boundsOfKeys([c], new Set(['0:0', '0:1', '0:2', '0:3'])).yMax).toBe(300); });
  it('is null when nothing is chosen', () => { expect(boundsOfKeys([bulge], new Set())).toBeNull(); expect(boundsOfKeys([bulge], new Set(['4:0']))).toBeNull(); });
});

describe('the Scale tool', () => {
  const box = { xMin: 0, xMax: 100, yMin: 0, yMax: 100 };
  it('does not jump when the drag begins near the middle', () => {
    const res = scaleFromMiddle([square], all(square), box, { x: 51, y: 50 }, { x: 91, y: 50 }, { px: 1 });
    expect(res.sx).toBeGreaterThan(1.5); expect(res.sx).toBeLessThan(2.5); expect(res.sx).toBe(res.sy);
  });
  it('follows the hand from a corner', () => {
    const res = scaleFromMiddle([square], all(square), box, { x: 100, y: 100 }, { x: 150, y: 150 }, { px: 0.1 });
    expect(res.sx).toBeCloseTo(2); expect(res.contours[0][2]).toMatchObject({ x: 150, y: 150 });
  });
  it('sizes width and height apart when the proportions are not kept; a drag level with the middle leaves the height', () => {
    const res = scaleFromMiddle([square], all(square), box, { x: 100, y: 50 }, { x: 125, y: 90 }, { keepRatio: false, px: 0.1 });
    expect(res.sx).toBeCloseTo(1.5); expect(res.sy).toBe(1);
  });
  it('never turns a shape into nothing', () => { expect(scaleFromMiddle([square], all(square), box, { x: 100, y: 100 }, { x: 50, y: 50 }).sx).toBeGreaterThan(0); });
});

describe('the scales of the sliders', () => {
  it('one limit for the field, the slider and the keys', () => {
    const { least, most } = widthRange(1000); expect([least, most]).toEqual([2, 500]);
    expect(toWidth(0, least, most)).toBe(least); expect(toWidth(200, least, most)).toBe(most); expect(atWidth(least, least, most)).toBe(0); expect(atWidth(most, least, most)).toBe(200);
    expect(inWidths(9000, 1000)).toBe(500); expect(inWidths(-4, 1000, 4)).toBe(4);
  });
  it('is fine where strokes are thin', () => { expect(toWidth(atWidth(60, 2, 500), 2, 500)).toBeGreaterThanOrEqual(58); expect(toWidth(atWidth(60, 2, 500), 2, 500)).toBeLessThanOrEqual(62); expect(toWidth(71, 2, 500) - toWidth(70, 2, 500)).toBeLessThanOrEqual(2); });
  it('says steadying in words', () => { expect([0, 1, 3, 5, 9, 10].map(steadyWord)).toEqual(['Off', 'A little', 'Some', 'Much', 'Most', 'Most']); });
});
