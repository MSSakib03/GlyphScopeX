import { describe, it, expect } from 'vitest';
import { mendSpot, pullTension, tensionLines, weakSpots } from '../src/studio/pointEdits.js';
import { aliveRecipes, changeShape, liveShapesOf, recipeFromDrag, roundSide, withShape } from '../src/studio/shapeLive.js';
import { shapeContours } from '../src/fontlab/engine/liveShapes.js';
import { pencilShape, unitFor } from '../src/studio/pencilLine.js';
import { restyled } from '../src/studio/strokeWidth.js';
import { strokePiece } from '../src/fontlab/engine/live.js';

const on = (x, y, smooth = true) => ({ x, y, on: true, ...(smooth ? { smooth } : {}) }); const off = (x, y) => ({ x, y, on: false, cubic: true });
const round = () => shapeContours({ kind: 'ellipse', x: 0, y: 0, w: 400, h: 400 })[0];

describe('the line between two handles', () => {
  it('is there for the curves of what is chosen, with the tension as a number', () => {
    const c = round();
    expect(tensionLines([c], new Set())).toEqual([]);
    const top = tensionLines([c], new Set(['0:0'])); expect(top).toHaveLength(2); expect(top.map(l => l.percent)).toEqual([55, 55]);
    expect(tensionLines([c], new Set(['0:1']))).toHaveLength(1); // a handle: its own curve
    expect(tensionLines([c], new Set(['0:0']), { set: new Set([1]) })).toEqual([]); // (a locked layer)
  });
  it('pulled outwards makes the curve squarer, inwards rounder, and leaves the points and the directions of the handles', () => {
    const c = round(); const [l] = tensionLines([c], new Set(['0:1']));
    const out = pullTension([c], l, l.mid, { x: l.mid.x + 30, y: l.mid.y + 30 }); const inw = pullTension([c], l, l.mid, { x: l.mid.x - 30, y: l.mid.y - 30 });
    const pc = (cs) => tensionLines(cs, new Set(['0:1']))[0].percent;
    expect(pc(out)).toBe(85); expect(pc(inw)).toBe(25); // (the dot follows the pointer: 30 of the 100 units to where the handles meet)
    out[0].forEach((p, i) => { if (i !== 1 && i !== 2) expect(p).toBe(c[i]); });
    expect(out[0][1].y).toBe(c[1].y); expect(out[0][2].x).toBe(c[2].x);
    expect(pc(pullTension([c], l, l.mid, { x: 5000, y: 5000 }))).toBe(100); // never past where the handles meet
    expect(pullTension([c], l, l.mid, l.mid)).toEqual([c]);
  });
});

describe('weak spots', () => {
  it('names three at most, tells how many there are, and mends them one by one until none is left', () => {
    const kinked = [on(0, 0), off(0, 110), off(60, 200), on(200, 200), off(330, 230), off(400, 110), on(400, 0), on(200, 0, false), on(201, 1, false)];
    let cs = [kinked, round().map(p => ({ ...p, x: p.x + 900 }))]; const first = weakSpots(cs);
    expect(first.all).toBeGreaterThan(0); expect(first.spots.length).toBeLessThanOrEqual(3); expect(first.spots.every(q => q.ci === 0 && q.label)).toBe(true);
    let n = 0; for (; n < 10; n++) { const { spots } = weakSpots(cs); const next = spots.length && mendSpot(cs, spots[0]); if (!next) break; cs = next; }
    expect(weakSpots(cs).all).toBeLessThan(first.all); expect(n).toBeGreaterThan(0); expect(cs[1]).toHaveLength(12);
  });
  it('finds none in a circle', () => { expect(weakSpots([round()])).toEqual({ spots: [], all: 0 }); });
});

