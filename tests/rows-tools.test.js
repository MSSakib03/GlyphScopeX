// The tools of group 3: push (D111), line and arc (D171), bricks (D104, C24).
import { describe, expect, it } from 'vitest';
import { pusher } from '../src/fontlab/engine/pushShape';
import { arcBand, arcOf, arcPoints, bowAt, bowPoint, caughtBow, halfBow, levelled } from '../src/fontlab/engine/lineArc';
import { BRICKS, brickFrom, cellContours, cellsBetween, cleanCells, layCells, liveCells, paintCells } from '../src/fontlab/engine/bricks';
import { takeHand, uprights } from '../src/fontlab/engine/learnHand';
import { signedArea } from '../src/fontlab/engine/outline';

const K = 55; const circle = (R = 100) => { const k = Math.round((K * R) / 100); return [{ x: -R, y: 0, on: true, smooth: true }, { x: -R, y: k, on: false, cubic: true }, { x: -k, y: R, on: false, cubic: true }, { x: 0, y: R, on: true, smooth: true }, { x: k, y: R, on: false, cubic: true }, { x: R, y: k, on: false, cubic: true }, { x: R, y: 0, on: true, smooth: true }, { x: R, y: -k, on: false, cubic: true }, { x: k, y: -R, on: false, cubic: true }, { x: 0, y: -R, on: true, smooth: true }, { x: -k, y: -R, on: false, cubic: true }, { x: -R, y: -k, on: false, cubic: true }]; };
const box = (x, y, w, h) => [{ x, y, on: true }, { x, y: y + h, on: true }, { x: x + w, y: y + h, on: true }, { x: x + w, y, on: true }];
const inLine = (c) => c.every((p, i) => { if (!p.on || !p.smooth) return true; const a = c[(i - 1 + c.length) % c.length]; const b = c[(i + 1) % c.length]; const u = [p.x - a.x, p.y - a.y]; const v = [b.x - p.x, b.y - p.y]; return Math.abs(u[0] * v[1] - u[1] * v[0]) / (Math.hypot(...u) * Math.hypot(...v)) < 0.05 && u[0] * v[0] + u[1] * v[1] > 0; });

