// What a brush of the second engine has beside its nib, as plain changes of its record (brushSet.js): the shape of its two
// ends, what pressure and pace do to it; a chance variation of it; a brush as a small file to give to somebody else.

import { cleanBrush, isNewBrush, paintStroke } from '../fontlab/engine/brushes';
import { END_KINDS } from '../fontlab/engine/brushSet';

/** The shapes of an end, in the order to show them: [kind, name]. */
export const END_NAMES = [['nib', 'As the nib'], ['round', 'Round'], ['flat', 'Straight across'], ['cut', 'Cut aslant'], ['taper', 'Thins out'], ['point', 'Rolled to a point'], ['hook', 'Small hook'], ['blob', 'Drop of ink'], ['flare', 'Flare'], ['ball', 'Ball']];
const EXTRA = { taper: { length: 1.6, tip: 0.05 }, point: { length: 1 }, hook: { length: 0.6 }, blob: { length: 1, size: 1.5 }, flare: { length: 1, size: 1.5 }, ball: { size: 1.6 } };
export const endOf = (b, which) => b?.ends?.[which]?.kind || 'nib';
export const endName = (kind) => END_NAMES.find(e => e[0] === kind)?.[1] || kind;
/** A brush (or a stroke's brush) with another shape at its start ('entry') or its end ('exit'). */
export const withEnd = (b, which, kind) => (isNewBrush(b) && END_KINDS.includes(kind) ? { ...b, ends: { entry: { kind: 'nib' }, exit: { kind: 'nib' }, ...b.ends, [which]: { kind, ...EXTRA[kind], ...(kind === 'cut' ? { angle: ((b.nib?.angle || 0) + 60) % 180 } : {}) } } } : b);
/** The serifs a brush can set by itself: [style, name]; '' for none. */
export const SERIF_NAMES = [['', 'None'], ['plain', 'None, but ends cut level'], ['bracket', 'Curved into the stem'], ['hair', 'Thin and flat'], ['slab', 'Square blocks'], ['wedge', 'Wedges'], ['tuscan', 'Parted in two']];
/** …with another kind, or other measures ({ reach, thick } in stem widths). A new serif fits itself to small letters and capitals. */
export const withSerif = (b, patch) => cleanBrush({ ...b, serif: patch.style === '' ? undefined : { ...(b.serif && !(patch.style && patch.style !== b.serif.style) ? b.serif : { letter: true }), ...patch } });
/** The edge as an uneven print leaves it: `amount` in shares of the stroke's width, 0 for a clean one. */
export const withWorn = (b, amount) => cleanBrush({ ...b, worn: amount > 0 ? { grain: 0.55, fill: 0.4, soft: 0.25, ...b.worn, amount } : undefined });
/** The shape after this one, for a press that goes through them. */
export const nextEnd = (kind) => END_NAMES[(END_NAMES.findIndex(e => e[0] === kind) + 1) % END_NAMES.length][0];

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v)); const two = (v) => Math.round(v * 100) / 100; const fine = (v) => Math.round(v * 1e4) / 1e4;
/** How much pressure ('pressure'), pace ('speed') or going up instead of down ('direction') thins the stroke, 0 to 1. */
export const moveDepth = (b, from) => { const m = (b?.moves || []).find(x => x.from === from && x.to === 'size'); if (!m) return 0; const ys = Array.isArray(m.curve) ? m.curve.map(p => p[1]) : [m.curve.y0, m.curve.y1]; return clamp(two((1 - Math.min(...ys)) / (from === 'speed' ? 0.7 : from === 'direction' ? 0.9 : 1)), 0, 1); };
/** …set. The curve is kept finer than the hundredths a slider goes in: rounded to those, the slider would read another number than it was given and stand still under the arrow keys. */
export const withDepth = (b, from, v) => {
  const rest = (b.moves || []).filter(x => !(x.from === from && x.to === 'size')); const d = clamp(v, 0, 1); if (!(d > 0)) return { ...b, moves: rest };
  const was = (b.moves || []).find(x => x.from === from && x.to === 'size');
  return { ...b, moves: [...rest, { ...(was || { damp: 0.75 }), from, to: 'size', curve: from === 'direction' ? { x0: 0.5, x1: 1, y0: fine(1 - 0.9 * d), y1: 1, ease: 'smooth' } : from === 'speed' ? [[0.6, fine(1 + 0.05 * d)], [2.4, fine(1 - 0.7 * d)]] : { x0: 0, x1: 1, y0: fine(1 - d), y1: fine(1 + 0.08 * d), ease: 'power', exp: was?.curve?.exp || 1 } }] };
};

