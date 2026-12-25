import { describe, it, expect } from 'vitest';
import { SHAPE_KINDS, isShape, linesOf, moveShapeHandle, overshootFor, shapeContour, shapeContours, shapeFromDrag, shapeHandles, shapeRecipe, snapShape, snapToStem, stemsUsed } from '../src/fontlab/engine/liveShapes';
import { polygonContour, roundedRectContour } from '../src/fontlab/engine/canvasOps';
import { curveProblems, tensionsOf } from '../src/fontlab/engine/curveOps';
import { flatten, piecesOf } from '../src/fontlab/engine/curveMath';

const on = (x, y, smooth) => ({ x, y, on: true, ...(smooth ? { smooth: true } : {}) });
const h = (x, y) => ({ x, y, on: false, cubic: true });
const key = (p) => `${p.x},${p.y},${p.on ? (p.smooth ? 'S' : 'C') : 'h'}`;
const same = (a, b) => expect(a.map(key).sort()).toEqual(b.map(key).sort());
/** Twice the area inside a contour's points on the curve: below zero when it runs clockwise. */
const area2 = (c) => { const f = flatten(piecesOf(c), 8); let s = 0; f.xs.forEach((x, i) => { const j = (i + 1) % f.xs.length; s += x * f.ys[j] - f.xs[j] * f.ys[i]; }); return s; };
const timed = (fn, times = 2000) => { for (let i = 0; i < 200; i++) fn(); const t = performance.now(); for (let i = 0; i < times; i++) fn(); return (performance.now() - t) / times; };
const box = (x0, y0, x1, y1) => [on(x0, y0), on(x0, y1), on(x1, y1), on(x1, y0)];

