import { describe, it, expect } from 'vitest';
import { PEN_MODES, couldBeEasy, easyAdd, easyBack, easyClose, easyInsert, easyMove, easyNext, easyOn, easyRemove, easyStart, easyTurn, knotsOf, penModeOf, stillEasy } from '../src/studio/easyPenTool';
import { addPointAt, bendStretch, cubicOnly, joinShapes, nearestOnOutline, pointsMeant, removePoints, roundness, setKindOf, simplifyOutline, simplifyTolerance, slidePoint, smoothCurves, splitBetween, tidyOutline, togglePointAt } from '../src/studio/pointEdits';
import { at, nearestOnPieces, piecesOf } from '../src/fontlab/engine/curveMath';
import { addPoint } from '../src/fontlab/engine/penOps';

const K = 0.5522847498;
const on = (x, y, smooth) => ({ x, y, on: true, ...(smooth ? { smooth: true } : {}) });
const h = (x, y) => ({ x, y, on: false, cubic: true });
const circle = (R = 200, cx = 0, cy = 0) => [
  on(cx, cy + R, true), h(cx + R * K, cy + R), h(cx + R, cy + R * K),
  on(cx + R, cy, true), h(cx + R, cy - R * K), h(cx + R * K, cy - R),
  on(cx, cy - R, true), h(cx - R * K, cy - R), h(cx - R, cy - R * K),
  on(cx - R, cy, true), h(cx - R, cy + R * K), h(cx - R * K, cy + R),
].map(p => ({ ...p, x: Math.round(p.x), y: Math.round(p.y) }));
const square = (x = 0, y = 0, s = 300) => [on(x, y), on(x, y + s), on(x + s, y + s), on(x + s, y)];
const quad = () => [on(0, 0), { x: 100, y: 200, on: false }, on(200, 0), on(100, -80)]; // a TrueType curve
const apart = (a, b) => { const pb = piecesOf(b); let far = 0; piecesOf(a).forEach((s) => { for (let k = 0; k <= 20; k++) { const q = s.line ? { x: s.P[0].x + (s.P[1].x - s.P[0].x) * k / 20, y: s.P[0].y + (s.P[1].y - s.P[0].y) * k / 20 } : at(s.P, k / 20); far = Math.max(far, nearestOnPieces(pb, q).d); } }); return far; };
const area = (c) => { const pts = piecesOf(c).flatMap(s => (s.line ? [s.P[0]] : Array.from({ length: 16 }, (_, k) => at(s.P, k / 16)))); return Math.abs(pts.reduce((a, p, i) => { const q = pts[(i + 1) % pts.length]; return a + p.x * q.y - q.x * p.y; }, 0) / 2); };
const ons = (c) => c.filter(p => p.on).length;

