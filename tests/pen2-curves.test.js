import { describe, it, expect } from 'vitest';
import { FIXES, TENSIONS, curveProblems, fixProblem, nudgeTension, setTension, smoothIt, tensionOf, tensionsOf, tidy } from '../src/fontlab/engine/curveOps';
import { addPoint, looksSmooth } from '../src/fontlab/engine/penOps';
import { easyCurve } from '../src/fontlab/engine/easyPen';
import { at, bendAt, nearestOnPieces, piecesOf } from '../src/fontlab/engine/curveMath';

const K = 0.5522847498;
const on = (x, y, smooth) => ({ x, y, on: true, ...(smooth ? { smooth: true } : {}) });
const h = (x, y) => ({ x, y, on: false, cubic: true });
const circle = (R = 200) => [
  on(0, R, true), h(Math.round(R * K), R), h(R, Math.round(R * K)), on(R, 0, true), h(R, -Math.round(R * K)), h(Math.round(R * K), -R),
  on(0, -R, true), h(-Math.round(R * K), -R), h(-R, -Math.round(R * K)), on(-R, 0, true), h(-R, Math.round(R * K)), h(-Math.round(R * K), R),
];
/** A quarter of a pie: one curve whose handle lines cross at (200, 200), and two straight sides. Tensions 0.25 and 0.6. */
const quarter = () => [on(0, 200), h(50, 200), h(200, 120), on(200, 0), on(0, 0)];
/** Two curves that meet smoothly at (0, 0) on a level handle line; the far handles lie 40 below it on both sides. */
const joint = () => [on(-200, -100), h(-100, -40), h(-30, 0), on(0, 0, true), h(60, 0), h(130, -40), on(200, -100)];
const square = () => [on(0, 0), on(0, 300), on(300, 300), on(300, 0)];
const apart = (a, b) => { const pb = piecesOf(b); let far = 0; piecesOf(a).forEach((s) => { for (let k = 0; k <= 20; k++) { const q = s.line ? { x: s.P[0].x + (s.P[1].x - s.P[0].x) * k / 20, y: s.P[0].y + (s.P[1].y - s.P[0].y) * k / 20 } : at(s.P, k / 20); far = Math.max(far, nearestOnPieces(pb, q).d); } }); return far; };
const timed = (fn, times = 1000) => { for (let i = 0; i < 100; i++) fn(); const t = performance.now(); for (let i = 0; i < times; i++) fn(); return (performance.now() - t) / times; };

describe('Rounder / Squarer: the tension of a curve', () => {
  it('reads the tension: the share of the way to where the handle lines cross', () => {
    expect(tensionOf([on(0, 200), h(50, 200), h(200, 120), on(200, 0)])).toEqual({ x: 200, y: 200, t1: 0.25, t2: 0.6 });
    expect(tensionsOf(quarter())).toEqual([{ i: 0, x: 200, y: 200, t1: 0.25, t2: 0.6 }]);
    const c = tensionsOf(circle()); expect(c).toHaveLength(4); c.forEach((t) => { expect(t.t1).toBeCloseTo(0.55, 2); expect(t.t2).toBeCloseTo(0.55, 2); });
    expect(TENSIONS.circle).toBeCloseTo(K, 4);
  });
  it('sets one tension and keeps the points and the directions of the handles', () => {
    const q = quarter(); const res = setTension(q, 0.6);
    expect(res.contour).toEqual([on(0, 200), h(120, 200), h(200, 120), on(200, 0), on(0, 0)]); expect(res.changed).toBe(1); expect(res.tension).toBe(0.6);
    expect(res.contour[0]).toBe(q[0]); expect(res.contour[3]).toBe(q[3]); expect(res.contour[4]).toBe(q[4]);
    expect(setTension(q, TENSIONS.circle).contour.slice(1, 3)).toEqual([h(110, 200), h(200, 110)]);
    expect(setTension(q, 0.77).contour.slice(1, 3)).toEqual([h(154, 200), h(200, 154)]);
    // a squarish circle: every curve
    const sq = setTension(circle(), 0.75); expect(sq.changed).toBe(4); expect(sq.contour[1]).toEqual(h(150, 200)); expect(sq.contour[2]).toEqual(h(200, 150));
    // only the chosen curve
    const one = setTension(circle(), 0.75, { sel: new Set([4]) }); expect(one.changed).toBe(1); expect(one.contour[1]).toEqual(h(110, 200)); expect(one.contour[4]).toEqual(h(200, -150));
    // an S has no crossing ahead: left as it is
    const s = [on(0, 0), h(100, 0), h(200, 100), on(300, 100), on(300, 300), on(0, 300)];
    expect(setTension(s, 0.7)).toEqual({ contour: s, changed: 0, tension: null }); expect(setTension(s, 0.7).contour).toBe(s);
  });
  it('steps rounder and squarer', () => {
    const even = setTension(quarter(), 0.6).contour;
    const squarer = nudgeTension(even, 1); expect(squarer.contour.slice(1, 3)).toEqual([h(126, 200), h(200, 126)]); expect(squarer.tension).toBeCloseTo(0.63, 9);
    const rounder = nudgeTension(even, -1); expect(rounder.contour.slice(1, 3)).toEqual([h(114, 200), h(200, 114)]); expect(rounder.tension).toBeCloseTo(0.57, 9);
    // rounder stops at a circle's arc, squarer at 0.85
    let now = even; for (let i = 0; i < 6; i++) now = nudgeTension(now, -1, { round: false }).contour;
    expect(tensionsOf(now)[0].t1).toBeCloseTo(K, 3);
    for (let i = 0; i < 20; i++) now = nudgeTension(now, 1, { round: false }).contour;
    expect(tensionsOf(now)[0].t1).toBeCloseTo(0.85, 6); expect(tensionsOf(now)[0].t2).toBeCloseTo(0.85, 6);
    // flatter than a circle's arc: "rounder" goes up to it
    expect(nudgeTension(setTension(quarter(), 0.3).contour, -1).tension).toBeCloseTo(0.33, 9);
  });
});

