// Weights from the pen (W4, W15, D62): a letter written with the brush keeps the line of the hand, so its Bold is the same line
// written with a thicker pen, and not an outline blown up. The joins stay as the pen makes them, thick and thin keep their
// share, and the strokes of the new weight are strokes still: they can be bent, and written with another brush.
//
// The heights stay: the line is drawn in as far as the thicker pen reaches out, by one rule for the whole font, so that a
// headline is as high and as thick over every letter.
//
// A master can be made this way as well (`pen` on the master). Its outlines have the points of the main one, so between the two
// it is the width of the strokes that is mixed; and when a stroke is changed in the main master the other one is written again.

import { drawPiece, livePieces, pieceNow, placedPiece } from './live';
import { growPoints } from './strokeTune';
import { sameShape, setMasterGlyph } from './masters';
import { setMeta, setSource, sourceOf } from './source';
import { shapeKey } from './variants';
import { barLap } from './sidesAfterStroke';
import { cleanNibs } from './strokeWidths';
import { designedBase } from './designs';

const r = Math.round; const one = (v) => Math.round(v * 10) / 10;
const strokesIn = (it) => (it.kind === 'stroke' ? [it] : it.kind === 'join' ? it.items.flatMap(strokesIn) : []);
/** Whether a glyph has strokes of the brush at all. */
export const penDrawn = (g) => !g?.removed && !g?.components?.length && livePieces(g).some(x => strokesIn(x.item).length);
/** How much of a font was written with the brush: letters with strokes among all drawn ones, 0 to 1. */
export const penShare = (p) => { const l = p.glyphs.filter(g => !g.removed && g.contours?.length && g.unicodes.some(c => /\p{L}/u.test(String.fromCodePoint(c)))); return l.length ? l.filter(penDrawn).length / l.length : 0; };

/**
 * The plan of a weight for the pen: `ratio` how much thicker, `at(g, x, y)` where a point of the hand's line goes.
 * @param {{ stems: { x, y }, top: number, dx: number, ratio: number, slant?: (x, y) => number, shift?: (g) => number }} o
 */
export const penPlan = ({ stems, top, dx, ratio, slant = (x) => x, shift = (g) => (g.advance > 0 ? dx : -dx) }) => {
  const s = Math.min(stems.y, top * 0.4); const t = s * ratio; const k = (top - t) / (top - s); return { ratio, at: (g, x, y) => { const v = t / 2 + (y - s / 2) * k; return [slant(x + shift(g), v), v]; }, edge: (g, x, y) => { const v = y * (top / (top + t - s)) + ((t - s) / 2) * (top / (top + t - s)); return [slant(x + shift(g), v), v]; } };
};
const lineTo = (l, to) => l.map(([x, y, ...more]) => { const [a, b] = to(x, y); return [one(a), one(b), ...more]; });
/** A piece written again with the plan's pen: strokes by their lines, what is no stroke point by point. */
export const thickerPiece = (it, plan, g) => {
  const to = (x, y) => plan.at(g, x, y); if (it.kind === 'join') return { ...it, at: undefined, items: it.items.map(x => thickerPiece(x, plan, g)), ...(it.base && { base: thickerOutline(it.base, plan, g) }) };
  return it.kind !== 'stroke' ? null : { ...it, at: undefined, size: Math.max(2, r(it.size * plan.ratio)), line: lineTo(it.line, to), ...(it.raw && { raw: lineTo(it.raw, to) }), ...(it.nibs && { nibs: cleanNibs(it.nibs).map(o => (o.size == null ? o : { ...o, size: one(o.size * plan.ratio) })) }) }; // (widths set by hand along it are as much thicker)
};
/** An outline that is no stroke, as much thicker, point for point. */
export const thickerOutline = (cs, plan, g) => growPoints(cs, plan.grow).map(c => c.map((q) => { const [x, y] = plan.edge(g, q.x, q.y); return { ...q, x: r(x), y: r(y) }; }));

/**
 * A glyph in another weight, written with the pen: { contours, live, whole } or null when it has no strokes. `points`: every
 * contour must keep the points it has (for a master); a stroke that would get others is grown point by point instead.
 */
export const penGlyph = (p, g, plan, { points = false } = {}) => {
  if (!penDrawn(g)) return null; const pieces = livePieces(g); const of = new Map(); const live = [];
  pieces.forEach((x) => { const it = thickerPiece(pieceNow(x), plan, g); const band = it && drawPiece(p, it, null); const was = x.idx.map(i => g.contours[i]); if (!band?.length || (points && !sameShape(band, was))) return; of.set(x.idx[0], band); x.idx.slice(1).forEach(i => of.set(i, [])); live.push(placedPiece(it, band)); });
  const rest = g.contours.map((_, i) => i).filter(i => !of.has(i)); const grown = rest.length ? thickerOutline(rest.map(i => g.contours[i]), plan, g) : []; const contours = g.contours.flatMap((_, i) => of.get(i) || [grown[rest.indexOf(i)]]);
  return { contours, live, whole: !rest.length };
};

// --- a master written with a thicker pen --------------------------------------------------------------

