import { describe, it, expect } from 'vitest';
import { addPoint, curveFromLine, deletePoint, dragSegment, looksSmooth, nearestOnContour, rapidRound, setPointKind, togglePoint } from '../src/fontlab/engine/penOps';
import { angleBetween, at, nearestOnPieces, piecesOf, sub } from '../src/fontlab/engine/curveMath';

const K = 0.5522847498;
const on = (x, y, smooth) => ({ x, y, on: true, ...(smooth ? { smooth: true } : {}) });
const h = (x, y) => ({ x, y, on: false, cubic: true });
/** A circle of four points at its extremes, clockwise from the top. */
const circle = (R = 200, cx = 0, cy = 0) => [
  on(cx, cy + R, true), h(cx + R * K, cy + R), h(cx + R, cy + R * K),
  on(cx + R, cy, true), h(cx + R, cy - R * K), h(cx + R * K, cy - R),
  on(cx, cy - R, true), h(cx - R * K, cy - R), h(cx - R, cy - R * K),
  on(cx - R, cy, true), h(cx - R, cy + R * K), h(cx - R * K, cy + R),
];
const square = () => [on(0, 0), on(0, 300), on(300, 300), on(300, 0)];
/** How far one contour strays from another, at most. */
const apart = (a, b, closed = true) => {
  const pb = piecesOf(b, closed); let far = 0;
  piecesOf(a, closed).forEach((s) => { for (let k = 0; k <= 20; k++) { const q = s.line ? { x: s.P[0].x + (s.P[1].x - s.P[0].x) * k / 20, y: s.P[0].y + (s.P[1].y - s.P[0].y) * k / 20 } : at(s.P, k / 20); far = Math.max(far, nearestOnPieces(pb, q).d); } });
  return far;
};
const timed = (fn, times = 2000) => { for (let i = 0; i < 200; i++) fn(); const t = performance.now(); for (let i = 0; i < times; i++) fn(); return (performance.now() - t) / times; };