describe('Smooth it: handles balanced, joints that bend alike on both sides', () => {
  it('gives both handles of a curve the same tension', () => {
    const res = smoothIt(quarter(), { most: Infinity });
    expect(res.contour).toEqual([on(0, 200), h(85, 200), h(200, 85), on(200, 0), on(0, 0)]); expect(res.moved).toBe(2);
    // nothing moves further than asked: 35 units were needed, 4 are taken
    expect(smoothIt(quarter(), { most: 4 }).contour.slice(1, 3)).toEqual([h(54, 200), h(200, 116)]);
    const even = setTension(quarter(), 0.6).contour; expect(smoothIt(even).contour).toBe(even);
  });
  it('slides a smooth point along its handle line to where the curve bends alike on both sides', () => {
    const j = joint(); const res = smoothIt(j, { balance: false, most: 20 });
    // handles 30 and 60 long, the far handles equally far from the line: the point belongs in the middle
    expect(res.contour[3]).toEqual(on(15, 0, true)); expect(res.moved).toBe(1); expect(res.joints).toBe(1); expect(res.left).toBe(0);
    [0, 1, 2, 4, 5, 6].forEach(i => expect(res.contour[i]).toBe(j[i]));
    const c = res.contour; const before = bendAt([c[0], c[1], c[2], c[3]], 1); const after = bendAt([c[3], c[4], c[5], c[6]], 0);
    expect(before).toBeCloseTo(after, 9); expect(before).toBeCloseTo(-(2 / 3) * 40 / (45 * 45), 9);
    expect(Math.abs(bendAt([j[0], j[1], j[2], j[3]], 1) / bendAt([j[3], j[4], j[5], j[6]], 0))).toBeCloseTo(4, 6); // it bent four times as sharply on one side
    // far handles 10 and 40 from the line: the handles belong in the ratio 1 : 2, and that they are
    const fine = [on(-200, -100), h(-100, -10), h(-30, 0), on(0, 0, true), h(60, 0), h(130, -40), on(200, -100)];
    const stay = smoothIt(fine, { balance: false }); expect(stay.contour).toBe(fine); expect(stay.joints).toBe(1);
  });
  it('moves nothing further than a small given distance', () => {
    const j = joint(); const res = smoothIt(j, { balance: false, most: 4 });
    // the point 4 of the 15 it needs; the rest by the handles, 4 at most each
    expect(res.contour[3]).toEqual(on(4, 0, true)); expect(res.contour[2]).toEqual(h(-33, 0)); expect(res.contour[4]).toEqual(h(56, 0));
    expect(res.left).toBe(1); expect(res.joints).toBe(0); expect(res.moved).toBe(3);
    const c = res.contour; const ratio = Math.abs(bendAt([c[0], c[1], c[2], c[3]], 1) / bendAt([c[3], c[4], c[5], c[6]], 0));
    expect(ratio).toBeLessThan(2.1); expect(ratio).toBeGreaterThan(1); // nearer alike than the 4 it was
    // again and again it gets there
    let now = j; for (let i = 0; i < 8; i++) now = smoothIt(now, { balance: false, most: 4, round: false }).contour;
    expect(bendAt([now[0], now[1], now[2], now[3]], 1)).toBeCloseTo(bendAt([now[3], now[4], now[5], now[6]], 0), 5);
    j.forEach((p, i) => expect(Math.hypot(res.contour[i].x - p.x, res.contour[i].y - p.y)).toBeLessThanOrEqual(4.6));
    // a corner is left alone, and so is a joint where the curve turns the other way
    const corner = j.map((p, i) => (i === 3 ? on(0, 0) : i === 4 ? h(40, 40) : p)); expect(smoothIt(corner, { balance: false }).contour).toBe(corner);
    const wave = j.map((p, i) => (i === 5 ? h(130, 40) : p)); expect(smoothIt(wave, { balance: false }).contour).toBe(wave);
  });
});

