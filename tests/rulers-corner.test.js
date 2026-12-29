import { describe, it, expect } from 'vitest';
import { newRuler, onRuler, pullOnto } from '../src/fontlab/engine/rulers.js';
import { gripHold } from '../src/studio/rulerGrip.js';

const V = [{ x: 0, y: 0 }, { x: 500, y: 0 }, { x: 0, y: 500 * Math.tan(Math.PI / 6) }];
const shaky = (list, n = 50) => list.slice(1).flatMap((p, i) => Array.from({ length: n }, (_, k) => { const q = list[i]; const t = k / n; return { x: q.x + (p.x - q.x) * t + 4 * Math.sin(k + i), y: q.y + (p.y - q.y) * t + 4 * Math.cos(k * 1.3 + i) }; }));
const GRIPS = ['light', 'firm'].flatMap(g => ['pen', 'touch', 'mouse'].map(k => [g, k]));

describe('drawing round a set square', () => {
  const square = newRuler('triangle', { x: 0, y: 0 });
  it.each(GRIPS)('%s, %s: the line goes into every corner, and nowhere off the edge', (grip, kind) => {
    const { pts, touched } = pullOnto([square], shaky([V[0], V[1], V[2], V[0]]), gripHold(grip, kind, 1)); expect(touched).toBe(true);
    for (const c of V) expect(Math.min(...pts.map(p => Math.hypot(p.x - c.x, p.y - c.y)))).toBeLessThan(0.01);
    const off = (p) => Math.min(Math.abs(p.y), Math.abs(p.x), Math.abs((p.x * V[2].y + p.y * 500 - 500 * V[2].y) / Math.hypot(V[2].y, 500))); expect(Math.max(...pts.map(off))).toBeLessThan(0.01);
  });
  it('beside the edge the sides of the stroke meet too', () => {
    const out = shaky([{ x: 250, y: -8 }, { x: 540, y: -8 }, { x: 250, y: 160 }]); const { pts } = pullOnto([square], out, { ...gripHold('firm', 'pen', 1), side: 'outside', width: 40 });
    expect(Math.max(...pts.map(p => p.x))).toBeGreaterThan(540); // carried on beyond the corner, where the two lines beside the edges cross
  });
});

describe('a freehand shape over a ruler', () => {
  const line = newRuler('straight', { x: 0, y: 0, length: 900 });
  const round = (rx, ry, cy, tilt) => Array.from({ length: 160 }, (_, i) => { const a = (i / 159) * Math.PI * 2 + Math.PI; const x = rx * Math.cos(a) + 3 * Math.sin(i * 1.7); const y = ry * Math.sin(a) + 3 * Math.cos(i * 2.1); return { x: x * Math.cos(tilt) - y * Math.sin(tilt), y: x * Math.sin(tilt) + y * Math.cos(tilt) - cy }; });
  it.each(GRIPS)('%s, %s: a round that touches or crosses it stays as drawn', (grip, kind) => {
    for (const scale of [0.5, 1]) for (const [rx, ry, cy, tilt] of [[200, 200, 0, 0], [200, 200, 170, 0], [200, 200, 195, 0], [300, 90, 40, 0.35]]) { const pts = round(rx, ry, cy, tilt); const got = pullOnto([line], pts, gripHold(grip, kind, scale)); expect([rx, ry, cy, scale, got.touched]).toEqual([rx, ry, cy, scale, false]); }
  });
  it('a hand that keeps to it with a shake is still held, and a locked ruler holds a round too', () => {
    const along = Array.from({ length: 80 }, (_, i) => ({ x: -350 + i * 9, y: 9 * Math.sin(i * 0.9) })); expect(pullOnto([line], along, gripHold('firm', 'pen', 1)).touched).toBe(true);
    const bowed = Array.from({ length: 80 }, (_, i) => ({ x: -350 + i * 9, y: 12 * Math.sin((i / 79) * Math.PI) })); expect(pullOnto([line], bowed, gripHold('firm', 'pen', 1)).touched).toBe(true);
    expect(onRuler([line], along, gripHold('firm', 'pen', 1)).on).toBe(true);
  });
});
