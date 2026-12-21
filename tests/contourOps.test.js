import { describe, it, expect } from 'vitest';
import { addExtrema, addInflections, harmonize, balance, cleanUp, setStartPoint, alignPoints, distributePoints, offsetContours, intersect, tensions } from '../src/fontlab/engine/contourOps.js';

const on = (x, y) => ({ x, y, on: true });
const cu = (x, y) => ({ x, y, on: false, cubic: true });

describe('contour commands', () => {
  it('adds points at extremes of a cubic', () => {
    // a bump from (0,0) to (100,0) peaking at y≈75, with no point at the top
    const c = [[on(0, 0), cu(0, 100), cu(100, 100), on(100, 0)]];
    const { contours, added } = addExtrema(c);
    expect(added).toBe(1);
    const top = contours[0].filter(p => p.on).find(p => p.y > 0);
    expect(top).toMatchObject({ x: 50, y: 75, smooth: true });
  });
  it('adds an extreme on a TrueType curve', () => {
    const c = [[on(0, 0), { x: 50, y: 100, on: false }, on(100, 0)]];
    const { contours, added } = addExtrema(c);
    expect(added).toBe(1);
    expect(contours[0].some(p => p.on && p.x === 50 && p.y === 50)).toBe(true);
  });
  it('adds a point of inflection on an S curve', () => {
    const c = [[on(0, 0), cu(100, 0), cu(0, 100), on(100, 100)]];
    expect(addInflections(c).added).toBe(1);
  });
  it('harmonizes a smooth point so curvature matches', () => {
    // smooth point at (60,100) between handles (20,100) and (120,100); outer handles at different heights
    const c = [[on(0, 0), cu(0, 60), cu(20, 100), on(60, 100), cu(120, 100), cu(160, 40), on(160, 0)]];
    const { contours, moved } = harmonize(c);
    expect(moved).toBe(1);
    const p = contours[0][3];
    // h1 = 40, h2 = 60 → point at 20 + 100·√40/(√40+√60) ≈ 64.9
    expect(p.y).toBe(100);
    expect(Math.abs(p.x - 65)).toBeLessThanOrEqual(1);
  });
  it('balances handle tension', () => {
    const c = [[on(0, 0), cu(0, 20), cu(80, 100), on(100, 100)]];
    const { contours } = balance(c);
    const t = tensions(contours)[0];
    expect(Math.abs(t.t1 - t.t2)).toBeLessThan(0.02);
    expect(intersect(on(0, 0), on(0, 1), on(5, 5), on(6, 5))).toEqual({ x: 0, y: 5 });
  });
  it('cleans up points on straight lines and duplicates', () => {
    const c = [[on(0, 0), on(0, 50), on(0, 100), on(100, 100), on(100, 100), on(100, 0)]];
    const { contours, removed } = cleanUp(c);
    expect(removed).toBe(2);
    expect(contours[0]).toHaveLength(4);
  });
  it('sets start points, aligns and spaces points, offsets contours', () => {
    const c = [[on(50, 50), on(0, 0), on(0, 100), on(100, 0)]];
    expect(setStartPoint(c)[0][0]).toMatchObject({ x: 0, y: 0 });
    expect(setStartPoint(c, new Set(['0:2']))[0][0]).toMatchObject({ x: 0, y: 100 });
    const al = alignPoints(c, new Set(['0:0', '0:1']), 'left');
    expect(al[0][0].x).toBe(0);
    const row = [[on(0, 0), on(10, 0), on(90, 0), on(100, 0)]];
    const sp = distributePoints(row, new Set(['0:0', '0:1', '0:2', '0:3']));
    expect(sp[0].map(p => p.x)).toEqual([0, 33, 67, 100]);
    // a clockwise square (TrueType outer) grows when offset outwards
    const sq = [[on(0, 0), on(0, 100), on(100, 100), on(100, 0)]];
    const big = offsetContours(sq, 10)[0];
    expect(Math.min(...big.map(p => p.x))).toBeLessThan(0);
  });
});
