// The drawing window (TextTab.jsx) and what it goes by: faults found in the audit of round 1, area 13.
import { beforeAll, describe, expect, it } from 'vitest';
import { caughtAlong, drawnSides, hardlyMoved, keysOf, sidesThere, wholeChosen } from '../src/studio/canvasRules';
import { boolPick, contourOf, liveShapesOf, recipeFromDrag } from '../src/studio/shapeLive';
import { shapeContours } from '../src/fontlab/engine/liveShapes';
import { combineContours, loadPathOps } from '../src/fontlab/engine/pathops';
import { signedArea } from '../src/fontlab/engine/outline';
import { snapTo } from '../src/fontlab/engine/drawTools';
import { createLifts } from '../src/studio/lifts';
import { editInHand, layerInHand, ownOf } from '../src/studio/layerEdit';
import { addLayer, followLayersIn, layersOf } from '../src/fontlab/engine/layers';
import { addPiece, changePieces, drawPiece, livePieces, strokePiece } from '../src/fontlab/engine/live';
import { cutStroke } from '../src/fontlab/engine/strokeEdit';
import { BRUSH_SET } from '../src/fontlab/engine/brushes';

const box = (x0, y0, x1, y1) => [{ x: x0, y: y0, on: true }, { x: x0, y: y1, on: true }, { x: x1, y: y1, on: true }, { x: x1, y: y0, on: true }];
const ink = (cs) => Math.round(Math.abs(cs.reduce((a, c) => a + signedArea(c), 0)));

describe('A drag with Shift stays level or upright (canvasRules.js)', () => {
  it('is not pulled off its way by a point beside it, and is still caught along it', () => {
    const near = { xs: [], ys: [470], points: [{ x: 206, y: 900 }] }; // (a point of another shape 6 units to the right, a line at 470)
    const got = snapTo(200, 468, near, 8); expect(got).toMatchObject({ x: 206, y: 470, sx: 'point' });
    expect(caughtAlong(got, 'y', 200, 468)).toEqual({ x: 200, y: 470, sx: null, sy: 'line' });
    expect(caughtAlong(got, 'x', 200, 468)).toEqual({ x: 206, y: 468, sx: 'point', sy: null });
    expect(caughtAlong(got, null, 200, 468)).toBe(got);
  });
});

describe('A click with a shape tool (canvasRules.js)', () => {
  it('is a click also when the hand slips a pixel or two, a finger a little more', () => {
    expect(hardlyMoved({ x: 10, y: 10 }, { x: 12, y: 12 })).toBe(true); expect(hardlyMoved({ x: 10, y: 10 }, { x: 14, y: 13 })).toBe(false);
    expect(hardlyMoved({ x: 10, y: 10 }, { x: 14, y: 13 }, true)).toBe(true); expect(hardlyMoved(undefined, { x: 0, y: 0 })).toBe(false);
  });
});

describe('What a tap of the Pencil and Delete take hold of (canvasRules.js)', () => {
  const cs = [box(0, 0, 10, 10), box(20, 0, 30, 10), box(40, 0, 50, 10)];
  it('the shape under the tap, also when one before it is locked or hidden; nothing for a shape of a sketch', () => {
    const seen = cs.slice(1); // (the first is locked: the tools are not given it)
    expect([...keysOf(cs, seen[1])]).toEqual(['2:0', '2:1', '2:2', '2:3']); expect(keysOf(cs, box(0, 0, 10, 10)).size).toBe(0); expect(keysOf(cs, null).size).toBe(0);
  });
  it('whole shapes only when nothing else is chosen with them', () => {
    const whole = [0, 1, 2, 3].map(i => `1:${i}`);
    expect([...wholeChosen(cs, new Set(whole))]).toEqual([1]); expect(wholeChosen(cs, new Set([...whole, '2:0']))).toBeNull(); expect(wholeChosen(cs, new Set())).toBeNull();
  });
});

describe('“Keep as drawn” (canvasRules.js)', () => {
  const raw = [{ x: 0, y: 0 }, { x: 50, y: 4 }, { x: 100, y: 0 }]; const other = raw.map(p => ({ ...p, x: 600 - p.x }));
  it('is for the strokes the line became, not for one that was there before', () => {
    const sides = drawnSides([{ id: 'hand' }], [{ id: 'tidy' }], [raw]);
    expect(sidesThere(sides, [{ id: 'tidy' }])).toBe(true); expect(sidesThere(sides, [{ id: 'hand' }])).toBe(true); // (after one Undo)
    expect(sidesThere(sides, [{ id: 'older' }])).toBe(false); expect(sidesThere(sides, [])).toBe(false); // (after two)
  });
  it('gives each side of a mirror its own line back', () => {
    const sides = drawnSides([{ id: 'a' }, { id: 'b' }], [], [raw, other]); expect(sides).toEqual([{ ids: ['a'], raw }, { ids: ['b'], raw: other }]);
  });
});

