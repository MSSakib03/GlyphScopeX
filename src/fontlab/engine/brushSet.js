// Brushes as data (brush engine 2): the record, the reading of older brushes, and the set.
//
// A brush is four small records and a few plain values:
//   nib     the tip (nib.js)
//   moves   what it does along a stroke (nibMoves.js)
//   ends    { entry, exit }, each { kind, length, angle, size, tip, side, out }:
//             'nib'    the nib's own shape: round for a round nib, a straight cut for a flat one
//             'round'  a half circle           'flat'  cut square across the stroke
//             'cut'    a straight cut at `angle` (the nib's angle when none is given)
//             'taper'  thins to a tip over `length` brush sizes (`tip`: how thin, as a share)
//             'point'  the same, rolled onto one corner of the nib (`side`), as a reed pen is lifted
//             'hook'   a small curl turned by `angle` degrees, `length` brush sizes across
//             'blob'   swells to `size` times near the end, where ink pools
//             'flare'  widens to `size` times at the end      'ball'  a ball `size` times the stroke
//             `out`: how far past the drawn end the stroke runs on, in brush sizes
//   hairs   { count, spread, drop, seed }: bristles that leave white streaks and split the end
//   rough   0–1, how much the paper's grain chips the edge; `grain`: how long a chip is, in brush sizes
//   stamp   a broken line: how long each piece is, in brush sizes (0: one touch of the nib); `gap` the room between
//   follow  0 the nib always lies across the stroke (a round brush) … 1 it keeps its angle (a real nib)
//   least   the thinnest a stroke gets, as a share of the size: strokes along the nib never vanish
//   matra   0, or the weight of a level straight stroke (a headline) as a share of the size
//   side    'both', or 'left' / 'right': the stroke grows to one side of the drawn line
//   hollow  0, or the share of the stroke that is empty inside (a tube; two pencils)
//   bridges 0, or a stencil's bridges: narrow gaps cut straight across the stroke at intervals, where the sheet would
//           hold together. 1: a bridge 0.6 of the stroke's width (strokeOutline.js `BRIDGE_WIDTH`). `bridgeEvery`: how
//           long a piece between two bridges is, in brush sizes (3.5 when not given)
//   pool      0, or how much ink pools where the pen rests (inkPool.js)
//   thinJoins 0, or how much a stroke is thinned where it joins another stroke of the letter (1: as thin
//           as a stroke gets). Read by live.js `joinedNibs`, which knows the other strokes; a stroke
//           painted by itself is not changed by it.
//   openTurns 0, or how much a stroke is thinned in turns so tight that their inside would close up (1: the most; openTurns.js)
//   thinTops 0, or how much narrower a bow is where it runs level (0.1: a tenth less than a stem; openTurns.js)
//   serif     none, or the feet and heads the brush sets where a stroke ends upright (serifEnds.js)
//   filled    true: no stroke is painted but the shape the line closes, from its end straight back to its beginning
//   worn      none, or the edge ink leaves on paper: { amount, grain, fill, soft }, all in brush sizes (inkEdge.js)
//   version 2
//
// Angles: the direction of the nib's writing edge, anticlockwise from the baseline (nib.js). The
// first engine's `angle` meant the same but ran from −90 to 90; `readBrush` brings it into 0–180.

import { cleanNib, edgeAngle } from './nib';
import { cleanMoves } from './nibMoves';
import { cleanSerif } from './serifEnds';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const num = (v, lo, hi, d) => { const n = Number(v); return v != null && Number.isFinite(n) ? clamp(n, lo, hi) : d; };
const lerp = (a, b, t) => a + (b - a) * t;

export const END_KINDS = ['nib', 'round', 'flat', 'cut', 'taper', 'point', 'hook', 'blob', 'flare', 'ball'];
export const BRUSH_GROUPS = ['Pens of the script', 'Broad nibs', 'Pointed and brush', 'Even lines', 'Texture', 'Patterns'];

