import { describe, it, expect, beforeAll } from 'vitest';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { exactBounds, signedArea } from '../src/fontlab/engine/outline.js';
import { strokePiece, drawPiece } from '../src/fontlab/engine/live.js';
import { PLAIN } from '../src/fontlab/engine/brushes.js';
import { hasMirror, middleOfInk, mirrorContours, mirrorLine, mirrorsOf, withMirror } from '../src/fontlab/engine/mirror.js';
import { hand, round } from './aids-hand.js';

const P = (x, y) => ({ x, y, on: true });
const box = (x0, y0, x1, y1) => [P(x0, y0), P(x0, y1), P(x1, y1), P(x1, y0)];
const X = { x: 300, y: null };

describe('drawing on both sides', () => {
  beforeAll(() => loadPathOps());

  it('knows when there is an axis, and takes 0 for one', () => {
    expect([hasMirror(null), hasMirror({ x: null, y: null }), hasMirror({ x: 0, y: null }), hasMirror({ y: 5 })]).toEqual([false, false, true, true]);
    expect([mirrorsOf({ x: 0 }).length, mirrorsOf({ x: 0, y: 0 }).length, mirrorsOf(null).length]).toEqual([1, 3, 0]);
    expect(mirrorLine([{ x: 1, y: 2 }], null)).toEqual([{ pts: [{ x: 1, y: 2 }], closed: false }]);
    expect(mirrorLine([], X)).toEqual([]);
  });
  it('makes a stroke again on the other side, exactly, with its pressure and the lean of the pen', () => {
    const [a, b] = mirrorLine([{ x: 100, y: 0, p: 0.4, turn: 30 }, { x: 150, y: 500, p: 0.8, turn: 40 }], X, { reach: 8 });
    expect(a.pts[0].x).toBe(100); expect(b.pts).toEqual([{ x: 500, y: 0, p: 0.4, turn: 150 }, { x: 450, y: 500, p: 0.8, turn: 140 }]);
    expect(mirrorLine([{ x: 100, y: 100 }, { x: 150, y: 200 }], { x: 300, y: 300 }).length).toBe(4);
  });
  it('joins a stroke that ends on the axis with its other half (V), whichever end it is', () => {
    const v = mirrorLine([{ x: 100, y: 500, t: 0 }, { x: 296, y: 0, t: 90 }], X, { reach: 8 });
    expect(v).toEqual([{ closed: false, pts: [{ x: 100, y: 500, t: 0 }, { x: 300, y: 0, t: 90 }, { x: 500, y: 500, t: 180 }] }]);
    const w = mirrorLine([{ x: 296, y: 0, t: 0 }, { x: 100, y: 500, t: 90 }], X, { reach: 8 });
    expect(w.length).toBe(1); expect(w[0].pts.map(p => [p.x, p.y])).toEqual([[100, 500], [300, 0], [500, 500]]); expect(w[0].pts.map(p => p.t)).toEqual([0, 90, 180]);
  });
  it('a half round becomes a whole one, and a quarter with two axes too', () => {
    const half = hand(round(300, 250, 200, 250, 91, 178), { n: 60, tremor: 1 }); const o = mirrorLine(half, X, { reach: 10 });
    expect(o.length).toBe(1); expect(o[0].closed).toBe(true); const [first] = o[0].pts; const last = o[0].pts[o[0].pts.length - 1]; expect([first.x, first.y]).toEqual([last.x, last.y]);
    const q = mirrorLine(hand(round(300, 250, 200, 250, 91, 88), { n: 40 }), { x: 300, y: 250 }, { reach: 10 }); expect(q.length).toBe(1); expect(q[0].closed).toBe(true);
    const b = exactBounds([q[0].pts.map(p => ({ ...p, on: true }))]); [[b.xMin, 100], [b.xMax, 500], [b.yMin, 0], [b.yMax, 500]].forEach(([v, w]) => expect(Math.abs(v - w)).toBeLessThan(0.5));
  });
  it('a stem on the axis stands on it once; a bar across it is as long on both sides', () => {
    expect(mirrorLine([{ x: 297, y: 0 }, { x: 304, y: 600 }], X, { reach: 8 })).toEqual([{ pts: [{ x: 300, y: 0 }, { x: 300, y: 600 }], closed: false }]);
    expect(mirrorLine([{ x: 60, y: 600 }, { x: 400, y: 600 }], X, { reach: 8 })).toEqual([{ pts: [{ x: 60, y: 600 }, { x: 540, y: 600 }], closed: false }]);
    expect(mirrorLine([{ x: 60, y: 600 }, { x: 400, y: 620 }], X, { reach: 8 }).length).toBe(2);
  });
  it('a closed round about the axis is not made twice', () => {
    const ring = Array.from({ length: 73 }, (_, i) => round(300, 250, 100, 100, 90, 360)(i / 72)); expect(mirrorLine(ring, X, { closed: true }).length).toBe(1); expect(mirrorLine(ring, { x: 290 }, { closed: true }).length).toBe(2);
  });
  it('paints as one outline that is the same on both sides', () => {
    const [l] = mirrorLine(hand(round(300, 250, 200, 250, 90, 180), { n: 60 }), X, { reach: 10 });
    const cs = drawPiece({ glyphs: [] }, strokePiece({ line: l.pts, size: 60, brush: PLAIN, tolerance: 1 })); const b = exactBounds(cs); expect(Math.abs((b.xMin + b.xMax) / 2 - 300)).toBeLessThan(0.51); expect(cs.length).toBe(2);
  });
  it('contours keep the way they run, for one axis and for two', () => {
    const c = [box(100, 0, 200, 100), box(120, 20, 180, 80).reverse()]; const want = c.map(k => Math.sign(signedArea(k)));
    mirrorContours(c, { x: 300, y: 400 }).forEach(set => expect(set.map(k => Math.sign(signedArea(k)))).toEqual(want));
    const [one] = mirrorContours(c, X); expect(exactBounds(one)).toMatchObject({ xMin: 400, xMax: 500, yMin: 0, yMax: 100 });
  });
  it('contours that meet at the axis are one outline, others stay apart', () => {
    expect(withMirror([box(100, 0, 200, 100)], X, { reach: 5 }).length).toBe(2);
    const joined = withMirror([box(100, 0, 297, 100)], X, { reach: 5 }); expect(joined.length).toBe(1); expect(exactBounds(joined)).toMatchObject({ xMin: 100, xMax: 500, yMin: 0, yMax: 100 });
    expect(withMirror([box(100, 0, 320, 100)], { x: 300, y: 100 }, { reach: 5 }).length).toBe(1);
    expect(middleOfInk(joined)).toEqual({ x: 300, y: 50 }); expect(middleOfInk([])).toBe(null);
  });
});
