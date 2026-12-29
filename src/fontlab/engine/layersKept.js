// The drawing layers of a letter whose outline a design (designs.js) or a headline style (headStyle.js) makes anew. What the letter
// shows is made from its layers as the font has them, one cut out of another or left out; when they no longer fit what is shown, it
// is one layer, and the layers are kept with the drawing, so that taking the design back brings them back too. So does what the font
// that was opened knew of the drawing: how it varies, and its hinting.

import { inOneLayer } from './layers';
import { forFont } from './layerOps';
import { sameShape } from './masters';

const inkIn = (recs) => (Array.isArray(recs) ? recs.filter(l => l?.kind === 'ink') : []);
const count = (ink) => ink.reduce((s, l) => s + l.n, 0);
const cutOrOut = (l) => l.out === false || l.mode === 'cut' || l.mode === 'keep';
const dressed = (l) => !!l.fx?.from && !l.fx.off;

/** A drawn letter as the font has it, in every master: its layers together, none cut out or left out any more. The letter itself when they are all plain. */
export const asInFont = (g) => (inkIn(g.meta?.layers).some(cutOrOut) ? forFont({ glyphs: [g] }).glyphs[0] : g);
/** The layers to keep with the drawing `g` when it shows `contours` now, or null when they go on fitting. */
export const layersToKeep = (g, contours) => {
  const ink = inkIn(g.meta?.layers); if (!ink.length || count(ink) !== g.contours.length) return null;
  return ink.some(l => cutOrOut(l) || dressed(l)) || ((ink.length > 1 || ink.some(l => l.hid?.length || l.fix?.length)) && !sameShape(g.contours, contours)) ? ink : null;
};
/** A letter that shows an outline made from its layers: one layer, when `kept` says that they are kept. */
export const shownInOne = (g, kept) => (kept ? inOneLayer(g) : g);

// (kept as long as the page is open: in a file it would be told of another gvar table)
const known = new WeakMap(); // a drawing's contours → { vars, instructions }
/** Keep what the font knew of a drawing, before the glyph shows another outline: that has neither. */
export const keepKnown = (g) => { if ((g.vars || g.instructions) && !known.has(g.contours)) known.set(g.contours, { vars: g.vars || null, instructions: g.instructions || null }); };
/** What the font knew of a drawing that is shown again. */
export const knownOf = (contours) => known.get(contours) || { vars: null, instructions: null };
/** The drawing moved to the side as a whole is the same drawing. */
export const stillKnown = (from, to) => { if (known.has(from)) known.set(to, known.get(from)); return to; };

const shifted = (packed, dx, dy) => packed.map(c => c.map((v, i) => (i % 3 === 0 ? v + dx : i % 3 === 1 ? v + dy : v)));
/** The records of a letter's layers with the kept ones back in the place of the one it showed. `moves`: { master: [dx, dy] }, how far the drawing has moved meanwhile ('' the main one). */
export const layersBack = (recs, kept, moves = {}) => {
  const ink = kept.map(l => (dressed(l) && Object.values(moves).some(m => m[0] || m[1]) ? { ...l, fx: { ...l.fx, from: Object.fromEntries(Object.entries(l.fx.from).map(([name, cs]) => [name, moves[name] ? shifted(cs, ...moves[name]) : cs])) } } : l));
  const all = Array.isArray(recs) ? recs : []; const at = all.findIndex(l => l?.kind === 'ink'); if (at < 0) return [...all, ...ink];
  return all.flatMap((l, i) => (i === at ? ink : l?.kind === 'ink' ? [] : [l]));
};
/** Kept layers after their drawing was changed by a change of what is shown: effects that were part of it are its shape now. */
export const layersChanged = (kept) => kept.map((l) => { if (!dressed(l)) return l; const { fx: _, ...own } = l; return own; });