const cleanEnd = (e) => {
  const g = e && typeof e === 'object' ? e : {}; const kind = END_KINDS.includes(g.kind) ? g.kind : 'nib'; const out = { kind };
  if (['taper', 'point', 'hook', 'blob', 'flare'].includes(kind)) out.length = num(g.length, 0, 8, kind === 'hook' ? 0.6 : 1);
  if (kind === 'taper' || kind === 'point' || kind === 'hook') out.tip = num(g.tip, 0.01, 1, 0.05);
  if (kind === 'cut' && g.angle != null && Number.isFinite(Number(g.angle))) out.angle = edgeAngle(g.angle);
  if (kind === 'hook') out.angle = num(g.angle, -200, 200, 120);
  if (['blob', 'flare', 'ball'].includes(kind)) out.size = num(g.size, 1, 4, kind === 'ball' ? 1.6 : 1.5);
  if (kind === 'point' && g.side === 'left') out.side = 'left';
  if (g.out) out.out = num(g.out, 0, 2, 0);
  return out;
};

/** A brush in the new form with every part present and in range. */
const RENAMED = { 'Bangla reed pen': 'Bengali reed pen', 'Bangla text pen': 'Bengali text pen' };
/** The name of a brush as it is called now: strokes and settings kept from before may have the older one. */
export const brushNow = (name) => RENAMED[name] || String(name ?? '');
export const cleanRecord = (b) => {
  const g = b && typeof b === 'object' ? b : {};
  const out = {
    version: 2, id: String(g.id ?? 'own'), name: brushNow(g.name), ...(g.group ? { group: String(g.group) } : {}), about: String(g.about ?? ''),
    nib: cleanNib(g.nib), moves: cleanMoves(g.moves), ends: { entry: cleanEnd(g.ends?.entry), exit: cleanEnd(g.ends?.exit) },
    hairs: g.hairs && Number(g.hairs.count) >= 2 ? { count: Math.round(num(g.hairs.count, 2, 8, 4)), spread: num(g.hairs.spread, 0.1, 1, 0.8), drop: num(g.hairs.drop, 0, 1, 0.5), seed: Math.round(num(g.hairs.seed, 0, 9999, 1)) } : null,
    rough: num(g.rough, 0, 1, 0), grain: num(g.grain, 0.15, 4, 0.6),
    stamp: g.stamp == null ? null : num(g.stamp, 0, 8, 0), gap: num(g.gap, 0.05, 8, 1),
    follow: num(g.follow, 0, 1, 1), least: num(g.least, 0, 0.5, 0.04), matra: num(g.matra, 0, 2, 0),
    side: ['left', 'right'].includes(g.side) ? g.side : 'both', hollow: num(g.hollow, 0, 0.9, 0), bridges: num(g.bridges, 0, 1, 0),
  };
  if (Number(g.thinJoins) > 0) out.thinJoins = num(g.thinJoins, 0, 1, 0);
  if (Number(g.openTurns) > 0) out.openTurns = num(g.openTurns, 0, 1, 0);
  if (Number(g.thinTops) > 0) out.thinTops = num(g.thinTops, 0, 0.3, 0);
  if (g.bridgeEvery != null && out.bridges > 0) out.bridgeEvery = num(g.bridgeEvery, 1, 20, 3.5);
  if (Number(g.pool) > 0) out.pool = num(g.pool, 0, 1, 0);
  if (g.filled) out.filled = true;
  const serif = cleanSerif(g.serif); if (serif) out.serif = serif;
  if (g.worn && ['amount', 'fill', 'soft'].some(k => Number(g.worn[k]) > 0)) out.worn = { amount: num(g.worn.amount, 0, 0.25, 0), grain: num(g.worn.grain, 0.2, 4, 0.8), fill: num(g.worn.fill, 0, 1, 0), soft: num(g.worn.soft, 0, 1, 0) };
  if (g.calm) out.calm = num(g.calm, 0, 2, 0);
  if (g.inner != null) out.inner = num(g.inner, 0, 0.5, 0.06);
  if (g.own) out.own = true;
  return out;
};

