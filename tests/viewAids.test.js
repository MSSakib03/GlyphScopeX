import { describe, it, expect } from 'vitest';
import { curvatureComb, directionMarks, inflectionMarks, gridLines } from '../src/fontlab/engine/viewAids.js';

const square = [[{ x: 0, y: 0, on: true }, { x: 0, y: 100, on: true }, { x: 100, y: 100, on: true }, { x: 100, y: 0, on: true }]];
const s = [[{ x: 0, y: 0, on: true }, { x: 100, y: 0, on: false, cubic: true }, { x: 0, y: 100, on: false, cubic: true }, { x: 100, y: 100, on: true }, { x: 200, y: 100, on: true }]];

describe('drawing aids', () => {
  it('draws no comb on straight lines and one on curves', () => {
    expect(curvatureComb(square).teeth).toEqual([]);
    expect(curvatureComb(s).teeth.length).toBeGreaterThan(10);
  });
  it('marks direction and inflections', () => {
    expect(directionMarks(square)[0].angle).toBe(90);
    expect(inflectionMarks(s).length).toBe(1);
  });
  it('makes grid lines', () => {
    const g = gridLines({ x: 0, y: 0, w: 100, h: 100 }, 50);
    expect(g.filter(l => l.v).length).toBe(3);
    expect(gridLines({ x: 0, y: 0, w: 100, h: 100 }, 50, 45)[0].x2).toBeCloseTo(100);
  });
});