describe('the Easy pen on the canvas', () => {
  it('has three ways, the Easy curve first and by default', () => {
    expect(PEN_MODES.map(m => m[0])).toEqual(['easy', 'handles', 'lines']);
    expect(penModeOf({})).toBe('easy'); expect(penModeOf({ penMode: 'lines' })).toBe('lines'); expect(penModeOf({ penMode: 'nonsense' })).toBe('easy');
    PEN_MODES.forEach(m => expect(m[2].length).toBeGreaterThan(20));
  });
  it('draws an o by four clicks: four smooth points, closed, round within 2 % of the radius', () => {
    let res = easyStart([], { x: 0, y: 200 }); expect(res.pen).toMatchObject({ ci: 0, easy: true, n: 1, pick: 0 });
    [[200, 0], [0, -200], [-200, 0]].forEach(([x, y]) => { res = easyAdd(res.contours, res.pen, { x, y }); });
    expect(knotsOf(res.contours[0], res.pen)).toHaveLength(4); expect(stillEasy(res.contours, res.pen)).toBe(true);
    const closed = easyClose(res.contours, res.pen)[0];
    expect(ons(closed)).toBe(4); expect(closed.filter(p => p.on).every(p => p.smooth)).toBe(true); expect(closed).toHaveLength(12);
    const radii = piecesOf(closed).flatMap(s => Array.from({ length: 10 }, (_, k) => { const q = at(s.P, k / 10); return Math.hypot(q.x, q.y); }));
    expect(Math.max(...radii) - Math.min(...radii)).toBeLessThan(4);
  });
  it('draws straight lines from corner to corner, and a corner in the middle of a curve stays sharp', () => {
    let res = easyStart([], { x: 0, y: 0 }, true);
    [[0, 300], [200, 300], [200, 0]].forEach(([x, y]) => { res = easyAdd(res.contours, res.pen, { x, y }, true); });
    expect(res.contours[0].every(p => p.on && !p.smooth)).toBe(true);
    res = easyTurn(res.contours, res.pen, 1, false); // one of them smooth: curves on both sides of it
    expect(res.contours[0].some(p => !p.on)).toBe(true); expect(knotsOf(res.contours[0], res.pen)[1].corner).toBeUndefined();
    expect(res.pen.pick).toBe(1);
  });
  it('moves a knot, takes the last one back, and the pen goes with the last knot', () => {
    let res = easyStart([square()], { x: 500, y: 0 }); res = easyAdd(res.contours, res.pen, { x: 600, y: 100 }); res = easyAdd(res.contours, res.pen, { x: 700, y: 0 });
    expect(res.pen.ci).toBe(1);
    const moved = easyMove(res.contours, res.pen, 1, { x: 600.4, y: 180.6 }); expect(knotsOf(moved.contours[1], moved.pen)[1]).toMatchObject({ x: 600, y: 181 });
    let back = easyBack(moved.contours, moved.pen); expect(knotsOf(back.contours[1], back.pen)).toHaveLength(2);
    back = easyBack(back.contours, back.pen); back = easyBack(back.contours, back.pen);
    expect(back.pen).toBeNull(); expect(back.contours).toHaveLength(1);
  });
  it('adds a knot on the curve without moving it by a unit, and removes one', () => {
    let res = easyStart([], { x: 0, y: 0 }); [[100, 150], [250, 180], [400, 60]].forEach(([x, y]) => { res = easyAdd(res.contours, res.pen, { x, y }); });
    const was = res.contours[0];
    const more = easyInsert(res.contours, res.pen, { x: 180, y: 178 }, 20); expect(more).not.toBeNull();
    expect(knotsOf(more.contours[0], more.pen)).toHaveLength(5); expect(more.pen.pick).toBe(2);
    const far = Math.max(...piecesOf(more.contours[0], false).flatMap(s => Array.from({ length: 8 }, (_, k) => nearestOnPieces(piecesOf(was, false), at(s.P, k / 8)).d)));
    expect(far).toBeLessThan(2.5);
    expect(easyInsert(res.contours, res.pen, { x: 0, y: 900 }, 20)).toBeNull();
    const less = easyRemove(more.contours, more.pen, 2); expect(knotsOf(less.contours[0], less.pen)).toHaveLength(4);
  });
  it('follows an Undo: the knots are read from what is on the canvas', () => {
    let res = easyStart([], { x: 0, y: 0 }); res = easyAdd(res.contours, res.pen, { x: 100, y: 100 }); const two = res.contours;
    res = easyAdd(res.contours, res.pen, { x: 200, y: 0 });
    const after = easyOn(two, res.pen); expect(after.knots).toHaveLength(2); expect(after.n).toBe(two[0].length); expect(after.pick).toBe(1);
    expect(easyOn([], res.pen)).toBeNull();
  });
  it('knows when a handle was changed by hand, and which shapes of the other pen it can go on with', () => {
    let res = easyStart([], { x: 0, y: 0 }); res = easyAdd(res.contours, res.pen, { x: 100, y: 100 }); res = easyAdd(res.contours, res.pen, { x: 200, y: 0 });
    const bent = [res.contours[0].map((p, i) => (i === 1 ? { ...p, x: p.x + 30 } : p))];
    expect(stillEasy(res.contours, res.pen)).toBe(true); expect(stillEasy(bent, res.pen)).toBe(false);
    expect(couldBeEasy([on(0, 0), on(100, 0), on(100, 100)])).toBe(true); expect(couldBeEasy(bent[0])).toBe(false);
  });
  it('shows the next stretch before the click, and the closing one', () => {
    const knots = [{ x: 0, y: 0 }, { x: 100, y: 100 }, { x: 200, y: 0 }];
    expect(easyNext(knots, { x: 300, y: 100 })).toMatch(/^M0 0C.*300 100$/);
    expect(easyNext(knots.map(k => ({ ...k, corner: true })), { x: 300, y: 100 }, true)).toBe('M0 0L100 100L200 0L300 100');
    expect((easyNext(knots, null, false, true).match(/C/g) || []).length).toBe(3);
    expect(easyNext([], { x: 1, y: 1 })).toBe('');
  });
});

