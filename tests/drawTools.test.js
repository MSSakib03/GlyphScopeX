import { describe, it, expect, beforeAll } from 'vitest';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { knifeCut, fitFreehand, simplifyLine, snapTo, tunniPoint, dragTunni, setPointType, cornerPoints } from '../src/fontlab/engine/drawTools.js';
import { boundsOfContours } from '../src/fontlab/engine/outline.js';

const on = (x, y) => ({ x, y, on: true });
const square = (x, y, s) => [on(x, y), on(x, y + s), on(x + s, y + s), on(x + s, y)];

describe('drawing tools', () => {
  beforeAll(async () => { await loadPathOps(); });

  it('cuts a contour in two along the knife line and leaves others alone', () => {
    const cs = [square(0, 0, 100), square(300, 0, 50)];
    const out = knifeCut(cs, { x: 50, y: -20 }, { x: 50, y: 120 });
    expect(out.length).toBe(3);
    expect(out[0]).toEqual(cs[1]);
    const boxes = out.slice(1).map(c => boundsOfContours([c])).sort((a, b) => a.xMin - b.xMin);
    expect([boxes[0].xMin, boxes[0].xMax, boxes[1].xMin, boxes[1].xMax]).toEqual([0, 50, 50, 100]);
    expect(knifeCut(cs, { x: 150, y: -20 }, { x: 150, y: 120 })).toBe(cs);
  });

  it('keeps a hole with the piece it lies in', () => {
    const hole = square(60, 20, 20).slice().reverse();
    const out = knifeCut([square(0, 0, 100), hole], { x: 30, y: -10 }, { x: 30, y: 110 });
    expect(out.length).toBe(3);
  });

  it('turns a freehand line into a smooth closed contour', () => {
    const pts = Array.from({ length: 72 }, (_, i) => ({ x: 200 + 100 * Math.cos((i * Math.PI) / 36), y: 200 + 100 * Math.sin((i * Math.PI) / 36) }));
    const c = fitFreehand(pts, { tolerance: 4 });
    expect(c.filter(p => p.on).length).toBeLessThan(30);
    expect(c.some(p => p.cubic)).toBe(true);
    const b = boundsOfContours([c]);
    expect(Math.abs(b.xMin - 100)).toBeLessThan(8);
    expect(simplifyLine([{ x: 0, y: 0 }, { x: 5, y: 0.1 }, { x: 10, y: 0 }], 1).length).toBe(2);
  });

  it('snaps to the nearest line or point on each axis', () => {
    expect(snapTo(103, 497, { xs: [100], ys: [500], points: [] }, 5)).toEqual({ x: 100, y: 500, sx: 'guide', sy: 'line' });
    expect(snapTo(130, 470, { xs: [100], ys: [500] }, 5)).toEqual({ x: 130, y: 470, sx: null, sy: null });
  });

  it('finds and drags the Tunni point', () => {
    const P = [{ x: 0, y: 0 }, { x: 0, y: 50 }, { x: 50, y: 100 }, { x: 100, y: 100 }];
    expect(tunniPoint(...P)).toEqual({ x: 0, y: 100 });
    expect(dragTunni(...P, { x: 0, y: 100 })[0]).toEqual({ x: 0, y: 50 });
    const [h1, h2] = dragTunni(...P, { x: -20, y: 120 });
    expect(h1.x).toBe(0); expect(h2.y).toBe(100);
    expect(h1.y).toBeGreaterThan(50);
  });

  it('sets point types', () => {
    const cs = [square(0, 0, 10)];
    expect(setPointType(cs, new Set(['0:1']), true)[0][1].smooth).toBe(true);
    expect(setPointType(setPointType(cs, new Set(['0:1']), true), new Set(['0:1']), false)[0][1].smooth).toBeUndefined();
  });
});

describe('corners', () => {
  it('rounds, chamfers and traps selected corners', () => {
    const sq = [[on(0, 0), on(0, 100), on(100, 100), on(100, 0)]];
    const keys = new Set(['0:1']);
    const round = cornerPoints(sq, keys, 20, 'round')[0];
    expect(round.slice(1, 4)).toEqual([on(0, 80), { x: 0, y: 100, on: false }, on(20, 100)]);
    expect(cornerPoints(sq, keys, 20, 'chamfer')[0].length).toBe(5);
    const trap = cornerPoints(sq, keys, 20, 'trap')[0];
    expect(trap[2].x).toBeGreaterThan(0); expect(trap[2].y).toBeLessThan(100);
  });
});
