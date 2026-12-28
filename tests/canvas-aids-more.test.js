import { describe, it, expect } from 'vitest';
import { alongOf, footOn, guideOfTwo, guideThrough, isSlanted, nearestSlanted, startAngle, turnTo } from '../src/fontlab/engine/slantedGuides';
import { guidesOf, nuqtaGrid, slantLines } from '../src/fontlab/engine/writingGuides';
import { besideModel, mendOdd, modelStem, oddPlaces } from '../src/fontlab/engine/oddOnes';
import { swipeOf } from '../src/studio/useSwipe';

const bar = (x0, y0, x1, y1) => [{ x: x0, y: y0, on: true }, { x: x0, y: y1, on: true }, { x: x1, y: y1, on: true }, { x: x1, y: y0, on: true }];
const wide = (c) => Math.max(...c.map(p => p.x)) - Math.min(...c.map(p => p.x));

describe('a guide at an angle', () => {
  it('goes through two points, and is caught where it is nearest', () => {
    const gd = guideOfTwo({ x: 0, y: 0 }, { x: 100, y: 100 }); expect(gd).toEqual({ through: [0, 0], angle: 45 }); expect(guideOfTwo({ x: 5, y: 5 }, { x: 5, y: 5 })).toBe(null);
    expect(footOn(gd, { x: 0, y: 100 }).x).toBeCloseTo(50); expect(nearestSlanted([{ y: 3 }, null, gd], { x: 48, y: 52 }, 5).i).toBe(2); expect(nearestSlanted([gd], { x: 0, y: 100 }, 5)).toBe(null);
  });
  it('is turned to a place, freely or in steps, and is always between 0 and 180', () => {
    const gd = guideThrough(10, 10, 258); expect(gd.angle).toBe(78); expect(turnTo(gd, { x: 10, y: 90 }).angle).toBe(90); expect(turnTo(gd, { x: -90, y: 10 }).angle).toBe(0); expect(turnTo(gd, { x: 40, y: 90 }, 15).angle).toBe(75);
    expect(alongOf(guideThrough(0, 0, 90))[1]).toBeCloseTo(1); expect(isSlanted({ y: 5 })).toBe(false); expect(isSlanted(gd)).toBe(true);
  });
  it('starts at the slant of the font', () => { expect(startAngle(-9)).toBe(81); expect(startAngle(0)).toBe(78); });
});
describe('lines to write by', () => {
  it('lean as the letter does and stay in the box', () => {
    const box = { x0: 0, y0: -200, x1: 500, y1: 700 }; const l = slantLines(box, 12, 100); expect(l.length).toBeGreaterThan(4);
    l.forEach(([x0, y0, x1, y1]) => { expect(Math.atan2(x1 - x0, y1 - y0) * 180 / Math.PI).toBeCloseTo(12, 0); [x0, x1].forEach((x) => { expect(x).toBeGreaterThanOrEqual(-0.2); expect(x).toBeLessThanOrEqual(500.2); }); });
    expect(slantLines(box, 0, 100)).toHaveLength(6); expect(guidesOf({}, 1000, -9).slant).toBe(9); expect(guidesOf({ slant: 30 }, 1000, -9).slant).toBe(30);
  });
  it('dots of the pen stand side by side', () => { const d = nuqtaGrid(0, 0, 80, 5, 4, 45); expect(d).toHaveLength(20); const xs = d.flat().map(q => q[0]); expect(Math.min(...xs)).toBeCloseTo(0, 0); expect(Math.max(...xs)).toBeCloseTo(4 * 80 * Math.SQRT2, 0); });
});
describe('what does not agree with the rest of the font', () => {
  const font = () => ({ upm: 1000, os2: { sxHeight: 500, sCapHeight: 700 }, glyphs: [...' HIEnm'].map(ch => ({ name: ch, unicodes: [ch.codePointAt(0)], advance: 200, contours: ch === ' ' ? [] : [bar(50, 0, 130, 700)] })) });
  it('finds a stem that is a little thicker, and mends it', () => {
    const p = font(); const gid = p.glyphs.findIndex(g => g.unicodes?.includes(72)); expect(gid).toBeGreaterThan(0);
    const cs = [bar(50, 0, 136, 700)]; const odd = oddPlaces(p, gid, cs, { stems: { x: [{ w: 80, n: 5 }], y: [] } }).filter(q => q.kind === 'stem'); expect(odd).toHaveLength(1); expect(odd[0].vars.n).toBe(6);
    expect(wide(mendOdd(cs, odd[0])[0])).toBeCloseTo(80); expect(oddPlaces(p, gid, [bar(50, 0, 250, 700)], { stems: { x: [{ w: 80, n: 5 }], y: [] } }).filter(q => q.kind === 'stem')).toHaveLength(0); // (meant)
  });
  it('finds a flat top just past its line, and mends it', () => {
    const p = { ...font(), os2: { sxHeight: 500, sCapHeight: 700 } }; const gid = p.glyphs.findIndex(g => g.unicodes?.includes(72)); const cs = [bar(50, 0, 130, 704)];
    const odd = oddPlaces(p, gid, cs, { stems: { x: [], y: [] } }); expect(odd).toHaveLength(1); expect(odd[0].vars).toEqual({ n: 4, line: 'height of the capitals' }); expect(Math.max(...mendOdd(cs, odd[0])[0].map(q => q.y))).toBe(700);
    expect(oddPlaces(p, gid, [bar(50, 0, 130, 700)], { stems: { x: [], y: [] } })).toEqual([]);
  });
  it('measures a stem beside the letter for it', () => {
    const p = font(); const at = (cp) => p.glyphs.findIndex(g => g.unicodes?.includes(cp)); const m = modelStem(p, at(73)); expect(m).toEqual({ ch: 'H', w: 80 }); expect(modelStem(p, at(109)).ch).toBe('n');
    expect(besideModel(m, 86)).toMatchObject({ d: 6 }); expect(besideModel(m, 300)).toBe(null); expect(besideModel(null, 80)).toBe(null);
  });
});
describe('a row drawn aside by a finger', () => { it('opens to the left, closes to the right, and lets the list scroll', () => { expect(swipeOf(-40, 5)).toBe('open'); expect(swipeOf(40, 5)).toBe('close'); expect(swipeOf(-40, 30)).toBe(null); expect(swipeOf(-10, 0)).toBe(null); }); });
