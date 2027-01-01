// Small rules the drawing window (TextTab.jsx) goes by, apart from it so that they can be tested.

import { keyOf, parseKey } from '../fontlab/editorOps';
import { mirrorLine, mirrorsOf } from '../fontlab/engine/mirror';
import { carried } from '../fontlab/engine/strokeEdit';
import { reverseContour } from '../fontlab/engine/outline';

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
 * The lines to paint for one the hand drew, on every side of a mirror: [{ pts, raw }], `raw` what the pen said along each. A straight
 * line has only its two ends: it takes the hand's own places (`hand`) with it, their lean turned as the side is.
 */
export const sidesOf = (pts, hand, axis, reach) => {
  if (!axis) return [{ pts, raw: hand }];
  const lines = mirrorLine(pts, axis, { reach }); const flips = [q => q, ...mirrorsOf(axis)];
  // (two that meet at the axis are one line with a corner: that holds the hand's places itself)
  const all = pts.length === 2 && hand.length > 2 && lines.some(l => l.pts.length > 2) ? mirrorLine(carried(pts, hand), axis, { reach }) : lines;
  return all.map((l, i) => ({ pts: l.pts, raw: l.pts.length === 2 ? hand.map(flips[i] || flips[0]) : l.pts }));
};
/**
 * The hand's own lines of a stroke just painted, to be put back in the place of what was made of them ("Keep as drawn"):
 * [{ ids, raw }], one for each side of a mirror. `items`: the strokes as painted, `tidied`: as made tidy, `raws`: the hand's lines.
 */
export const drawnSides = (items, tidied, raws) => items.map((it, i) => ({ ids: [it.id, tidied[i]?.id].filter(Boolean), raw: raws[i] })).filter(q => q.raw?.length > 1);
/** Whether one of those strokes is in a letter that has these live strokes (after an Undo it is not). */
export const sidesThere = (sides, items) => items.some(it => sides?.some(q => q.ids.includes(it.id)));

const lastAt = (p, q) => !!p && p.on && p.x === q.x && p.y === q.y;
/**
 * The shape the Pen stopped at without closing it, to be gone on with. `left`: { pen: where and with what handles, last: the point it stopped at,
 * made: the contour as the pen left it (turned round when the hand went the other way), count: how many contours there were }.
 * The shape is found again when others were added or taken away, and when it was moved: its handles go along then.
 * @returns {{ contours, pen } | null}  the outline with the shape running as it was drawn; null when it is no longer there
 */
export const takenUp = (contours, { pen, last, made, count }) => {
  let ci = contours.findIndex(c => c.length === made.length && c.every((p, i) => p.x === made[i].x && p.y === made[i].y && !!p.on === !!made[i].on));
  if (ci < 0) ci = contours.length >= count && contours[pen.ci]?.length === made.length ? pen.ci : -1;
  const c = contours[ci]; if (!c) return null;
  const turned = lastAt(c[c.length - 1], last) ? false : lastAt(c[1], last) || !lastAt(made[made.length - 1], last);
  const own = turned ? reverseContour(c) : c; const end = own[own.length - 1]; if (!end.on) return null;
  const by = (h) => (h ? { ...h, x: h.x + end.x - last.x, y: h.y + end.y - last.y } : h);
  return { contours: turned ? contours.map((x, i) => (i === ci ? own : x)) : contours, pen: { ...pen, ci, handle: by(pen.handle), handles: Object.fromEntries(Object.entries(pen.handles || {}).map(([n, h]) => [n, by(h)])) } };
};

/**
 * Whether a canvas is so low that the bar of the letter stands small in the corner: a phone on its side. Under a finger the round buttons
 * need room beside that bar and below the row of help icons: on a wide canvas they would lie on both, and over the letter.
 */
export const lowCanvas = ({ w, h }, { docked, coarse, rem = 1 }) => h < (docked ? 260 : coarse && w >= 620 * rem ? 320 : 212);