describe('shapes that stay shapes: a recipe makes the contour', () => {
  it('a rectangle: sharp, and with a corner radius the same as the editor draws now', () => {
    expect(shapeContours({ kind: 'rect', x: 10, y: 20, w: 200, h: 100 })).toEqual([[on(10, 20), on(10, 120), on(210, 120), on(210, 20)]]);
    expect(shapeContour({ kind: 'rect', x: 10, y: 20, w: 200, h: 100 })).toEqual(roundedRectContour({ x: 10, y: 20 }, { x: 210, y: 120 }, 0));
    const round = shapeContour({ kind: 'rect', x: 10, y: 20, w: 200, h: 100, r: 30 });
    same(round, roundedRectContour({ x: 10, y: 20 }, { x: 210, y: 120 }, 30));
    expect(round.length).toBe(16); expect(area2(round)).toBeLessThan(0); // clockwise, as outer contours run
    // the radius cannot be more than half the shorter side: then the ends are half circles
    const pill = shapeContour({ kind: 'rect', x: 0, y: 0, w: 200, h: 100, r: 400 });
    same(pill, roundedRectContour({ x: 0, y: 0 }, { x: 200, y: 100 }, 50));
    expect(pill.filter(p => p.on).length).toBe(6);
  });

  it('a rectangle whose corners are squarer than a circle: the tension sets the handles', () => {
    const c = shapeContour({ kind: 'rect', x: 0, y: 0, w: 200, h: 100, r: 40, tension: 0.75 });
    // the corner at (0, 0): from (40, 0) to (0, 40), each handle three quarters of the way to the corner
    expect(c.slice(0, 4)).toEqual([on(40, 0, true), h(10, 0), h(0, 10), on(0, 40, true)]);
    tensionsOf(c).forEach((t) => { expect(t.t1).toBeCloseTo(0.75, 5); expect(t.t2).toBeCloseTo(0.75, 5); });
    tensionsOf(shapeContour({ kind: 'rect', x: 0, y: 0, w: 2000, h: 1000, r: 400 })).forEach(t => expect(t.t1).toBeCloseTo(0.5523, 2));
  });

  it('an ellipse: four points at its extremes, and a circle that is a circle', () => {
    const c = shapeContour({ kind: 'ellipse', x: 0, y: 0, w: 200, h: 100 });
    expect(c).toEqual([
      on(100, 100, true), h(155, 100), h(200, 78), on(200, 50, true), h(200, 22), h(155, 0),
      on(100, 0, true), h(45, 0), h(0, 22), on(0, 50, true), h(0, 78), h(45, 100),
    ]);
    const circle = shapeContour({ kind: 'ellipse', x: -300, y: -300, w: 600, h: 600 });
    const f = flatten(piecesOf(circle), 24); let far = 0; f.xs.forEach((x, i) => { far = Math.max(far, Math.abs(Math.hypot(x, f.ys[i]) - 300)); });
    console.log(`a circle of radius 300 as a shape: ${(far / 3).toFixed(3)} % off (${far.toFixed(2)} units)`);
    expect(far / 300).toBeLessThan(0.005);
    expect(area2(circle)).toBeLessThan(0);
    // squarer: a superellipse-like shape with the same four points
    const sq = shapeContour({ kind: 'ellipse', x: 0, y: 0, w: 200, h: 200, tension: 0.74 });
    expect(sq.filter(p => p.on)).toEqual(shapeContour({ kind: 'ellipse', x: 0, y: 0, w: 200, h: 200 }).filter(p => p.on));
    expect(sq[1]).toEqual(h(174, 200));
  });

  it('a ring: an ellipse with a hole, as thick as asked', () => {
    const [outer, inner] = shapeContours({ kind: 'ring', x: 0, y: 0, w: 400, h: 300, thickness: 60 });
    expect(outer).toEqual(shapeContour({ kind: 'ellipse', x: 0, y: 0, w: 400, h: 300 }));
    same(inner, shapeContour({ kind: 'ellipse', x: 60, y: 60, w: 280, h: 180 }));
    expect(area2(outer)).toBeLessThan(0); expect(area2(inner)).toBeGreaterThan(0); // the hole runs the other way
    expect(inner[0]).toEqual(on(200, 240, true)); expect(inner.filter(p => p.on).length).toBe(4);
    // never thicker than the shape allows
    const full = shapeRecipe({ kind: 'ring', x: 0, y: 0, w: 400, h: 300, thickness: 900 });
    expect(full.thickness).toBe(149); expect(shapeContours(full).length).toBe(2);
    expect(shapeRecipe({ kind: 'ring', x: 0, y: 0, w: 400, h: 300 }).thickness).toBe(60); // a fifth of the shorter side when not said
  });

  it('a polygon and a star: the same as the editor draws now', () => {
    expect(shapeContour({ kind: 'polygon', x: 0, y: 0, w: 400, h: 400, sides: 6 })).toEqual(polygonContour(200, 200, 200, { sides: 6 }));
    expect(shapeContour({ kind: 'polygon', x: 0, y: 0, w: 400, h: 400, sides: 3 })).toEqual(polygonContour(200, 200, 200, { sides: 3 }));
    expect(shapeContour({ kind: 'star', x: 0, y: 0, w: 400, h: 400, sides: 5, inner: 0.4 })).toEqual(polygonContour(200, 200, 200, { sides: 5, inner: 0.4 }));
    const turnedOne = shapeContour({ kind: 'polygon', x: 0, y: 0, w: 400, h: 400, sides: 5, turn: 20 }); const want = polygonContour(200, 200, 200, { sides: 5, rotate: 20 });
    turnedOne.forEach((p, i) => { expect(Math.abs(p.x - want[i].x)).toBeLessThanOrEqual(1); expect(Math.abs(p.y - want[i].y)).toBeLessThanOrEqual(1); });
    expect(shapeRecipe({ kind: 'star' }).sides).toBe(5); expect(shapeRecipe({ kind: 'polygon', sides: 2 }).sides).toBe(3); expect(shapeRecipe({ kind: 'polygon', sides: 500 }).sides).toBe(64);
    // in a box that is not square it is stretched to fill it
    const wide = shapeContour({ kind: 'polygon', x: 0, y: 0, w: 400, h: 200, sides: 4 });
    expect(wide).toEqual([on(200, 200), on(400, 100), on(200, 0), on(0, 100)]);
  });

  it('rounds the corners of a polygon and a star with the radius', () => {
    const tri = shapeContour({ kind: 'polygon', x: 0, y: 0, w: 400, h: 400, sides: 3, r: 40 });
    expect(tri.filter(p => p.on).length).toBe(6); expect(tri.length).toBe(12); expect(tri.every(p => !p.on || p.smooth)).toBe(true);
    expect(Math.max(...tri.map(p => p.y))).toBeLessThan(400); // the tip is cut round
    const star = shapeContour({ kind: 'star', x: 0, y: 0, w: 400, h: 400, sides: 5, inner: 0.5, r: 12 });
    expect(star.filter(p => p.on).length).toBe(20);
    expect(curveProblems(star, { most: 9 }).filter(f => f.kind === 'loop' || f.kind === 'kink')).toEqual([]);
  });

  it('turns about its middle; a round shape that is turned gets points at its extremes', () => {
    expect(shapeContour({ kind: 'rect', x: 0, y: 0, w: 200, h: 200, turn: 45 })).toEqual([on(100, -41), on(-41, 100), on(100, 241), on(241, 100)]);
    same(shapeContour({ kind: 'ellipse', x: 0, y: 0, w: 200, h: 100, turn: 90 }), shapeContour({ kind: 'ellipse', x: 50, y: -50, w: 100, h: 200 }));
    const e = shapeContour({ kind: 'ellipse', x: 0, y: 0, w: 400, h: 200, turn: 30 });
    expect(e.filter(p => p.on).length).toBe(8);
    expect(curveProblems(e, { most: 9 }).filter(f => f.kind === 'extreme')).toEqual([]);
    expect(curveProblems(shapeContour({ kind: 'ellipse', x: 0, y: 0, w: 400, h: 200, turn: 30 }, { extremes: false }), { most: 9 }).some(f => f.kind === 'extreme')).toBe(true);
    // its highest point is a point of the contour, with a level handle line
    const top = e.reduce((a, p) => (p.on && p.y > a.y ? p : a), { y: -Infinity }); const i = e.indexOf(top); const n = e.length;
    expect(Math.abs(e[(i + 1) % n].y - top.y)).toBeLessThanOrEqual(1); expect(Math.abs(e[(i - 1 + n) % n].y - top.y)).toBeLessThanOrEqual(1);
    expect(shapeRecipe({ kind: 'rect', turn: -90 }).turn).toBe(270);
  });

  it('knows whether a contour is still the shape of its recipe', () => {
    SHAPE_KINDS.forEach((kind) => {
      const recipe = shapeRecipe({ kind, x: 40, y: 0, w: 300, h: 500, r: 20, turn: 10 }); const made = shapeContours(recipe);
      expect(made.length).toBe(kind === 'ring' ? 2 : 1);
      expect(isShape(made, recipe)).toBe(true);
      expect(isShape(made, { ...recipe, w: 301 })).toBe(false);
      expect(isShape(made.map((c, i) => (i ? c : c.map((p, j) => (j === 1 ? { ...p, x: p.x + 3 } : p)))), recipe)).toBe(false); // a point moved by hand
    });
    const r = shapeRecipe({ kind: 'rect', x: 0, y: 0, w: 100, h: 100 });
    expect(isShape(shapeContour(r), r)).toBe(true); // one contour may be given as it is
    expect(isShape([], r)).toBe(false);
    // a box drawn backwards is the same box
    expect(shapeRecipe({ kind: 'rect', x: 100, y: 100, w: -100, h: -60 })).toEqual({ kind: 'rect', x: 0, y: 40, w: 100, h: 60, r: 0, tension: 0.5523, turn: 0 });
    expect(shapeContours({ kind: 'rect', x: 0, y: 0, w: 0, h: 50 })).toEqual([]);
  });

  it('makes the recipe of a shape being dragged out', () => {
    expect(shapeFromDrag('rect', { x: 200, y: 300 }, { x: 50, y: 100 }, { r: 10 })).toEqual({ kind: 'rect', x: 50, y: 100, w: 150, h: 200, r: 10, tension: 0.5523, turn: 0 });
    expect(shapeFromDrag('ellipse', { x: 0, y: 0 }, { x: 150, y: -90 }, { square: true })).toEqual({ kind: 'ellipse', x: 0, y: -150, w: 150, h: 150, tension: 0.5523, turn: 0 });
    expect(shapeFromDrag('ring', { x: 100, y: 100 }, { x: 150, y: 180 }, { centred: true, thickness: 20 })).toEqual({ kind: 'ring', x: 50, y: 20, w: 100, h: 160, tension: 0.5523, thickness: 20, turn: 0 });
    // a polygon is dragged from its middle to a corner, as the editor does now
    const a = { x: 300, y: 300 }; const b = { x: 420, y: 250 }; const rad = Math.hypot(120, 50); const rot = (Math.atan2(-50, 120) * 180) / Math.PI - 90;
    const want = polygonContour(a.x, a.y, rad, { sides: 7, rotate: rot }); const got = shapeContour(shapeFromDrag('polygon', a, b, { sides: 7 }));
    got.forEach((p, i) => { expect(Math.abs(p.x - want[i].x)).toBeLessThanOrEqual(1); expect(Math.abs(p.y - want[i].y)).toBeLessThanOrEqual(1); });
    expect(got[0]).toEqual(on(420, 250)); // the first corner is under the pointer
    expect(shapeFromDrag('star', a, b, { upright: true, sides: 5, inner: 0.4 }).turn).toBe(0);
  });

  it('gives the places to pull it by, and the recipe after a pull', () => {
    const rect = shapeRecipe({ kind: 'rect', x: 0, y: 0, w: 200, h: 100, r: 20 });
    expect(shapeHandles(rect)).toEqual([{ id: 'size', x: 200, y: 100 }, { id: 'radius', x: 20, y: 100 }]);
    expect(shapeHandles(rect, { reach: 30 })[2]).toEqual({ id: 'turn', x: 100, y: 130 });
    expect(moveShapeHandle(rect, 'radius', { x: 35, y: 90 }).r).toBe(35);
    expect(moveShapeHandle(rect, 'radius', { x: 300, y: 90 }).r).toBe(50); expect(moveShapeHandle(rect, 'radius', { x: -30, y: 90 }).r).toBe(0);
    expect(moveShapeHandle(rect, 'size', { x: 260, y: 140 })).toEqual({ ...rect, w: 260, h: 140 });
    expect(moveShapeHandle(rect, 'size', { x: 260, y: 140 }, { square: true })).toEqual({ ...rect, w: 260, h: 260 });
    expect(moveShapeHandle(rect, 'turn', { x: 0, y: 150 }).turn).toBeCloseTo(45, 6);
    expect(moveShapeHandle(rect, 'turn', { x: 0, y: 140 }, { step: 15 }).turn).toBe(45);
    const ring = shapeRecipe({ kind: 'ring', x: 0, y: 0, w: 400, h: 300, thickness: 60 });
    expect(shapeHandles(ring)[1]).toEqual({ id: 'thickness', x: 200, y: 240 });
    expect(moveShapeHandle(ring, 'thickness', { x: 200, y: 210 }).thickness).toBe(90);
    const star = shapeRecipe({ kind: 'star', x: 0, y: 0, w: 400, h: 400, sides: 5, inner: 0.5 });
    const inner = shapeHandles(star).find(q => q.id === 'inner'); const made = shapeContour(star);
    expect([Math.round(inner.x), Math.round(inner.y)]).toEqual([made[1].x, made[1].y]); // on the star's first inner corner
    expect(moveShapeHandle(star, 'inner', { x: 200 + (inner.x - 200) * 1.5, y: 200 + (inner.y - 200) * 1.5 }).inner).toBeCloseTo(0.75, 6);
    // a turned shape: the handles turn with it, and a pull on its size leaves the opposite corner where it is
    const tilted = shapeRecipe({ kind: 'rect', x: 0, y: 0, w: 200, h: 100, turn: 30 });
    const size = shapeHandles(tilted)[0]; const before = shapeContour(tilted, { round: false })[0];
    const dir = { x: Math.cos(Math.PI / 6), y: Math.sin(Math.PI / 6) };
    const wider = moveShapeHandle(tilted, 'size', { x: size.x + dir.x * 50, y: size.y + dir.y * 50 });
    expect(wider.w).toBeCloseTo(250, 6); expect(wider.h).toBeCloseTo(100, 6);
    const after = shapeContour(wider, { round: false })[0];
    expect(after.x).toBeCloseTo(before.x, 6); expect(after.y).toBeCloseTo(before.y, 6);
  });

  it('is quick', () => {
    const t = SHAPE_KINDS.map(kind => `${kind} ${(timed(() => shapeContours({ kind, x: 0, y: 0, w: 400, h: 300, r: 30, thickness: 50, sides: 7 })) * 1000).toFixed(1)}`);
    const turnedEllipse = timed(() => shapeContours({ kind: 'ellipse', x: 0, y: 0, w: 400, h: 300, turn: 25 })) * 1000;
    console.log(`shape timings (µs): ${t.join(', ')}; an ellipse that is turned, with its extremes ${turnedEllipse.toFixed(1)}`);
    expect(turnedEllipse).toBeLessThan(1000);
  });
});

