import { describe, it, expect } from 'vitest';
import { easyCurve, easyNodes, easyPieces, insertKnot, isEasy, knotNear, knotOfPoint, moveKnot, pointOfKnot, removeKnot, setKnot, toKnots } from '../src/fontlab/engine/easyPen';
import { angleBetween, at, piecesOf, sub, wayAt } from '../src/fontlab/engine/curveMath';
import { exactBounds } from '../src/fontlab/engine/outline';

const onCircle = (n, R = 300, cx = 0, cy = 0, from = 0) => Array.from({ length: n }, (_, i) => ({ x: cx + R * Math.cos(from + i / n * 2 * Math.PI), y: cy + R * Math.sin(from + i / n * 2 * Math.PI) }));
/** How far a contour strays from a circle, as a share of the radius. */
const offCircle = (c, R, cx = 0, cy = 0, closed = true) => {
  let far = 0;
  piecesOf(c, closed).forEach((s) => { for (let k = 0; k <= 40; k++) { const q = s.line ? { x: s.P[0].x + (s.P[1].x - s.P[0].x) * k / 40, y: s.P[0].y + (s.P[1].y - s.P[0].y) * k / 40 } : at(s.P, k / 40); far = Math.max(far, Math.abs(Math.hypot(q.x - cx, q.y - cy) - R) / R); } });
  return far;
};
const S = [{ x: 400, y: 620 }, { x: 180, y: 560 }, { x: 300, y: 350 }, { x: 420, y: 140 }, { x: 200, y: 80 }];
const timed = (fn, times = 2000) => { for (let i = 0; i < 200; i++) fn(); const t = performance.now(); for (let i = 0; i < times; i++) fn(); return (performance.now() - t) / times; };