describe('Tidy: fewer points, extremes, level handles', () => {
  it('takes away points the curve does not need and says how many', () => {
    const more = addPoint(addPoint(circle(), 3, 0.4).contour, 0, 0.6).contour;
    const res = tidy(more);
    expect(res.before).toBe(6); expect(res.after).toBe(4); expect(res.removed).toBe(2); expect(res.added).toBe(0); expect(res.moved).toBe(4);
    expect(res.contour.filter(p => p.on).map(p => [p.x, p.y])).toEqual([[0, 200], [200, 0], [0, -200], [-200, 0]]);
    expect(apart(res.contour, circle())).toBeLessThan(1);
    // sixteen points on a circle: the four at the extremes stay
    const sixteen = easyCurve(Array.from({ length: 16 }, (_, i) => ({ x: 300 * Math.cos(i * Math.PI / 8), y: 300 * Math.sin(i * Math.PI / 8) })), { closed: true });
    const few = tidy(sixteen);
    console.log(`tidy, 16 points on a circle of radius 300: ${few.before} → ${few.after} points on the curve, ${few.moved} moved, the curve within ${apart(few.contour, sixteen).toFixed(2)} units`);
    expect(few.before).toBe(16); expect(few.after).toBe(4); expect(few.removed).toBe(12); expect(few.moved).toBe(8); expect(apart(few.contour, sixteen)).toBeLessThan(1.5);
    expect(few.contour.filter(p => p.on).map(p => [p.x, p.y])).toEqual([[300, 0], [0, 300], [-300, 0], [0, -300]]);
    // a point on a straight side, and a curve that is straight
    expect(tidy([on(0, 0), on(0, 300), on(150, 301), on(300, 300), on(300, 0)]).contour).toEqual(square());
    const flat = tidy([on(0, 0), h(100, 0), h(200, 1), on(300, 0), on(300, 300), on(0, 300)]);
    expect(flat.contour).toEqual([on(0, 0), on(300, 0), on(300, 300), on(0, 300)]); expect(flat.before).toBe(4); expect(flat.after).toBe(4);
  });
  it('keeps corners and what is tidy already', () => {
    const sq = square(); expect(tidy(sq)).toEqual({ contour: sq, before: 4, after: 4, moved: 0, removed: 0, added: 0, snapped: 0 }); expect(tidy(sq).contour).toBe(sq);
    const c = circle(); expect(tidy(c).contour).toBe(c);
    // a corner between two curves stays a corner
    const leaf = [on(0, 0), h(100, 150), h(200, 150), on(300, 0), h(200, -150), h(100, -150)];
    const res = tidy(leaf, { extremes: false }); expect(res.contour).toBe(leaf);
  });
  it('makes handles that are almost level or upright exactly so', () => {
    const off = circle().map((p, i) => (i === 1 ? h(110, 202) : i === 8 ? h(-199, -110) : p));
    const res = tidy(off);
    expect(res.contour).toEqual(circle()); expect(res.snapped).toBe(2); expect(res.moved).toBe(2); expect(res.before).toBe(4); expect(res.after).toBe(4);
    // a handle that is meant to slant is left
    const slant = circle().map((p, i) => (i === 1 ? h(110, 230) : p)); expect(tidy(slant, { extremes: false }).snapped).toBe(0);
  });
  it('adds the points that are missing at the extremes', () => {
    const arch = [on(0, 0), h(0, 266), h(400, 266), on(400, 0)];
    const res = tidy(arch);
    expect(res.added).toBe(1); expect(res.before).toBe(2); expect(res.after).toBe(3); expect(res.moved).toBe(0);
    expect(res.contour).toEqual([on(0, 0), h(0, 133), h(100, 200), on(200, 200, true), h(300, 200), h(400, 133), on(400, 0)]);
    expect(tidy(arch, { extremes: false }).contour).toBe(arch);
    // an open line is tidied as well, and stays open
    const open = tidy([on(0, 0), on(100, 1), on(200, 0), on(200, 200)], { closed: false });
    expect(open.contour).toEqual([on(0, 0), on(200, 0), on(200, 200)]);
  });
});

