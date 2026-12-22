import { describe, it, expect, beforeAll } from 'vitest';
import { fitLoop, refit, steady, fitLine, straightStroke } from '../src/fontlab/engine/curveFit';
import { loadPathOps, brushStroke } from '../src/fontlab/engine/pathops';
import { exactBounds } from '../src/fontlab/engine/outline';

const circle = (R, n = 200) => Array.from({ length: n }, (_, i) => ({ x: 300 + R * Math.cos(i / n * 2 * Math.PI), y: 300 + R * Math.sin(i / n * 2 * Math.PI) }));
const onCount = (c) => c.filter(p => p.on).length;
// a repeatable shake of the hand
const shake = (i, a) => a * Math.sin(i * 12.9898) * Math.cos(i * 4.1);

describe('few points from a dense line', () => {
  it('draws a circle with four points, at its extremes, with level and upright handles', () => {
    const c = fitLoop(circle(200), { tolerance: 1.5 });
    expect(onCount(c)).toBe(4);
    c.forEach((p, i) => { if (!p.on) return; const h = c[(i + 1) % c.length]; expect(h.x === p.x || h.y === p.y).toBe(true); });
    const b = exactBounds([c]);
    [b.xMin - 100, b.yMin - 100, b.xMax - 500, b.yMax - 500].forEach(d => expect(Math.abs(d)).toBeLessThan(3));
  });
  it('keeps the corners of a rectangle and adds nothing', () => {
    const c = fitLoop([{ x: 0, y: 0 }, { x: 0, y: 80 }, { x: 600, y: 80 }, { x: 600, y: 0 }]);
    expect(c).toHaveLength(4);
    expect(c.map(p => `${p.x},${p.y}`).sort()).toEqual(['0,0', '0,80', '600,0', '600,80']);
  });
  it('leaves a contour alone when it can’t do with fewer points', () => {
    const box = [{ x: 0, y: 0, on: true }, { x: 0, y: 90, on: true }, { x: 90, y: 90, on: true }, { x: 90, y: 0, on: true }];
    expect(refit([box])[0]).toBe(box);
  });
  it('takes the shake out of a line and keeps its ends', () => {
    const line = Array.from({ length: 100 }, (_, i) => ({ x: i * 6, y: 100 + shake(i, 6) }));
    const out = steady(line, 60);
    expect(out[0]).toEqual(line[0]); expect(out[out.length - 1]).toEqual(line[99]);
    const mid = out.filter(p => p.x > 100 && p.x < 480).map(p => p.y);
    expect(Math.max(...mid) - Math.min(...mid)).toBeLessThan(4);
  });
  it('fits an open curve with a few cubics and a straight line with one piece', () => {
    const arc = Array.from({ length: 60 }, (_, i) => ({ x: 200 * Math.cos(i / 59 * Math.PI), y: 200 * Math.sin(i / 59 * Math.PI) }));
    expect(fitLine(arc, 1.5).length).toBeLessThanOrEqual(3);
    expect(fitLine([{ x: 0, y: 0 }, { x: 50, y: 0.2 }, { x: 100, y: 0 }], 1)).toHaveLength(1);
  });
});

describe('straight strokes', () => {
  it('levels a nearly level stroke and hangs it from the headline', () => {
    const [a, b] = straightStroke({ x: 10, y: 585 }, { x: 500, y: 600 }, 80, { ys: [0, 620], reach: 12 });
    expect(a.y).toBe(580); expect(b.y).toBe(580); // its upper edge is at 620
    expect(b.x).toBeCloseTo(500, 0);
  });
  it('leaves other angles as they are drawn', () => {
    expect(straightStroke({ x: 0, y: 0 }, { x: 100, y: 45 }, 80)[1]).toEqual({ x: 100, y: 45 });
  });
});

describe('the brush', () => {
  beforeAll(() => loadPathOps());
  const wavy = Array.from({ length: 120 }, (_, i) => ({ x: 60 + i * 4, y: 300 + 140 * Math.sin(i / 22) + shake(i, 2) }));
  it('makes a shaky stroke a smooth outline with few points', () => {
    const out = brushStroke(wavy, 80, { steadyBy: 20, tolerance: 1.5 });
    expect(out).toHaveLength(1);
    expect(onCount(out[0])).toBeLessThan(28);
    const b = exactBounds(out);
    expect(b.xMin).toBeGreaterThan(5); expect(b.xMin).toBeLessThan(35);
    expect(b.yMax).toBeGreaterThan(460); expect(b.yMax).toBeLessThan(500);
  });
  it('keeps the counter of a stroke that closes on itself', () => {
    const ring = Array.from({ length: 90 }, (_, i) => ({ x: 300 + 150 * Math.cos(i / 80 * 2 * Math.PI), y: 300 + 150 * Math.sin(i / 80 * 2 * Math.PI) }));
    expect(brushStroke(ring, 60)).toHaveLength(2);
  });
  it('makes a tap a dot, round or square as the brush is', () => {
    const dot = brushStroke([{ x: 100, y: 200 }], 80);
    expect(exactBounds(dot)).toMatchObject({ xMin: 60, xMax: 140, yMin: 160, yMax: 240 });
    expect(brushStroke([{ x: 100, y: 200 }], 80, { cap: 'square' })[0]).toHaveLength(4);
  });
  it('gives a straight stroke with flat ends four corners', () => {
    expect(brushStroke([{ x: 0, y: 580 }, { x: 600, y: 580 }], 80, { cap: 'butt' })[0]).toHaveLength(4);
  });
});