describe('push (D111)', () => {
  it('takes along what lies under the tip, keeps every point and every smooth join, and leaves the rest', () => {
    const far = box(500, 0, 50, 50); const p = pusher([circle(), far], { x: 100, y: 0 }, { radius: 70 }); p.to(140, 10); const [c, f] = p.done(); expect(c).toHaveLength(12); expect(c[6].x).toBeGreaterThan(125); expect(c[0]).toMatchObject({ x: -100, y: 0 }); expect(inLine(c)).toBe(true); expect(f).toBe(far); expect(p.moved()).toBe(true);
  });
  it('gives way between two points too', () => { const p = pusher([circle()], { x: 71, y: 71 }, { radius: 30 }); p.to(85, 85); const [c] = p.done(); const at = (t) => { const u = 1 - t; const [a, b, d, e] = c.slice(3, 7); return u ** 3 * a.x + 3 * u * u * t * b.x + 3 * u * t * t * d.x + t ** 3 * e.x; }; expect(at(0.5)).toBeGreaterThan(73); expect(c[3]).toMatchObject({ x: 0, y: 100 }); });
  it('bends a straight edge where it is allowed to, without a new point on it', () => { const plain = pusher([box(0, 0, 200, 600)], { x: 0, y: 300 }, { radius: 80, bend: false }); plain.to(30, 300); expect(plain.moved()).toBe(false); const p = pusher([box(0, 0, 200, 600)], { x: 0, y: 300 }, { radius: 80 }); p.to(30, 300); const [c] = p.done(); expect(c.filter(q => q.on)).toHaveLength(4); expect(c).toHaveLength(6); expect(Math.min(...c.map(q => q.x))).toBe(0); expect(c.filter(q => !q.on).every(q => q.x > 0)).toBe(true); });
  it('moves nothing where nothing is', () => { const o = circle(); const p = pusher([o], { x: 400, y: 0 }, { radius: 50 }); p.to(440, 0); expect(p.moved()).toBe(false); expect(p.done()[0]).toBe(o); });
  it('is quick on a heavy letter', () => { const cs = Array.from({ length: 48 }, (_, i) => circle(50 + i * 4)); const p = pusher(cs, { x: 60, y: 0 }, { radius: 60 }); const t = performance.now(); for (let i = 0; i < 60; i++) p.to(60 + i, i); expect((performance.now() - t) / 60).toBeLessThan(8); });
});
describe('line and arc (D171)', () => {
  const a = { x: 0, y: 0 }; const b = { x: 200, y: 0 };
  it('runs through both ends and through the middle that was asked for', () => { for (const bow of [40, -60, 100, 180]) { const l = arcPoints(a, b, bow); expect(l[0]).toEqual(a); expect(l.at(-1)).toEqual(b); const top = bowPoint(a, b, bow); expect(top).toMatchObject({ x: 100, y: bow }); expect(Math.min(...l.map(p => Math.hypot(p.x - top.x, p.y - top.y)))).toBeLessThan(0.01); expect(bowAt(a, b, top)).toBeCloseTo(bow); } expect(arcPoints(a, b, 0)).toHaveLength(2); });
  it('is a circle', () => { const l = arcPoints(a, b, 100); l.forEach(p => expect(Math.hypot(p.x - 100, p.y)).toBeCloseTo(100, 3)); expect(l.every(p => p.y > -0.01)).toBe(true); expect(caughtBow(a, b, 96, 6)).toBe(halfBow(a, b)); expect(caughtBow(a, b, -3, 6)).toBe(-0); });
  it('turns to steps of 15 degrees', () => { const q = levelled(a, { x: 100, y: 6 }); expect(q.y).toBeCloseTo(0); });
});
describe('bricks (D104, C24)', () => {
  const cells = (list, more = {}) => cleanCells({ size: 100, x: 0, y: 0, gap: 0, list, ...more });
  it('laid side by side are one shape without a seam', () => { const l = cellContours(cells([[0, 0, 'square', 0], [1, 0, 'square', 0], [1, 1, 'square', 0]])); expect(l).toHaveLength(1); expect(l[0]).toHaveLength(6); expect(signedArea(l[0])).toBeLessThan(0); expect(Math.abs(signedArea(l[0]))).toBe(30000); });
  it('a ring has a hole that runs the other way, and corners that only touch stay apart', () => { const ring = [0, 1, 2].flatMap(x => [0, 1, 2].filter(y => x !== 1 || y !== 1).map(y => [x, y, 'square', 0])); const l = cellContours(cells(ring)); expect(l).toHaveLength(2); expect(l.map(c => Math.sign(signedArea(c))).sort()).toEqual([-1, 1]); const two = cellContours(cells([[0, 0, 'square', 0], [1, 1, 'square', 0]])); expect(two).toHaveLength(2); expect(two.every(c => c.length === 4)).toBe(true); });
  it('a quarter circle joins the square beside it', () => { const l = cellContours(cells([[0, 0, 'square', 0], [1, 0, 'quarter', 0]])); expect(l).toHaveLength(1); expect(l[0].filter(p => !p.on)).toHaveLength(2); });
  it('every brick is a sound shape, turned any way and with a gap', () => { BRICKS.forEach(({ id }) => [0, 1, 2, 3].forEach((n) => { const l = cellContours(cells([[2, 3, id, n]], { gap: 0.1 })); expect(l).toHaveLength(1); expect(signedArea(l[0])).toBeLessThan(0); l[0].forEach((p) => { expect(p.x).toBeGreaterThanOrEqual(205); expect(p.x).toBeLessThanOrEqual(295); }); })); });
  it('paints, rubs out, and finds itself again in the letter, also when it was moved', () => {
    const one = paintCells(cells([]), cellsBetween([0, 0], [3, 0]), 'square'); expect(one.list).toHaveLength(4); expect(paintCells(one, [[0, 0]], 'square')).toBe(one); expect(paintCells(one, [[0, 0]], null).list).toHaveLength(3); const other = box(900, 0, 50, 50);
    const laid = layCells([other], null, one); expect(laid.contours[0]).toBe(other); const g = { contours: laid.contours, meta: { cells: laid.cells } }; expect(liveCells(g).idx).toEqual([1]); const moved = { ...g, contours: g.contours.map(c => c.map(p => ({ ...p, x: p.x + 30 }))) }; expect(liveCells(moved).cells.x).toBe(30);
    const bent = { ...g, contours: [other, laid.contours[1].map((p, i) => (i ? p : { ...p, x: p.x + 5 }))] }; expect(liveCells(bent)).toBeNull(); const less = layCells(g.contours, liveCells(g), paintCells(one, one.list, null)); expect(less.contours).toEqual([other]); expect(less.cells).toBeNull();
  });
  it('one made by hand is laid like the others', () => { const b = brickFrom([box(0, 0, 40, 80), box(50, 0, 30, 80)], 'Mine'); expect(b.contours).toHaveLength(2); const l = cellContours(cells([[0, 0, 'Mine', 0], [5, 0, 'Gone', 0]]), [b]); expect(l).toHaveLength(2); expect(Math.max(...l.flat().map(p => p.x))).toBe(100); expect(brickFrom([], 'x')).toBeNull(); });
});

