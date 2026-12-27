// How firmly a ruler holds the pen (Light, Firm, Locked), what of its edge lights up while a line
// lies on it, and the rulers that are laid in one action: on a line of the font, upright, along a stroke.

import { RULER_HOLD, edgesOf, newRuler, placeAt, rulerFromLine } from '../fontlab/engine/rulers';

/** The grips: [id, name, what it does]. */
export const GRIPS = [
  ['light', 'Light', 'The line leaves the ruler when you pull a little away from it'],
  ['firm', 'Firm', 'Small shakes never leave the ruler; a clear, held pull away does'],
  ['locked', 'Locked', 'The line stays on the ruler until you lift the pen'],
];
export const GRIP = 'firm';
export const gripOf = (aids) => (GRIPS.some(g => g[0] === aids?.grip) ? aids.grip : GRIP);

// Firm, in pixels on the screen: `reach` catches, beyond `free` × reach the hand counts as out, beyond `far` × reach
// the line lets go at once, and nearer than that only once the hand, still out, is `hold` away from where it went out.
// Found by trying shaky lines along a straight ruler and an arc (audit/next/scratch/desk/dk-ruler.mjs): a shake of
// 45 px to the side never leaves, a pull of 150 px to the side, or 100 px held, does. A finger covers the edge and
// trembles more, so it is held from further; a mouse is exact and is let go a little sooner.
const FIRM = {
  pen: { reach: 14, free: 3.5, far: 9, hold: 90 },
  touch: { reach: 22, free: 2.3, far: 5.5, hold: 60 }, // (out beyond 50 px and free once the pull is held for 60 px more, or at once beyond 120: about what a mouse needs; a finger had to go over 100 px)
  mouse: { reach: 14, free: 3.5, far: 8, hold: 80 },
};

/**
 * What `pullOnto` and `onRuler` (rulers.js) are given for a grip.
 * @param grip  'light' | 'firm' | 'locked'
 * @param pointerType  'pen' | 'touch' | 'mouse'
 * @param scale  pixels for one unit
 * @returns {{ reach: number, free: number, far: number, hold: number }} in units of the drawing
 */
export const gripHold = (grip, pointerType = 'pen', scale = 1) => {
  const kind = ['pen', 'touch', 'mouse'].includes(pointerType) ? pointerType : 'pen';
  const h = grip === 'light' ? RULER_HOLD[kind] : FIRM[kind]; const k = 1 / Math.max(1e-6, scale); const reach = h.reach * k;
  if (grip === 'locked') return { reach, free: reach * h.free, far: Infinity, hold: Infinity };
  return { reach, free: reach * h.free, far: reach * h.far, hold: h.hold * k };
};

/**
 * The stretch of a ruler's edge between two places along it, as points: what lights up under a line.
 * @param fine  the longest step between two points, in units
 */
export const stretchOf = (ruler, path, from, to, fine = 8) => {
  const e = edgesOf(ruler)[path]; if (!e) return [];
  const a = Math.min(from, to); const b = Math.max(from, to); const straight = e.pieces.length === 1 && e.pieces[0].kind === 'line';
  const n = straight ? 1 : Math.max(1, Math.min(400, Math.ceil((b - a) / Math.max(1e-6, fine))));
  const at = (s) => { const L = e.length; const p = placeAt(e, e.closed ? ((s % L) + L) % L : Math.max(0, Math.min(L, s))); return { x: p.x, y: p.y }; };
  return Array.from({ length: n + 1 }, (_, i) => at(a + ((b - a) * i) / n));
};

/**
 * The sign for a line that lies on a ruler, or null: which edge, the stretch in use, and how near the line is to leaving.
 * @param on  what `pullOnto` says of the line's end ({ ruler, path, from, to })
 * @param held  what `onRuler` says ({ on, leaving, x, y })
 */
export const signOf = (on, held = null) => (on?.ruler ? { id: on.ruler.id, path: on.path, from: Math.round(on.from), to: Math.round(on.to), leaving: held?.on ? Math.round(held.leaving * 10) / 10 : 0, hover: false } : null);

/**
 * A straight ruler laid in one action.
 * @param where  { y } level at that height, or { x } upright there
 * @param box  { x0, x1, y0, y1 }: what it should span (the letter's width, the font's height)
 */
export const laidRuler = (where, box, upm = 1000) => {
  const level = Number.isFinite(where.y); const lo = level ? box.x0 : box.y0; const hi = level ? box.x1 : box.y1;
  const length = Math.max(Math.round(upm * 0.3), Math.round((hi - lo) * 1.3)); const mid = Math.round((lo + hi) / 2);
  return newRuler('straight', { x: level ? mid : where.x, y: level ? where.y : mid, upm, length, turn: level ? 0 : 90 });
};
/** A ruler along the line of a stroke ([[x, y, …]] or [{ x, y }]). */
export const rulerAlong = (line) => rulerFromLine((line || []).map(p => (Array.isArray(p) ? { x: p[0], y: p[1] } : { x: p.x, y: p.y })));

/**
 * The rulers the brush's Aids offer to lay at once: [id, label, hint].
 * @param o  { headline, xHeight, capHeight, stroke: whether a last stroke is there, own: the lines of a script without x-height and capitals, [{ y, name }] }
 */
export const layChoices = ({ headline = null, xHeight = null, capHeight = null, stroke = false, own = null } = {}) => [
  ...(headline ? [['headline', 'On the headline', 'A level ruler on the headline: draw the headline of every letter along it']] : []),
  ...(!headline && own ? own.slice(0, 3).map(l => [`y:${l.y}`, l.name, 'A level ruler on this line of the script']) : []),
  ...(!headline && !own && xHeight ? [['xheight', 'On the x-height', 'A level ruler at the height of small letters']] : []),
  ['baseline', 'On the baseline', 'A level ruler on the line the letters stand on'],
  ...(!headline && !own && capHeight ? [['cap', 'On the cap height', 'A level ruler at the height of capital letters']] : []),
  ['upright', 'Upright, for a stem', 'An upright ruler in the middle of the letter: drag it where the stem goes'],
  ...(stroke ? [['stroke', 'Along the last stroke', 'A ruler with the form of the stroke painted last']] : []),
];