describe('a ring, and round shapes between the lines', () => {
  const font = { upm: 1000, os2: { sxHeight: 500, sCapHeight: 700 }, hhea: { ascender: 800, descender: -200 } };
  it('gets its overshoot when it is drawn from line to line, and only then', () => {
    const sh = { kind: 'ellipse', a: { x: 50, y: 0 }, b: { x: 450, y: 500 } };
    expect(recipeFromDrag(sh)).toMatchObject({ y: 0, h: 500 });
    expect(recipeFromDrag(sh, {}, { lines: font, reach: 4 })).toMatchObject({ x: 50, w: 400, y: -15, h: 530 });
    expect(recipeFromDrag({ ...sh, b: { x: 450, y: 460 } }, {}, { lines: font, reach: 4 })).toMatchObject({ y: -15, h: 475 });
    expect(recipeFromDrag({ ...sh, b: { x: 550, y: 500 } }, {}, { lines: font, reach: 4, round: true })).toMatchObject({ x: 35, w: 530, h: 530 });
    expect(recipeFromDrag({ ...sh, kind: 'rect' }, {}, { lines: font, reach: 4 })).toMatchObject({ y: 0, h: 500 });
    expect(recipeFromDrag({ kind: 'ellipse', a: { x: 0, y: 0 }, b: { x: 40, y: 40 } }, {}, { lines: font, reach: 4 })).toMatchObject({ y: 0, h: 40 }); // a dot of 40 is left alone
  });
  it('is one live shape of two contours: its thickness can be changed, moved it stays a ring, a point moved by hand ends it', () => {
    const recipe = recipeFromDrag({ kind: 'ellipse', a: { x: 50, y: 0 }, b: { x: 450, y: 500 }, thickness: roundSide(80) }, { ring: true }); expect(recipe).toMatchObject({ kind: 'ring', thickness: 88 });
    const pair = shapeContours(recipe); const g = { contours: [round(), ...pair], meta: {} }; g.meta.shapes = withShape(g, recipe).shapes;
    expect(liveShapesOf(g)).toMatchObject([{ ci: 1, hole: 2, turned: false }]);
    const res = changeShape(g, 0, { ...recipe, thickness: 60 }); expect(res.contours).toHaveLength(3); expect(res.contours[1]).toEqual(pair[0]); expect(res.contours[2]).not.toEqual(pair[1]);
    const moved = { contours: g.contours.map(c => c.map(p => ({ ...p, x: p.x + 30 }))), meta: g.meta }; expect(liveShapesOf(moved)[0].recipe.x).toBe(80);
    const pulled = { ...g, contours: g.contours.map((c, i) => (i === 2 ? c.map((p, k) => (k ? p : { ...p, y: p.y - 9 })) : c)) }; expect(aliveRecipes(pulled)).toEqual([]);
    const gone = { ...g, contours: g.contours.slice(0, 2) }; expect(liveShapesOf(gone)).toEqual([]);
  });
});

describe('what the hand drew', () => {
  it('stays in a small quick sketch: a zigzag 40 units wide, drawn close up, keeps its corners', () => {
    const corners = [[0, 0], [10, 30], [20, 4], [30, 30], [40, 0]]; const raw = []; const zoom = 12;
    corners.slice(1).forEach(([x, y], i) => { const [a, b] = corners[i]; for (let k = 0; k < 16; k++) raw.push({ x: a + ((x - a) * k) / 16, y: b + ((y - b) * k) / 16, t: raw.length * 8 }); }); raw.push({ x: 40, y: 0, t: raw.length * 8 });
    const got = pencilShape(raw, 0.55, { unit: unitFor(raw, zoom, 'pen') }); const pts = got.contour.filter(p => p.on);
    corners.forEach(([x, y]) => expect(Math.min(...pts.map(p => Math.hypot(p.x - x, p.y - y)))).toBeLessThan(3));
  });
  it('is kept under a stroke that is smoothed: at 0 it is the hand\'s own line again', () => {
    const it0 = strokePiece({ line: [[0, 0], [100, 9], [200, -8], [300, 0]].map(([x, y]) => ({ x, y })), raw: null, size: 80, brush: { kind: 'round' }, steadyBy: 18 });
    const more = restyled(it0, { steady: 60 }); expect(more.steady).toBe(60); expect(more.line).toBe(it0.line); expect(restyled(more, { steady: 0 }).line).toBe(it0.line);
  });
});