describe('the Easy pen: the curve through tapped places', () => {
  it('draws a circle through four places on it, within half a per cent', () => {
    const exact = offCircle(easyCurve(onCircle(4), { closed: true, round: false }), 300);
    const whole = offCircle(easyCurve(onCircle(4), { closed: true }), 300);
    const three = offCircle(easyCurve(onCircle(3), { closed: true, round: false }), 300);
    const eight = offCircle(easyCurve(onCircle(8, 300, 0, 0, 0.3), { closed: true, round: false }), 300);
    console.log(`easy pen, off a circle of radius 300: 4 knots ${(exact * 100).toFixed(4)} % (whole units ${(whole * 100).toFixed(4)} %), 3 knots ${(three * 100).toFixed(4)} %, 8 knots ${(eight * 100).toFixed(5)} %`);
    expect(exact).toBeLessThan(0.005); expect(whole).toBeLessThan(0.005); expect(three).toBeLessThan(0.005); expect(eight).toBeLessThan(0.0005);
    // four points on the curve, a curve between each two, every one smooth
    const c = easyCurve(onCircle(4), { closed: true });
    expect(c).toHaveLength(12); expect(c.filter(p => p.on).every(p => p.smooth)).toBe(true);
    expect(c.filter(p => !p.on).every(p => p.cubic)).toBe(true);
  });
  it('goes through an S of five places without a kink', () => {
    const pieces = easyPieces(S);
    expect(pieces).toHaveLength(4);
    for (let k = 1; k < 4; k++) {
      // the way the curve arrives is the way it leaves
      const turn = angleBetween(wayAt(pieces[k - 1].P, 1), wayAt(pieces[k].P, 0));
      expect(turn).toBeLessThan(1e-4);
    }
    // in whole units the handles of a smooth point still line up to within a degree
    const c = easyCurve(S);
    expect(c.filter(p => p.on)).toHaveLength(5);
    c.forEach((p, i) => { if (!p.on || !i || i === c.length - 1) return; expect(p.smooth).toBe(true); expect(angleBetween(sub(p, c[i - 1]), sub(c[i + 1], p))).toBeLessThan(1); });
    // an S turns one way, then the other
    const turns = pieces.map(s => Math.sign((s.P[1].x - s.P[0].x) * (s.P[3].y - s.P[0].y) - (s.P[1].y - s.P[0].y) * (s.P[3].x - s.P[0].x)));
    expect(new Set(turns).size).toBe(2);
    // open: it begins and ends on the curve
    expect(c[0].on && c[c.length - 1].on).toBe(true); expect(c).toHaveLength(5 + 4 * 2);
  });
  it('is the same curve drawn from either end', () => {
    const there = easyPieces(S); const back = easyPieces(S.slice().reverse());
    there.forEach((s, k) => { const o = back[3 - k]; [0, 1, 2, 3].forEach((j) => { expect(s.P[j].x).toBeCloseTo(o.P[3 - j].x, 6); expect(s.P[j].y).toBeCloseTo(o.P[3 - j].y, 6); }); });
  });
  it('keeps corners as corners, and joins two corners with a straight line', () => {
    const knots = [{ x: 0, y: 0, corner: true }, { x: 0, y: 400, corner: true }, { x: 300, y: 500 }, { x: 600, y: 300 }, { x: 500, y: 0 }];
    const pieces = easyPieces(knots, { closed: true });
    expect(pieces[0].line).toBe(true); expect(pieces.slice(1).every(s => !s.line)).toBe(true);
    const c = easyCurve(knots, { closed: true }); const ons = c.filter(p => p.on);
    expect(ons.map(p => !!p.smooth)).toEqual([false, false, true, true, true]);
    expect(c[1].on).toBe(true); // nothing between the two corners
    // at the corner the curve really turns; at the smooth knots it does not
    expect(angleBetween(sub(pieces[0].P[1], pieces[0].P[0]), wayAt(pieces[1].P, 0))).toBeGreaterThan(20);
    expect(angleBetween(wayAt(pieces[4].P, 1), sub(pieces[0].P[1], pieces[0].P[0]))).toBeGreaterThan(20);
    [2, 3, 4].forEach(k => expect(angleBetween(wayAt(pieces[k - 1].P, 1), wayAt(pieces[k].P, 0))).toBeLessThan(1e-4));
    // one corner in a closed shape: a drop, one curve all the way round
    const drop = easyPieces([{ x: 0, y: 0, corner: true }, { x: 200, y: 300 }, { x: 0, y: 500 }, { x: -200, y: 300 }], { closed: true });
    expect(drop.every(s => !s.line)).toBe(true);
    expect(angleBetween(wayAt(drop[3].P, 1), wayAt(drop[0].P, 0))).toBeGreaterThan(20);
    // an open line of corners only is a polyline
    expect(easyCurve([{ x: 0, y: 0, corner: true }, { x: 50, y: 80, corner: true }, { x: 100, y: 0, corner: true }])).toHaveLength(3);
  });
  it('pulls the curve tighter at a knot with more tension', () => {
    const loose = easyPieces(S); const tight = easyPieces(setKnot(S, 2, { tension: 2 }));
    const len = (s, a, b) => Math.hypot(s.P[a].x - s.P[b].x, s.P[a].y - s.P[b].y);
    expect(len(tight[2], 0, 1)).toBeLessThan(len(loose[2], 0, 1) * 0.7);
    expect(len(tight[1], 3, 2)).toBeLessThan(len(loose[1], 3, 2) * 0.7);
    expect(setKnot(setKnot(S, 2, { tension: 2 }), 2, { tension: 1 })[2]).toEqual(S[2]);
    expect(setKnot(S, 1, { corner: true })[1].corner).toBe(true); expect('corner' in setKnot(setKnot(S, 1, { corner: true }), 1, { corner: false })[1]).toBe(false);
  });
  it('moves, adds and removes knots', () => {
    const ring = onCircle(4).map(p => ({ x: Math.round(p.x), y: Math.round(p.y) }));
    expect(moveKnot(ring, 1, { x: 10, y: 320 })[1]).toEqual({ x: 10, y: 320 }); expect(moveKnot(ring, 1, { x: 10, y: 320 })[0]).toBe(ring[0]);
    // a knot added on the curve: the circle stays a circle
    const added = insertKnot(ring, { x: 215, y: 215 }, { closed: true });
    expect(added.index).toBe(1); expect(added.knots).toHaveLength(5);
    expect(Math.hypot(added.knots[1].x, added.knots[1].y)).toBeGreaterThan(298); expect(Math.hypot(added.knots[1].x, added.knots[1].y)).toBeLessThan(302);
    const off = offCircle(easyCurve(added.knots, { closed: true }), 300);
    console.log(`easy pen, a knot added on a circle of 4: the curve moved ${added.far.toFixed(2)} units (${(off * 100).toFixed(3)} % off the circle)`);
    expect(added.far).toBeLessThan(1.5); expect(off).toBeLessThan(0.005);
    // on the S: the curve moves by little
    const onS = insertKnot(S, { x: 250, y: 440 });
    console.log(`easy pen, a knot added on the S: the curve moved ${onS.far.toFixed(2)} units${onS.knots[onS.index].tension ? `, tension ${onS.knots[onS.index].tension}` : ''}`);
    expect(onS.index).toBe(2); expect(onS.far).toBeLessThan(6);
    // far from the curve: nothing
    expect(insertKnot(S, { x: 900, y: 900 }, { reach: 20 })).toBe(null);
    // on a straight side the new knot is a corner, and the side stays straight
    const box = [{ x: 0, y: 0, corner: true }, { x: 0, y: 100, corner: true }, { x: 100, y: 100, corner: true }, { x: 100, y: 0, corner: true }];
    const mid = insertKnot(box, { x: 3, y: 40 }, { closed: true });
    expect(mid.knots[1]).toEqual({ x: 0, y: 40, corner: true }); expect(mid.far).toBeLessThan(1e-9);
    // taking a knot away never opens a closed shape, and never leaves less than a shape
    const less = removeKnot(added.knots, 1, { closed: true });
    expect(less).toEqual(ring);
    expect(piecesOf(easyCurve(less, { closed: true }), true)).toHaveLength(4);
    const three = removeKnot(ring, 0, { closed: true }); expect(three).toHaveLength(3);
    expect(removeKnot(three, 0, { closed: true })).toBe(three);
    expect(removeKnot(S.slice(0, 2), 0)).toHaveLength(2); expect(removeKnot(S, 9)).toBe(S);
    expect(knotNear(S, { x: 182, y: 557 }, 10)).toBe(1); expect(knotNear(S, { x: 0, y: 0 }, 10)).toBe(-1);
  });
  it('gives the knots of its own contours back, and tells when a contour is no longer its own', () => {
    const knots = [{ x: 0, y: 0, corner: true }, { x: 0, y: 400 }, { x: 300, y: 500, tension: 1.5 }, { x: 600, y: 300 }, { x: 500, y: 0 }];
    const c = easyCurve(knots, { closed: true });
    expect(toKnots(c)).toEqual(knots.map(({ x, y, corner }) => ({ x, y, ...(corner ? { corner } : {}) })));
    expect(toKnots(c, knots)).toBe(knots); // the kept ones, with their tension
    expect(toKnots(c, knots.slice(1))).not.toBe(knots);
    expect(isEasy(c, knots, { closed: true })).toBe(true);
    const edited = c.map((p, i) => (i === 2 ? { ...p, x: p.x + 7 } : p));
    expect(isEasy(edited, knots, { closed: true })).toBe(false);
    expect(isEasy(c, toKnots(c), { closed: true })).toBe(false); // (the tension is not in the contour)
    const at2 = pointOfKnot(c, 2); expect(c[at2]).toMatchObject({ x: 300, y: 500, on: true }); expect(knotOfPoint(c, at2)).toBe(2); expect(knotOfPoint(c, at2 + 1)).toBe(-1);
    // one knot, no knots
    expect(easyCurve([{ x: 5.4, y: 6.6 }])).toEqual([{ x: 5, y: 7, on: true, smooth: true }]); expect(easyCurve([])).toEqual([]);
  });
  it('puts points at the extremes when the shape is turned into normal points', () => {
    const tilted = onCircle(5, 300, 400, 300, 0.4).map((p, i) => ({ x: p.x + (i % 2) * 30, y: p.y * 0.7 }));
    const plain = easyCurve(tilted, { closed: true }); const nodes = easyNodes(tilted, { closed: true });
    expect(nodes.filter(p => p.on).length).toBeGreaterThan(plain.filter(p => p.on).length);
    const b = exactBounds([nodes]); const ons = nodes.filter(p => p.on);
    expect(Math.abs(Math.min(...ons.map(p => p.x)) - b.xMin)).toBeLessThan(1); expect(Math.abs(Math.max(...ons.map(p => p.x)) - b.xMax)).toBeLessThan(1);
    expect(Math.abs(Math.min(...ons.map(p => p.y)) - b.yMin)).toBeLessThan(1); expect(Math.abs(Math.max(...ons.map(p => p.y)) - b.yMax)).toBeLessThan(1);
    // the shape is the same
    const b0 = exactBounds([plain]); expect(Math.abs(b0.xMin - b.xMin) + Math.abs(b0.xMax - b.xMax) + Math.abs(b0.yMin - b.yMin) + Math.abs(b0.yMax - b.yMax)).toBeLessThan(3);
    // a circle of four already has its points there
    expect(easyNodes(onCircle(4), { closed: true })).toHaveLength(12);
  });
  it('is quick enough for every move of the pointer', () => {
    const twelve = onCircle(12, 300, 0, 0, 0.2).map((p, i) => ({ x: p.x + (i % 3) * 20, y: p.y, ...(i === 5 ? { corner: true } : {}) }));
    const forty = onCircle(40, 300).map((p, i) => ({ x: p.x + (i % 3) * 9, y: p.y }));
    const a = timed(() => easyCurve(twelve, { closed: true })); const b = timed(() => easyCurve(forty, { closed: true })); const c = timed(() => insertKnot(twelve, { x: 250, y: 160 }, { closed: true }), 300);
    console.log(`easy pen timings: 12 knots ${(a * 1000).toFixed(1)} µs, 40 knots ${(b * 1000).toFixed(1)} µs, a knot added among 12 ${(c * 1000).toFixed(0)} µs`);
    expect(a).toBeLessThan(0.5); expect(b).toBeLessThan(1.5); expect(c).toBeLessThan(3);
    // the ring solver agrees with itself on a long ring: every knot smooth
    const pieces = easyPieces(forty, { closed: true });
    pieces.forEach((s, k) => expect(angleBetween(wayAt(pieces[(k + 39) % 40].P, 1), wayAt(s.P, 0))).toBeLessThan(1e-4));
  });
});
