import { describe, it, expect } from 'vitest';
import { SHAPE_BOOLS, aliveRecipes, boolPick, changeShape, contourOf, liveShapesOf, plainShape, recipeFromDrag, shapeUnder, withShape } from '../src/studio/shapeLive';
import { isShape, moveShapeHandle, shapeHandles } from '../src/fontlab/engine/liveShapes';
import { reverseContour } from '../src/fontlab/engine/outline';

const box = (x = 0, y = 0, s = 100) => [{ x, y, on: true }, { x, y: y + s, on: true }, { x: x + s, y: y + s, on: true }, { x: x + s, y, on: true }];
const glyph = (recipes, extra = []) => ({ contours: [...extra, ...recipes.map(contourOf)], meta: { shapes: recipes } });
const moved = (c, dx, dy) => c.map(p => ({ ...p, x: p.x + dx, y: p.y + dy }));

describe('shapes that stay shapes', () => {
  it('makes a recipe of what a shape tool drags out, with the numbers of the bar', () => {
    const r = recipeFromDrag({ kind: 'rect', a: { x: 0, y: 0 }, b: { x: 300, y: 200 } }, { radius: 40 }); expect(r).toMatchObject({ kind: 'rect', x: 0, y: 0, w: 300, h: 200, r: 40 });
    expect(contourOf(r).filter(p => p.on)).toHaveLength(8); expect(contourOf(recipeFromDrag({ kind: 'rect', a: { x: 0, y: 0 }, b: { x: 300, y: 200 } }))).toHaveLength(4);
    expect(recipeFromDrag({ kind: 'ellipse', a: { x: 0, y: 0 }, b: { x: 300, y: 200 } }).kind).toBe('ellipse');
    const p = recipeFromDrag({ kind: 'polygon', a: { x: 0, y: 0 }, b: { x: 0, y: 100 }, upright: true }, { sides: 5 }); expect(p).toMatchObject({ kind: 'polygon', sides: 5, w: 200 }); expect(contourOf(p)).toHaveLength(5);
    const s = recipeFromDrag({ kind: 'polygon', a: { x: 0, y: 0 }, b: { x: 0, y: 100 } }, { sides: 5, star: 40 }); expect(s).toMatchObject({ kind: 'star', inner: 0.4 }); expect(contourOf(s)).toHaveLength(10);
  });
  it('finds its shapes in the letter: as made, moved as a whole, turned round as a hole; not once a point was moved', () => {
    const a = recipeFromDrag({ kind: 'rect', a: { x: 0, y: 0 }, b: { x: 300, y: 200 } }, { radius: 40 }); const b = recipeFromDrag({ kind: 'ellipse', a: { x: 400, y: 0 }, b: { x: 600, y: 200 } });
    const g = glyph([a, b], [box(900)]); let live = liveShapesOf(g);
    expect(live.map(x => [x.id, x.ci, x.turned])).toEqual([[0, 1, false], [1, 2, false]]);
    const g2 = { ...g, contours: [g.contours[0], moved(g.contours[1], 50, -20), reverseContour(g.contours[2])] }; live = liveShapesOf(g2);
    expect(live[0].recipe).toMatchObject({ x: 50, y: -20, w: 300 }); expect(live[1].turned).toBe(true); expect(isShape(g2.contours[1], live[0].recipe)).toBe(true);
    const g3 = { ...g, contours: [g.contours[0], g.contours[1].map((p, i) => (i === 2 ? { ...p, x: p.x + 7 } : p)), g.contours[2]] };
    expect(liveShapesOf(g3).map(x => x.id)).toEqual([1]); expect(aliveRecipes(g3)).toHaveLength(1);
    expect(liveShapesOf({ contours: [box()], meta: {} })).toEqual([]); expect(liveShapesOf(null)).toEqual([]);
  });
  it('equal shapes keep their own places: the one just drawn is the one in hand, wherever it stands in the list', () => {
    const at = (x) => recipeFromDrag({ kind: 'rect', a: { x, y: 0 }, b: { x: x + 100, y: 100 } }); let g = { contours: [], meta: {} }; let id = null;
    [0, 200, 400].forEach((x) => { g = { ...g, contours: [...g.contours, contourOf(at(x))] }; const more = withShape(g, at(x)); id = more.id; g = { ...g, meta: { shapes: more.shapes } }; });
    expect(liveShapesOf(g).map(x => [x.recipe.x, x.ci])).toEqual([[0, 0], [200, 1], [400, 2]]); expect(liveShapesOf(g).find(x => x.id === id).recipe.x).toBe(400);
  });
  it('tells two equal shapes apart: each recipe has its own contour', () => {
    const a = recipeFromDrag({ kind: 'rect', a: { x: 0, y: 0 }, b: { x: 100, y: 100 } }); const g = glyph([a, a]);
    expect(liveShapesOf(g).map(x => x.ci).sort()).toEqual([0, 1]);
  });
  it('changes a shape after other work: the corner radius of a rectangle, and the contour is made anew where it stands', () => {
    const a = recipeFromDrag({ kind: 'rect', a: { x: 0, y: 0 }, b: { x: 300, y: 200 } }, { radius: 0 }); const g = glyph([a], [box(900)]);
    const g2 = { ...g, contours: [...g.contours, box(1200)] }; // (something else was drawn since)
    const res = changeShape(g2, 0, { ...liveShapesOf(g2)[0].recipe, r: 50 }); expect(res.contours).toHaveLength(3); expect(res.contours[1].filter(p => p.on)).toHaveLength(8);
    expect(res.contours[0]).toBe(g2.contours[0]); expect(res.contours[2]).toBe(g2.contours[2]); expect(res.shapes[0].r).toBe(50);
    const after = { contours: res.contours, meta: { shapes: res.shapes } }; expect(liveShapesOf(after)).toHaveLength(1);
    const pulled = moveShapeHandle(res.shapes[0], 'radius', { x: 20, y: 200 }); expect(pulled.r).toBe(20);
    expect(shapeHandles(res.shapes[0], { reach: 30 }).map(h => h.id)).toEqual(['size', 'radius', 'turn']);
    expect(changeShape(g2, 4, a)).toBeNull();
  });
  it('keeps a hole a hole when its shape changes', () => {
    const a = recipeFromDrag({ kind: 'ellipse', a: { x: 0, y: 0 }, b: { x: 200, y: 200 } }); const g = { contours: [reverseContour(contourOf(a))], meta: { shapes: [a] } };
    const res = changeShape(g, 0, { ...a, w: 300 }); expect(liveShapesOf({ contours: res.contours, meta: { shapes: res.shapes } })[0].turned).toBe(true);
  });
  it('adds a shape to the list, drops the dead ones with it, and makes a shape plain points', () => {
    const a = recipeFromDrag({ kind: 'rect', a: { x: 0, y: 0 }, b: { x: 100, y: 100 } }); const b = recipeFromDrag({ kind: 'ellipse', a: { x: 400, y: 0 }, b: { x: 600, y: 200 } });
    const g = { contours: [contourOf(b)], meta: { shapes: [a, b] } }; // (a's contour was deleted)
    const more = withShape(g, a); expect(more.shapes).toHaveLength(2); expect(more.id).toBe(1); expect(more.shapes[0].kind).toBe('ellipse');
    expect(plainShape(glyph([a, b]), 0).map(x => x.kind)).toEqual(['ellipse']);
  });
  it('knows the shape under a place, and what it is combined with', () => {
    const a = recipeFromDrag({ kind: 'rect', a: { x: 0, y: 0 }, b: { x: 300, y: 200 } }); const g = glyph([a], [box(900)]);
    expect(shapeUnder(g, { x: 150, y: 100 })?.id).toBe(0); expect(shapeUnder(g, { x: 950, y: 50 })).toBeNull();
    expect(boolPick(g.contours, 1)).toEqual([1]); // (the box far away takes no part)
    expect(boolPick([box(), box(50, 50), box(900)], 0)).toEqual([1, 0]); expect(boolPick([box(), box(50), box(20, 20)], 0, new Set([0, 2]))).toEqual([2, 0]);
    expect(SHAPE_BOOLS.map(x => x[0])).toEqual(['union', 'difference', 'intersect']);
  });
});
