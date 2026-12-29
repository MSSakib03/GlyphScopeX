// Shapes that stay shapes on the canvas (the recipes are liveShapes.js): a letter keeps the recipes of the shapes
// drawn in it (`meta.shapes`), and a recipe is alive as long as its contour stands in the letter as the recipe makes
// it. The contour may have been moved as a whole, or turned round to cut a hole; once a point of it is moved by hand
// it is an ordinary contour and the recipe is dropped the next time the list is written.

import { BOXED, overshootFor, shapeContours, shapeFromDrag, shapeRecipe, snapShape } from '../fontlab/engine/liveShapes';
import { reverseContour } from '../fontlab/engine/outline';

/** How long the handles of round sides are for "Squarer" 0…100: 0 a circle, 100 nearly a square; and back. */
export const squareness = (v) => 0.5523 + (Math.max(0, Math.min(100, v || 0)) / 100) * 0.4;
export const squarerOf = (tension) => Math.max(0, Math.round((((tension ?? 0.5523) - 0.5523) / 0.4) * 100));
/** What the Polygon tool draws: [value, on the button, what it is for]. */
export const FORMS = [
  ['polygon', 'Polygon', 'Three sides and more, or a star'],
  ['half', 'Half round', 'A flat side and a round one: brackets, bowls, ornaments'],
  ['drop', 'Drop', 'A tip and a round end: ends of strokes, petals, commas'],
  ['arrow', 'Arrow', 'An arrow to the right; turn it for the other ways'],
  ['cross', 'Cross', 'A plus sign; turned by 45° a times sign'],
];
export const formOf = (tab) => (BOXED.includes(tab?.form) ? tab.form : 'polygon');
/** The recipe of a shape as it is dragged out with a shape tool: `sh` { kind: 'rect'|'ellipse'|'polygon', a, b, upright? }, the tab's numbers for the rest. */
const drawn = (sh, tab) => {
  const tension = squareness(tab.squarer);
  if (BOXED.includes(sh.kind)) return shapeFromDrag(sh.kind, sh.a, sh.b, { r: tab.polyRadius || 0, tension, ...(tab.formThick ? { inner: tab.formThick / 100 } : {}) });
  if (sh.kind === 'polygon') { const star = (tab.star || 0) > 0; return shapeFromDrag(star ? 'star' : 'polygon', sh.a, sh.b, { upright: !!sh.upright, sides: tab.sides || 6, r: tab.polyRadius || 0, ...(star ? { inner: tab.star / 100 } : {}) }); }
  if (sh.kind === 'ellipse' && tab.ring) return shapeFromDrag('ring', sh.a, sh.b, { tension, thickness: sh.thickness || 80 });
  return shapeFromDrag(sh.kind === 'rect' ? 'rect' : 'ellipse', sh.a, sh.b, sh.kind === 'rect' ? { r: tab.radius || 0, tension } : { tension });
};
/**
 * …and, with `lines` (the font), a round shape drawn from line to line goes a little past them, as round letters do:
 * `reach`, in units, is how near a line its top or bottom must be. A circle (`round`) stays one.
 */
export const recipeFromDrag = (sh, tab = {}, { lines = null, reach = 0, round = false } = {}) => {
  const s = drawn(sh, tab); if (!lines || (s.kind !== 'ellipse' && s.kind !== 'ring') || s.h < overshootFor(lines) * 4) return s;
  const got = snapShape(s, lines, { reach }); if (!got.top && !got.bottom) return s;
  const q = got.recipe; return round ? shapeRecipe({ ...q, x: q.x + (q.w - q.h) / 2, w: q.h }) : q;
};
/** How thick a round side is drawn beside stems of this width: a tenth more, or it looks thinner than they are. */
export const roundSide = (stem) => Math.max(1, Math.round(stem * 1.1));
/** The outer contour a recipe makes (a ring has its hole besides: `shapeContours`). */
export const contourOf = (recipe) => shapeContours(recipe)[0] || [];

/** How far a contour lies from another that is otherwise the same: { dx, dy }, or null when they differ in more than their place. */
const shifted = (c, want) => {
  if (!c || c.length !== want.length || !c.length) return null;
  const dx = c[0].x - want[0].x; const dy = c[0].y - want[0].y;
  return c.every((p, i) => p.x - want[i].x === dx && p.y - want[i].y === dy && !!p.on === !!want[i].on) ? { dx, dy } : null;
};
/**
 * The live shapes of a letter: [{ id, recipe, ci, turned }]. `id`: the recipe's place in `meta.shapes`; `recipe`: as
 * it stands now (moved with its contour); `ci`: its contour; `turned`: the contour runs the other way (a hole).
 * Shapes of one size are told apart by their place: the ones that stand where they were made are found first, then those that were moved.
 */