/** The brush varied by chance: another angle, thickness, ends, answer to the pace. `rand`: () → 0…1. */
export const surprise = (b, rand = Math.random) => {
  const some = (lo, hi) => two(lo + (hi - lo) * rand()); const pick = (l) => l[Math.floor(rand() * l.length) % l.length];
  let out = { ...b, nib: { ...b.nib, thinness: clamp(some(0.06, 0.9), 0.04, 1), angle: Math.round((b.nib?.angle || 0) + some(-35, 35) + 180) % 180 } };
  out = withDepth(out, 'speed', rand() < 0.5 ? some(0.1, 0.6) : 0); out = withEnd(out, 'entry', pick(['nib', 'nib', 'round', 'taper', 'flat'])); out = withEnd(out, 'exit', pick(['nib', 'taper', 'taper', 'round', 'point', 'blob']));
  return { ...out, rough: rand() < 0.25 ? some(0.1, 0.5) : 0 };
};

/** How much the nib turns with the stroke: 0 it keeps its angle … 1 it always lies across the line (the record's `follow` says it the other way round). */
export const turning = (b) => two(1 - clamp(Number(b?.follow ?? 1), 0, 1));
export const withTurning = (b, v) => ({ ...b, follow: two(1 - clamp(v, 0, 1)) });
/** Whether the nib turns as a stylus leans, and the brush with that on or off; how it turns with the line stays as it was. */
const leans = (m) => m.from === 'tilt' && m.to === 'angle';
export const leansWithPen = (b) => (b?.moves || []).some(leans);
export const withLean = (b, on) => ({ ...b, moves: [...(b.moves || []).filter(m => !leans(m)), ...(on ? [{ from: 'tilt', to: 'angle', set: true }] : [])] });

const MARK = 'gsx-brush';
/** A brush as the text of a small file, and back; null for a text that is no brush. */
export const brushFile = (b) => JSON.stringify({ [MARK]: 1, brush: cleanBrush(b) }, null, 1);
export const brushFromFile = (text) => { try { const o = JSON.parse(text); if (o?.[MARK] !== 1 || !o.brush || typeof o.brush !== 'object') return null; const b = cleanBrush(o.brush); return b && b.nib ? { ...b, id: 'own', own: undefined, name: String(o.brush.name || 'A brush').slice(0, 40) } : null; } catch { return null; } };

/** The places along a stroke the width graph shows, as shares of its length. */
export const GRAPH_AT = [0, 0.25, 0.5, 0.75, 1];

// an arch and a stem, as high as a small letter: what the points of a brush are counted on
const TRIAL = Array.from({ length: 49 }, (_, i) => { const u = i / 48; return u < 0.5 ? { x: 0, y: 1 - 2 * u } : { x: 0.35 - 0.35 * Math.cos((u - 0.5) * 2 * Math.PI), y: 0.5 * Math.sin((u - 0.5) * 2 * Math.PI) }; });
/** How many points a stroke of this brush gets, counted on a stroke as high as a small letter. PathKit must have loaded. */
export const pointsOf = (brush, size, upm) => paintStroke(TRIAL.map(p => ({ x: p.x * upm * 0.5, y: p.y * upm * 0.5 })), size, brush, { tolerance: 1.5 }).reduce((n, c) => n + c.length, 0);
/** From here on it is said: a plain brush makes some thirty. */
export const MANY_POINTS = 70;