describe('what a shape snaps to', () => {
  // letters of straight stems 80 wide (one of them 78), bars 60 thick, counters 240 wide
  const stemI = (w = 80) => [box(60, 0, 60 + w, 700)];
  const letterH = [[on(60, 0), on(60, 700), on(140, 700), on(140, 380), on(380, 380), on(380, 700), on(460, 700), on(460, 0), on(380, 0), on(380, 320), on(140, 320), on(140, 0)]];
  const letterO = shapeContours({ kind: 'ring', x: 40, y: -12, w: 520, h: 724, thickness: 90 });
  const twoStems = [box(60, 0, 140, 500), box(380, 0, 460, 500)]; // the gap between them is no stem
  const project = (glyphs) => ({ upm: 1000, os2: { sxHeight: 500, sCapHeight: 700 }, hhea: { ascender: 800, descender: -200 }, glyphs: glyphs.map(contours => ({ contours })) });

  it('finds the stem widths the font uses, the commonest first', () => {
    const p = project([stemI(), letterH, letterO, twoStems, stemI(78), [box(60, 0, 180, 700)], [box(60, 0, 180, 500)], []]);
    p.glyphs.push({ contours: stemI(33), removed: true });
    expect(stemsUsed(p)).toEqual([{ w: 80, n: 4 }, { w: 120, n: 2 }]); // 78 counts as 80; the O has no straight stem
    expect(stemsUsed(p, { most: 1 })).toEqual([{ w: 80, n: 4 }]);
    expect(stemsUsed(p, { axis: 'y' })).toEqual([{ w: 60, n: 1 }]); // the bar of the H
    expect(stemsUsed({ upm: 1000, glyphs: [] })).toEqual([]); expect(stemsUsed(null)).toEqual([]);
    // an outline wound the other way measures the same
    expect(stemsUsed(project([letterH.map(c => [...c].reverse())]))).toEqual([{ w: 80, n: 1 }]);
    // a slanted side or a short one is no stem
    expect(stemsUsed(project([[[on(0, 0), on(100, 700), on(180, 700), on(80, 0)]], [box(0, 0, 80, 60)]]))).toEqual([]);
  });

  it('snaps a width to a used stem when it is near one', () => {
    const stems = [{ w: 80, n: 4 }, { w: 120, n: 2 }];
    expect(snapToStem(84, stems)).toBe(80); expect(snapToStem(117, stems)).toBe(120); expect(snapToStem(100, stems)).toBe(100);
    expect(snapToStem(95, stems, 20)).toBe(80); expect(snapToStem(50, [])).toBe(50); expect(snapToStem(50, null)).toBe(50);
  });

  it('measures many glyphs once, quickly', () => {
    const glyphs = Array.from({ length: 200 }, (_, i) => (i % 3 === 0 ? letterH.map(c => c.map(q => ({ ...q }))) : i % 3 === 1 ? shapeContours({ kind: 'ring', x: 40, y: -12, w: 520, h: 724, thickness: 90 }) : [box(60, 0, 140 + (i % 2) * 20, 700)]));
    const p = project(glyphs);
    const t0 = performance.now(); const first = stemsUsed(p); const cold = performance.now() - t0;
    const warm = timed(() => stemsUsed(p), 200);
    console.log(`stems of 200 glyphs: ${cold.toFixed(1)} ms the first time, ${(warm * 1000).toFixed(0)} µs after (each glyph is measured once): ${first.map(q => `${q.w} (${q.n})`).join(', ')}`);
    expect(first[0]).toEqual({ w: 80, n: 100 }); expect(first[1]).toEqual({ w: 100, n: 33 });
    expect(cold).toBeLessThan(200); expect(warm).toBeLessThan(2);
  });

  it('gives the overshoot: about 3 % of the x-height', () => {
    expect(overshootFor({ xHeight: 500 })).toBe(15);
    expect(overshootFor(project([]))).toBe(15);
    expect(overshootFor({ upm: 2048, os2: { sxHeight: 1062 } })).toBe(32);
    expect(overshootFor({ upm: 1000 })).toBe(15); // no x-height known: half the em
    expect(overshootFor({ xHeight: 20 })).toBe(1);
    expect(linesOf(project([]))).toEqual({ baseline: 0, xHeight: 500, capHeight: 700, ascender: 800, descender: -200, upm: 1000 });
  });

  it('a round shape between the baseline and the x-height gets its overshoot; a flat one stands on the lines', () => {
    const p = project([]);
    const o = snapShape({ kind: 'ellipse', x: 50, y: -8, w: 480, h: 512 }, p);
    expect(o).toEqual({ recipe: { kind: 'ellipse', x: 50, y: -15, w: 480, h: 530, tension: 0.5523, turn: 0 }, top: 'xHeight', bottom: 'baseline', overshoot: 15 });
    const c = shapeContour(o.recipe);
    expect(Math.max(...c.map(q => q.y))).toBe(515); expect(Math.min(...c.map(q => q.y))).toBe(-15);
    const flat = snapShape({ kind: 'rect', x: 50, y: -8, w: 480, h: 512 }, p);
    expect([flat.recipe.y, flat.recipe.h, flat.top, flat.bottom, flat.overshoot]).toEqual([0, 500, 'xHeight', 'baseline', 0]);
    // a capital O: a ring from the baseline to the cap height
    const cap = snapShape({ kind: 'ring', x: 40, y: 6, w: 520, h: 690, thickness: 90 }, p);
    expect([cap.recipe.y, cap.recipe.h, cap.top, cap.bottom, cap.recipe.thickness]).toEqual([-15, 730, 'capHeight', 'baseline', 90]);
    // only the side that is near a line moves
    const dot = snapShape({ kind: 'ellipse', x: 0, y: 4, w: 100, h: 100 }, p);
    expect([dot.recipe.y, dot.recipe.h, dot.top, dot.bottom]).toEqual([-15, 119, null, 'baseline']);
    // far from every line it stays as it is; a turned ellipse stands on the line without overshoot
    expect(snapShape({ kind: 'ellipse', x: 0, y: 100, w: 100, h: 200 }, p)).toEqual({ recipe: shapeRecipe({ kind: 'ellipse', x: 0, y: 100, w: 100, h: 200 }), top: null, bottom: null, overshoot: 15 });
    expect(snapShape({ kind: 'ellipse', x: 0, y: 5, w: 300, h: 200, turn: 30 }, p).recipe.y).toBe(0);
    // the reach and the overshoot can be given
    expect(snapShape({ kind: 'ellipse', x: 0, y: -30, w: 100, h: 530 }, p, { reach: 40, overshoot: 10 }).recipe).toMatchObject({ y: -10, h: 520 });
    expect(snapShape({ kind: 'ellipse', x: 0, y: -30, w: 100, h: 560 }, p).bottom).toBe(null);
  });
});
