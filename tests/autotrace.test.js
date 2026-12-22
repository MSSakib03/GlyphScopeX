import { describe, it, expect, beforeAll } from 'vitest';
import { traceMask, traceToContours } from '../src/fontlab/engine/autotrace.js';
import { loadPathOps, strokePolyline } from '../src/fontlab/engine/pathops.js';
import { boundsOfContours, signedArea } from '../src/fontlab/engine/outline.js';
import { actionById, stemWidth } from '../src/fontlab/engine/effects.js';

const on = (x, y) => ({ x, y, on: true });

describe('autotrace', () => {
  it('follows the edges of a filled square with a hole', () => {
    const w = 10; const h = 10; const mask = new Uint8Array(w * h);
    for (let y = 1; y < 9; y++) for (let x = 1; x < 9; x++) mask[y * w + x] = (x >= 4 && x <= 5 && y >= 4 && y <= 5) ? 0 : 1;
    const loops = traceMask(mask, w, h);
    expect(loops.length).toBe(2);
    const cs = traceToContours(mask, w, h, { x: 0, y: 0, width: 1000, height: 1000 }, { minArea: 1 });
    expect(cs.length).toBe(2);
    const b = boundsOfContours([cs[0]]);
    expect(Math.abs(b.xMin - 100)).toBeLessThan(5); expect(Math.abs(b.yMax - 900)).toBeLessThan(5); // a pixel is 100 units
    // outer and hole go opposite ways
    expect(Math.sign(signedArea(cs[0]))).not.toBe(Math.sign(signedArea(cs[1])));
  });
});

describe('brush and condense', () => {
  beforeAll(async () => { await loadPathOps(); });
  it('strokes a line with width', () => {
    const cs = strokePolyline([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 200, y: 0 }], 40);
    const b = boundsOfContours(cs);
    expect([b.yMin, b.yMax]).toEqual([-20, 20]);
    expect(b.xMin).toBe(-20);
  });
  it('condenses and keeps the stems', () => {
    // two stems of 80 joined by a bar
    const cs = [[on(0, 0), on(0, 700), on(80, 700), on(80, 400), on(420, 400), on(420, 700), on(500, 700), on(500, 0), on(420, 0), on(420, 300), on(80, 300), on(80, 0)]];
    expect(stemWidth(cs)).toBe(80);
    const out = actionById('condense').run(cs, { width: 80, keepStems: true });
    expect(Math.round(stemWidth(out))).toBeGreaterThanOrEqual(78);
    const plain = actionById('condense').run(cs, { width: 80, keepStems: false });
    expect(Math.round(stemWidth(plain))).toBe(64);
    const b = boundsOfContours(out);
    expect([b.yMin, b.yMax]).toEqual([0, 700]);
  });
});