describe('the Pen: pulling a curve by its middle', () => {
  it('moves the place under the pointer by what the pointer moved, both handles with it, the ends not at all', () => {
    const c = circle(); const P = [c[0], c[1], c[2], c[3]];
    [0.5, 0.3, 0.8].forEach((t) => {
      const res = dragSegment(c, 0, t, 12, 9, { round: false }); const Q = [res.contour[0], res.contour[1], res.contour[2], res.contour[3]];
      const a = at(P, t); const b = at(Q, t);
      expect(b.x - a.x).toBeCloseTo(12, 9); expect(b.y - a.y).toBeCloseTo(9, 9);
      expect(res.contour[0]).toBe(c[0]); expect(res.contour[3]).toBe(c[3]); expect(res.i).toBe(0);
      expect(Q[1].x).not.toBe(P[1].x); expect(Q[2].y).not.toBe(P[2].y);
    });
    // in the middle both handles move alike, by four thirds of the pointer's way
    const mid = dragSegment(c, 0, 0.5, 12, 9, { round: false, smooth: false }).contour;
    expect(mid[1].x - c[1].x).toBeCloseTo(16, 9); expect(mid[1].y - c[1].y).toBeCloseTo(12, 9); expect(mid[2].x - c[2].x).toBeCloseTo(16, 9); expect(mid[2].y - c[2].y).toBeCloseTo(12, 9);
    expect(mid.slice(4)).toEqual(c.slice(4)); mid.slice(4).forEach((p, i) => expect(p).toBe(c[4 + i]));
    // nearer one end, that end's handle takes more
    const near = dragSegment(c, 0, 0.3, 10, 0, { round: false, smooth: false }).contour;
    expect(near[1].x - c[1].x).toBeGreaterThan((near[2].x - c[2].x) * 3);
    // whole units by default
    expect(dragSegment(c, 0, 0.5, 12.3, 9.1).contour.every(p => Number.isInteger(p.x) && Number.isInteger(p.y))).toBe(true);
    expect(dragSegment(c, 1, 0.5, 5, 5)).toBe(null); // no stretch begins at a handle
  });
  it('keeps the smooth points at its ends smooth: the handles on their other sides turn with it', () => {
    const c = circle(); const res = dragSegment(c, 0, 0.5, 30, -10, { round: false }).contour;
    // at the top point (0) and the right point (3)
    expect(angleBetween(sub(res[0], res[11]), sub(res[1], res[0]))).toBeLessThan(1e-4);
    expect(angleBetween(sub(res[3], res[2]), sub(res[4], res[3]))).toBeLessThan(1e-4);
    // each as long as it was
    expect(Math.hypot(res[11].x - res[0].x, res[11].y - res[0].y)).toBeCloseTo(200 * K, 6);
    expect(Math.hypot(res[4].x - res[3].x, res[4].y - res[3].y)).toBeCloseTo(200 * K, 6);
    // the far handles of the neighbours and the other points stay
    [5, 6, 7, 8, 9, 10].forEach(i => expect(res[i]).toBe(c[i]));
    // beside a straight line the handle keeps to the line
    const d = [on(0, 0), on(0, 200, true), h(0, 300), h(100, 400), on(200, 400, true), on(400, 400), on(400, 0)];
    const bent = dragSegment(d, 1, 0.5, 40, -20, { round: false }).contour;
    expect(bent[2].x).toBe(0); expect(bent[2].y).toBeGreaterThan(200); expect(bent[3].y).toBe(400); expect(bent[3].x).toBeLessThan(200);
  });
  it('straight first, pulled out later: a straight stretch gets handles when it is dragged', () => {
    const c = square(); const res = dragSegment(c, 1, 0.5, 0, 60);
    expect(res.contour).toHaveLength(6); expect(res.i).toBe(1);
    expect(res.contour[2]).toEqual(h(100, 380)); expect(res.contour[3]).toEqual(h(200, 380));
    const top = at([res.contour[1], res.contour[2], res.contour[3], res.contour[4]], 0.5);
    expect(top).toEqual({ x: 150, y: 360 });
    expect(res.contour[1]).toBe(c[1]); expect(res.contour[4]).toBe(c[2]);
    // the last stretch of a closed contour, from its last point back to its first
    const last = dragSegment(c, 3, 0.5, 0, -30).contour;
    expect(last).toHaveLength(6); expect(last[4]).toEqual(h(200, -40)); expect(last[5]).toEqual(h(100, -40));
    // handles only, the same shape
    const same = curveFromLine(c, 0);
    expect(same).toEqual([on(0, 0), h(0, 100), h(0, 200), on(0, 300), on(300, 300), on(300, 0)]);
    expect(curveFromLine(same, 0)).toBe(same);
    // an open line
    const line = [on(0, 0), on(300, 0), on(300, 300)];
    const open = dragSegment(line, 0, 0.5, 0, 45, { closed: false }).contour;
    expect(open).toEqual([on(0, 0), h(100, 60), h(200, 60), on(300, 0), on(300, 300)]);
    expect(dragSegment(line, 2, 0.5, 0, 45, { closed: false })).toBe(null); // an open line has no stretch after its last point
  });
});