describe('A shape added to, cut from or crossed with the drawing (shapeLive.js, pathops.js)', () => {
  beforeAll(async () => { await loadPathOps(); });
  it('cuts with the shape in hand, also when something was drawn after it', () => {
    const cs = [box(0, 0, 400, 400), box(300, 0, 500, 400)]; // the first is the shape in hand
    const cut = combineContours(cs, boolPick(cs, 0), 'difference'); const xs = cut.flat().map(p => p.x);
    expect([Math.min(...xs), Math.max(...xs)]).toEqual([400, 500]); // what is left of the other one
  });
  it('takes a ring with its hole', () => {
    const ring = recipeFromDrag({ kind: 'ellipse', a: { x: 100, y: 100 }, b: { x: 300, y: 300 }, thickness: 40 }, { ring: true }); const [outer, hole] = shapeContours(ring); const slab = box(0, 0, 400, 400);
    const g = { contours: [slab, outer, hole], meta: { shapes: [ring] } }; const [it1] = liveShapesOf(g); expect([it1.ci, it1.hole]).toEqual([1, 2]);
    const idx = boolPick(g.contours, it1.ci, null, it1.hole); expect(idx).toEqual([0, 1, 2]);
    const band = ink([outer]) - ink([hole]); const about = (a, b) => expect(Math.abs(a - b)).toBeLessThan(b * 0.01);
    about(ink(combineContours(g.contours, idx, 'difference', 2)), 160000 - band); about(ink(combineContours(g.contours, idx, 'intersect', 2)), band);
    expect(boolPick([outer, hole], 0, null, 1)).toEqual([0, 1]); expect(combineContours([outer, hole], [0, 1], 'difference', 2)).toBeNull(); // (nothing else is there)
  });
  it('a plain shape is picked as it was', () => {
    const cs = [contourOf(recipeFromDrag({ kind: 'rect', a: { x: 0, y: 0 }, b: { x: 100, y: 100 } })), box(50, 50, 150, 150)]; expect(boolPick(cs, 0)).toEqual([1, 0]);
  });
});

describe('A stroke parted in a letter of several drawing layers (layerEdit.js)', () => {
  beforeAll(async () => { await loadPathOps(); });
  const painted = () => {
    let g = { name: 'a', unicodes: [97], advance: 600, contours: [box(20, 0, 60, 600)], components: [], meta: {} }; g = addLayer(g, { name: 'Top' }); const top = layersOf(g).find(l => l.name === 'Top');
    let p = { upm: 1000, glyphs: [g] }; const item = strokePiece({ line: [{ x: 100, y: 300 }, { x: 350, y: 305 }, { x: 600, y: 300 }], size: 80, brush: BRUSH_SET[0] }); const band = drawPiece(p, item);
    p = editInHand(p, 0, top, cs => [...cs, ...band], q => addPiece(q, 0, item, band)); return { p, item, top: layerInHand(p.glyphs[0], top.id) };
  };
  const parted = (item) => (q) => changePieces(q, [0], it => (it.id === item.id ? cutStroke(it, { x: 350, y: 500 }, { x: 350, y: 100 }) : it));
  it('is parted although its outline stands where it did until then (Eraser and Knife)', () => {
    const { p, item, top } = painted(); expect(livePieces(p.glyphs[0])).toHaveLength(1);
    const cut = editInHand(p, 0, top, cs => cs.slice(), parted(item)); expect(livePieces(cut.glyphs[0])).toHaveLength(2);
    const rubbed = editInHand(p, 0, top, cs => ({ contours: cs.slice(), open: [] }), parted(item), { lines: true }); expect(livePieces(rubbed.glyphs[0])).toHaveLength(2);
    const now = followLayersIn(p.glyphs[0], cut.glyphs[0]).glyph; expect(ownOf(now, layerInHand(now, top.id))).toHaveLength(2); // (both parts in its layer)
  });
  it('nothing goes along when the tool leaves the outline alone, and a sketch has nothing that does', () => {
    const { p, item, top } = painted(); expect(editInHand(p, 0, top, cs => cs, parted(item))).toBe(p); expect(editInHand(p, 0, top, () => null, parted(item), { lines: true })).toBe(p);
    const g = addLayer(p.glyphs[0], { kind: 'sketch', contours: [box(0, 0, 10, 10)] }); const sketch = layersOf(g).find(l => l.kind === 'sketch'); const q = { ...p, glyphs: [g] };
    expect(livePieces(editInHand(q, 0, sketch, cs => [...cs, box(20, 0, 30, 10)], parted(item)).glyphs[0])).toHaveLength(1);
  });
});

describe('A stroke that waits for a long drag to end (lifts.js)', () => {
  it('lands when the drag is over, however long it took', () => {
    const timers = []; const lifts = createLifts({ later: (fn) => timers.push(fn), sooner: () => {} }); const seen = []; let dragging = true; lifts.hold(() => dragging);
    lifts.begin(1).land(() => seen.push('stroke')); timers[0](); expect(seen).toEqual([]); expect(lifts.pending()).toBe(1); expect(timers).toHaveLength(2);
    dragging = false; lifts.go(); expect(seen).toEqual(['stroke']); expect(lifts.pending()).toBe(0); timers[1](); expect(seen).toEqual(['stroke']);
  });
});