describe('learnt from the hand (D115)', () => {
  const lean = 12; const k = Math.tan((lean * Math.PI) / 180);
  const line = Array.from({ length: 9 }, (_, i) => [100 + i * 60 * k + (i % 2 ? 1 : -1), i * 60]); // (12° to the right, with a little shake)
  it('reads the slant from upright stretches only, whichever way they were drawn', () => {
    const up = uprights(line, 120); expect(up).toHaveLength(1); expect(up[0][0]).toBeCloseTo(lean, 0); expect(uprights(line.slice().reverse(), 120)[0][0]).toBeCloseTo(lean, 0); expect(uprights([[0, 0], [400, 10]], 120)).toEqual([]);
  });
  it('takes over what is ticked in one step, and nothing else', () => {
    const p = { upm: 1000, os2: { sxHeight: 500, sCapHeight: 700 }, post: { italicAngle: 0 }, glyphs: [], design: { settings: { headline: 620 } } };
    const q = takeHand(p, { slant: 12, xHeight: 480 }); expect(q.os2).toEqual({ sxHeight: 480, sCapHeight: 700 }); expect(q.post.italicAngle).toBe(-12); expect(q.design.settings).toMatchObject({ slant: 12, headline: 620 }); expect(p.os2.sxHeight).toBe(500);
    expect(Object.is(takeHand(q, { slant: 0 }).post.italicAngle, 0)).toBe(true);
  });
});
describe('a line knows whether it is still an arc', () => {
  it('reads both ends and the bow back from its places', () => {
    const a = { x: 10, y: 20 }; const b = { x: 310, y: 90 }; for (const bow of [0, 60, -60, 150, -220, 300]) { const got = arcOf(arcPoints(a, b, bow).map(p => [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10])); expect(got.a).toEqual(a); expect(Math.abs(got.bow - bow)).toBeLessThan(1); }
    expect(arcOf([[0, 0], [100, 80], [200, 0], [300, 80], [400, 0]])).toBe(null);
  });
});
describe('the outline of a line and an arc', () => {
  const a = { x: 0, y: 0 }; const b = { x: 300, y: 0 }; const across = (cs) => { const p = cs[0]; return [Math.min(...p.map(q => q.x)), Math.max(...p.map(q => q.x)), Math.max(...p.filter(q => q.on).map(q => q.y))]; };
  it('has true circles, a point at each extreme and no more', () => {
    const line = arcBand({ a, b, bow: 0 }, 80); expect(line[0]).toHaveLength(4); const half = arcBand({ a, b, bow: 150 }, 80); expect(across(half)).toEqual([-40, 340, 190]); expect(half[0].filter(p => p.on)).toHaveLength(6);
    [line, half, arcBand({ a, b, bow: -150 }, 80), arcBand({ a, b, bow: 60 }, 80, 'round'), arcBand({ a, b, bow: -60 }, 80, 'round'), arcBand({ a, b, bow: 0 }, 80, 'round')].forEach((c) => { expect(signedArea(c[0])).toBeLessThan(0); c[0].forEach((p, i, l) => { if (!p.on) return; expect(l[(i + 1) % l.length].x === p.x && l[(i + 1) % l.length].y === p.y).toBe(false); }); });
    expect(Math.abs(signedArea(arcBand({ a, b, bow: 0 }, 80, 'round')[0]))).toBeGreaterThan(300 * 80 + 1000); expect(arcBand({ a, b: { x: 60, y: 0 }, bow: 30 }, 80)).toBe(null);
  });
});
describe('the tip of the push and the edge it pushes', () => {
  it('go together, also on a long edge', () => {
    const p = pusher([box(0, 0, 200, 600)], { x: 200, y: 300 }, { radius: 70 }); for (let x = 202; x <= 260; x += 2) p.to(x, 300); const c = p.done()[0]; const i = c.findIndex(q => !q.on); const mid1 = (c[i - 1].x + 3 * c[i].x + 3 * c[i + 1].x + c[(i + 2) % c.length].x) / 8; expect(mid1).toBeGreaterThan(250); expect(mid1).toBeLessThan(266);
  });
});