describe('the Pen: corner ↔ smooth', () => {
  it('gives a corner with no handles two, each a third of the way to its neighbour', () => {
    const res = togglePoint(square(), 1);
    expect(res.smooth).toBe(true); expect(res.at).toBe(3);
    // along the line from one neighbour (0, 0) to the other (300, 300), 100 long each
    expect(res.contour).toEqual([on(0, 0), h(0, 100), h(-71, 229), on(0, 300, true), h(71, 371), h(200, 300), on(300, 300), on(300, 0)]);
    expect(looksSmooth(res.contour, 3)).toBe(true); expect(looksSmooth(res.contour, 0)).toBe(false);
  });
  it('puts two handles in line and keeps their lengths', () => {
    const c = [on(0, 0), h(40, 30), h(100, 80), on(200, 100), h(260, 40), h(300, 20), on(400, 0), on(200, -100)];
    const res = setPointKind(c, 3, 'smooth', { round: false }); const p = res.contour[3]; const a = res.contour[2]; const b = res.contour[4];
    expect(p).toEqual(on(200, 100, true)); expect(res.at).toBe(3);
    expect(angleBetween(sub(p, a), sub(b, p))).toBeLessThan(1e-4);
    expect(Math.hypot(a.x - 200, a.y - 100)).toBeCloseTo(Math.hypot(100, 20), 9); expect(Math.hypot(b.x - 200, b.y - 100)).toBeCloseTo(Math.hypot(60, 60), 9);
    // the far handles and the other points are the same objects
    [0, 1, 5, 6, 7].forEach(i => expect(res.contour[i]).toBe(c[i]));
    // back to a corner: the mark goes, the shape stays
    const back = togglePoint(res.contour, 3, { round: false });
    expect(back.smooth).toBe(false); expect(back.contour[3]).toEqual(on(200, 100)); expect(back.contour[2]).toBe(res.contour[2]); expect(back.contour[4]).toBe(res.contour[4]);
    // with `retract` the handles go as well; a stretch left with no handle is a line
    const sharp = setPointKind(res.contour, 3, 'corner', { retract: true }).contour;
    expect(sharp[2]).toEqual(h(200, 100)); expect(sharp[4]).toEqual(h(200, 100));
    const line = setPointKind([on(0, 0), h(0, 0), h(60, 80), on(100, 100, true), on(200, 0)], 3, 'corner', { retract: true }).contour;
    expect(line).toEqual([on(0, 0), on(100, 100), on(200, 0)]);
  });
  it('makes a tangent point where a curve meets a straight line', () => {
    const c = [on(0, 0), on(0, 200), h(30, 290), h(100, 400), on(200, 400), on(400, 400), on(400, 0)];
    const res = setPointKind(c, 1, 'smooth');
    // the handle goes on along the line, as long as it was (√(30² + 90²) = 94.87)
    expect(res.contour[1]).toEqual(on(0, 200, true)); expect(res.contour[2]).toEqual(h(0, 295)); expect(res.contour).toHaveLength(7);
    // the end of an open line only takes the mark
    const open = setPointKind([on(0, 0), on(100, 0)], 1, 'smooth', { closed: false });
    expect(open.contour).toEqual([on(0, 0), on(100, 0, true)]); expect(open.at).toBe(1);
    // a handle is no point to turn
    expect(setPointKind(c, 2, 'smooth').contour).toBe(c);
  });
});

