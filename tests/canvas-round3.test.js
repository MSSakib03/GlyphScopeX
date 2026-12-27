import { describe, it, expect } from 'vitest';
import { squared } from '../src/fontlab/engine/aids';
import { deadPress, pressless } from '../src/fontlab/engine/brushes';
import { heldRows } from '../src/studio/heldRows';
import { cutHole, fillHole, regionAt, trimEnd } from '../src/fontlab/engine/regions';
import { bowlHeights } from '../src/fontlab/engine/bowls';
import { worstBumps } from '../src/fontlab/engine/viewAids';
import { squareHandle } from '../src/studio/pointEdits';
const on = (x, y, smooth) => ({ x, y, on: true, ...(smooth ? { smooth: true } : {}) }); const h = (x, y) => ({ x, y, on: false, cubic: true });
const box = (x, y, w, back) => { const c = [on(x, y), on(x + w, y), on(x + w, y + w), on(x, y + w)]; return back ? [c[0], c[3], c[2], c[1]] : c; };
const oval = (R = 200, k = 0.55, cx = 0, cy = 0) => [on(0, R, true), h(R * k, R), h(R, R * k), on(R, 0, true), h(R, -R * k), h(R * k, -R), on(0, -R, true), h(-R * k, -R), h(-R, -R * k), on(-R, 0, true), h(-R, R * k), h(-R * k, R)].map(p => ({ ...p, x: Math.round(p.x + cx), y: Math.round(p.y + cy) }));
describe('holes and ink', () => {
  it('a shape in ink becomes a hole, a hole is filled, white is left alone', () => {
    const ink = [box(0, 0, 300), box(100, 100, 100)]; expect(regionAt(ink, 150, 150)).toEqual({ ci: 1, ink: true, within: 1 }); const holed = cutHole(ink, 150, 150); expect(regionAt(holed, 150, 150).ink).toBe(false); expect(holed[0]).toBe(ink[0]);
    expect(fillHole(holed, 150, 150)).toEqual([ink[0]]); expect(fillHole(holed, 20, 20)).toBe(holed); expect(cutHole(ink, 20, 20)).toBe(ink); expect(regionAt(ink, 900, 900)).toBeNull();
  });
  it('an island in a hole stays when the hole round it is filled elsewhere', () => { const cs = [box(0, 0, 300), box(50, 50, 200, true), box(120, 120, 40)]; expect(fillHole(cs, 70, 70)).toEqual([cs[0], cs[2]]); expect(fillHole(cs, 130, 130)).toBe(cs); });
});
describe('an end taken back to the crossing', () => {
  const nib = { v: 2, id: 'x', nib: { shape: 'ellipse', thinness: 1, round: 1, angle: 0 } }; const s = (id, line) => ({ id, kind: 'stroke', size: 40, brush: nib, line });
  const stem = s('a', [[100, 0], [100, 700]]); const bar = s('b', [[60, 400], [500, 400]]);
  it('the short end goes, the long one stays, the stroke keeps its id', () => { const got = trimEnd(bar, 'start', [stem, bar]); expect(got.id).toBe('b'); expect(got.line[0][0]).toBeCloseTo(100, 0); expect(got.line.at(-1)).toEqual([500, 400]); expect(trimEnd(bar, 'end', [stem, bar])).toBeNull(); expect(trimEnd(bar, 'start', [bar])).toBeNull(); });
});
it('bowl heights are those several round letters share', () => {
  const p = { upm: 1000, glyphs: [{ contours: [oval(260, 0.55, 300, 250)] }, { contours: [oval(260, 0.55, 280, 250)] }, { contours: [box(0, 0, 500)] }, { contours: [box(0, 0, 500)] }] }; const got = bowlHeights(p); expect(got.map(b => [b.y, b.top]).sort()).toEqual([[-10, false], [510, true]].sort()); expect(bowlHeights({ upm: 1000, glyphs: [] })).toEqual([]);
});
it('the worst bumps are where the curve bends unlike on both sides; a true oval has none', () => { expect(worstBumps([oval()])).toEqual([]); const bad = oval(); bad[1] = { ...bad[1], x: bad[1].x + 70 }; const got = worstBumps([bad]); expect(got.length).toBeGreaterThan(0); expect(got.length).toBeLessThanOrEqual(2); expect(got.map(q => [q.x, q.y])).toContainEqual([0, 200]); });
it('a handle is set level or upright and turns the one across a smooth point with it', () => {
  const c = oval(); const bent = c.map((p, i) => (i === 1 ? { ...p, y: p.y + 30 } : i === 11 ? { ...p, y: p.y - 30 } : p)); const next = squareHandle([bent], '0:1'); expect(next[0][1].y).toBe(200); expect(next[0][11].y).toBe(200); expect(next[0][1].x).toBeGreaterThan(100); expect(squareHandle([c], '0:1')).toBeNull(); expect(squareHandle([c], '0:0')).toBeNull();
  const second = squareHandle([c.map((p, i) => (i === 2 ? { ...p, x: p.x + 25 } : p))], '0:2'); expect(second[0][2].x).toBe(200);
});
describe('strokes set straight, and a pen without pressure', () => {
  const line = (a, b, wob = 0) => Array.from({ length: 20 }, (_, i) => ({ x: a[0] + ((b[0] - a[0]) * i) / 19 + (i % 2 ? wob : 0), y: a[1] + ((b[1] - a[1]) * i) / 19 }));
  it('only stems, only level ones, or both', () => {
    const stem = line([100, 0], [130, 600], 4); const bar = line([0, 508], [500, 530]); const diag = line([0, 0], [400, 400]);
    const s = squared(stem, 'stems'); expect(s[0].x).toBe(s[1].x); expect(squared(stem, 'level')).toBeNull(); const b = squared(bar, 'both', { ys: [520], tol: 20 }); expect(b.map(p => p.y)).toEqual([520, 520]); expect(squared(bar, 'stems')).toBeNull(); expect(squared(diag, 'both')).toBeNull(); expect(squared(stem, 'off')).toBeNull();
    expect(squared([...line([0, 0], [0, 300]), ...line([150, 400], [0, 600])], 'both')).toBeNull();
  });
  it('in an italic a stem keeps the lean of the font', () => { const [a, b] = squared(line([0, 0], [110, 600]), 'stems', { lean: 12 }); expect(((Math.atan2(b.x - a.x, b.y - a.y) * 180) / Math.PI)).toBeCloseTo(12, 5); });
  it('pressure that never moves is none', () => { const p = (f) => Array.from({ length: 15 }, (_, i) => ({ x: i, y: 0, p: f(i) })); expect(deadPress(p(() => 0.5))).toBe(true); expect(deadPress(p(i => 0.3 + i * 0.02))).toBe(false); expect(deadPress(p(() => 0.5).slice(0, 5))).toBe(false); expect(pressless(p(() => 1))[0]).toEqual({ x: 0, y: 0 }); });
  it('the held key says what it does for the tool in hand', () => { expect(heldRows('rect', 'Alt')).toEqual(['drawn from the centre']); expect(heldRows('rotate', 'Shift')).toEqual(['15° steps']); expect(heldRows('zoom', 'Alt')[0]).toMatch(/zoom out/); expect(heldRows('hand', 'Alt')).toEqual([]); });
});