/** The plan kept with a master: { ratio, dx, x, y, top }. */
const planOf = (m, lap) => ({ ...penPlan({ stems: { x: m.pen.x, y: m.pen.y }, top: m.pen.top, dx: m.pen.dx, ratio: m.pen.ratio, shift: g => shiftOf(g, m.pen, lap) }), grow: m.pen.dx });
// (`lap`, barLap: the ends of a thicker headline lie further over each other)
const shiftOf = (g, pen, lap) => (g.advance > 0 ? pen.dx - lap(g.name).left : -pen.dx); const wideOf = (g, pen, lap) => { if (!(g.advance > 0)) return g.advance; const { left, right } = lap(g.name); return Math.max(1, r(g.advance + 2 * pen.dx - left - right)); };
const written = (p, g, m, lap) => { const plan = planOf(m, lap); const made = penGlyph(p, g, plan, { points: true }); return { contours: made ? made.contours : thickerOutline(g.contours, plan, g), advance: wideOf(g, m.pen, lap) }; };
/** For a letter in the master `name` that the pen wrote and nobody corrected: (contours, advance) → what the pen writes there of such an outline of the main one. Null for every other letter. `drawing`: the letter there as drawn. */
export const penWriter = (p) => {
  const laps = new Map(); return (g, name, drawing) => {
    const m = (sourceOf(p).masters || []).find(x => x.name === name); const key = g.meta?.penMade?.[name]; if (!m?.pen || key === undefined || key !== shapeKey(drawing)) return null;
    return (contours, advance) => { if (!laps.has(name)) laps.set(name, barLap(p, m.pen.ratio)); return written(p, { ...g, contours, advance }, m, laps.get(name)); };
  };
};
const inkless = (g) => !g || g.removed || g.components?.length || !g.contours?.length;
/** Write the drawings of a master `name` with its pen (`pen`: { ratio, dx, x, y, top }). */
export const penMaster = (p, name, pen) => {
  let q = setSource(p, { masters: sourceOf(p).masters.map(m => (m.name === name ? { ...m, pen } : m)) }); const m = sourceOf(q).masters.find(x => x.name === name); const lap = barLap(p, pen.ratio);
  q.glyphs.forEach((g, i) => {
    if (g.removed) return; if (g.components?.length) { q = setMasterGlyph(q, i, name, { contours: [], advance: wideOf(g, pen, lap), parts: g.components.map(c => ({ dx: c.dx + shiftOf(g, pen, lap) - shiftOf(q.glyphs[c.glyph], pen, lap), dy: c.dy })) }); return; }
    if (inkless(g)) return; const made = written(q, g, m, lap); q = setMasterGlyph(q, i, name, made); q = setMeta(q, [i], { penMade: { ...(q.glyphs[i].meta?.penMade || {}), [name]: shapeKey(made.contours) } });
  }); return q;
};
/** After a change: letters whose main drawing changed are written again in every master of the pen, unless that drawing was corrected by hand there. */
export const followPen = (prev, next) => {
  const masters = (sourceOf(next).masters || []).filter(m => m.pen); if (!masters.length || prev.glyphs === next.glyphs) return next; let q = next; const laps = new Map(masters.map(m => [m, barLap(next, m.pen.ratio)]));
  const put = (i, name, made, drawing) => { q = setMasterGlyph(q, i, name, made); q = setMeta(q, [i], { penMade: { ...(q.glyphs[i].meta?.penMade || {}), [name]: shapeKey(drawing) } }); };
  next.glyphs.forEach((g, i) => {
    const was = prev.glyphs[i]; if (g === was || inkless(g) || (was && was.contours === g.contours)) return;
    masters.forEach((m) => {
      const own = q.glyphs[i].meta?.masters?.[m.name]; const key = q.glyphs[i].meta?.penMade?.[m.name]; const lap = laps.get(m); const write = () => written(q, g, m, lap);
      if (!own?.contours?.length || (key !== undefined && key === shapeKey(own.contours))) { const made = write(); put(i, m.name, made, made.contours); return; }
      // a design can lie on what the pen wrote: the letter goes with the main one, and only what is drawn into it is written there
      const under = key !== undefined && was?.meta?.masters?.[m.name] === own && designedBase(was, m.name); if (!under || key !== shapeKey(under.contours)) return;
      const by = movedBy(was.contours, g.contours); if (by) { const to = (cs) => cs.map(c => c.map(o => ({ ...o, x: o.x + by.dx, y: o.y + by.dy }))); put(i, m.name, { contours: to(own.contours), advance: Math.max(0, own.advance + wideOf(g, m.pen, lap) - wideOf(was, m.pen, lap)) }, to(under.contours)); return; }
      if (!sameShape(was.contours, own.contours)) return; const made = write(); const at = new Map(was.contours.map((c, k) => [pointsIn(c), k])); const contours = made.contours.map((c, k) => own.contours[at.get(pointsIn(g.contours[k]))] || c); put(i, m.name, { ...made, contours }, contours);
    });
  });
  return q;
};
const pointsIn = (c) => c.map(o => `${o.x} ${o.y}`).join();
/** How far an outline was moved as a whole, or null when it is another one. */
const movedBy = (a, b) => { const [u, v] = [a, b].map(cs => cs.find(c => c.length)?.[0]); if (!u || !v || !sameShape(a, b)) return null; const by = { dx: v.x - u.x, dy: v.y - u.y }; return a.every((c, i) => c.every((o, k) => b[i][k].x - o.x === by.dx && b[i][k].y - o.y === by.dy)) ? by : null; };

/** A made weight whose letters all keep the points of the main ones, so that it can be a master: where the shapes grew into one (strokes that lie on each other) the letter is grown point by point instead. `pen`: see penFor. */
export const fitMade = (p, made, pen) => { const lap = barLap(p, pen.ratio); const plan = planOf({ pen }, lap); return { ...made, glyphs: made.glyphs.map((g, i) => { const was = p.glyphs[i]; return !was || inkless(was) || !g.contours?.length || sameShape(g.contours, was.contours) ? g : { ...g, advance: wideOf(was, pen, lap), contours: thickerOutline(was.contours, plan, was) }; }) }; };