describe('the Pen: adding and taking away points', () => {
  it('adds a point without changing the shape', () => {
    const c = circle(); const res = addPoint(c, 3, 0.4);
    expect(res.at).toBe(6); expect(res.contour).toHaveLength(15); expect(res.contour[6].smooth).toBe(true);
    expect(apart(res.contour, c)).toBeLessThan(0.6);
    const exact = addPoint(c, 3, 0.4, { round: false });
    expect(apart(exact.contour, c)).toBeLessThan(1e-6);
    // the points that were there are the same objects
    [0, 1, 2, 3].forEach(i => expect(exact.contour[i]).toBe(c[i])); [6, 7, 8, 9, 10, 11].forEach(i => expect(exact.contour[i + 3]).toBe(c[i]));
    // on a straight side: a plain point
    expect(addPoint(square(), 1, 0.25).contour).toEqual([on(0, 0), on(0, 300), on(75, 300), on(300, 300), on(300, 0)]);
    expect(addPoint(c, 3, 0)).toBe(null); expect(addPoint(c, 4, 0.5)).toBe(null);
    // where a click falls
    const hit = nearestOnContour(c, { x: 150, y: 150 });
    expect(hit.i).toBe(0); expect(hit.t).toBeCloseTo(0.5, 2); expect(hit.d).toBeCloseTo(Math.hypot(150, 150) - 200, 0); expect(hit.line).toBe(false);
    expect(nearestOnContour(c, { x: 900, y: 900 }, { reach: 30 })).toBe(null);
  });
  it('takes a point away and keeps the curve where it was', () => {
    const c = circle(); const more = addPoint(c, 3, 0.4, { round: false });
    const res = deletePoint(more.contour, more.at, { round: false });
    expect(res.removed).toBe(true); expect(res.contour).toHaveLength(12);
    expect(apart(res.contour, c)).toBeLessThan(0.05); expect(res.far).toBeLessThan(0.05);
    // a quarter of a circle gone: the half circle that is left is one curve, as near as one curve can be
    const half = deletePoint(c, 3);
    console.log(`pen, a point of a 4-point circle (radius 200) deleted: the curve moved ${half.far.toFixed(2)} units, ${apart(half.contour, c).toFixed(2)} measured`);
    expect(half.contour).toHaveLength(9); expect(half.far).toBeLessThan(200 * 0.03);
    // its neighbours keep their directions: still smooth, handles still level
    expect(half.contour[1].y).toBe(200); expect(half.contour[2].y).toBe(-200); expect(half.contour[0]).toBe(c[0]); expect(half.contour[3]).toBe(c[6]);
    // the first point of a closed contour
    const first = deletePoint(c, 0);
    expect(first.contour).toHaveLength(9); expect(first.contour.filter(p => p.on).map(p => [p.x, p.y])).toEqual([[200, 0], [0, -200], [-200, 0]]);
    // between two straight sides: one straight side
    expect(deletePoint([...square(), on(150, -40)], 4).contour).toEqual(square());
  });
  it('never opens a closed shape, and never leaves less than a shape', () => {
    const c = circle();
    let now = c; [0, 0].forEach(() => { now = deletePoint(now, now.findIndex(p => p.on)).contour; });
    expect(now.filter(p => p.on)).toHaveLength(2); expect(piecesOf(now, true)).toHaveLength(2); // two points, two curves: still closed
    const stay = deletePoint(now, 0); expect(stay.removed).toBe(false); expect(stay.contour).toBe(now);
    const tri = [on(0, 0), on(100, 200), on(200, 0)];
    expect(deletePoint(tri, 1).removed).toBe(false);
    expect(deletePoint(square(), 1).contour).toEqual([on(0, 0), on(300, 300), on(300, 0)]);
    // an open line: an end point takes its stretch along; two points always stay
    const line = [on(0, 0), h(0, 50), h(50, 100), on(100, 100, true), on(200, 100), on(300, 0)];
    expect(deletePoint(line, 0, { closed: false }).contour).toEqual([on(100, 100, true), on(200, 100), on(300, 0)]);
    expect(deletePoint(line, 5, { closed: false }).contour).toEqual(line.slice(0, 5));
    expect(deletePoint(line, 4, { closed: false }).contour).toEqual([...line.slice(0, 4), on(300, 0)]);
    expect(deletePoint([on(0, 0), on(9, 9)], 0, { closed: false }).removed).toBe(false);
    expect(deletePoint(c, 1).removed).toBe(false); // a handle
  });
});

