import { describe, it, expect, beforeAll } from 'vitest';
import { loadPathOps, removeOverlaps, combine, hasOverlaps, combineContours, removeOverlapsIn } from '../src/fontlab/engine/pathops.js';
import { signedArea, wrongDirection } from '../src/fontlab/engine/outline.js';

// TrueType direction: outer clockwise (y up)
const sq = (x0, y0, x1, y1) => [{ x: x0, y: y0, on: true }, { x: x0, y: y1, on: true }, { x: x1, y: y1, on: true }, { x: x1, y: y0, on: true }];
const hole = (x0, y0, x1, y1) => sq(x0, y0, x1, y1).reverse();
const area = (cs) => Math.abs(cs.reduce((s, c) => s + signedArea(c), 0));

describe('Font Lab: joining and cutting outlines (PathKit)', () => {
  beforeAll(async () => { await loadPathOps(); });
  it('removes the overlap of two squares and keeps directions right', () => {
    const two = [sq(0, 0, 100, 100), sq(50, 50, 150, 150)];
    expect(hasOverlaps(two)).toBe(true);
    const out = removeOverlaps(two);
    expect(out).toHaveLength(1);
    expect(area(out)).toBe(17500);
    expect(wrongDirection(out)).toEqual([]);
    expect(hasOverlaps(out)).toBe(false);
  });
  it('leaves a shape with a hole alone, and keeps the hole', () => {
    const ring = [sq(0, 0, 300, 300), hole(100, 100, 200, 200)];
    expect(hasOverlaps(ring)).toBe(false);
    const out = removeOverlaps(ring);
    expect(out).toHaveLength(2);
    expect(area(out)).toBe(80000);
    expect(wrongDirection(out)).toEqual([]);
  });
  it('cuts, intersects and joins', () => {
    expect(area(combine([sq(0, 0, 100, 100)], [sq(50, 0, 150, 100)], 'difference'))).toBe(5000);
    expect(area(combine([sq(0, 0, 100, 100)], [sq(50, 0, 150, 100)], 'intersect'))).toBe(5000);
    const cut = combineContours([sq(0, 0, 300, 300), sq(1000, 0, 1100, 100), sq(100, 100, 200, 200)], [0, 2], 'difference');
    expect(cut).toHaveLength(3); // the untouched square, the outer and its new hole
    expect(area(cut)).toBe(90000 - 10000 + 10000);
    expect(wrongDirection(cut)).toEqual([]);
  });
  it('keeps curves as curves', () => {
    const circle = [{ x: 0, y: 100, on: true }, { x: 100, y: 100, on: false }, { x: 100, y: 0, on: true }, { x: 100, y: -100, on: false }, { x: 0, y: -100, on: true }, { x: -100, y: -100, on: false }, { x: -100, y: 0, on: true }, { x: -100, y: 100, on: false }];
    const out = removeOverlaps([circle, sq(-20, -20, 20, 20)]);
    expect(out).toHaveLength(1);
    expect(out[0].some(p => !p.on)).toBe(true);
  });
  it('changes only the glyphs that overlap, and refuses variable fonts', () => {
    const g = (contours) => ({ name: 'g', unicodes: [], advance: 500, contours, components: [], vars: null });
    const p = { glyphs: [g([sq(0, 0, 10, 10)]), g([sq(0, 0, 100, 100), sq(50, 50, 150, 150)]), g([sq(0, 0, 300, 300), hole(100, 100, 200, 200)])], gvarInfo: null };
    const { project, changed } = removeOverlapsIn(p, [0, 1, 2]);
    expect(changed).toEqual([1]);
    expect(project.glyphs[1].contours).toHaveLength(1);
    expect(project.glyphs[2]).toBe(p.glyphs[2]);
    expect(() => removeOverlapsIn({ ...p, gvarInfo: {} }, [1])).toThrow();
  });
});