const isNew = (b) => !!b && (b.version === 2 || (typeof b.nib === 'object' && b.nib !== null));

/** A brush of the first engine (clean: brushes.js `cleanBrush`) in the new form. It paints the same. */
const fromOld = (b) => {
  const thin = b.thin / 100; const k = b.edge / 100; const line = b.turn === 'line'; const moves = []; const calm = 0.35;
  if (b.pressure) { const p = b.pressure / 100; moves.push({ from: 'pressure', to: 'size', curve: { x0: 0, x1: 1, y0: lerp(1, b.least / 100, p), y1: lerp(1, 1.12, p), ease: 'power', exp: 2 ** (b.feel / 50) }, damp: calm }); }
  if (b.swell) moves.push({ from: 'direction', to: 'size', curve: { x0: 0.5, x1: 1, y0: 1 - b.swell / 100, y1: 1, ease: 'smooth' }, damp: calm });
  if (b.speed) { const s = (b.speed / 100) * 0.55; moves.push({ from: 'speed', to: 'size', curve: [[0.8 - 0.15 / s, 1.15], [0.8 + 0.7 / s, 0.3]], damp: calm }); }
  if (b.turn === 'pen') moves.push({ from: 'tilt', to: 'angle', set: true, damp: 0 });
  const plain = k >= 0.99 && !line && !b.pressure && !b.speed && !b.swell && !b.start && !b.end && !b.rough;
  const end = (len) => (len ? { kind: 'taper', length: (len / 100) * 4, tip: 0.05 } : plain && b.cap === 'butt' ? { kind: 'flat' } : plain && b.cap === 'square' ? { kind: 'flat', out: 0.5 } : { kind: 'nib' });
  let lean = b.angle - 90; lean -= Math.round(lean / 180) * 180;
  return {
    id: b.id, name: b.name, about: b.about, ...(b.own ? { own: true } : {}),
    nib: { shape: k >= 0.99 ? 'ellipse' : 'rect', thinness: thin, round: k, angle: line ? 0 : b.angle, lean: line ? lean : 0 },
    moves, ends: { entry: end(b.start), exit: end(b.end) }, rough: b.rough / 100, grain: 0.5, follow: line ? 0 : 1, least: 0, calm,
    ...(b.rough >= 40 && b.end ? { hairs: { count: 4, spread: 0.8, drop: b.rough / 100, seed: 3 } } : {}),
  };
};

const read = new WeakMap();
/**
 * Any brush as the engine paints from it: the new form, clean. A brush of the first engine is read
 * into it (`old`: that brush, clean, as `cleanBrush` gives it).
 */
export const readBrush = (b, old = null) => {
  const key = old || b; if (key && typeof key === 'object' && read.has(key)) return read.get(key);
  const rec = cleanRecord(isNew(b) ? b : fromOld(old || b));
  if (!isNew(b) && (old || b).motif) rec.motif = (old || b).motif;
  if (!isNew(b) && Number((old || b).thinJoins) > 0) rec.thinJoins = num((old || b).thinJoins, 0, 1, 0);
  Object.defineProperty(rec, 'nibKey', { value: JSON.stringify(rec.nib), enumerable: false });
  if (key && typeof key === 'object') read.set(key, rec);
  return rec;
};
export const isNewBrush = isNew;

// --- the set ---------------------------------------------------------------------------------------

const flatNib = (angle, thinness = 0.1, more = {}) => ({ shape: 'rect', thinness, round: 0, angle, ...more });
const oval = (thinness = 1, angle = 0, more = {}) => ({ shape: 'ellipse', thinness, angle, ...more });
const press = (lo, hi = 1, more = {}) => ({ from: 'pressure', to: 'size', curve: { x0: 0, x1: 1, y0: lo, y1: hi, ease: 'line' }, ...more });
const taper = (length, tip = 0.05) => ({ kind: 'taper', length, tip });
const both = (e) => ({ entry: e, exit: e });
const S = 'Pens of the script'; const N = 'Broad nibs'; const P = 'Pointed and brush'; const E = 'Even lines'; const X = 'Texture'; const D = 'Patterns';

