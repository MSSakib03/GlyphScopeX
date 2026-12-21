import { describe, it, expect } from 'vitest';
import { addIntersections } from '../src/fontlab/engine/contourOps.js';

const sq = (x, y, s) => [{ x, y, on: true }, { x, y: y + s, on: true }, { x: x + s, y: y + s, on: true }, { x: x + s, y, on: true }];

describe('find intersections', () => {
  it('adds a point on each contour where two squares cross', () => {
    const { contours, added } = addIntersections([sq(0, 0, 100), sq(50, 50, 100)]);
    expect(added).toBe(4);
    expect(contours[0].length).toBe(6);
    expect(contours[0].some(p => p.x === 50 && p.y === 100)).toBe(true);
    expect(contours[1].some(p => p.x === 100 && p.y === 50)).toBe(true);
  });
  it('leaves separate contours alone', () => {
    const cs = [sq(0, 0, 10), sq(50, 50, 10)];
    expect(addIntersections(cs)).toEqual({ contours: cs, added: 0 });
  });
});
