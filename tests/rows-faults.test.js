import { describe, expect, it } from 'vitest';
import { extremesAt, pointedTops, roundTop } from '../src/fontlab/engine/extremeFaults.js';
import { fixOutline, outlineProblems } from '../src/fontlab/engine/outlineChecks.js';
import { mendSpot, weakSpots } from '../src/studio/pointEdits.js';

const on = (x, y) => ({ x, y, on: true, smooth: true }); const h = (x, y) => ({ x, y, on: false, cubic: true });
/** An oval of four curves; `k`: the handles at its top and bottom, `side`: at its sides (0.5523: an ellipse). `dir` −1: a hole. */
const oval = (cx, cy, a, b, { k = 0.5523, side = 0.5523, dx = 0, dir = 1 } = {}) => { const t = cx + dx; const c = [on(cx - a, cy), h(cx - a, cy + b * side), h(t - a * k, cy + b), on(t, cy + b), h(t + a * k, cy + b), h(cx + a, cy + b * side), on(cx + a, cy), h(cx + a, cy - b * side), h(t + a * k, cy - b), on(t, cy - b), h(t - a * k, cy - b), h(cx - a, cy - b * side)].map(p => ({ ...p, x: Math.round(p.x), y: Math.round(p.y) })); return dir > 0 ? c : [c[0], ...c.slice(1).reverse()]; };

describe('a top that comes to a point (P22)', () => {
  it('is found where the handles are pinched, and rounded', () => {
    const c = oval(300, 250, 200, 250, { k: 0.2 }); const f = pointedTops(c); expect(f.map(x => [x.x, x.y])).toEqual([[300, 500], [300, 0]]); const m = f.reduce((q, x) => roundTop(q, x.i), c); expect(pointedTops(m)).toEqual([]); expect(m[2]).toMatchObject({ y: 500, on: false }); expect(Math.abs(300 - m[2].x)).toBeCloseTo(110, -1);
    expect(m.filter(p => p.on)).toEqual(c.filter(p => p.on));
  });
  it('is not seen in a circle, an oval, a squarish round, a lens, or a round drawn with short handles all over', () => {
    [oval(0, 0, 200, 200), oval(0, 0, 80, 300), oval(0, 0, 200, 250, { k: 0.75, side: 0.75 }), oval(0, 0, 200, 250, { k: 0.45, side: 0.6 })].forEach(c => expect(pointedTops(c)).toEqual([]));
    const lens = [on(0, 0), h(60, 40), h(60, 160), on(0, 200), h(-60, 160), h(-60, 40)]; expect(pointedTops(lens)).toEqual([]); expect(extremesAt(oval(0, 0, 90, 90))).toHaveLength(4);
  });
});
describe('the lists know it', () => {
  it('the Problems list, its button and the marks on the canvas', () => {
    const cs = [oval(300, 250, 260, 260, { k: 0.2 }), oval(300, 250, 180, 190, { dx: 6, dir: -1 })]; const all = outlineProblems(cs).filter(x => x.kind === 'pointed'); expect(all.map(x => x.ci)).toEqual([0, 0]); expect(outlineProblems(cs, new Set(['pointed'])).some(x => x.kind === 'pointed')).toBe(false);
    const done = fixOutline(cs, 'pointed'); expect(outlineProblems(done).filter(x => x.kind === 'pointed')).toEqual([]); expect(done[1]).toEqual(cs[1]);
    const w = weakSpots(cs, { most: 9 }); expect(w.spots.map(s => s.label)).toEqual(['Pointed top', 'Pointed top']); const m = mendSpot(cs, w.spots[0]); expect(weakSpots(m, { most: 9 }).all).toBe(1);
  });
});