const SET = [
  // --- pens of the script: the angle is where each hand holds its pen
  { id: 'bangla-reed', group: S, name: 'Bengali reed pen', about: 'A flat reed at 135°, the reverse of a Latin pen: thick bowls, a firm headline. Turn the angle to your own hand.', nib: flatNib(135, 0.1), least: 0.05 },
  { id: 'slant', group: S, name: 'Bengali text pen', about: 'A softer pen with little thick and thin, for Bengali to be read small', nib: { shape: 'rect', thinness: 0.55, round: 0.75, angle: 140 }, moves: [press(0.9, 1.08)] },
  { id: 'deva-reed', group: S, name: 'Devanagari reed pen', about: 'A flat reed at 135°: headline and stem come out alike, thin from upper left to lower right', nib: flatNib(135, 0.1, { slant: 8 }), least: 0.05 },
  { id: 'reed', group: S, name: 'Qalam, naskh', about: 'The reed pen of everyday Arabic at about 55°, lifted to a point at the end of a stroke', nib: flatNib(55, 0.12, { slant: 12 }), ends: { entry: { kind: 'nib' }, exit: { kind: 'point', length: 0.9, tip: 0.1 } }, least: 0.05 },
  { id: 'thuluth', group: S, name: 'Qalam, thuluth', about: 'A wide reed at 45° for large, stately Arabic, with fine tails', nib: flatNib(45, 0.09, { slant: 12 }), ends: { entry: { kind: 'nib' }, exit: { kind: 'point', length: 1.4, tip: 0.07 } }, least: 0.045 },
  { id: 'nastaliq', group: S, name: 'Qalam, nastaliq', about: 'A steep reed at 65° that turns as it goes: full level strokes, needle tips. Urdu and Persian', nib: flatNib(65, 0.07, { slant: 10 }), moves: [{ from: 'part', to: 'angle', curve: [[0, 8], [1, -14]] }], ends: { entry: { kind: 'nib' }, exit: { kind: 'point', length: 1.8, tip: 0.06 } }, least: 0.04 },
  { id: 'ruqah', group: S, name: 'Qalam, ruqah', about: 'A short thick reed for quick everyday Arabic, with blunt ends', nib: { shape: 'rect', thinness: 0.3, round: 0.18, angle: 50 }, least: 0.08 },
  { id: 'kufic', group: S, name: 'Kufic square pen', about: 'A square tip held level: every stroke the same weight, every end square', nib: { shape: 'rect', thinness: 1, round: 0, angle: 0 } },
  // --- broad nibs
  { id: 'broad', group: N, name: 'Broad nib, roman', about: 'A flat nib at 30°: Latin, Cyrillic and Greek book hands', nib: flatNib(30, 0.1), least: 0.05 },
  { id: 'italic', group: N, name: 'Italic nib', about: 'A flat nib at 40° for sloped, quick letters', nib: flatNib(40, 0.1), least: 0.05 },
  { id: 'uncial', group: N, name: 'Uncial nib', about: 'A flat nib held nearly level, at 20°: round, wide letters with heavy stems', nib: flatNib(20, 0.12), least: 0.05 },
  { id: 'blackletter', group: N, name: 'Blackletter nib', about: 'A heavy flat nib at 42°: stems and diamonds of Gothic letters', nib: flatNib(42, 0.16), least: 0.06 },
  { id: 'stub', group: N, name: 'Stub nib', about: 'A rounded nib at 30° with gentle thick and thin, for everyday writing', nib: oval(0.5, 30), moves: [press(0.9, 1.1)] },
  { id: 'reverse', group: N, name: 'Reverse contrast nib', about: 'A flat nib standing upright: thin stems, heavy bars', nib: flatNib(90, 0.12), least: 0.05 },
  { id: 'ribbon', group: N, name: 'Ribbon', about: 'A flat tip that turns with the line, square at both ends', nib: flatNib(0, 0.12), follow: 0 },
  { id: 'scroll', group: N, name: 'Scroll nib', about: 'Two edges side by side: a double line that crosses itself in the turns', nib: flatNib(30, 0.1, { tines: 2, gap: 0.5 }), least: 0.04 },
  { id: 'music', group: N, name: 'Music nib', about: 'Three edges side by side, as for ruling staves: set the tines from 3 to 5', nib: flatNib(30, 0.1, { tines: 3, gap: 0.55 }), least: 0.03 },
  // --- pointed and brush
  { id: 'pointed', group: P, name: 'Copperplate pen', about: 'A pointed nib: hairlines going up, swelling shades going down, with or without a pressure pen', nib: oval(), moves: [press(0.1, 1, { gate: 1, synth: true })], ends: { entry: taper(0.35, 0.6), exit: taper(0.5, 0.5) }, least: 0.035 },
  { id: 'pointed-light', group: P, name: 'Light pointed pen', about: 'A finer pointed nib with less swell, for small, light script', nib: oval(), moves: [press(0.12, 0.62, { gate: 1, synth: true })], ends: { entry: taper(0.3, 0.6), exit: taper(0.5, 0.5) }, least: 0.03 },
  { id: 'brush-pen', group: P, name: 'Brush pen', about: 'A soft felt tip: thick when pressed or pulled down, thin when quick, round at the end', nib: oval(0.85), follow: 0, moves: [press(0.16, 1.05, { gate: 0.7, synth: true }), { from: 'speed', to: 'size', curve: [[0.5, 1.08], [2.4, 0.7]] }], ends: { entry: taper(0.6, 0.25), exit: { kind: 'nib' } }, least: 0.04 },
  { id: 'brush', group: P, name: 'Pointed brush', about: 'An ink brush: set down with a small blob, lifted in a long flick. Chinese, Japanese, Korean, and display letters in any script', nib: oval(0.75, 45), follow: 0.35, moves: [press(0.2, 1.1, { curve: { x0: 0, x1: 1, y0: 0.2, y1: 1.1, ease: 'power', exp: 0.8 } }), { from: 'speed', to: 'size', curve: [[0.6, 1.06], [2.6, 0.72]] }], ends: { entry: { kind: 'blob', length: 1.1, size: 1.22 }, exit: taper(2.6, 0.04) }, least: 0.03 },
  { id: 'sign-brush', group: P, name: 'Sign-writer’s brush', about: 'A flat brush with soft corners that follows a pen’s lean; chisel ends', nib: { shape: 'rect', thinness: 0.16, round: 0.3, angle: 20 }, moves: [{ from: 'tilt', to: 'angle', set: true }], rough: 0.12, grain: 0.9, least: 0.06 },
  { id: 'dry', group: P, name: 'Dry brush', about: 'A brush running out of ink: white streaks, and an end that splits into fingers', nib: oval(0.5, 40), follow: 0.3, moves: [press(0.3, 1.08), { from: 'speed', to: 'size', curve: [[0.6, 1.05], [2.6, 0.75]] }], ends: { entry: taper(0.3, 0.4), exit: { kind: 'nib' } }, hairs: { count: 5, spread: 0.85, drop: 0.55, seed: 4 }, rough: 0.25, grain: 0.7 },
  { id: 'ruling', group: P, name: 'Ruling pen', about: 'Slow strokes pour out fat, quick ones leave a hairline', nib: oval(), moves: [{ from: 'speed', to: 'size', curve: [[0.25, 1.45], [1, 0.75], [2.2, 0.14]], damp: 1 }], ends: { entry: taper(0.4, 0.3), exit: taper(0.7, 0.12) }, least: 0.03 },
  { id: 'folded', group: P, name: 'Folded pen', about: 'A wedge of metal: broad on its side, a hairline on its point, sharp at both ends', nib: { shape: 'rect', thinness: 0.3, round: 0, pinch: 1, angle: 70 }, moves: [{ from: 'direction', to: 'size', curve: { x0: 0.3, x1: 0.9, y0: 0.55, y1: 1.1, ease: 'smooth' }, damp: 0.75 }], ends: { entry: { kind: 'point', length: 0.6, tip: 0.1 }, exit: { kind: 'point', length: 1.2, tip: 0.06 } }, least: 0.03 },
  // --- even lines
  { id: 'round', group: E, name: 'Fineliner', about: 'One thickness everywhere, round ends', nib: oval() },
  { id: 'technical', group: E, name: 'Technical pen', about: 'One thickness, ends cut square: for drawn, geometric letters', nib: oval(), ends: both({ kind: 'flat' }) },
  { id: 'ball', group: E, name: 'Ball tip', about: 'An even line that ends in a ball at both ends', nib: oval(), ends: both({ kind: 'ball', size: 1.7 }) },
  { id: 'round-marker', group: E, name: 'Round marker', about: 'A heavy round tip, a touch thinner when quick', nib: oval(), moves: [{ from: 'speed', to: 'size', curve: [[0.6, 1.03], [2.4, 0.9]] }] },
  { id: 'marker', group: E, name: 'Chisel marker', about: 'A chisel tip with soft corners at 45°, for signs and posters', nib: { shape: 'rect', thinness: 0.3, round: 0.3, angle: 45 } },
  { id: 'poster', group: E, name: 'Poster marker', about: 'A very wide felt edge held nearly level: heavy stems, light bars', nib: { shape: 'rect', thinness: 0.14, round: 0.12, angle: 10 }, least: 0.06 },
  { id: 'fountain', group: E, name: 'Fountain pen', about: 'A round nib that gives a little with pressure', nib: oval(), moves: [press(0.82, 1.15)] },
  { id: 'flare', group: E, name: 'Flare pen', about: 'An even line that widens at both ends', nib: oval(), ends: both({ kind: 'flare', length: 1.3, size: 1.5 }) },
  { id: 'tube', group: E, name: 'Tube', about: 'A hollow line: only its edge is drawn', nib: oval(), hollow: 0.62 },
  { id: 'stencil', group: E, name: 'Stencil', about: 'An even line with square ends, broken by narrow bridges as a cut stencil is', nib: oval(), ends: both({ kind: 'flat' }), bridges: 0.5 },
  // --- texture, as outline
  { id: 'chalk', group: X, name: 'Chalk', about: 'Blunt, with an edge that crumbles', nib: { shape: 'rect', thinness: 0.8, round: 0.45, angle: 20 }, rough: 0.6, grain: 0.55 },
  { id: 'crayon', group: X, name: 'Crayon', about: 'Waxy: a finer broken edge and a few bare streaks', nib: oval(0.9, 30), rough: 0.4, grain: 0.3, hairs: { count: 3, spread: 0.6, drop: 0.25, seed: 7 } },
  { id: 'charcoal', group: X, name: 'Charcoal', about: 'A broad stick: big chips out of the edge, streaks where it skips', nib: { shape: 'rect', thinness: 0.6, round: 0.25, angle: 35 }, follow: 0.5, rough: 0.9, grain: 0.9, hairs: { count: 4, spread: 0.8, drop: 0.45, seed: 11 } },
  // --- patterns
  { id: 'dotted', group: D, name: 'Dotted line', about: 'Round dots; the first and the last sit on the ends of the line', nib: oval(), stamp: 0, gap: 0.9 },
  { id: 'dashed', group: D, name: 'Dashed line', about: 'Dashes with square ends; the line begins and ends with a whole dash', nib: oval(), ends: both({ kind: 'flat' }), stamp: 2.6, gap: 1.4 },
  { id: 'stitches', group: D, name: 'Stitches', about: 'Short round stitches, as sewn', nib: oval(), stamp: 1.6, gap: 1.1 },
];

/** The brushes of engine 2, each a clean record. The patterns of motifs.js (`PATTERNS` in brushes.js) go with the last group. */
export const BRUSH_SET = SET.map(cleanRecord);
export const brushById = (id) => BRUSH_SET.find(b => b.id === id) || null;