describe('Rapid: a polygon of clicks, rounded afterwards', () => {
  const box = [{ x: 0, y: 0 }, { x: 0, y: 200 }, { x: 200, y: 200 }, { x: 200, y: 0 }];
  it('rounds every corner with one radius', () => {
    const c = rapidRound(box, { radius: 50 });
    expect(c.filter(p => p.on)).toHaveLength(8); expect(c).toHaveLength(16);
    expect(c.slice(0, 4)).toEqual([on(50, 0, true), h(22, 0), h(0, 22), on(0, 50, true)]);
    // each corner is a quarter of a circle of radius 50 round its own centre
    const mid = at([c[4], c[5], c[6], c[7]], 0.5); expect(c[4]).toEqual(on(0, 150, true)); expect(Math.hypot(mid.x - 50, mid.y - 150)).toBeCloseTo(50, 0);
    // a radius too large for the sides: as much as there is room for, and the shape is a circle
    const round = rapidRound(box, { radius: 500 });
    expect(round.filter(p => p.on)).toHaveLength(4); expect(round).toHaveLength(12); expect(round.filter(p => p.on).every(p => p.smooth)).toBe(true);
    piecesOf(round).forEach(s => [0.25, 0.5, 0.75].forEach((t) => { const q = at(s.P, t); expect(Math.abs(Math.hypot(q.x - 100, q.y - 100) - 100)).toBeLessThan(0.5); }));
    // no radius, no tension: the polygon itself
    expect(rapidRound(box)).toEqual(box.map(p => on(p.x, p.y)));
    expect(rapidRound(box.slice(0, 2))).toBe(null);
  });
  it('rounds with one tension: the clicks pull the curve towards them', () => {
    const circle4 = rapidRound(box, { tension: 0.5523 });
    expect(circle4).toEqual(rapidRound(box, { radius: 500 }));
    const squarish = rapidRound(box, { tension: 0.77 });
    expect(squarish[1]).toEqual(h(23, 0)); // 100 − 0.77 · 100
    const far = (c) => { const q = at([c[0], c[1], c[2], c[3]], 0.5); return Math.hypot(q.x - 100, q.y - 100); };
    expect(far(squarish)).toBeGreaterThan(far(circle4) + 8);
    // a radius and a tension together
    expect(rapidRound(box, { radius: 50, tension: 0.8 }).slice(0, 4)).toEqual([on(50, 0, true), h(10, 0), h(0, 10), on(0, 50, true)]);
  });
  it('leaves a click marked as a corner sharp, and the ends of an open line', () => {
    const c = rapidRound([{ x: 0, y: 0, corner: true }, ...box.slice(1)], { radius: 60 });
    expect(c[0]).toEqual(on(0, 0)); expect(c.filter(p => p.on)).toHaveLength(7);
    // next to a sharp click the arc may take the whole side, and the click stays sharp
    const whole = rapidRound([{ x: 0, y: 0, corner: true }, { x: 0, y: 100 }, { x: 100, y: 100, corner: true }], { radius: 400 });
    expect(whole).toEqual([on(0, 0), h(0, 55), h(45, 100), on(100, 100)]);
    const open = rapidRound([{ x: 0, y: 0 }, { x: 0, y: 200 }, { x: 200, y: 200 }], { radius: 50, closed: false });
    expect(open).toEqual([on(0, 0), on(0, 150, true), h(0, 178), h(22, 200), on(50, 200, true), on(200, 200)]);
  });
});

describe('the Pen helpers are quick', () => {
  it('takes far less than a frame', () => {
    const c = circle(); const big = Array.from({ length: 20 }, (_, i) => circle(100, i * 30, 0)).flat();
    const a = timed(() => dragSegment(c, 0, 0.4, 12, 9)); const b = timed(() => dragSegment(big, 120, 0.4, 12, 9)); const d = timed(() => deletePoint(c, 3), 1000); const e = timed(() => nearestOnContour(big, { x: 310, y: 95 }));
    console.log(`pen timings: drag a curve ${(a * 1000).toFixed(1)} µs (12 points), ${(b * 1000).toFixed(1)} µs (240 points); delete a point ${(d * 1000).toFixed(1)} µs; nearest place on 240 points ${(e * 1000).toFixed(1)} µs`);
    expect(a).toBeLessThan(0.3); expect(b).toBeLessThan(1); expect(d).toBeLessThan(1); expect(e).toBeLessThan(1);
  });
});