describe('what is wrong with a curve, in words, with a fix', () => {
  it('finds a kink and mends it', () => {
    const bent = joint().map((p, i) => (i === 4 ? h(60, 8) : p));
    const found = curveProblems(bent);
    expect(found).toEqual([{ kind: 'kink', label: 'Kink', at: { x: 0, y: 0 }, i: 3, fix: 'fixKink' }]);
    const mended = fixProblem(bent, found[0]);
    expect(looksSmooth(mended, 3, { degrees: 1 })).toBe(true); expect(curveProblems(mended)).toEqual([]);
    // a real corner is no kink
    expect(curveProblems(joint().map((p, i) => (i === 3 ? on(0, 0) : i === 4 ? h(30, 30) : p))).some(f => f.kind === 'kink')).toBe(false);
    expect(curveProblems(joint())).toEqual([]); expect(curveProblems(circle())).toEqual([]); expect(curveProblems(square())).toEqual([]);
  });
  it('finds a handle that is too long', () => {
    const long = [on(0, 200), h(260, 200), h(200, 80), on(200, 0), on(0, 0)];
    const found = curveProblems(long);
    expect(found[0]).toEqual({ kind: 'loop', label: 'Handle too long (loop)', at: { x: 260, y: 200 }, i: 0, fix: 'shortenHandles' });
    expect(fixProblem(long, found[0])).toEqual([on(0, 200), h(160, 200), h(200, 80), on(200, 0), on(0, 0)]);
    expect(FIXES.shortenHandles(long, 0, { tension: 0.5 }).slice(1, 3)).toEqual([h(100, 200), h(200, 80)]);
  });
  it('finds a missing extreme, an almost straight curve and points that are too close', () => {
    const arch = [on(0, 0), h(0, 266), h(400, 266), on(400, 0)];
    expect(curveProblems(arch)).toEqual([{ kind: 'extreme', label: 'Extreme missing', at: { x: 200, y: 199.5 }, i: 0, fix: 'addExtremes' }]);
    expect(fixProblem(arch, curveProblems(arch)[0])).toEqual(tidy(arch).contour);
    expect(FIXES.addExtremes(arch)).toEqual(tidy(arch).contour); expect(FIXES.addExtremes(circle())).toEqual(circle());
    const nearly = [on(0, 0), h(100, 1), h(200, 1), on(300, 0), on(300, 300), on(0, 300)];
    expect(curveProblems(nearly)).toEqual([{ kind: 'straight', label: 'Almost straight', at: { x: 150, y: 0.75 }, i: 0, fix: 'makeStraight' }]);
    expect(fixProblem(nearly, curveProblems(nearly)[0])).toEqual([on(0, 0), on(300, 0), on(300, 300), on(0, 300)]);
    const close = [on(0, 0), on(0, 300), on(1, 300), on(300, 300), on(300, 0)];
    expect(curveProblems(close)).toEqual([{ kind: 'close', label: 'Points too close', at: { x: 1, y: 300 }, i: 2, fix: 'mergeClose' }]);
    expect(fixProblem(close, curveProblems(close)[0])).toEqual(square());
    expect(fixProblem(close, { fix: 'nothing' })).toBe(close);
  });
  it('names three at most, the worst first', () => {
    // a loop, a kink, two points too close, a missing extreme and an almost straight curve in one contour
    const bad = [
      on(0, 200), h(260, 200), h(200, 80), on(200, 0, true), h(190, -60), h(120, -100), on(60, -100),
      on(59, -100), h(-40, -99), h(-140, -99), on(-240, -100), h(-240, 166), h(-100, 300), on(-60, 100),
    ];
    const found = curveProblems(bad);
    expect(found.map(f => f.kind)).toEqual(['loop', 'kink', 'close']);
    expect([...new Set(curveProblems(bad, { most: 9 }).map(f => f.kind))]).toEqual(['loop', 'kink', 'close', 'extreme', 'straight']);
    found.forEach(f => expect(typeof FIXES[f.fix]).toBe('function'));
  });
  it('is quick', () => {
    const big = easyCurve(Array.from({ length: 40 }, (_, i) => ({ x: (300 + (i % 2) * 14) * Math.cos(i * Math.PI / 20), y: (300 + (i % 3) * 9) * Math.sin(i * Math.PI / 20) })), { closed: true });
    const a = timed(() => curveProblems(big)); const b = timed(() => tidy(big), 200); const c = timed(() => smoothIt(big)); const d = timed(() => nudgeTension(big, 1));
    const t = tidy(big);
    console.log(`curve helper timings on 40 curves (120 points): problems ${(a * 1000).toFixed(0)} µs, tidy ${(b * 1000).toFixed(0)} µs (${t.before} → ${t.after} points on the curve), smooth it ${(c * 1000).toFixed(0)} µs, rounder/squarer ${(d * 1000).toFixed(0)} µs`);
    expect(a).toBeLessThan(2); expect(b).toBeLessThan(8); expect(c).toBeLessThan(2); expect(d).toBeLessThan(2);
  });
});
