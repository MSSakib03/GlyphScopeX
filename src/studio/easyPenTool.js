// The Easy pen on the canvas, step by step, as plain functions on the letter's contours (the curve itself is
// easyPen.js). While a shape is being drawn the pen is
//   { ci, n, easy: true, knots, pick }
// the contour it adds to, how many points that has, the knots the curve goes through and the knot in hand.
// The knots are read back from the contour at every step (`knotsOf`), so an Undo or a point taken away
// elsewhere never leaves the pen with knots that are not on the canvas; the ones kept in the pen are used as
// long as they stand where the contour's points stand, so their tensions are not lost.

import { getPref, setPref } from '../fontlab/labPrefs';
import { easyCurve, insertKnot, isEasy, moveKnot, removeKnot, setKnot, toKnots } from '../fontlab/engine/easyPen';

const r = (v) => Math.round(v) + 0;
const put = (cs, ci, c) => { const out = cs.slice(); out[ci] = c; return out; };
const knot = (at, corner) => ({ x: r(at.x), y: r(at.y), ...(corner ? { corner: true } : {}) });

/** The ways of the Pen: [id, name, one line of help]. */
export const PEN_MODES = [
  ['easy', 'Easy curve', 'Click along the shape: the curve finds its own way through the points. Alt-click for a corner.'],
  ['handles', 'Handles', 'Click for a corner, drag to pull the handles of a curve.'],
  ['lines', 'Straight lines', 'Click from corner to corner. Alt-click for a smooth point.'],
];
/** The way of a tab: the one chosen last, or the Easy curve. */
export const penModeOf = (tab) => { const way = getPref('gsx-pen-way', null) ?? tab?.penMode; return PEN_MODES.some(m => m[0] === way) ? way : 'easy'; };
/** The way chosen last holds for every letter, until another is chosen. */
export const keepPenMode = (way) => { setPref('gsx-pen-way', way); };

/** The knots of the shape the pen is drawing: [{ x, y, corner?, tension? }]. */
export const knotsOf = (c, pen = null) => toKnots(c || [], pen?.knots || null);
const redrawn = (cs, pen, knots, pick) => { const c = easyCurve(knots, { closed: false }); return { contours: put(cs, pen.ci, c), pen: { ...pen, handle: null, handles: {}, easy: true, knots, pick, n: c.length } }; };

/** The pen as it stands on its contour, whatever happened to that (an Undo, a point deleted); null when it is gone. */
export const easyOn = (cs, pen) => {
  const c = pen && cs[pen.ci]; if (!c?.length || !c[c.length - 1].on) return null;
  const knots = knotsOf(c, pen); return { ...pen, handle: null, knots, n: c.length, pick: Math.min(pen.pick ?? knots.length - 1, knots.length - 1) };
};
/** Whether the contour is still what its knots draw: no handle of it was changed by hand. */
export const stillEasy = (cs, pen) => { const c = pen && cs[pen.ci]; return !!c && isEasy(c, knotsOf(c, pen), { closed: false }); };
/** Whether a contour drawn another way could go on as an Easy shape. */
export const couldBeEasy = (c) => !!c?.length && c[c.length - 1].on && c[0].on && isEasy(c, toKnots(c), { closed: false });

/** Begin a shape at a place. */
export const easyStart = (cs, at, corner = false) => { const knots = [knot(at, corner)]; const c = easyCurve(knots, { closed: false }); return { contours: [...cs, c], pen: { ci: cs.length, handle: null, handles: {}, n: 1, easy: true, knots, pick: 0 } }; };
/** The next knot. */
export const easyAdd = (cs, pen, at, corner = false) => { const knots = knotsOf(cs[pen.ci], pen); return redrawn(cs, pen, [...knots, knot(at, corner)], knots.length); };
/** A knot moved. */
export const easyMove = (cs, pen, i, at) => redrawn(cs, pen, moveKnot(knotsOf(cs[pen.ci], pen), i, { x: r(at.x), y: r(at.y) }), i);
/** A knot made a corner or smooth. */
export const easyTurn = (cs, pen, i, corner) => redrawn(cs, pen, setKnot(knotsOf(cs[pen.ci], pen), i, { corner: !!corner }), i);
/** The last knot taken back. With none left the contour goes, and the pen with it. */
export const easyBack = (cs, pen) => {
  const knots = knotsOf(cs[pen.ci], pen).slice(0, -1); if (!knots.length) return { contours: cs.filter((_, i) => i !== pen.ci), pen: null };
  return redrawn(cs, pen, knots, knots.length - 1);
};
/** A knot added on the curve, nearest to `p`; null when `p` is further than `reach` from it. */
export const easyInsert = (cs, pen, p, reach) => {
  const got = insertKnot(knotsOf(cs[pen.ci], pen), p, { closed: false, reach });
  return got ? redrawn(cs, pen, got.knots, got.index) : null;
};
/** A knot taken away (a line keeps two). */
export const easyRemove = (cs, pen, i) => { const knots = knotsOf(cs[pen.ci], pen); const next = removeKnot(knots, i, { closed: false }); return next === knots ? null : redrawn(cs, pen, next, Math.min(i, next.length - 1)); };
/** The shape closed by its own curve; one of fewer than three knots holds no ink and goes. */
export const easyClose = (cs, pen) => { const knots = knotsOf(cs[pen.ci], pen); return knots.length < 3 ? cs.filter((_, i) => i !== pen.ci) : put(cs, pen.ci, easyCurve(knots, { closed: true })); };
/** The shape left as it was drawn (ink joins its ends by a straight line); one of fewer than three knots holds no ink and goes. */
export const easyDone = (cs, pen) => (knotsOf(cs[pen.ci], pen).length < 3 ? cs.filter((_, i) => i !== pen.ci) : cs);
/** The curve the next click would draw, with the pointer as one more knot: an SVG path in font units (from the knot before the last one on, which is all that changes). */
export const easyNext = (knots, to, corner = false, closing = false) => {
  if (!knots.length) return '';
  const all = closing ? knots : [...knots, { x: to.x, y: to.y, ...(corner ? { corner: true } : {}) }];
  const curve = easyCurve(all, { closed: closing, round: false }); if (curve.length < 2) return '';
  // (the whole of it: every stretch of a Hobby curve gives a little when a knot is added)
  const f = (p) => `${Math.round(p.x * 10) / 10} ${Math.round(p.y * 10) / 10}`;
  let d = `M${f(curve[0])}`; const n = curve.length; const end = closing ? n + 1 : n;
  for (let i = 1; i < end;) {
    const p = curve[i % n];
    if (p.on) { d += `L${f(p)}`; i += 1; } else { d += `C${f(p)} ${f(curve[(i + 1) % n])} ${f(curve[(i + 2) % n])}`; i += 3; }
  }
  return d;
};