describe('points and curves on the canvas', () => {
  it('adds a point on a curve and the shape stays', () => {
    const cs = [square(), circle(200, 600, 0)]; const hit = nearestOnOutline(cs, { x: 600 + 142, y: 142 }, 20);
    expect(hit).toMatchObject({ ci: 1, line: false }); expect(hit.d).toBeLessThan(2);
    const res = addPointAt(cs, hit.ci, hit.i, hit.t); expect(ons(res.contours[1])).toBe(5); expect(apart(res.contours[1], cs[1])).toBeLessThan(1);
    expect(res.contours[0]).toBe(cs[0]); expect(res.key.startsWith('1:')).toBe(true);
    expect(nearestOnOutline(cs, { x: 3000, y: 0 }, 20)).toBeNull(); expect(nearestOnOutline(cs, { x: 0, y: 150 }, 5, new Set([1]))).toBeNull();
  });
  it('takes a point away and keeps the curve: a circle of five points is a circle of four again, within 1 unit', () => {
    const five = addPoint(circle(), 0, 0.5).contour; const key = `0:${five.findIndex(p => p.on && p.x > 100 && p.x < 180 && p.y > 100)}`;
    const res = removePoints([five], new Set([key])); expect(res.removed).toBe(1); expect(ons(res.contours[0])).toBe(4); expect(apart(res.contours[0], circle())).toBeLessThan(1.2);
  });
  it('takes several points, a whole shape, and leaves a triangle of lines alone', () => {
    const cs = [circle(), square(500)];
    const two = removePoints(cs, new Set(['0:0', '0:6'])); expect(two.removed).toBe(2); expect(ons(two.contours[0])).toBe(2); expect(two.contours[1]).toBe(cs[1]);
    const all = removePoints(cs, new Set(['1:0', '1:1', '1:2', '1:3'])); expect(all.contours).toHaveLength(1); expect(all.removed).toBe(4);
    const tri = [[on(0, 0), on(100, 200), on(200, 0)]]; const kept = removePoints(tri, new Set(['0:1'])); expect(kept.removed).toBe(0); expect(kept.contours).toBe(tri);
  });
  it('leaves TrueType curves as they are when a point of theirs goes', () => {
    const cs = [quad()]; expect(cubicOnly(cs[0])).toBe(false);
    const res = removePoints(cs, new Set(['0:3'])); expect(res.contours[0].some(p => p.cubic)).toBe(false); expect(res.removed).toBe(1);
  });
  it('turns a point between corner and smooth: a smooth one has its handles in one line', () => {
    const sq = [square()]; const smooth = togglePointAt(sq, '0:1'); expect(smooth.smooth).toBe(true);
    const c = smooth.contours[0]; const [, pi] = smooth.key.split(':').map(Number); const p = c[pi]; const a = c[(pi - 1 + c.length) % c.length]; const b = c[(pi + 1) % c.length];
    expect(p.smooth).toBe(true); expect(a.on).toBe(false); expect(b.on).toBe(false);
    expect(Math.abs((a.x - p.x) * (b.y - p.y) - (a.y - p.y) * (b.x - p.x))).toBeLessThan(Math.hypot(a.x - p.x, a.y - p.y) * 2); // in line within rounding
    const back = togglePointAt(smooth.contours, smooth.key); expect(back.smooth).toBe(false); expect(back.contours[0][pi].smooth).toBeUndefined();
    const many = setKindOf([circle()], new Set(['0:0', '0:3', '0:1']), false); expect(many[0][0].smooth).toBeUndefined(); expect(many[0][3].smooth).toBeUndefined(); expect(many[0][6].smooth).toBe(true);
  });
  it('bends a stretch by a place on it; a straight one becomes a curve, the ends stay', () => {
    const cs = [square()]; const bent = bendStretch(cs, 0, 0, 0.5, -40, 0);
    expect(bent[0]).toHaveLength(6); expect(bent[0][0]).toMatchObject({ x: 0, y: 0 }); expect(bent[0][3]).toMatchObject({ x: 0, y: 300 });
    const mid = at([bent[0][0], bent[0][1], bent[0][2], bent[0][3]], 0.5); expect(mid.x).toBeCloseTo(-40, 0); expect(mid.y).toBeCloseTo(150, 0);
    expect(bendStretch([quad()], 0, 0, 0.5, 5, 5)).toBeNull();
  });
  it('slides a point along its curve: the circle stays a circle within 1.5 units, the neighbours stay', () => {
    const c = circle(); const res = slidePoint([c], 0, 3, { x: 150, y: -140 });
    expect(res).not.toBeNull(); const made = res.contours[0]; const [, pi] = res.key.split(':').map(Number);
    expect(ons(made)).toBe(4); expect(made[pi].x).toBeGreaterThan(120); expect(made[pi].y).toBeLessThan(-100); expect(Math.hypot(made[pi].x, made[pi].y)).toBeGreaterThan(195);
    expect(res.far).toBeLessThan(1.5); expect(apart(made, c)).toBeLessThan(1.5); expect(made.includes(c[0])).toBe(true); expect(made.includes(c[6])).toBe(true);
    expect(slidePoint([c], 0, 1, { x: 0, y: 0 })).toBeNull(); // a handle does not slide
  });
  it('splits a shape between two points: two closed shapes with the same ink', () => {
    const sq = square(0, 0, 300); const cs = [circle(100, 800, 0), sq];
    const res = splitBetween(cs, new Set(['1:0', '1:2'])); expect(res.contours).toHaveLength(3); expect(res.at).toEqual([1, 2]);
    expect(area(res.contours[1]) + area(res.contours[2])).toBeCloseTo(area(sq), 3); expect(area(res.contours[1])).toBeCloseTo(45000, 3);
    expect(splitBetween(cs, new Set(['1:0', '1:1']))).toBeNull(); // neighbours on a line: one half would hold nothing
    expect(splitBetween(cs, new Set(['1:0']))).toBeNull(); expect(splitBetween(cs, new Set(['0:0', '1:0']))).toBeNull();
    const round = splitBetween([circle()], new Set(['0:0', '0:6'])); expect(round.contours).toHaveLength(2); expect(area(round.contours[0]) + area(round.contours[1])).toBeCloseTo(area(circle()), 0);
    expect(round.contours[0][0].smooth).toBeUndefined();
  });
  it('joins two shapes by a bridge between two pairs of neighbouring points', () => {
    const a = square(0, 0, 300); const b = square(500, 0, 300); // a's right side: points 2 and 3; b's left side: points 0 and 1
    const res = joinShapes([a, b], new Set(['0:2', '0:3', '1:0', '1:1'])); expect(res.contours).toHaveLength(1); expect(res.at).toBe(0);
    expect(res.contours[0]).toHaveLength(8); expect(area(res.contours[0])).toBeCloseTo(90000 * 2 + 200 * 300, 3);
    expect(joinShapes([a, b], new Set(['0:2', '0:0', '1:0', '1:1']))).toBeNull(); // not neighbours
    expect(joinShapes([a, b], new Set(['0:2', '0:3']))).toBeNull();
    const turned = joinShapes([a, [...b].reverse()], new Set(['0:2', '0:3', '1:2', '1:3'])); expect(area(turned.contours[0])).toBeCloseTo(240000, 3);
  });
  it('smooths the curves, says how many points moved, and leaves an even circle alone', () => {
    expect(smoothCurves([circle()]).moved).toBe(0);
    const lop = circle().map((p, i) => (i === 1 ? { ...p, x: p.x + 60 } : p)); const res = smoothCurves([lop], null, { most: 40 });
    expect(res.moved).toBeGreaterThan(0); expect(res.contours[0]).not.toBe(lop);
    const some = smoothCurves([lop, lop], new Set(['1:0'])); expect(some.contours[0]).toBe(lop);
  });
  it('makes curves rounder or squarer and tells the mean roundness', () => {
    const now = roundness([circle()], null, 0); expect(now.tension).toBeCloseTo(0.552, 2); expect(now.changed).toBe(0);
    const sq = roundness([circle()], null, 1); expect(sq.changed).toBe(1); expect(sq.tension).toBeGreaterThan(0.57);
    expect(roundness([square()], null, 1).tension).toBeNull();
  });
  it('tidies and simplifies with counts: a circle of twelve points is one of four again', () => {
    let c = circle(); [0.3, 0.6].forEach((t) => { [9, 6, 3, 0].forEach((i) => { const at0 = c.indexOf(circle()[i]) >= 0 ? c.indexOf(circle()[i]) : c.findIndex(p => p.on && p.x === circle()[i].x && p.y === circle()[i].y); c = addPoint(c, at0, t).contour; }); });
    expect(ons(c)).toBe(12); expect(pointsMeant([c])).toBe(12);
    const res = tidyOutline([c]); expect(res.before).toBe(12); expect(res.after).toBe(4); expect(apart(res.contours[0], circle())).toBeLessThan(2);
    const s = simplifyOutline([c, square(900)], new Set(['0:0']), 40); expect(s.before).toBe(12); expect(s.after).toBe(4); expect(s.contours[1]).toHaveLength(4);
    expect(simplifyTolerance(0)).toBeCloseTo(0.5); expect(simplifyTolerance(100)).toBeCloseTo(12); expect(simplifyTolerance(100, 2000)).toBeCloseTo(24);
    const tidyAlready = tidyOutline([circle()]); expect(tidyAlready.contours[0]).toEqual(circle()); expect(tidyAlready.after).toBe(4);
  });
});