export const liveShapesOf = (g) => {
  const list = g?.meta?.shapes; if (!Array.isArray(list) || !list.length || !g.contours?.length) return [];
  const used = new Set(); const out = []; const found = new Set();
  [true, false].forEach(still => list.forEach((given, id) => {
    if (found.has(id)) return;
    const recipe = shapeRecipe(given); const want = contourOf(recipe); const back = reverseContour(want);
    for (let ci = g.contours.length - 1; ci >= 0; ci--) {
      if (used.has(ci)) continue;
      const way = shifted(g.contours[ci], want); const other = way ? null : shifted(g.contours[ci], back); const at = way || other;
      if (at && still && (at.dx || at.dy)) continue;
      // the hole of a ring stands where the ring does, or the ring is no longer one
      if (at && recipe.kind === 'ring') {
        const hole = shapeContours(recipe)[1]; const holed = other ? reverseContour(hole) : hole;
        const hi = g.contours.findIndex((c, i) => i !== ci && !used.has(i) && (() => { const q = shifted(c, holed); return !!q && q.dx === at.dx && q.dy === at.dy; })());
        if (hi < 0) continue; used.add(hi); used.add(ci); found.add(id);
        out.push({ id, recipe: { ...recipe, x: recipe.x + at.dx, y: recipe.y + at.dy }, ci, hole: hi, turned: !!other }); break;
      }
      if (at) { used.add(ci); found.add(id); out.push({ id, recipe: at.dx || at.dy ? { ...recipe, x: recipe.x + at.dx, y: recipe.y + at.dy } : recipe, ci, turned: !!other }); break; }
    }
  }));
  return out.sort((a, b) => a.id - b.id);
};
/** The recipes that are still alive, as they stand now: what is written back when the list changes. */
export const aliveRecipes = (g) => liveShapesOf(g).sort((a, b) => a.id - b.id).map(x => x.recipe);

/**
 * One more shape in the letter's list. @returns {{ shapes, id }}  the list to keep and the new shape's place in it
 */
export const withShape = (g, recipe) => { const shapes = aliveRecipes(g); return { shapes: [...shapes, shapeRecipe(recipe)], id: shapes.length }; };
/**
 * A live shape with another recipe: its contour is made anew where it stands (a hole stays a hole).
 * @returns {{ contours, shapes, id } | null}  null when the shape is not alive
 */
export const changeShape = (g, id, recipe) => {
  const all = liveShapesOf(g).sort((a, b) => a.id - b.id); const k = all.findIndex(x => x.id === id); if (k < 0) return null;
  const next = shapeRecipe(recipe); const [c = [], hole] = shapeContours(next); if (c.length < 3) return null;
  const way = (x) => (all[k].turned ? reverseContour(x) : x);
  return { contours: g.contours.map((x, i) => (i === all[k].ci ? way(c) : hole && i === all[k].hole ? way(hole) : x)), shapes: all.map((x, i) => (i === k ? next : x.recipe)), id: k };
};
/** The list without one shape: its contour stays, as plain points. */
export const plainShape = (g, id) => liveShapesOf(g).filter(x => x.id !== id).sort((a, b) => a.id - b.id).map(x => x.recipe);
/** The live shape under a place (its box, turned as it is), the topmost first; null when none. */
export const shapeUnder = (g, p) => {
  const hit = liveShapesOf(g).filter(({ recipe: s }) => {
    const cx = s.x + s.w / 2; const cy = s.y + s.h / 2; const a = (-s.turn * Math.PI) / 180; const x = cx + (p.x - cx) * Math.cos(a) - (p.y - cy) * Math.sin(a); const y = cy + (p.x - cx) * Math.sin(a) + (p.y - cy) * Math.cos(a);
    return x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h;
  });
  return hit.sort((a, b) => b.ci - a.ci)[0] || null;
};
const boxOf = (c) => c.reduce((b, p) => ({ x0: Math.min(b.x0, p.x), y0: Math.min(b.y0, p.y), x1: Math.max(b.x1, p.x), y1: Math.max(b.y1, p.y) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
/**
 * The contours a shape is joined with, cut from or crossed with: those of `set` (null: all) whose box reaches into the
 * shape's own (what lies elsewhere in the letter takes no part and stays as it is), the shape's own last (pathops' `combineContours`).
 * `hole`: the contour that is the hole of the shape, when it is a ring.
 */
export const boolPick = (contours, ci, set = null, hole = null) => {
  const me = boxOf(contours[ci] || []);
  return [...contours.map((_, i) => i).filter((i) => { if (i === ci || i === hole || (set && !set.has(i)) || !contours[i].length) return false; const b = boxOf(contours[i]); return b.x0 < me.x1 && b.x1 > me.x0 && b.y0 < me.y1 && b.y1 > me.y0; }), ...(hole === null ? [] : [hole]), ci];
};
/** The names of what a shape and the drawing make together: [op, label, what it does]. */
export const SHAPE_BOOLS = [
  ['union', 'Add to the drawing', 'The shape and what it touches become one shape'],
  ['difference', 'Cut from the drawing', 'The shape is cut out of what it lies on'],
  ['intersect', 'Keep what is common', 'Only where the shape and the drawing lie on one another stays'],
];
