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
import { masterAsProject, sameShape, setMasterGlyph } from './masters';
import { builtOnMoved } from './edits';
import { setMeta, setSource, sourceOf } from './source';
import { shapeKey } from './variants';
import { barLap } from './sidesAfterStroke';
import { cleanNibs } from './strokeWidths';
import { designedBase, designless, drawnBefore, sameLook, withDesigns } from './designs';
import { drawnOf } from './headStyle';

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
/** What the pen's drawings stand on in the main master and in another: a letter without its headline style and its designs. */
const drawingIn = (g, name) => { const own = g?.meta?.masters?.[name]; return own?.contours?.length ? designedBase(g, name) || own : null; };
const samePlace = (a, b) => a === b || (sameShape(a, b) && a.every((c, i) => c.every((o, k) => o.x === b[i][k].x && o.y === b[i][k].y)));
/**
 * After a change: letters whose main drawing changed are written again in every master of the pen, unless that drawing was corrected
 * by hand there. The sides a letter was given there stay its own. Designs are no change of a drawing: they are put on in every master
 * by themselves (designs.js), and here again on a letter that was written anew under them.
 */
export const followPen = (prev, next) => {
  const masters = (sourceOf(next).masters || []).filter(m => m.pen); if (!masters.length || prev.glyphs === next.glyphs) return next; let q = next; const again = new Set();
  const [bareWas, bareNow] = [drawnOf(prev), drawnOf(next)];
  // (how the ends of the headlines lie over each other is read off the drawings: a hollow letter has no end of a bar)
  const lapsOf = (p) => { const had = new Map(); return m => had.get(m) || had.set(m, barLap(drawnBefore(p), m.pen.ratio)).get(m); }; const [lapBefore, lapNow] = [lapsOf(bareWas), lapsOf(bareNow)];
  const known = (i, name, drawing) => { q = setMeta(q, [i], { penMade: { ...(q.glyphs[i].meta?.penMade || {}), [name]: shapeKey(drawing) } }); };
  const put = (i, name, made, drawing) => { q = setMasterGlyph(q, i, name, made); known(i, name, drawing); };
  next.glyphs.forEach((g, i) => {
    const was = prev.glyphs[i]; if (g === was || inkless(g)) return; const now = designless(bareNow.glyphs[i]); const old = was && !inkless(was) ? designless(bareWas.glyphs[i]) : null;
    const drawn = !old || !samePlace(old.contours, now.contours); if (!drawn && old.advance === now.advance && was.meta?.masters === g.meta?.masters) return;
    masters.forEach((m) => {
      const own = g.meta?.masters?.[m.name]; const before = was?.meta?.masters?.[m.name]; let key = g.meta?.penMade?.[m.name]; const here = drawingIn(g, m.name); const there = drawingIn(was, m.name);
      // (another place for its sides is no other drawing, nor are its points tidied)
      if (here && there && own !== before && key !== undefined && key === shapeKey(there.contours) && (movedBy(there.contours, here.contours) || (!samePlace(there.contours, here.contours) && sameLook(there.contours, here.contours, next.upm)))) { key = shapeKey(here.contours); known(i, m.name, here.contours); }
      if (here && key === undefined) return; if (here && key !== shapeKey(here.contours)) return; if (here && !drawn && old.advance === now.advance) return;
      if (here && there && own !== before && (here === own || !samePlace(here.contours, there.contours)) && sameShape(here.contours, now.contours)) return; // (a tool did it in this master as well; not where only the designs on it were made again)
      /** What the pen writes of the drawing, with the sides the letter had there. */
      const write = () => {
        const made = written(q, now, m, lapNow(m)); if (!old || !there) return made; const then = written(prev, old, m, lapBefore(m)); const by = movedBy(then.contours, there.contours); const wide = there.advance - then.advance;
        return !by || (!by.dx && !by.dy && !wide) ? made : { contours: made.contours.map(c => c.map(o => ({ ...o, x: o.x + by.dx, y: o.y + by.dy }))), advance: made.advance > 0 ? Math.max(0, made.advance + wide) : made.advance };
      };
      const shown = designedBase(bareNow.glyphs[i]); const over = here && own !== here; // (whether designs lie on it: in the main master, and here)
      if (!shown && !over) { if (g.meta?.headed && here && !drawn) return; const made = write(); put(i, m.name, made, made.contours); return; }
      const by = here && was && movedBy(was.contours, g.contours); if (by) { const wide = write().advance - here.advance; put(i, m.name, { contours: own.contours.map(c => c.map(o => ({ ...o, x: o.x + by.dx, y: o.y + by.dy }))), advance: Math.max(0, own.advance + wide) }, here.contours.map(c => c.map(o => ({ ...o, x: o.x + by.dx, y: o.y + by.dy })))); return; }
      if (shown) { const made = write(); const { designed: note, ...meta } = q.glyphs[i].meta; const { [m.name]: _, ...notes } = note.masters || {}; q = { ...q, glyphs: q.glyphs.map((x, k) => (k === i ? { ...x, meta: { ...meta, designed: { ...note, masters: notes } } } : x)) }; put(i, m.name, made, made.contours); again.add(i); return; }
      // a design lies on what the pen wrote there, and the main letter was drawn on: only what is drawn into it is written there
      if (!was || !sameShape(was.contours, own.contours)) return; const made = written(q, g, m, lapNow(m)); const at = new Map(was.contours.map((c, k) => [pointsIn(c), k])); const contours = made.contours.map((c, k) => own.contours[at.get(pointsIn(g.contours[k]))] || c); put(i, m.name, { ...made, contours }, contours);
    });
  });
  return builtCarried(prev, next, again.size ? withDesigns(q, [...again]).project : q, masters);
};
/** Where the pen's drawing of a letter was moved or got another width, what is built on that letter goes along in that master, as it did in the main one. */
const builtCarried = (prev, next, made, masters) => {
  const under = new Set(made.glyphs.flatMap(g => (g.components?.length && !g.removed ? [g.components[0].glyph] : []))); if (!under.size) return made;
  let q = made; const places = (g, name) => { const m = g?.meta?.masters?.[name]; return m?.contours?.length ? null : [m?.advance ?? g?.advance, ...(m?.parts || g?.components || []).map(c => `${c.dx} ${c.dy}`)].join(); };
  masters.forEach(({ name }) => made.glyphs.forEach((g, i) => {
    if (!under.has(i) || g === prev.glyphs[i]) return; const [was, now] = [prev.glyphs[i], g].map(x => x?.meta?.masters?.[name]); if (now === next.glyphs[i]?.meta?.masters?.[name] || !was?.contours?.length || !now?.contours?.length) return;
    const by = samePlace(was.contours, now.contours) ? { dx: 0 } : movedBy(was.contours, now.contours); if (!by || (!by.dx && was.advance === now.advance)) return;
    builtOnMoved(masterAsProject(q, name), i, by.dx, was.advance, now.advance).forEach((to, k) => { if (q.glyphs[k].meta?.masters?.[name]?.parts && places(prev.glyphs[k], name) === places(q.glyphs[k], name)) q = setMasterGlyph(q, k, name, { contours: [], advance: to.advance, parts: to.components.map(({ dx, dy }) => ({ dx, dy })) }); });
  }));
  return q;
};
/** After the layers of letters were brought in order (layers.js): what the pen wrote in another master is still that, its contours in another order. */
export const penReordered = (was, now) => {
  if (was === now) return now; let glyphs = null;
  now.glyphs.forEach((g, i) => {
    const made = g.meta?.penMade; const old = was.glyphs[i]?.meta; if (!made || g === was.glyphs[i]) return; let keys = made;
    Object.entries(made).forEach(([name, key]) => { const [a, b] = [old?.masters, g.meta.masters].map(m => m?.[name]?.contours); if (a?.length && b && a !== b && key === shapeKey(a) && reordered(a, b)) keys = { ...keys, [name]: shapeKey(b) }; });
    if (keys !== made) (glyphs ||= now.glyphs.slice())[i] = { ...g, meta: { ...g.meta, penMade: keys } };
  });
  return glyphs ? { ...now, glyphs } : now;
};
const reordered = (a, b) => a.length === b.length && !samePlace(a, b) && a.map(pointsIn).sort().join('|') === b.map(pointsIn).sort().join('|');
const pointsIn = (c) => c.map(o => `${o.x} ${o.y}`).join();
/** How far an outline was moved as a whole, or null when it is another one. */
const movedBy = (a, b) => { const [u, v] = [a, b].map(cs => cs.find(c => c.length)?.[0]); if (!u || !v || !sameShape(a, b)) return null; const by = { dx: v.x - u.x, dy: v.y - u.y }; return a.every((c, i) => c.every((o, k) => b[i][k].x - o.x === by.dx && b[i][k].y - o.y === by.dy)) ? by : null; };

/** A made weight whose letters all keep the points of the main ones, so that it can be a master: where the shapes grew into one (strokes that lie on each other) the letter is grown point by point instead. `pen`: see penFor. */
export const fitMade = (p, made, pen) => { const lap = barLap(p, pen.ratio); const plan = planOf({ pen }, lap); return { ...made, glyphs: made.glyphs.map((g, i) => { const was = p.glyphs[i]; return !was || inkless(was) || !g.contours?.length || sameShape(g.contours, was.contours) ? g : { ...g, advance: wideOf(was, pen, lap), contours: thickerOutline(was.contours, plan, was) }; }) }; };
