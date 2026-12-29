// Small rules the drawing window (TextTab.jsx) goes by, apart from it so that they can be tested.

import { keyOf, parseKey } from '../fontlab/editorOps';

/** What caught a point (`snapTo`, drawTools.js) when it may only go one way ('x' across, 'y' up; null: any): what lies the other way does not move it. (x, y): where it was asked for. */
export const caughtAlong = (got, way, x, y) => (way === 'x' ? { ...got, y, sy: null } : way === 'y' ? { ...got, x, sx: null } : got);

const STILL = 4; const FINGER_STILL = 8; // px
/** Whether a press was a click and no drag: the hand always slips a little. `from`, `to`: { x, y } in the window. */
export const hardlyMoved = (from, to, touch = false) => !!from && Math.hypot(to.x - from.x, to.y - from.y) < (touch ? FINGER_STILL : STILL);

/** The points of `contour` as keys of the letter's list; none when it is not in it (a shape of a sketch). */
export const keysOf = (contours, contour) => { const ci = contour ? contours.indexOf(contour) : -1; return new Set(ci < 0 ? [] : contour.map((_, pi) => keyOf(ci, pi))); };

/** The numbers of the contours a choice of points holds, when it holds nothing but whole contours; else null. */
export const wholeChosen = (contours, sel) => {
  const some = new Set([...sel].map(k => parseKey(k)[0])); const all = [...some].every(ci => contours[ci]?.every((_, pi) => sel.has(keyOf(ci, pi)))); return some.size && all ? some : null;
};

/**
 * The hand's own lines of a stroke just painted, to be put back in the place of what was made of them ("Keep as drawn"):
 * [{ ids, raw }], one for each side of a mirror. `items`: the strokes as painted, `tidied`: as made tidy, `raws`: the hand's lines.
 */
export const drawnSides = (items, tidied, raws) => items.map((it, i) => ({ ids: [it.id, tidied[i]?.id].filter(Boolean), raw: raws[i] })).filter(q => q.raw?.length > 1);
/** Whether one of those strokes is in a letter that has these live strokes (after an Undo it is not). */
export const sidesThere = (sides, items) => items.some(it => sides?.some(q => q.ids.includes(it.id)));
