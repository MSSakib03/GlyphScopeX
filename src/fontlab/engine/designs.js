// Designs: looks a whole font can take on, each one a function of the drawings. The drawing of
// every letter is kept (`meta.designed.base`); what the glyph shows is made from it by the designs
// that are on (`design.settings.designs`), in a fixed order, so any of them can be taken back alone
// and "As drawn" always brings the drawing back. A headline style (headStyle.js) goes on after
// them: designs work on the drawings, the style is put on what they give.
//
// A design is data: id, name, one line of what it does, the scripts it is for, its controls, and
// how it works:
//   outline  it redraws the outlines (`run`)
//   pen      it writes the strokes again with another pen (only letters drawn with the brush)
//   guided   it changes nothing that is drawn: it lays down guides and notes a choice (`guide`)
//   make     it adds glyphs for you to redraw (`make`)
//   link     it points to the page of the Design tab that does the work

import { setMeta, sourceOf } from './source';
import { SCRIPT_BY_ID, mainScriptOf, scriptOf, scriptOfName } from './scripts';
import { designsFor, typeOf } from './fontTypes';
import { ARABIC_KINDS, brushAngle, linesOf, metricsIn, profileOf, kindOf } from './scriptProfiles';
import { headlineBand, headlineIn } from './headline';
import { drawnOf, dressing, toolOnDrawings, toolStepsOnDrawings } from './headStyle';
import { masterAsProject, masterDrawnOut, mastersOf, sameShape } from './masters';
import { matchContours } from './matchmaker';
import { farthest, madeThere, variesTo } from './designThere';
import { livePieces, pieceNow, drawPiece, strokesOf } from './live';
import { addGlyph } from './edits';
import { drawnInMasters } from './generators';
import { pathOpsReady } from './pathops';
import { balanceOf, changeWeight, fontStems, topOf } from './family';
import * as ops from './designOps';
import { breath, inOneGo } from './pieces';
import { penWriter } from './penWeight';
import { shapeKey } from './variants';
import { exactBounds } from './outline';
import { resolveContours } from './project';
import { formOf, ownLocal } from './ownForms';
import { LOCAL_FORMS, choicesOf, localParts, setsOf } from './localForms';
import { finish, notches, stepTeeth } from './finishOps';
import { asInFont, keepKnown, knownOf, layersBack, layersToKeep, shownInOne, stillKnown } from './layersKept';

const r = Math.round;
const range = (key, label, min, max, value, extra = {}) => ({ key, label, kind: 'range', min, max, value, ...extra });
const choice = (key, label, options, value, extra = {}) => ({ key, label, kind: 'choice', options, value, ...extra });
const ALPHA = ['Latn', 'Cyrl', 'Grek', 'Armn', 'Cher'];
/** The lines the ends of a letter stand on: the baseline, and at the head those of the alphabets. */
const standOf = (c) => ({ foot: 0, heads: ALPHA.includes(c?.script) ? [c.m?.xHeight, c.m?.capHeight, c.m?.ascender] : [] });
const lower = (g) => (g.unicodes || []).some(cp => /\p{Ll}/u.test(String.fromCodePoint(cp)));
/** An accent by itself (a mark, or a sign such as ´): it is no letter with stems. */
const accent = (g) => (g.unicodes || []).length > 0 && g.unicodes.every(cp => /[\p{M}\p{Sk}]/u.test(String.fromCodePoint(cp)));
const edgesOf = (cs) => { let lo = Infinity; let hi = -Infinity; cs.forEach(c => c.forEach((pt) => { if (pt.x < lo) lo = pt.x; if (pt.x > hi) hi = pt.x; })); return Number.isFinite(lo) ? [lo, hi] : null; };
/**
 * Room for what a design added at the sides of a letter (serifs): the drawing is moved right by what it grew to the
 * left, and `grew` says how much wider the glyph must be, so both side bearings stay as they were.
 * @returns the contours themselves when nothing grew, else { contours, grew }
 */
export const roomFor = (before, after) => {
  const a = edgesOf(before); const b = edgesOf(after); if (!a || !b) return after;
  const dl = Math.max(0, Math.round(a[0] - b[0])); const dr = Math.max(0, Math.round(b[1] - a[1])); if (!dl && !dr) return after;
  return { contours: dl ? after.map(c => c.map(pt => ({ ...pt, x: pt.x + dl }))) : after, grew: dl + dr };
};

/** How much of a round pen's width a flat pen's usual stroke has: a letter written again keeps about its weight. */
const PEN_KINDS = { round: { thin: 100, pressure: 0, swell: 0, speed: 0, start: 0, end: 0, turn: 'stay', cap: 'round' }, flat: { pressure: 0, swell: 0, speed: 0, start: 0, end: 0, turn: 'stay' } };

/** Sin, shin and the letters with their body (ص has another), alone and in their joining forms. */
const SIN = new Set([0x633, 0x634, 0x69A, 0x69B, 0x69C, 0x6FA, 0x75C, 0x76D, 0x770, 0x77D, 0x77E]);
const isSin = (g) => (g.unicodes || []).some(cp => SIN.has(cp) || (cp >= 0xFEB1 && cp <= 0xFEB8)) || SIN.has(parseInt(/^uni([0-9A-F]{4})\.(init|medi|fina)$/.exec(g.name || '')?.[1] || '0', 16)) || /^(seen|sheen)(-ar)?\.(init|medi|fina)$/.test(g.name || '');

/** The letters that carry a crown in a Torah scroll (שעטנז גץ), with their forms at the end of a word. */
const CROWNED = new Set([...'שעטנזגץןצ'].map(c => c.codePointAt(0)));

export const DESIGNS = [
  // --- for every script ---
  { id: 'ends', group: 'all', how: 'outline', name: 'Stroke ends', about: 'Every stroke ends the same way: round, flat, cut on a slant, flared or with a ball. Strokes that run out to a point are left, and so is a bent stroke where the shape needs a straight one.',
    controls: [choice('shape', 'Shape', [['round', 'Round'], ['flat', 'Flat'], ['angled', 'Slanted'], ['flared', 'Flared'], ['ball', 'Ball']], 'round'), range('angle', 'Slant', -50, 50, 30, { unit: '°', when: s => s.shape === 'angled' }), range('amount', 'How far it flares', 5, 60, 25, { unit: '%', when: s => s.shape === 'flared' }), range('size', 'Size of the ball', 120, 170, 145, { unit: '%', when: s => s.shape === 'ball' })],
    run: (cs, s, c) => (s.shape === 'ball' && c?.accent ? cs : ops.shapeEnds(cs, s.shape === 'ball' ? { ...s, bodies: true } : { ...s, stand: standOf(c) })) }, // an accent gets no ball
  { id: 'corners', group: 'all', how: 'outline', name: 'Soft corners', about: 'Sharp corners become soft: the more, the softer. Zero leaves them as drawn.',
    controls: [range('radius', 'Softness', 0, 60, 16), choice('which', 'Which corners', [['all', 'All'], ['outer', 'Those that stick out'], ['inner', 'Those in the crotches']], 'all')],
    run: (cs, s, c) => ops.softenCorners(cs, { radius: s.radius * c.k, which: s.which }) },
  { id: 'contrast', group: 'all', how: 'outline', name: 'Thick and thin', about: 'More or less difference between thick and thin strokes, as a flat pen held at an angle makes it. Left of the middle the thin strokes fill out, towards one thickness. Dots keep their size.',
    controls: [range('amount', 'Thin strokes: thicker ↔ thinner', -60, 60, 30, { safe: [-40, 40] }), range('angle', 'Angle of the pen', 0, 175, 30, { unit: '°', step: 5, fromPen: true })],
    presets: { Hebr: [['Heavy level strokes', { angle: 90, amount: 20 }], ['Heavy uprights', { angle: 0, amount: 20 }]], Ethi: [['Heavy uprights', { angle: 20, amount: 25 }]] },
    also: ['Hebr', 'Ethi'],
    run: (cs, s, c) => ops.penContrast(cs, { angle: s.angle, amount: s.amount * c.k }) },
  { id: 'pen', group: 'all', how: 'pen', name: 'Written with another pen', about: 'The strokes you drew with the brush are written again: with a round pen for one thickness everywhere, or a flat pen for thick and thin. Letters made of outlines are left.',
    controls: [choice('pen', 'Pen', [['round', 'Round pen: one thickness'], ['flat', 'Flat pen: thick and thin']], 'round'), range('size', 'Thickness', 40, 160, 100, { unit: '%' }), range('thin', 'Thin strokes', 8, 60, 20, { unit: '%', when: s => s.pen === 'flat' }), range('angle', 'Angle of the pen', 0, 175, 30, { unit: '°', step: 5, fromPen: true, when: s => s.pen === 'flat' })],
    // the angles of the Arabic hands are usual values, not rules (thuluth 45° is the one the manuals state)
    presets: { Arab: [['Naskh ≈ 55°', { pen: 'flat', angle: 55, thin: 20 }], ['Nastaliq ≈ 65°', { pen: 'flat', angle: 65, thin: 15 }], ['Thuluth 45°', { pen: 'flat', angle: 45, thin: 20 }], ['Round pen', { pen: 'round' }]], Hebr: [['Heavy level strokes ≈ 70°', { pen: 'flat', angle: 70, thin: 25 }]], Latn: [['Broad pen 30°', { pen: 'flat', angle: 30, thin: 20 }], ['Monoline', { pen: 'round' }]], Deva: [['Reed 135°', { pen: 'flat', angle: 135, thin: 25 }]], Beng: [['Reed ≈ 135°', { pen: 'flat', angle: 135, thin: 25 }]] }, also: ['Arab', 'Hebr'] },
  { id: 'slant', group: 'all', how: 'outline', name: 'Lean', about: 'The letters lean to the right, or to the left with a minus. The baseline stays where it is.',
    controls: [range('angle', 'Angle', -20, 40, 10, { unit: '°', safe: [-10, 14] })], presets: { Latn: [['Italic', { angle: 10 }], ['Backslant', { angle: -8 }]] }, also: ALPHA,
    run: (cs, s) => ops.lean(cs, { angle: s.angle }) },
  { id: 'width', group: 'all', how: 'outline', name: 'Narrow or wide', about: 'Narrower or wider letters with upright strokes as thick as they were. The space beside each letter stays.',
    controls: [range('width', 'Width', 70, 130, 88, { unit: '%', safe: [82, 116] })],
    run: (cs, s) => ops.widen(cs, { width: s.width }) },
  { id: 'weight', group: 'all', how: 'outline', name: 'Lighter or bolder', about: 'Every stroke thinner or thicker, the heights as they are. Round letters and letters with three level strokes are evened out. For a Bold of its own beside this font, use the Styles page.',
    controls: [range('amount', 'Lighter ↔ bolder', -40, 60, 15, { unit: '%', safe: [-22, 32] })], presets: { Latn: [['Light', { amount: -20 }], ['Medium', { amount: 12 }], ['Semibold', { amount: 25 }]], Beng: [['Light', { amount: -20 }], ['Medium', { amount: 12 }], ['Semibold', { amount: 25 }]] },
    run: (cs, s, c) => {
      if (!s.amount || !pathOpsReady()) return cs; const { stems, top } = c.weigh(); const own = balanceOf(cs, c.upm, c.band); const dx = ((stems.x * s.amount) / 200) * own.x; const dy = ((stems.y * s.amount) / 200) * (s.amount > 0 ? 0.75 : 1) * own.y; const { contours } = changeWeight(cs, dx, dy); const k = top / (top + 2 * dy);
      const out = contours.map(l => l.map(q => ({ ...q, x: r(q.x), y: r((q.y + dy) * k) }))); const a = edgesOf(cs); const b = edgesOf(out); if (!a || !b) return cs; const left = a[0] - b[0]; return { contours: out.map(l => l.map(q => ({ ...q, x: q.x + left }))), grew: left + b[1] - a[1] };
    } },
  { id: 'round', group: 'all', how: 'outline', name: 'Round or squarish', about: 'Every curve fuller, towards a square with soft corners, or leaner, towards a diamond. Straight strokes stay.',
    controls: [range('amount', 'Leaner ↔ squarer', -40, 70, 30, { unit: '%', safe: [-25, 45] })], presets: { Arab: [['Kufi', { amount: 65 }]], Mymr: [['Full circles', { amount: 0 }], ['Squarish', { amount: 40 }]], Khmr: [['Squarish', { amount: 35 }]] },
    also: ['Gujr', 'Orya', 'Taml', 'Telu', 'Knda', 'Mlym', 'Sinh', 'Khmr', 'Mymr', 'Arab'],
    run: (cs, s) => ops.squareness(cs, { amount: s.amount }) },
  { id: 'traps', group: 'all', how: 'outline', name: 'Ink traps', about: 'A small notch where strokes meet, for small print: the ink that spreads fills it and the corner stays open. In large sizes the notches show.',
    controls: [range('depth', 'How deep', 5, 80, 34), range('width', 'How wide', 5, 60, 20)], presets: { Latn: [['Small print', { depth: 34, width: 20 }], ['For show', { depth: 70, width: 40 }]] },
    run: (cs, s, c) => notches(cs, { depth: s.depth * c.k, width: s.width * c.k, keep: c.head(cs) ? c.band : null }) },
  { id: 'finish', group: 'all', how: 'outline', name: 'Finish pass', about: 'The last touches in one place: strokes a little lighter where they meet, knots a little smaller, the headline thinner, sharp points blunted. Set one to 0 and it is left out.',
    controls: [range('joins', 'Lighten the joins', 0, 40, 14, { unit: '%' }), range('knots', 'Shrink the knots', 0, 40, 12, { unit: '%' }), range('line', 'Thin the headline', 0, 45, 0, { unit: '%' }), range('points', 'Blunt the points', 0, 30, 6)],
    presets: { Beng: [['Joins and knots', { joins: 14, knots: 14, line: 0, points: 6 }], ['And the headline', { joins: 14, knots: 14, line: 18, points: 6 }]], Latn: [['Light touch', { joins: 10, knots: 0, line: 0, points: 4 }]] },
    run: (cs, s, c) => finish(cs, s, { band: c.band, head: c.head, stem: c.weigh().stems.x, k: c.k, upm: c.upm }) },
  { id: 'dots', group: 'all', how: 'outline', name: 'Dots', about: 'Every dot in one shape and size: round, square, or a square on its corner as a reed pen makes it. Dots that belong together can stand closer or further apart.',
    controls: [choice('shape', 'Shape', [['round', 'Round'], ['rhombic', 'On its corner'], ['square', 'Square'], ['drawn', 'As drawn']], 'round'), range('size', 'Size', 60, 160, 100, { unit: '%' }), range('spacing', 'Distance between dots', 70, 160, 100, { unit: '%' })],
    presets: { Arab: [['Naskh', { shape: 'rhombic' }], ['Kufi', { shape: 'square' }], ['Maghribi', { shape: 'round' }], ['Ruqah: close together', { shape: 'rhombic', spacing: 75 }]] }, also: ['Arab', 'Syrc', 'Hebr', 'Thaa'],
    run: (cs, s) => ops.shapeDots(cs, s) },
  { id: 'wear', group: 'all', how: 'outline', name: 'Worn print', about: 'An uneven edge, as old type or a dry pen leaves it.',
    controls: [range('amount', 'How uneven', 0, 20, 6), range('grain', 'Length of the waves', 15, 120, 40), range('fill', 'Ink in the corners', 0, 60, 0), range('soft', 'Softened tips', 0, 40, 0)], run: (cs, s, c) => (s.fill || s.soft ? ops.inked : ops.wear)(cs, { amount: s.amount * c.k, grain: s.grain * c.k, fill: s.fill * c.k, soft: s.soft * c.k, seed: c.seed }) },
  { id: 'inline', group: 'all', how: 'outline', name: 'Line inside', about: 'A white line runs inside every stroke that is thick enough for it.',
    controls: [range('inset', 'Distance from the edge', 8, 50, 18), range('width', 'Width of the line', 4, 30, 8)], run: (cs, s, c) => ops.inlined(cs, { inset: s.inset * c.k, width: s.width * c.k }) },
  { id: 'hollow', group: 'all', how: 'outline', name: 'Hollow letters', about: 'Only the edge of every letter is left, as a line.',
    controls: [range('width', 'Width of the line', 8, 60, 22)], run: (cs, s, c) => ops.hollow(cs, { width: s.width * c.k }) },
  { id: 'shadow', group: 'all', how: 'outline', name: 'Shadow', about: 'A shadow behind every letter: joined to it as a block, or standing apart.',
    controls: [choice('kind', 'Kind', [['drop', 'Apart'], ['block', 'Joined as a block']], 'drop'), range('dx', 'Across', -80, 80, 30), range('dy', 'Down', -80, 80, 30)], run: (cs, s, c) => ops.shadowed(cs, { kind: s.kind, dx: s.dx * c.k, dy: s.dy * c.k, gap: 10 * c.k }) },
  { id: 'stencil', group: 'all', how: 'outline', not: { families: ['headline', 'loop'] }, name: 'Stencil', about: 'Every closed counter is opened by a bridge above and below it, as in letters cut from a sheet.',
    controls: [range('bridge', 'Width of the bridges', 10, 80, 30), range('angle', 'Slant of the bridges', -50, 50, 0, { unit: '°' })], run: (cs, s, c) => ops.stencil(cs, { bridge: s.bridge * c.k, angle: s.angle }) },

  // --- letters under a headline ---
  { id: 'head-reach', group: 'headline', how: 'outline', for: { scripts: ['Beng', 'Deva', 'Guru'] }, name: 'Headline that reaches past the letter', about: 'The headline runs on a little to the left and right of each letter, so that it never opens between letters, however they are spaced.',
    controls: [range('left', 'To the left', 0, 120, 30), range('right', 'To the right', 0, 120, 30)], needsHead: true, run: (cs, s, c) => ops.headOverhang(cs, c.head(cs), { left: s.left * c.k, right: s.right * c.k }) },
  { id: 'head-cut', group: 'headline', how: 'outline', for: { scripts: ['Beng', 'Deva', 'Guru'] }, name: 'Headline with slanted ends', about: 'Each letter’s piece of the headline is cut on a slant, as a flat pen leaves it. An end that a stroke stands on is left.',
    controls: [range('angle', 'Slant', -55, 55, 35, { unit: '°' })], needsHead: true, run: (cs, s, c) => ops.headEnds(cs, c.head(cs), { angle: s.angle }) },
  { id: 'head-brush', group: 'headline', how: 'outline', for: { scripts: ['Beng', 'Deva', 'Guru'] }, name: 'Brush headline', about: 'The headline thins along each letter as a brush stroke does: towards the right, or towards the left with a minus.',
    controls: [range('amount', 'How much it thins', -80, 80, 50, { unit: '%' })], needsHead: true, run: (cs, s, c) => ops.headTaper(cs, c.head(cs), { amount: s.amount }) },
  { id: 'knots', group: 'headline', how: 'outline', for: { families: ['headline', 'rounded'] }, name: 'Knots at the stroke ends', about: 'A small round knot where a stroke ends. Ends that point up, into the headline, are left.',
    controls: [range('size', 'Size of the knot', 120, 220, 150, { unit: '%' })], run: (cs, s) => ops.shapeEnds(cs, { shape: 'ball', size: s.size, where: ['down', 'left', 'right'], within: 60 }) },
  { id: 'head-styles', group: 'headline', how: 'link', for: { scripts: ['Beng', 'Deva', 'Guru'] }, page: 'headline', name: 'Headline: none, broken, wavy, double, thinner or thicker', about: 'The styles of the headline itself are on their own page.' },

  // --- round letters without a headline ---
  { id: 'top-height', group: 'rounded', how: 'outline', for: { scripts: ['Orya', 'Telu', 'Knda'] }, name: 'Height of the top stroke', about: 'Odia’s round arch, or the tick of Telugu and Kannada letters, taller or flatter: the top part of every letter is stretched, the rest stays.',
    controls: [range('height', 'Height', 60, 150, 120, { unit: '%' }), range('from', 'The top part begins at', 50, 90, 65, { unit: '% of the letter', approx: true })],
    run: (cs, s, c) => { const top = c.m.xHeight; const from = (top * s.from) / 100; return ops.moveHeights(cs, [[from, from], [top, from + ((top - from) * s.height) / 100]], { rigid: 0 }); } },
  { id: 'loop-size', group: 'rounded', how: 'guided', for: { scripts: ['Taml', 'Mlym', 'Sinh', 'Telu', 'Knda', 'Orya', 'Gujr', 'Thai', 'Laoo', 'Mymr'] }, name: 'Size of the loops', about: 'A guided setting: it lays a guide at the height every loop should have, and changes no outline.',
    controls: [range('size', 'Loop height', 15, 60, 30, { unit: '% of the letter', approx: true })], guide: (s, c) => [{ key: 'loop', y: (c.m.xHeight * s.size) / 100, name: 'Top of the loops' }] },
  { id: 'tick', group: 'rounded', how: 'guided', for: { scripts: ['Telu', 'Knda'] }, name: 'The tick on top (talakattu)', about: 'A guided setting: guides for where the tick starts and how high it goes, so that every letter gets the same one. It changes no outline.',
    controls: [range('height', 'Height of the tick', 8, 35, 18, { unit: '% of the letter', approx: true })], guide: (s, c) => [{ key: 'foot', y: c.m.xHeight * (1 - s.height / 100), name: 'Where the tick starts' }, { key: 'top', y: c.m.xHeight, name: 'Top of the tick' }] },

  // --- joined writing ---
  { id: 'hand', group: 'joined', how: 'guided', for: { scripts: ['Arab'] }, name: 'The hand: Naskh, Nastaliq, Kufi, Ruqah, Thuluth, Maghribi', about: 'A guided setting: it notes the hand the font is written in, which sets the pen, the height of alif in dots and the guides. It changes no outline; the designs below do.',
    controls: [choice('kind', 'Hand', ARABIC_KINDS.map(k => [k.id, k.name]), 'naskh')],
    guide: (s, c) => { const hand = ARABIC_KINDS.find(k => k.id === s.kind) || ARABIC_KINDS[0]; const nib = c.m.capHeight / hand.alif; return [{ key: 'alif', y: c.m.capHeight, name: `Top of alif: ${hand.alif} dots of the pen` }, { key: 'dot', y: nib, name: 'One dot of the pen' }]; },
    note: (s) => ({ hands: { Arab: s.kind } }) },
  { id: 'bowl-depth', group: 'joined', how: 'outline', for: { scripts: ['Arab', 'Syrc'] }, name: 'Depth of the bowls', about: 'What hangs below the baseline goes deeper or stays shallower. Dots keep their shape and move along.',
    controls: [range('depth', 'Depth', 60, 150, 120, { unit: '%' })], run: (cs, s, c) => ops.moveHeights(cs, [[c.m.descender, (c.m.descender * s.depth) / 100], [0, 0]], { rigid: c.upm * 0.14 }) },
  { id: 'tooth-height', group: 'joined', how: 'guided', for: { scripts: ['Arab', 'Syrc'] }, name: 'Height of the teeth', about: 'A guided setting: a guide for the top of the teeth (the short uprights of ب ت ن ي س), lower than the loops. It changes no outline.',
    controls: [range('height', 'Height', 30, 90, 62, { unit: '% of the loops', approx: true })], guide: (s, c) => [{ key: 'tooth', y: (c.m.xHeight * s.height) / 100, name: 'Top of the teeth' }] },
  { id: 'sin-teeth', group: 'joined', how: 'outline', for: { scripts: ['Arab'] }, only: isSin, name: 'The three teeth of sin, stepped', about: 'The teeth of س and ش go down from the right, each a little lower than the one before, as most hands write them. Of a plain sin all three stand alike.',
    controls: [range('step', 'Each lower than the last by', -15, 30, 12, { unit: '%' })], run: (cs, s) => stepTeeth(cs, { amount: s.step }) },
  { id: 'kashida-link', group: 'joined', how: 'link', for: { scripts: ['Arab', 'Syrc', 'Nkoo'] }, page: 'kashida', name: 'Kashida: how long the joins stretch', about: 'Long joins are made on the Kashida page.' },
  { id: 'cascade-link', group: 'joined', how: 'link', for: { scripts: ['Arab'] }, page: 'joins', name: 'Nastaliq: words that step down to the line', about: 'Each letter hangs on the end of the one before it. In a font of the type Nastaliq this happens by itself (Forms, Nastaliq); for another type, set it on the Joins page.' },
  { id: 'tail-link', group: 'joined', how: 'link', for: { scripts: ['Arab', 'Syrc', 'Mong'] }, page: 'words', name: 'A longer tail on the last letter', about: 'Forms for the end of a word are made on the page Word starts and ends.' },

  // --- letters on a baseline ---
  { id: 'serifs', group: 'alphabetic', how: 'outline', for: { scripts: ALPHA }, only: g => !accent(g), name: 'Serifs', about: 'Serifs on the ends of straight upright strokes: at the feet, the heads or both. Curved and slanted strokes are left for you.',
    controls: [choice('kind', 'Kind', [['slab', 'Slab'], ['bracketed', 'Bracketed'], ['wedge', 'Wedge'], ['hairline', 'Hairline']], 'bracketed'), choice('where', 'Where', [['both', 'Feet and heads'], ['feet', 'Feet'], ['heads', 'Heads']], 'both'), range('reach', 'How far they reach', 20, 110, 55, { unit: '%' }), range('thick', 'How thick', 8, 60, 22, { unit: '%', when: s => s.kind !== 'hairline' }), choice('side', 'Head serifs', [['auto', 'As each letter wants'], ['both', 'On both sides'], ['left', 'To the left only']], 'auto', { when: s => s.where !== 'feet' })],
    // a small letter's stem begins with a serif to the left only (n, i, l); a capital has them on both sides. The serifs grow out of
    // the letter, so its width grows with them and its sides stay what they were (see roomFor)
    run: (cs, s, c) => { let out = cs; const o = { shape: s.kind, reach: s.reach, thick: s.thick, within: 16, bodies: true, stand: standOf(c) }; const left = s.side === 'left' || (s.side !== 'both' && c.lower); if (s.where !== 'heads') out = ops.shapeEnds(out, { ...o, where: ['down'] }); if (s.where !== 'feet') out = ops.shapeEnds(out, { ...o, where: ['up'], ...(left ? { only: 'left' } : {}) }); return roomFor(cs, out); } },
  { id: 'x-height', group: 'alphabetic', how: 'outline', for: { scripts: ALPHA }, only: lower, name: 'Height of the small letters', about: 'The small letters taller or shorter (the x-height). Ascenders keep their length above it, and strokes their weight.',
    controls: [range('height', 'Height', 80, 125, 108, { unit: '%' })], run: (cs, s, c) => { const x = c.m.xHeight; return ops.moveHeights(cs, [[x / 2, x / 2], [x, (x * s.height) / 100]], { rigid: 0 }); } },
  { id: 'extenders', group: 'alphabetic', how: 'outline', for: { scripts: [...ALPHA, 'Geor'] }, only: lower, name: 'Ascenders and descenders', about: 'What rises above the small letters and what hangs below the baseline, longer or shorter.',
    controls: [range('up', 'Ascenders', 70, 140, 115, { unit: '%' }), range('down', 'Descenders', 70, 140, 115, { unit: '%' })],
    run: (cs, s, c) => { const x = c.m.xHeight; const a = Math.max(c.m.ascender, x + 1); return ops.moveHeights(cs, [[c.m.descender, (c.m.descender * s.down) / 100], [0, 0], [x, x], [a, x + ((a - x) * s.up) / 100]], { rigid: 0 }); } },
  { id: 'crowns', group: 'alphabetic', how: 'outline', for: { scripts: ['Hebr'] }, only: g => g.unicodes.some(cp => CROWNED.has(cp)), letters: 'שנזגט', name: 'Crowns (tagin)', about: 'Three small strokes on the head of ש ע ט נ ז ג צ, as scribes write them in a Torah scroll. The strokes take their thickness from the font.',
    controls: [range('height', 'Height', 8, 40, 20, { unit: '% of the letter' }), range('thick', 'Thickness', 15, 70, 30, { unit: '% of a stroke' })],
    run: (cs, s, c) => { const { stems } = c.weigh(); return roomFor(cs, ops.crown(cs, { height: (c.m.xHeight * s.height) / 100, thick: Math.min(c.m.xHeight * s.height * 0.0024, Math.max(6 * c.k, (Math.min(stems.x, stems.y) * s.thick) / 100)), stem: stems.y })); } },
  { id: 'latn-forms', group: 'alphabetic', how: 'make', for: { scripts: ['Latn'] }, name: 'Forms for single languages', about: 'Turkish keeps the dot of i beside f and in small capitals. Romanian has a comma under ş and ţ. Polish has a steeper accent on ć ń ó ś ź: draw it once. Catalan sets the point of l·l close. Dutch has an accent on both letters of íj. Only text in that language shows them.',
    controls: [choice('which', 'Language', choicesOf('Latn'), 'turkish', { many: true })] },
  { id: 'cyrl-forms', group: 'alphabetic', how: 'make', for: { scripts: ['Cyrl'] }, name: 'Bulgarian and Serbian forms', about: 'Makes a second glyph of each letter that Bulgarian or Serbian writes its own way. They start as copies: redraw them. Text in that language shows them by itself, any other through the stylistic set.',
    controls: [choice('which', 'Forms', choicesOf('Cyrl'), 'bulgarian', { many: true })] },
  { id: 'deva-forms', group: 'headline', how: 'make', for: { scripts: ['Deva'] }, name: 'Marathi and Nepali forms', about: 'Makes a second glyph of each letter that Marathi (ल श) or Nepali (अ झ ५ ८ ९) usually draws its own way. They start as copies: redraw them. Text in that language shows them by itself, any other through the stylistic set.',
    controls: [choice('which', 'Forms', choicesOf('Deva'), 'marathi', { many: true })] },
  { id: 'arab-forms', group: 'joined', how: 'make', for: { scripts: ['Arab'] }, name: 'Forms of Urdu, Sindhi, Kurdish, Malay and Kyrgyz', about: 'These languages share codes with Arabic and Persian, but draw some of them their own way: the figures ۴ ۶ ۷ in Urdu, Kashmiri, Sindhi and Kurdish, the last م in Sindhi, ھ in Kurdish, the high hamza in Malay, ئ in Kyrgyz. This makes a second glyph of each, to be redrawn. Text in that language shows them by itself, any other through the stylistic set.',
    controls: [choice('which', 'Forms', choicesOf('Arab'), 'urdu', { many: true })] },
  { id: 'tonos', group: 'alphabetic', how: 'outline', for: { scripts: ['Grek'] }, only: g => g.unicodes.some(cp => TONOS.has(cp)), name: 'Greek tonos: upright or leaning', about: 'The accent of ά έ ή ί ό ύ ώ stands upright or leans to the right. Only the accent turns.',
    controls: [range('angle', 'Lean', 0, 40, 0, { unit: '°' })], run: (cs, s, c) => turnMark(cs, s.angle, !!c?.accent) },

  // --- loops ---
  { id: 'loops', group: 'loop', how: 'guided', for: { scripts: ['Thai', 'Laoo'] }, name: 'With loops or without', about: 'A guided setting: it notes whether the letters begin with a loop (the traditional form) or are loopless (the modern one). Loopless letters must be drawn so: no outline is changed.',
    controls: [choice('kind', 'Letters', [['looped', 'With loops'], ['loopless', 'Loopless']], 'looped')], guide: () => [], note: (s, c) => ({ hands: { [c.script]: s.kind } }) },

  // --- stacked ---
  { id: 'stack-gap', group: 'stacked', how: 'guided', for: { scripts: ['Khmr', 'Mymr', 'Tibt'] }, name: 'Room for the letter below', about: 'A guided setting: guides for where a letter written below another begins and ends, so that every stack is as deep. It changes no outline.',
    controls: [range('gap', 'Gap below the baseline', 0, 15, 4, { unit: '% of the letter', approx: true }), range('depth', 'Depth of the letter below', 30, 90, 60, { unit: '% of the room below', approx: true })],
    guide: (s, c) => { const top = -(c.m.xHeight * s.gap) / 100; return [{ key: 'top', y: top, name: 'Top of the letter below' }, { key: 'bottom', y: top + ((c.m.descender - top) * s.depth) / 100, name: 'Bottom of the letter below' }]; } },

  // --- syllable signs ---
  { id: 'feet', group: 'syllabic', how: 'outline', for: { scripts: ['Ethi'] }, name: 'Shape of the feet', about: 'Every leg ends the same way where it stands on the baseline: flat, round, cut on a slant, or with a small serif.',
    controls: [choice('shape', 'Shape', [['flat', 'Flat'], ['round', 'Round'], ['angled', 'Slanted'], ['slab', 'With a serif'], ['wedge', 'Wedge']], 'flat'), range('angle', 'Slant', -45, 45, 25, { unit: '°', when: s => s.shape === 'angled' })],
    run: (cs, s, c) => ops.shapeEnds(cs, { shape: s.shape, angle: s.angle, where: ['down'], within: 25, reach: 40, thick: 28, bodies: true, stand: standOf(c) }) },

  // --- signs in a square ---
  { id: 'brush-ends', group: 'boxed', how: 'outline', for: { scripts: ['Hani', 'Kana', 'Hira', 'Hang', 'Bopo'] }, name: 'Stroke ends: Minchō, Gothic or round', about: 'Minchō puts the small triangle a brush leaves on the right end of level strokes. Gothic cuts every end flat. Round makes every end round.',
    controls: [choice('style', 'Style', [['mincho', 'Minchō: a triangle on level strokes'], ['gothic', 'Gothic: flat'], ['round', 'Round']], 'mincho'), range('size', 'Size of the triangle', 40, 130, 65, { unit: '%', when: s => s.style === 'mincho' })],
    run: (cs, s) => (s.style === 'mincho' ? ops.shapeEnds(cs, { shape: 'scale', size: s.size, where: ['right'], within: 20 }) : ops.shapeEnds(cs, { shape: s.style === 'gothic' ? 'flat' : 'round' })) },
  { id: 'gravity', group: 'boxed', how: 'outline', for: { families: ['boxed'] }, name: 'Centre of gravity', about: 'The weight of every sign sits higher or lower in its square. The top and bottom of the square stay.',
    controls: [range('shift', 'Lower ↔ higher', -12, 12, 5, { unit: '%' })], run: (cs, s, c) => { const lo = c.m.descender; const hi = c.m.ascender; const mid = (lo + hi) / 2; return ops.moveHeights(cs, [[lo, lo], [mid, mid + ((hi - lo) * s.shift) / 100], [hi, hi]], { rigid: 0 }); } },
  { id: 'face', group: 'boxed', how: 'outline', for: { families: ['boxed'] }, name: 'How much of the square a sign fills', about: 'Every sign bigger or smaller inside its square, with strokes as thick as they were. Bigger reads larger and tighter; smaller, lighter and more open.',
    controls: [range('size', 'Size', 85, 110, 95, { unit: '%' })], run: (cs, s, c) => ops.fillFace(cs, { size: s.size, cx: c.advance / 2, cy: (c.m.ascender + c.m.descender) / 2 }) },
  { id: 'blocks', group: 'boxed', how: 'guided', for: { scripts: ['Hang'] }, name: 'Balance of the syllable block', about: 'A guided setting: guides for where the first consonant ends and the last one begins in a block. It changes no outline.',
    controls: [range('lead', 'Height of the first consonant', 35, 70, 50, { unit: '% of the square', approx: true }), range('tail', 'Height of the last consonant', 20, 45, 32, { unit: '% of the square', approx: true })],
    guide: (s, c) => { const lo = c.m.descender; const h = c.m.ascender - lo; return [{ key: 'lead', y: c.m.ascender - (h * s.lead) / 100, name: 'Bottom of the first consonant' }, { key: 'tail', y: lo + (h * s.tail) / 100, name: 'Top of the last consonant' }]; } },
];

const TONOS = new Set([0x384, 0x386, 0x388, 0x389, 0x38A, 0x38C, 0x38E, 0x38F, 0x3AC, 0x3AD, 0x3AE, 0x3AF, 0x3CC, 0x3CD, 0x3CE]);
/** The smallest separate shape of a letter (its accent) turned so that it leans `angle` degrees to the right of upright. `alone`: the drawing is the accent by itself, for letters built with it. */
const turnMark = (cs, angle, alone = false) => {
  const base = ops.joined(cs); if (base.length < 2 && !(alone && base.length)) return cs;
  const lines = base.map(c => ops.dense([c], 6)[0]); const areas = lines.map(l => (l ? ops.areaOf(l) : 0)); const way = Math.sign(areas.reduce((a, b) => a + b, 0)) || 1;
  const outer = areas.map((a, i) => [Math.abs(a), i]).filter(([, i]) => Math.sign(areas[i]) === way).sort((a, b) => a[0] - b[0]); if (alone ? outer.length !== 1 : outer.length < 2 || outer[0][0] > outer[outer.length - 1][0] * 0.3) return cs;
  const i = outer[0][1]; const l = lines[i]; const cx = l.reduce((s, p) => s + p.x, 0) / l.length; const cy = l.reduce((s, p) => s + p.y, 0) / l.length;
  let sxx = 0; let syy = 0; let sxy = 0; l.forEach((p) => { sxx += (p.x - cx) ** 2; syy += (p.y - cy) ** 2; sxy += (p.x - cx) * (p.y - cy); });
  let now = (0.5 * Math.atan2(2 * sxy, sxx - syy) * 180) / Math.PI; if (now < 0) now += 180; // the way its long side points, 0…180
  if (Math.abs(sxx - syy) < (sxx + syy) * 0.08 && Math.abs(sxy) < (sxx + syy) * 0.04) return cs; // a round mark has no lean
  const by = ((90 - angle - now) * Math.PI) / 180; const co = Math.cos(by); const si = Math.sin(by);
  return base.map((c, k) => (k === i ? c.map(p => ({ ...p, x: r(cx + (p.x - cx) * co - (p.y - cy) * si), y: r(cy + (p.x - cx) * si + (p.y - cy) * co) })) : c));
};

/** The order designs are put on in, whatever order they were chosen in: the pen first, heights and widths, then the stroke's form, then effects. */
const ORDER = ['pen', 'x-height', 'extenders', 'top-height', 'bowl-depth', 'gravity', 'face', 'round', 'width', 'weight', 'contrast', 'head-reach', 'head-cut', 'head-brush', 'serifs', 'feet', 'brush-ends', 'sin-teeth', 'ends', 'crowns', 'knots', 'corners', 'finish', 'traps', 'dots', 'tonos', 'slant', 'wear', 'inline', 'shadow', 'stencil', 'hollow'];
export const DESIGN_BY_ID = Object.fromEntries(DESIGNS.map(d => [d.id, d]));
export const GROUP_NAMES = { all: 'For every script', headline: 'Letters under a headline', rounded: 'Round letters', joined: 'Joined writing', alphabetic: 'Letters on a baseline', loop: 'Letters with loops', stacked: 'Stacked letters', syllabic: 'Syllable signs', boxed: 'Signs in a square' };

/** A design's settings as they are when nothing was chosen; `pen`: the script's pen angle, for controls that start from it. */
export const defaultsOf = (d, pen = null) => Object.fromEntries((d.controls || []).map(c => [c.key, c.fromPen && pen?.angle !== null && pen?.angle !== undefined ? pen.angle : c.value]));
/** Settings with every control present and in range. */
export const cleanSettings = (d, s, pen = null) => { const base = defaultsOf(d, pen); (d.controls || []).forEach((c) => { const v = s?.[c.key]; if (c.kind === 'choice') { if (c.options.some(o => o[0] === v) || (c.many && typeof v === 'string' && v && v.split('+').every(x => c.options.some(o => o[0] === x)))) base[c.key] = v; } else if (typeof v === 'number' && Number.isFinite(v)) base[c.key] = Math.max(c.min, Math.min(c.max, v)); }); return base; };

/** A design for every script may leave some out (`not`: scripts or families), where it was seen not to look right. */
const notFor = (d, id) => !!d.not && (!!d.not.scripts?.includes(id) || !!d.not.families?.includes(profileOf(id).family));
const fits = (d, id) => !d.for || !!d.for.scripts?.includes(id) || !!d.for.families?.includes(profileOf(id).family);
/** The scripts a font has letters of, main script first. */
export const scriptsOf = (p) => {
  const n = new Map(); p.glyphs.forEach(g => !g.removed && g.unicodes.forEach((cp) => { const id = scriptOf(cp); if (SCRIPT_BY_ID[id] && id !== 'Zsym') n.set(id, (n.get(id) || 0) + 1); }));
  (p.design?.settings?.scripts || []).forEach((id) => { if (SCRIPT_BY_ID[id] && !n.has(id)) n.set(id, 0); });
  const main = mainScriptOf(p); if (!n.size) n.set(main, 0); return [...n].sort((a, b) => (b[0] === main) - (a[0] === main) || b[1] - a[1]).map(([id]) => id);
};
/**
 * The designs for a font, in groups: those for every script, then one group for each script the font has
 * (its own designs, and the common ones that have something for that script).
 * @returns {{ id, name, script: string|null, designs: object[] }[]}
 */
export const designGroups = (p, scripts = scriptsOf(p)) => [
  { id: 'all', name: GROUP_NAMES.all, script: null, designs: DESIGNS.filter(d => d.group === 'all' && !(scripts.length && scripts.every(id => notFor(d, id)))) },
  ...scripts.map(id => ({ id, name: SCRIPT_BY_ID[id].name, script: id, designs: [...DESIGNS.filter(d => d.group !== 'all' && fits(d, id)), ...DESIGNS.filter(d => d.group === 'all' && d.also?.includes(id) && !notFor(d, id))] })).filter(g => g.designs.length),
];
/** The same groups with what suits the type of the main script first, taken out of the groups it would stand in otherwise. */
export const designGroupsByType = (p) => {
  const groups = designGroups(p); const main = mainScriptOf(p); const type = typeOf(p, main); if (!type) return groups; const own = groups.flatMap(g => g.designs); const first = designsFor(main, type).map(id => own.find(d => d.id === id)).filter(Boolean); if (!first.length) return groups;
  return [{ id: 'type', name: `For ${type.en}`, script: main, designs: first }, ...groups.map(g => ({ ...g, designs: g.designs.filter(d => !first.includes(d)) })).filter(g => g.designs.length)];
};
/** The scripts a design is for, as names ("Every script", or a list). */
export const scriptsOfDesign = (d) => (!d.for ? (d.not ? `Every script but ${Object.keys(SCRIPT_BY_ID).filter(id => !SCRIPT_BY_ID[id].rare && !profileOf(id).plain && notFor(d, id)).map(id => SCRIPT_BY_ID[id].name).join(', ')}` : 'Every script') : [...(d.for.scripts || []), ...(d.for.families || []).flatMap(f => Object.keys(SCRIPT_BY_ID).filter(id => !SCRIPT_BY_ID[id].rare && profileOf(id).family === f && !profileOf(id).plain))].filter((id, i, l) => l.indexOf(id) === i).map(id => SCRIPT_BY_ID[id].name).join(', '));

// --- what is kept -----------------------------------------------------------------------------------

/** The first point of an outline (its first contour can be an empty one). */
const firstOf = (cs) => cs?.find(c => c.length)?.[0] || { x: 0, y: 0 };
// An outline as a short text, wherever it stands. (Until now it was a number, which stayed the same when a point moved by 13 across and 7 down: fonts saved with one are still known by it.)
const keys = new WeakMap(); // (asked again for every letter that is added to a font with designs on)
const keyOf = (cs) => { if (!keys.has(cs)) keys.set(cs, keyIn(cs)); return keys.get(cs); };
const keyIn = (cs) => { let h = 2166136261; const mix = (n) => { h = Math.imul(h ^ (n & 0xFFFF), 16777619) >>> 0; }; const { x: x0, y: y0 } = firstOf(cs); cs.forEach((c) => { mix(c.length); c.forEach((q) => { mix(r(q.x - x0)); mix(r(q.y - y0)); mix(q.on ? 1 : 0); }); }); return h.toString(36); };
const oldKeyOf = (cs) => { let h = 5381; const x0 = cs[0]?.[0]?.x || 0; const y0 = cs[0]?.[0]?.y || 0; cs.forEach((c) => { h = (Math.imul(h, 33) ^ c.length) >>> 0; c.forEach((q) => { h = (Math.imul(h, 33) ^ (r(q.x - x0) * 7 + r(q.y - y0) * 13 + (q.on ? 1 : 0))) >>> 0; }); }); return h; };
const hasKey = (key, cs) => key === (typeof key === 'number' ? oldKeyOf(cs) : keyOf(cs));
const shift = (cs, dx, dy) => (dx || dy ? cs.map(c => c.map(q => ({ ...q, x: q.x + dx, y: q.y + dy }))) : cs);
const same = (a, b) => a === b || (a.length === b.length && a.every((c, i) => c.length === b[i].length && c.every((q, k) => q.x === b[i][k].x && q.y === b[i][k].y && !q.on === !b[i][k].on)));
/**
 * The drawing a glyph's designs were made from, where the glyph stands now: { contours, advance }, or null when it
 * has none (no design is on it, or it was drawn on since: then what it shows is its drawing).
 */
export const designedBase = (g, master = null) => {
  const m = master ? g?.meta?.designed?.masters?.[master] : g?.meta?.designed; const now = master ? g?.meta?.masters?.[master] : g;
  if (!m?.base?.length || !now?.contours?.length || !hasKey(m.key, now.contours)) return null;
  const { x, y } = firstOf(now.contours); const dx = x - m.at[0]; const dy = y - m.at[1];
  return { contours: stillKnown(m.base, shift(m.base, dx, dy)), advance: m.adv + (now.advance - m.made) };
};
const noteOf = (base, out) => ({ base: base.contours, adv: base.advance, made: out.advance, key: keyOf(out.contours), at: [firstOf(out.contours).x, firstOf(out.contours).y] });
/**
 * A master `name` that came from another font (`source`, without headline styles) whose letters show designs, as the letters of `p` do: the drawings
 * under them there come along, so that a headline style is put on those and each design can be taken back in that master too.
 */
export const designsBrought = (p, name, source) => {
  if (!source.glyphs.some(g => g.meta?.designed?.base) || !p.glyphs.some(g => g.meta?.designed?.base)) return p; const by = new Map(source.glyphs.flatMap(g => (g.removed ? [] : [[g.name, g]]))); const k = p.upm / (source.upm || p.upm);
  return { ...p, glyphs: p.glyphs.map((g) => {
    const d = g.meta?.designed; const m = g.meta?.masters?.[name]; const own = by.get(g.name); const put = own?.meta?.designed;
    // (a letter built from others: how far its parts went there)
    if (d?.parts && put?.parts && m && !d.masters?.[name] && m.parts?.length === put.parts.length) return { ...g, meta: { ...g.meta, designed: { ...d, masters: { ...d.masters, [name]: { parts: put.parts.map(([x, y]) => [r(x * k), r(y * k)]), wide: r(put.wide * k) } } } } };
    const main = d?.base && designedBase(g); const there = main && m?.contours?.length && !d.masters?.[name] && own && designedBase(own); if (!there) return g;
    const sized = k === 1 ? there.contours : there.contours.map(c => c.map(q => ({ ...q, x: r(q.x * k), y: r(q.y * k) }))); let base = sized; if (!sameShape(main.contours, sized)) { try { base = matchContours(main.contours, sized)?.contours || sized; } catch { /* as it is */ } }
    return { ...g, meta: { ...g.meta, designed: { ...d, masters: { ...d.masters, [name]: noteOf({ contours: base, advance: k === 1 ? there.advance : r(there.advance * k) }, m) } } } };
  }) };
};
const spotsOf = (cs) => cs.map(c => c.map(q => `${q.x} ${q.y} ${q.on ? 1 : 0}`).sort().join()).sort().join('|');
/** Whether an outline is the one it was, drawn with other points: some came or went, two shapes were joined, or it runs the other way round. (The same points elsewhere are another drawing, however little they moved.) */
export const sameLook = (was, now, upm) => { if (!now.length) return false; if (was.flat().length === now.flat().length) return spotsOf(was) === spotsOf(now); try { return farthest(was, now) <= upm * 0.002; } catch { return false; } };
/** What a letter built from others shows, as one outline with the drawing under the designs of its parts, in every master: the note a letter of its own has. Null when its parts show none. `p`: a font without headline styles. */
const noteOfParts = (p, gid) => {
  const bare = drawnBefore(p); const at = (q) => ({ contours: resolveContours(q, gid), advance: q.glyphs[gid].advance }); const [base, out] = [at(bare), at(p)]; if (!base.contours.length || (same(base.contours, out.contours) && base.advance === out.advance)) return null;
  const masters = Object.fromEntries(mastersOf(p).masters.flatMap(({ name }) => { const [a, b] = [masterDrawnOut(bare, gid, name), masterDrawnOut(p, gid, name)]; return a?.contours.length && b?.contours.length && !same(a.contours, b.contours) ? [[name, noteOf(a, b)]] : []; }));
  return { ...noteOf(base, out), ...(Object.keys(masters).length && { masters }) };
};
/** After a change: a letter built from others that was made plain outlines (Decompose, or a letter it stood on was deleted) shows the designs of its parts, and goes on having the drawing under them. */
export const followParts = (prev, next) => {
  if (prev.glyphs === next.glyphs) return next; let glyphs = null; let any = null;
  next.glyphs.forEach((g, i) => {
    const was = prev.glyphs[i]; if (g === was || g.removed || !was?.components?.length || g.components?.length || !g.contours?.length || g.meta?.designed?.base) return; any ??= prev.glyphs.some(x => x.meta?.designed?.base); if (!any) return;
    // (a master that fits loses the same points as the main one, though it may look a little less like itself: as in followTidied)
    let tidied = false; const asMain = (a, b) => tidied && sameShape(resolveContours(prev, i), a) && sameShape(g.contours, b);
    /** The note for what stands there now: that outline, or the same with its points tidied. */
    const fitting = (m, cs, shown) => (!cs?.length ? null : hasKey(m.key, cs) ? m : asMain(shown(), cs) || sameLook(shown(), cs, next.upm) ? { ...m, key: keyOf(cs), at: [firstOf(cs).x, firstOf(cs).y] } : null);
    const all = noteOfParts(prev, i); const { masters, ...own } = all || {}; const note = all && fitting(own, g.contours, () => resolveContours(prev, i)); if (!note) return; tidied = note.key !== own.key;
    const there = Object.entries(masters || {}).flatMap(([n, o]) => { const m = fitting(o, g.meta?.masters?.[n]?.contours, () => masterDrawnOut(prev, i, n).contours); return m ? [[n, m]] : []; }); (glyphs ||= next.glyphs.slice())[i] = { ...g, meta: { ...g.meta, designed: { ...note, ...(there.length && { masters: Object.fromEntries(there) }) } } };
  });
  return glyphs ? { ...next, glyphs } : next;
};
/** After a change: a letter that shows designs and looks as it did, with its points tidied, goes on knowing the drawing under them. (Else the designs would be in the drawing for good, and the next one would be put on top of them.) */
export const followTidied = (prev, next) => {
  if (prev.glyphs === next.glyphs) return next; let glyphs = null;
  next.glyphs.forEach((g, i) => {
    const was = prev.glyphs[i]; const note = was?.meta?.designed; if (g === was || !note?.base || g.meta?.designed !== note || g.removed || !g.contours?.length) return;
    // (the same points gone in a master that fits: tidied as the main one was, though it may look a little less like itself)
    let tidied = false; const asMain = (a, b) => tidied && sameShape(was.contours, a) && sameShape(g.contours, b);
    /** The note of the drawing, or of that in another master, for the outline it shows now; null when there is nothing to say. */
    const again = (m, name) => {
      const [a, b] = [was, g].map(x => (name ? x.meta.masters?.[name]?.contours : x.contours)); if (!m || !b?.length || a === b || hasKey(m.key, b) || !designedBase(was, name) || !(asMain(a, b) || sameLook(a, b, next.upm))) return null;
      const [p, q] = [firstOf(a), firstOf(b)]; return { ...m, key: keyOf(b), at: [q.x - (p.x - m.at[0]), q.y - (p.y - m.at[1])] };
    };
    const main = again(note); tidied = !!main; const there = Object.entries(note.masters || {}).flatMap(([n, m]) => { const o = again(m, n); return o ? [[n, o]] : []; }); if (!main && !there.length) return;
    const pens = there.filter(([n]) => g.meta.penMade?.[n] !== undefined && g.meta.penMade[n] === shapeKey(g.meta.masters[n].contours)).map(([n]) => [n, shapeKey(designedBase(was, n).contours)]); // (what the pen wrote there is that drawing: penWeight.js)
    (glyphs ||= next.glyphs.slice())[i] = { ...g, meta: { ...g.meta, designed: { ...(main || note), ...(there.length && { masters: { ...note.masters, ...Object.fromEntries(there) } }) }, ...(pens.length && { penMade: { ...g.meta.penMade, ...Object.fromEntries(pens) } }) } };
  });
  return glyphs ? { ...next, glyphs } : next;
};
/** A letter built from others with its parts and its width moved by what a note says (`sign` −1: back again): { parts: [[dx, dy], …], wide, masters: { [name]: the same } }. */
const partsMoved = (g, note, sign = 1) => {
  if (!note?.parts || note.parts.length !== g.components.length) return g; const put = (l, by) => l.map((c, i) => ({ ...c, dx: c.dx + sign * by[i][0], dy: c.dy + sign * by[i][1] })); let { masters } = g.meta || {};
  Object.entries(note.masters || {}).forEach(([n, o]) => { const m = masters?.[n]; if (m) masters = { ...masters, [n]: { ...m, advance: Math.max(0, m.advance + sign * o.wide), ...(m.parts && o.parts?.length === m.parts.length && { parts: put(m.parts, o.parts) }) } }; });
  return { ...g, components: put(g.components, note.parts), advance: Math.max(0, g.advance + sign * note.wide), edited: true, instructions: null, vars: null, ...(masters !== g.meta?.masters && { meta: { ...g.meta, masters } }) };
};
/** The masters of a glyph as they were drawn: those that show a design get their drawing back, the others are the very ones they were. */
const bareMasters = (g) => {
  const all = g.meta?.masters; const notes = g.meta?.designed?.masters; if (!all || !notes) return all;
  let any = false; const out = Object.fromEntries(Object.entries(all).map(([n, m]) => { const b = notes[n] && designedBase(g, n); if (!b) return [n, m]; any = true; return [n, { ...m, contours: b.contours, advance: b.advance }]; }));
  return any ? out : all;
};
/** How far the drawings of a glyph moved since its designs were put on, in every master: { '': [dx, dy], [master]: … }. */
const movesOf = (g) => { const m = g.meta.designed; const by = (at, cs) => (at && cs ? [firstOf(cs).x - at[0], firstOf(cs).y - at[1]] : [0, 0]); return { '': by(m.at, g.contours), ...Object.fromEntries(Object.entries(m.masters || {}).map(([n, o]) => [n, by(o.at, g.meta.masters?.[n]?.contours)])) }; };
/** A glyph without its designs: the drawing where it shows one (in every master), itself where it was drawn on since; parts back where they stood. */
const undesigned = (g, { edited = false } = {}) => {
  const { designed: note, ...meta } = g.meta; if (g.components?.length) return { ...partsMoved({ ...g, meta }, note, -1), ...(!Object.keys(meta).length && { meta: undefined }) };
  const b = designedBase(g); const masters = bareMasters(g); if (masters) meta.masters = masters; if (b && note.layers) meta.layers = layersBack(meta.layers, note.layers, movesOf(g));
  return { ...g, ...(b && { contours: b.contours, advance: b.advance }), ...(edited && (b || masters !== g.meta.masters) && { edited: true, instructions: null, vars: null }), ...(b && knownOf(b.contours)), meta: Object.keys(meta).length ? meta : undefined };
};
/** The letters that vary between the masters in `was` and would no longer do so in `now`: numbers. `made`: only these are looked at (putBy). */
export const stopVarying = (was, now) => { const names = mastersOf(was).masters.map(m => m.name); const fits = (g) => names.every((n) => { const m = g.meta?.masters?.[n]; return !m?.contours?.length || variesTo(g.contours, m.contours); }); return names.length ? now.flatMap(([i, g]) => { const old = was.glyphs[i]; return g && old && !old.removed && g !== old && g.contours?.length && !fits(g) && fits(old) ? [i] : []; }) : []; };
/** A letter as it was drawn, without its designs. */
export const designless = (g) => (g.meta?.designed ? undesigned(g) : g);
/** The designs that are on in a font and redraw its letters: [{ design, s }], in the order they are put on. */
export const designsOn = (p) => { const on = sourceOf(p).settings?.designs || {}; const pen = profileOf(mainScriptOf(p), kindOf(p, mainScriptOf(p))).pen; return [...DESIGNS].sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id)).filter(d => on[d.id] && (d.how === 'outline' || d.how === 'pen')).map(d => ({ design: d, s: cleanSettings(d, on[d.id], pen) })); };
/** How many designs of every kind are on. */
export const designsCount = (p) => Object.keys(sourceOf(p).settings?.designs || {}).filter(id => DESIGN_BY_ID[id]).length;
/** Whether a design is on, and with which settings (null when it is off). */
export const designNow = (p, id) => sourceOf(p).settings?.designs?.[id] || null;
/** How many glyphs show a design now, and how many were drawn on since (they show their drawing and want the designs put on again). */
export const designedCount = (p) => { let shown = 0; let stale = 0; p.glyphs.forEach((g) => { if (g.removed || !g.meta?.designed || g.components?.length) return; if (designedBase(g)) shown++; else stale++; }); return { shown, stale }; };

const scriptOfGlyph = (p, g, main) => { for (const cp of g.unicodes) { const id = scriptOf(cp); if (SCRIPT_BY_ID[id] && id !== 'Zsym') return id; } if (!g.unicodes.length) { const t = g.meta?.conjunct?.text; if (t) { const id = scriptOf([...t][0].codePointAt(0)); if (SCRIPT_BY_ID[id]) return id; } return scriptOfName(g.name) || main; } return main; };
/** Glyphs a design can redraw: drawn as contours, and not built from other letters (those follow their letters). The dotted circle a font comes with is a sign to stand marks on, not a letter: it stays. */
const drawable = (g, i) => i > 0 && !g.removed && g.contours?.length > 0 && !g.unicodes.includes(0x25CC) && !g.components?.length && !(g.meta?.conjunct && g.meta.conjunct.live !== false) && !g.meta?.built;
const RAISED = /\.(sc|smcp|c2sc|sups?|subs?|sinf|ordn|numr|dnom|superior|inferior)\b/i; // (forms that do not stand as their letter does)
const namedIn = new WeakMap();
/** A glyph with the characters of the letters it is a form of (a.ss01 is an a, f_i an f and an i), for the designs that ask which letter it is. */
const asLetter = (p, g) => {
  if (g.unicodes?.length || !/[^.][._]/.test(g.name || '') || RAISED.test(g.name)) return g;
  if (!namedIn.has(p.glyphs)) namedIn.set(p.glyphs, new Map(p.glyphs.flatMap(x => (!x.removed && x.unicodes?.length ? [[x.name, x]] : [])))); const by = namedIn.get(p.glyphs);
  const of = g.name.split('.')[0].split('_').map(n => by.get(n)); return of.every(Boolean) && of.every(x => lower(x) === lower(of[0])) ? { ...g, unicodes: of.flatMap(x => x.unicodes) } : g;
};
const applies = (d, g, script) => fits(d, script) && !notFor(d, script) && (!d.only || d.only(g));

/** A font without the conjuncts that follow their letters: those show the designs that are on, and would be measured with them. */
const ownLetters = (p) => { const glyphs = p.glyphs.filter((g, i) => !i || !g.meta?.conjunct || g.meta.conjunct.live === false); return glyphs.length === p.glyphs.length || glyphs.length < 2 ? p : { ...p, glyphs }; };

/** What a design needs to know about a font. `band`: its headline, read from the drawings. */
const fontContext = (p, bare) => {
  const band = headlineBand(bare); const m = metricsIn(p, band ? band.hi : null); const main = mainScriptOf(p);
  let weight = null; const weigh = () => { weight = weight || { stems: fontStems(ownLetters(bare)), top: topOf(bare) }; return weight; }; // (asked by few designs: measured once, when it is)
  return { upm: p.upm, k: p.upm / 1000, m, band, main, weigh };
};
const glyphContext = (font, g, script, gid = 0) => ({ ...font, script, advance: g.advance, lower: lower(g), accent: accent(g), seed: 7 + gid, head: (cs) => (font.band ? headlineIn(cs, font.band) : null) });

/** Strokes drawn with the brush, written again with another pen: the glyph's contours, or null when it has no such strokes. */
const repen = (p, g, s) => {
  const long = (it) => { const l = it.line || []; let d = 0; for (let i = 1; i < l.length; i++) d += Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]); return d > (it.size || 0) * 0.6; }; // a dot stays a dot
  const ours = (it) => it.kind === 'stroke' && !it.brush?.motif && long(it); const pieces = livePieces(g).filter(x => ours(x.item) || (x.item.kind === 'join' && x.item.items.some(ours))); if (!pieces.length || !pathOpsReady()) return null;
  const again = (it) => ({ ...it, size: Math.max(2, r((it.size * s.size) / 100)), brush: { ...it.brush, ...(s.pen === 'round' ? PEN_KINDS.round : { ...PEN_KINDS.flat, thin: s.thin, angle: brushAngle(s.angle), edge: Math.min(it.brush?.edge ?? 10, 25) }) } });
  const put = new Map(); const gone = new Set();
  pieces.forEach((x) => {
    const it = pieceNow(x); // (strokes joined into one shape are each written again, and the shape made of them)
    try { const made = drawPiece(p, it.kind === 'join' ? { ...it, items: it.items.map(q => (ours(q) ? again(q) : q)) } : again(it)); if (!made.length) return; put.set(x.idx[0], made); x.idx.slice(1).forEach(i => gone.add(i)); } catch { /* this stroke stays as drawn */ }
  });
  return put.size ? g.contours.flatMap((c, i) => put.get(i) || (gone.has(i) ? [] : [c])) : null;
};

/** One drawing with designs on: { contours, advance }. `steps`: [{ design, s }] in order; `c`: glyphContext. */
export const designed = (contours, advance, steps, c, { p = null, g = null } = {}) => {
  let cur = { contours, advance };
  steps.forEach(({ design: d, s }) => {
    try {
      if (d.how === 'pen') { const out = p && g ? repen(p, { ...g, contours: cur.contours }, s) : null; if (out) cur = { ...cur, contours: out }; return; }
      if (d.how !== 'outline') return;
      const out = d.run(cur.contours, s, c); const cs = Array.isArray(out) ? out : out?.contours; if (!cs?.length) return;
      // (a mark takes no room before or after: it grows about its middle)
      const grew = Array.isArray(out) ? 0 : out.grew || 0; cur = cur.advance > 0 ? { contours: cs, advance: Math.max(0, cur.advance + grew) } : { contours: shift(cs, -r(grew / 2), 0), advance: cur.advance };
    } catch { /* a design that fails on a letter leaves it as it was */ }
  });
  return cur;
};
/** What `designed` needs, as plain data for the worker (shapeJobs.js, job `design`); not for a pen, which needs the strokes of the font. */
const WEIGHS = new Set(['weight', 'finish', 'crowns']); // (the designs that ask how heavy the font is)
const plainContext = (steps, c) => ({ upm: c.upm, k: c.k, m: c.m, band: c.band, main: c.main, script: c.script, advance: c.advance, lower: c.lower, accent: c.accent, seed: c.seed, weight: steps.some(x => WEIGHS.has(x.design.id)) ? c.weigh() : null });
const contextFrom = ({ weight, ...c }) => ({ ...c, weigh: () => weight, head: (cs) => (c.band ? headlineIn(cs, c.band) : null) });
/** `there`: the letter in the other masters, [{ name, contours, advance, c }]. */
export const designAsk = (contours, advance, steps, c, there = []) => ({ contours, advance, steps: steps.map(x => ({ id: x.design.id, s: x.s })), c: plainContext(steps, c), there: there.map(x => ({ ...x, c: plainContext(steps, x.c) })) });
export const designAnswer = ({ contours, advance, steps, c, there = [] }) => {
  const list = steps.map(x => ({ design: DESIGN_BY_ID[x.id], s: x.s })); const own = contextFrom(c); const out = designed(contours, advance, list, own);
  return { contours: out.contours === contours ? null : out.contours, advance: out.advance, there: Object.fromEntries(there.map(x => [x.name, designedThere(list, { from: { contours, advance }, out: out.contours, c: own }, { from: x, c: contextFrom(x.c) })])) };
};
/**
 * The designs on a letter in another master: as they make it there, with the points of the main one's where that looks the same (designThere.js).
 * `main`: { from: { contours, advance }, out: its outline with the designs, c, p?, g? }, `there`: { from, c, p?, write? }; `p` and `g` are what `designed` wants for a pen,
 * `write` writes an outline of the main one with the thicker pen of that master (penWeight.js `penWriter`): strokes written again with another pen are so there too.
 */
export const designedThere = (steps, main, there) => {
  if (there.write && steps[0]?.design.how === 'pen') { // (the pen comes first of all designs)
    const m = designed(main.from.contours, main.from.advance, steps.slice(0, 1), main.c, { p: main.p || null, g: main.g || null }); const rest = steps.slice(1);
    if (m.contours !== main.from.contours) { const from = there.write(m.contours, m.advance); return rest.length ? designedThere(rest, { ...main, from: m, g: main.g && { ...main.g, contours: m.contours } }, { ...there, from, write: null }) : from; }
  }
  const most = there.c.upm * 0.0025; const outline = steps.filter(x => x.design.how === 'outline'); // (the strokes a pen writes again are the main master's)
  const from = { contours: there.from.contours, advance: there.from.advance }; const seen = outline.length ? designed(from.contours, from.advance, outline, there.c, { p: there.p || null, g: null }) : from;
  if (!main.out?.length || !seen.contours.length || variesTo(main.out, seen.contours)) return seen;
  const plain = () => { try { const cs = matchContours(main.out, seen.contours)?.contours; return cs && sameShape(cs, main.out) ? { ...seen, contours: cs } : seen; } catch { return seen; } };
  if (!sameShape(main.from.contours, from.contours)) return plain();
  // one design after the other: each is taken over by itself, from what the last one left
  let M = main.from; let T = from;
  for (const x of steps) {
    const m = steps.length === 1 ? { ...M, contours: main.out } : designed(M.contours, M.advance, [x], main.c, { p: main.p || null, g: main.g ? { ...main.g, contours: M.contours } : null }); const own = x.design.how === 'pen' ? T : designed(T.contours, T.advance, [x], there.c, { p: there.p || null, g: null });
    const cs = madeThere({ from: M.contours, to: T.contours, made: m.contours, seen: own.contours }, most); if (!cs) return plain(); M = m; T = { contours: cs, advance: own.advance };
  }
  return variesTo(main.out, T.contours) ? { contours: T.contours, advance: seen.advance } : plain();
};
/** Whether the worker can make these designs: those that write strokes with a pen need the font. */
export const forWorker = (steps) => steps.every(x => x.design.how === 'outline');
/** The answer of the worker (`run`: shapes.run) as `designed` gives it. */
const designedBy = (run, contours, advance, steps, c, opts, there = []) => run('design', designAsk(contours, advance, steps, c, there), opts).then(q => ({ contours: q.contours || contours, advance: q.advance, ...(there.length && { there: q.there }) }));
const previewer = (p, id, settings) => {
  const d = DESIGN_BY_ID[id]; if (!d || (d.how !== 'outline' && d.how !== 'pen')) return null;
  const bare = drawnBefore(p); const font = fontContext(p, bare); const s = cleanSettings(d, settings, profileOf(font.main, kindOf(p, font.main)).pen); const steps = [{ design: d, s }];
  const about = (it) => glyphContext(font, it.g ? asLetter(bare, it.g) : { advance: it.advance, unicodes: [], contours: it.contours }, it.script || font.main, it.gid || 0);
  return {
    here: (it) => ({ ...it, ...designed(it.contours, it.advance, steps, about(it), { p: bare, g: it.g ? { ...it.g, contours: it.contours } : null }) }),
    by: d.how === 'pen' ? null : async (run, it, opts) => ({ ...it, ...await designedBy(run, it.contours, it.advance, steps, about(it), opts) }),
  };
};
/** The same drawings made by the worker, one after another; null once `signal` stops it. */
export const previewDesignBy = async (run, p, items, id, settings, { signal = null, ...opts } = {}) => {
  const by = previewer(p, id, settings); if (!by) return items; const out = [];
  for (const it of items) { if (signal?.aborted) return null; if (by.by) out.push(await by.by(run, it, { ...opts, signal })); else { out.push(by.here(it)); await breath(); } }
  return out;
};
/** A design on a few sample drawings, for a picture of what it does: items of { contours, advance }. */
export const previewDesign = (p, items, id, settings) => inOneGo(previewingDesign(p, items, id, settings));
/** The same drawing by drawing (pieces.js). */
export const previewingDesign = function* (p, items, id, settings) {
  const by = previewer(p, id, settings); if (!by) return items;
  const out = []; for (const it of items) { out.push(by.here(it)); yield out.length; } return out;
};

const known = new WeakMap();
/**
 * A copy of a letter that shows designs (another form of it begins as one) shows them too, and was made from the drawing of
 * the letter: it gets the letter's note, so that no design is put on it a second time and each can be taken back.
 */
export const withCopies = (p) => {
  if (!p.glyphs.some(g => g.meta?.designed?.base)) return p; const had = known.get(p.glyphs); if (had) return had === p.glyphs ? p : { ...p, glyphs: had };
  const by = new Map(); p.glyphs.forEach((g) => { if (!g.removed && designedBase(g)) by.set(keyOf(g.contours), g); }); let any = false;
  const glyphs = p.glyphs.map((g, i) => {
    if (!drawable(g, i) || !g.contours[0]?.length || (g.meta?.designed && designedBase(g))) return g; const from = by.get(keyOf(g.contours)); /* (also one that was put over a letter that had designs) */ if (!from || !sameShape(from.contours, g.contours)) return g;
    const { masters, layers: _, ...note } = from.meta.designed; const there = Object.fromEntries(Object.entries(masters || {}).filter(([n]) => { const a = from.meta.masters?.[n]; const b = g.meta?.masters?.[n]; return !!a?.contours.length && !!b?.contours.length && designedBase(from, n) && hasKey(masters[n].key, b.contours) && sameShape(a.contours, b.contours); }));
    any = true; return { ...g, meta: { ...g.meta, designed: { ...note, ...(Object.keys(there).length && { masters: there }) } } };
  });
  known.set(p.glyphs, any ? glyphs : p.glyphs); if (any) known.set(glyphs, glyphs); return any ? { ...p, glyphs } : p;
};
/** For lateDesigns.js: what the designs of a font are told of it and of a letter, in the main master and in another. */
export const designContext = (p) => {
  const bare = drawnBefore(p); const font = fontContext(p, bare); const there = new Map(); const fontIn = (name) => { if (!there.has(name)) { const q = masterAsProject(bare, name); there.set(name, { q, font: fontContext(q, q) }); } return there.get(name); };
  const of = (f, g, base, gid) => glyphContext(f, { ...asLetter(p, g), advance: base.advance }, scriptOfGlyph(p, g, font.main), gid); return { bare, fontIn, contextOf: (g, base, gid) => of(font, g, base, gid), contextIn: (name, g, base, gid) => of(fontIn(name).font, g, base, gid), writer: penWriter(bare) };
};
/** The designs of `steps` that are for this glyph. */
designContext.stepsFor = (p, g, steps) => { const script = scriptOfGlyph(p, g, mainScriptOf(p)); const l = asLetter(p, g); return steps.filter(x => applies(x.design, l, script)); };
const bareOf = new WeakMap();
/** The font as it was drawn, before any design (headline styles are another matter: see headStyle.js). */
export const drawnBefore = (p) => {
  if (!p.glyphs.some(g => g.meta?.designed)) return p;
  if (!bareOf.has(p.glyphs)) bareOf.set(p.glyphs, withCopies(p).glyphs.map(g => (g.meta?.designed ? undesigned(g) : g)));
  return { ...p, glyphs: bareOf.get(p.glyphs) };
};

/**
 * For putting the designs that are on (`steps`) on glyphs a few at a time: `put(gids)` gives [number, glyph] of those
 * that change. All are worked out from the drawings of the font as it is at the start. `p` must be a font as drawn
 * (no headline styles): see `withDesigns`. `given`: what the worker made of some of them already (number → { contours,
 * advance }); `put.by(run, gid)` asks it, see `putBy`.
 */
export const designMaker = (p0, steps) => {
  const p = withCopies(p0); const bare = drawnBefore(p); const font = fontContext(p, bare);
  // another master has its own lines and its own headline: read from its drawings, once
  const there = new Map(); const fontIn = (name) => { if (!there.has(name)) { const q = masterAsProject(bare, name); there.set(name, { q, font: fontContext(q, q) }); } return there.get(name); };
  const writer = penWriter(bare);
  /** What a glyph's designs are made from in another master: its drawing there, and that drawing as the font has it; `write`: see designedThere. */
  const startThere = (g, gid, n, script, inFont) => { const m = g.meta.masters[n]; const base = designedBase(g, n) || { contours: m.contours, advance: m.advance }; return { base, contours: (inFont && inFont.meta?.masters?.[n]?.contours) || base.contours, write: writer(g, n, base.contours), c: () => glyphContext(fontIn(n).font, { ...asLetter(p, g), advance: base.advance }, script, gid) }; };
  /** The other masters of a glyph with the same designs on: { masters, notes } (both null when the glyph has no drawing there). */
  const inMasters = (g, gid, mine, script, made, base0, inFont) => {
    const main = { from: { contours: (inFont || base0).contours, advance: base0.advance }, out: made.contours, c: contextOf(g, base0, script, gid), p: bare, g: { ...bare.glyphs[gid], contours: (inFont || base0).contours } };
    const all = g.meta?.masters; const names = Object.keys(all || {}).filter(n => all[n]?.contours?.length); if (!names.length) return { masters: all, notes: null };
    const masters = { ...all }; const notes = {};
    names.forEach((n) => {
      const m = all[n]; const { base, contours: from, c, write } = startThere(g, gid, n, script, inFont);
      let out = made.there?.[n] || designedThere(mine, main, { from: { contours: from, advance: base.advance }, c: c(), p: fontIn(n).q, write });
      if (write && same(out.contours, base.contours) && !same(made.contours, main.from.contours)) out = write(made.contours, made.advance); // (a letter there that the designs find nothing to change in goes with the main one)
      if (same(out.contours, base.contours) && out.advance === base.advance) { if (base.contours !== m.contours) masters[n] = { ...m, contours: base.contours, advance: base.advance }; return; }
      const note = noteOf(base, out); const had = g.meta?.designed?.masters?.[n];
      if (had && had.key === note.key && same(out.contours, m.contours) && out.advance === m.advance) { masters[n] = m; notes[n] = had; return; }
      masters[n] = { ...m, contours: out.contours, advance: out.advance }; notes[n] = note;
    });
    return { masters, notes: Object.keys(notes).length ? notes : null };
  };
  const mineOf = (g, script) => { const l = asLetter(p, g); return steps.filter(x => applies(x.design, l, script)); };
  /** What a glyph's designs are made from: { base: its drawing, and `inFont`: that drawing as the font has it (its layers together) }. */
  const baseOf = (g) => { const base = g.meta?.designed ? undesigned(g) : g; return { base, inFont: asInFont(base) }; }; const contextOf = (g, base, script, gid) => glyphContext(font, { ...asLetter(p, g), advance: base.advance }, script, gid);
  const put = (gids, given = null) => gids.flatMap((gid) => {
    const g = p.glyphs[gid]; if (!g || g.removed || g.components?.length) return []; // (letters built from others follow: partsPlaced)
    const stale = !!g.meta?.designed && !designedBase(g); const { base, inFont } = baseOf(g);
    const back = () => (g.meta?.designed ? [[gid, undesigned(g, { edited: true })]] : []);
    if (!drawable(g, gid)) return back();
    const script = scriptOfGlyph(p, g, font.main); const mine = mineOf(g, script); if (!mine.length) return back();
    const out = given?.get(gid) || designed(inFont.contours, base.advance, mine, contextOf(g, base, script, gid), { p: bare, g: { ...bare.glyphs[gid], contours: inFont.contours } });
    if (same(out.contours, inFont.contours) && out.advance === base.advance) return back();
    const { masters, notes } = inMasters(g, gid, mine, script, out, base, inFont === base ? null : inFont); const layers = layersToKeep(base, out.contours);
    const { masters: _had, ...ownNote } = g.meta?.designed || {}; const kept = g.meta?.designed && !stale && same(out.contours, g.contours) && out.advance === g.advance; const was = g.meta?.designed?.masters || null;
    if (kept && g === p0.glyphs[gid] && (!g.meta.masters || Object.keys(g.meta.masters).every(n => masters[n] === g.meta.masters[n])) && Object.keys({ ...was, ...notes }).every(n => was?.[n] === notes?.[n])) return [];
    if (!g.meta?.designed) keepKnown(g); const { designed: _note, ...meta } = g.meta || {}; if (!kept && base.meta?.layers) meta.layers = base.meta.layers;
    const next = { ...g, contours: kept ? g.contours : out.contours, advance: out.advance, edited: true, instructions: null, vars: null, meta: { ...meta, ...(masters && { masters }), designed: { ...(kept ? ownNote : { ...noteOf(base, out), ...(layers && { layers }) }), ...(notes && { masters: notes }) } } };
    return [[gid, kept ? next : shownInOne(next, layers)]];
  });
  /** A promise of the drawing with the designs on, made by the worker; null where there is nothing for it to do. */
  put.by = (run, gid, opts) => {
    const g = p.glyphs[gid]; if (!g || g.removed || !drawable(g, gid)) return null; const script = scriptOfGlyph(p, g, font.main); const mine = mineOf(g, script);
    if (!mine.length || mine.some(x => x.design.how === 'pen')) return null; const { base, inFont } = baseOf(g);
    const there = Object.keys(g.meta?.masters || {}).filter(n => g.meta.masters[n]?.contours?.length).map((n) => { const x = startThere(g, gid, n, script, inFont === base ? null : inFont); return { name: n, contours: x.contours, advance: x.base.advance, c: x.c() }; });
    return designedBy(run, inFont.contours, base.advance, mine, contextOf(g, base, script, gid), opts, there);
  };
  return put;
};
// the designs that move heights: what stands above or below a letter goes with its top or its foot
const LIFTS = new Set(['x-height', 'extenders', 'top-height', 'bowl-depth']);
/**
 * Letters built from others (Á of A and an accent), after the designs `steps` were put on the letters: an accent goes with
 * the middle and the top of the letter it stands on, a part beside another with its width, and the whole is as wide as its
 * parts are now. What was moved is noted, so that it goes back with the designs. `gids`: only these.
 */
export const partsPlaced = (p, steps, gids = null) => {
  if (!p.glyphs.some(g => g.meta?.designed) && !steps.length) return p;
  const own = (g) => !g.removed && g.components?.length && !g.meta?.built && !(g.meta?.conjunct && g.meta.conjunct.live !== false); const angle = steps.find(x => x.design.id === 'slant')?.s.angle || 0; const tan = Math.tan((angle * Math.PI) / 180); const lifts = steps.some(x => LIFTS.has(x.design.id));
  const bare = drawnBefore(p); const cache = new Map(); const boxes = new Map(); const boxOf = (i) => { if (!boxes.has(i)) boxes.set(i, exactBounds(resolveContours(bare, i, 0, cache))); return boxes.get(i); };
  const seen = new Map(); const none = { wide: 0, top: 0, foot: 0 };
  /** How much wider a glyph is than it was drawn, and how far its top and its foot went. */
  const grew = (i, n, deep) => {
    const key = `${n || ''} ${i}`; if (seen.has(key)) return seen.get(key); seen.set(key, none); const g = p.glyphs[i]; let got = none; // (a glyph that has nothing of its own in a master is there as it is in the main one)
    if (n && g && !g.meta?.masters?.[n]) got = grew(i, null, deep);
    else if (g && own(g)) { const by = deep < 8 && byOf(i, n, deep + 1); if (by) { const on = grew(g.components[by.on].glyph, n, deep + 1); got = { wide: by.wide, top: on.top, foot: on.foot }; } } else if (g?.meta?.designed) {
      const was = designedBase(g, n); const now = n ? g.meta.masters[n] : g; if (was) { const a = lifts && exactBounds(was.contours); const b = lifts && exactBounds(now.contours); got = { wide: now.advance - was.advance, top: a && b ? r(b.yMax - a.yMax) : 0, foot: a && b ? r(b.yMin - a.yMin) : 0 }; }
    }
    seen.set(key, got); return got;
  };
  /** Where the parts of a glyph go: { parts, wide, on: the part the others stand on }. */
  const byOf = (gid, n, deep = 0) => {
    const g = bare.glyphs[gid]; const there = n ? g.meta.masters[n] : null; if (there?.contours?.length) return null; const cs = there?.parts?.length === g.components.length ? g.components.map((c, i) => ({ ...c, ...there.parts[i] })) : g.components;
    const list = cs.map((c) => { const q = bare.glyphs[c.glyph]; const b = q && boxOf(c.glyph); if (!b) return null; const xs = [b.xMin, b.xMax].flatMap(x => [b.yMin, b.yMax].map(y => c.a * x + c.c * y)); const ys = [b.xMin, b.xMax].flatMap(x => [b.yMin, b.yMax].map(y => c.b * x + c.d * y)); return { x: (Math.min(...xs) + Math.max(...xs)) / 2 + c.dx, y: (Math.min(...ys) + Math.max(...ys)) / 2 + c.dy, low: Math.min(...ys) + c.dy, high: Math.max(...ys) + c.dy, adv: q.advance, mark: !(q.advance > 0) || accent(q), k: Math.abs(c.a) }; });
    const on = Math.max(0, list.findIndex(o => o && !o.mark)); const base = list[on]; const by = cs.map((c, i) => (list[i] ? grew(c.glyph, n, deep) : none)); if (!base) return { parts: cs.map(() => [0, 0]), wide: 0, on };
    const left = cs[on].a < 0 ? cs[on].dx - base.adv * base.k : cs[on].dx; const over = list.map((o, i) => i !== on && !!o && (!(o.adv > 0) || (o.x >= left && o.x <= left + base.adv * base.k)));
    const beside = (x) => list.reduce((s, o, i) => (o && !over[i] && o.x < x ? s + by[i].wide * o.k : s), 0);
    const parts = cs.map((c, i) => {
      const o = list[i]; if (!o) return [0, 0]; const w = o.adv > 0 ? by[i].wide * o.k : 0; const turned = c.a < 0 ? w : 0; const lean = c.dy * tan; if (!over[i]) return [r(beside(o.x) + turned + lean), 0];
      return [r(beside(base.x) + (by[on].wide * base.k - w) / 2 + turned + lean), !lifts ? 0 : o.y > base.high ? r(by[on].top * Math.abs(cs[on].d) - by[i].foot * Math.abs(c.d)) : o.y < base.low ? r(by[on].foot * Math.abs(cs[on].d) - by[i].top * Math.abs(c.d)) : 0];
    });
    return { parts, wide: (there || g).advance > 0 ? r(list.reduce((s, o, i) => (o && !over[i] ? s + by[i].wide * o.k : s), 0)) : 0, on };
  };
  const still = (o) => !o.wide && o.parts.every(([x, y]) => !x && !y); let glyphs = null;
  (gids || p.glyphs.map((_, i) => i)).forEach((gid) => {
    const g = p.glyphs[gid]; if (!own(g)) return; const { on: _, ...main } = byOf(gid, null); const masters = {};
    Object.keys(g.meta?.masters || {}).forEach((n) => { const o = byOf(gid, n); if (o && !(still(o) && still(main))) masters[n] = { parts: o.parts, wide: o.wide }; });
    const note = still(main) && !Object.keys(masters).length ? null : { ...main, ...(Object.keys(masters).length && { masters }) }; const was = g.meta?.designed; if (!note && !was) return; if (note && JSON.stringify(was) === JSON.stringify(note)) return;
    const drawn = was ? undesigned(g, { edited: true }) : g; const next = note ? partsMoved(drawn, note) : drawn; (glyphs ||= p.glyphs.slice())[gid] = note ? { ...next, meta: { ...next.meta, designed: note } } : next;
  });
  return glyphs ? { ...p, glyphs } : p;
};
/** `put` (designMaker) for many glyphs with the worker drawing: a Map of number → glyph, or null for one that stays; null once `signal` stops it. */
export const putBy = async (run, put, gids, { signal = null, onStep = null, ...opts } = {}) => {
  const made = new Map(); const ahead = []; let next = 0; await breath(); let since = Date.now();
  const more = async () => { while (ahead.length < 4 && next < gids.length) { const gid = gids[next++]; ahead.push([gid, put.by(run, gid, { ...opts, signal })?.catch(() => null)]); if (Date.now() - since > 8) { await breath(); since = Date.now(); if (signal?.aborted) return; } } }; // (the first letter reads the whole font, in every master)
  // (what the worker could not do is done here)
  for (await more(); ahead.length; await more()) {
    const [gid, asked] = ahead.shift(); const got = asked && await asked; if (signal?.aborted) return null;
    const [mine] = put([gid], got ? new Map([[gid, got]]) : null); made.set(gid, mine ? mine[1] : null);
    if (Date.now() - since > 12) { onStep?.(made.size / gids.length); await breath(); since = Date.now(); if (signal?.aborted) return null; }
  }
  return made;
};

/**
 * Another style of the font (a Bold, an Italic) that `make` draws, for a font with designs on: the style is made from the
 * drawings, and the designs are put on what it gives, as they are on the font it came from. So serifs keep their size in a
 * Bold, a hollow letter stays hollow, and each design can still be changed or taken back there.
 * `make` gets the font as drawn and gives { project, … } or null; glyphs it leaves alone stay as they are shown.
 */
export const styleWithDesigns = async (p, make) => {
  const bare = drawnBefore(p); const res = await make(bare); if (!res || bare === p) return res;
  const made = res.project; const steps = designsOn(made); const ids = made.glyphs.flatMap((g, i) => (g !== bare.glyphs[i] ? [i] : []));
  const glyphs = made.glyphs.map((g, i) => (g === bare.glyphs[i] ? p.glyphs[i] : g));
  if (steps.length && ids.length) {
    const put = designMaker(made, steps); let since = Date.now();
    for (let i = 0; i < ids.length; i += 2) {
      put(ids.slice(i, i + 2)).forEach(([k, g]) => { glyphs[k] = g; });
      if (Date.now() - since > 12) { await breath(); since = Date.now(); } // the page goes on meanwhile
    }
  }
  return { ...res, project: partsPlaced({ ...made, glyphs }, steps) };
};

/** Another master that `add` gives a font (addMaster): made beside the drawings, and with the designs that are on put on it as on the main one. */
export const masterWithDesigns = (p, add) => toolOnDrawings(p, (d) => { if (!designsOn(d).length) return add(d); const res = add(drawnBefore(d)); return { ...res, project: withDesigns(res.project).project }; });

/** Something done to letters as they were drawn, under their designs and headline styles: `fn` gets the drawings and gives a project; the letters it changed get their designs again. */
export const underDesigns = (p, fn) => toolUnderDesigns(p, d => ({ project: fn(d) }));
/** The same for tools that give { project, … }: what they make of the letters is made of the drawings, so no design gets into it for good. */
export const toolUnderDesigns = (p, fn) => toolOnDrawings(p, (d) => { const bare = forTools(d); return designedAgain(d, bare, fn(bare)); });
/** What a tool made (`res`) of the letters without designs (`bare`), among the letters as they are shown (`d`). `ready`: see withDesigns. */
const designedAgain = (d, bare, res, ready = null) => {
  if (bare === d) return res; if (res.project === bare) return { ...res, project: d }; const { project, ids } = amongDesigned(d, bare, res.project); return { ...res, project: withDesigns(project, ids, ready).project };
};
const amongDesigned = (d, bare, q) => {
  const ids = []; const glyphs = q.glyphs.map((g, i) => {
    if (g === bare.glyphs[i]) return d.glyphs[i]; const was = d.glyphs[i]; if (!drawnSince(was)) { ids.push(i); return g; }
    return g.removed || g.components?.length ? g : { ...g, meta: { ...g.meta, designed: was.meta.designed } }; // (and it is still known to have been drawn on)
  });
  return { project: { ...q, glyphs }, ids };
};
/** A letter drawn on since its designs were put on: it shows what was drawn, until somebody puts them on it again. */
const drawnSince = (g) => !!g?.meta?.designed?.base && !g.removed && !g.components?.length && !designedBase(g);
/** The letters as a tool is to change them: as they were drawn, and those drawn on since as they are shown, in every master. */
const forTools = (d) => {
  const bare = drawnBefore(d); if (bare === d || !d.glyphs.some(drawnSince)) return bare;
  return { ...bare, glyphs: bare.glyphs.map((g, i) => { const was = d.glyphs[i]; if (!drawnSince(was)) return g; const { designed: _, ...meta } = was.meta; return { ...was, meta: Object.keys(meta).length ? meta : undefined }; }) };
};
/** toolUnderDesigns for a tool that is a generator: it gives way between its steps, and between the letters that get their designs. */
export const toolStepsUnderDesigns = (p, fn) => toolStepsOnDrawings(p, function* (d) {
  const bare = forTools(d); const res = yield* fn(bare); if (bare === d || res.project === bare) return designedAgain(d, bare, res);
  const { project, ids } = amongDesigned(d, bare, res.project); yield; const put = designMaker(project, designsOn(project)); const ready = new Map();
  for (const gid of ids) { yield; const [mine] = put([gid]); ready.set(gid, mine ? mine[1] : null); }
  yield; return designedAgain(d, bare, res, ready);
});

// --- guides and notes of guided settings ------------------------------------------------------------

const guideId = (id, key) => `design-${id}-${key}`;
const withGuided = (p, on) => {
  const d0 = sourceOf(p); const kept = (d0.guides || []).filter(g => !String(g.id).startsWith('design-')); const font = fontContext(p, drawnBefore(p)); const made = []; let hands = {};
  DESIGNS.forEach((d) => {
    if (d.how !== 'guided' || !on[d.id]) return; const script = scriptsOf(p).find(id => fits(d, id)) || font.main; const s = cleanSettings(d, on[d.id]); const c = { ...font, script };
    (d.guide?.(s, c) || []).forEach(g => made.push({ id: guideId(d.id, g.key), y: r(g.y), name: g.name, locked: true }));
    if (d.note) hands = { ...hands, ...(d.note(s, c).hands || {}) };
  });
  const before = d0.settings || {}; const { hands: _, ...rest } = before; const settings = { ...rest, ...(Object.keys(hands).length ? { hands } : {}) };
  return { ...p, design: { ...d0, guides: [...kept, ...made], settings } };
};

/** After another type of design was chosen (setType): the guides of the guided settings that are on, laid for it; those of a setting that went with the old type go. */
export const guidesFollow = (p) => { const on = sourceOf(p).settings?.designs || {}; return (sourceOf(p).guides || []).some(g => String(g.id).startsWith('design-')) || Object.keys(on).some(id => DESIGN_BY_ID[id]?.how === 'guided') ? withGuided(p, on) : p; };

// --- glyphs that a design makes -----------------------------------------------------------------------

const formSets = (script = null) => Object.values(LOCAL_FORMS).filter(x => !script || x.script === script);
/** The set whose suffix a glyph's name has after its letter's: uni0645.snd, uni0645.snd.fina, i.trk.sc. */
const setOfName = (name, script) => { const parts = name.split('.').slice(1); return formSets(script).find(x => parts.includes(x.suffix)) || null; };
const FORM_FEATURES = ['locl', 'init', 'medi', 'fina', 'smcp', 'c2sc'];
const isForm = (x, script = null) => {
  if (x.local) return formSets(script).some(set => set.suffix === x.local); if (!['sub', 'ctx'].includes(x.kind) || typeof x.output !== 'string') return false;
  const set = setOfName(x.output, script); if (!set || x.input.length !== 1 || ![set.feature, ...FORM_FEATURES].includes(x.feature)) return false; const root = (n) => n.split(`.${set.suffix}`)[0]; const [from] = [].concat(x.input[0]);
  return root(from).split('.')[0] === root(x.output).split('.')[0] || x.feature === 'c2sc';
};
const partsKey = (cs) => `parts ${cs.map(c => `${c.glyph},${c.dx},${c.dy}`).join(' ')}`;
const makeForms = (p, s, script) => {
  let q = p; let made = 0; const rules = []; const inMasters = drawnInMasters(p); const gidOf = (name) => q.glyphs.findIndex(g => !g.removed && g.name === name); const withCode = (ch) => q.glyphs.findIndex(g => !g.removed && g.unicodes.includes(ch.codePointAt(0)));
  const put = (name, { from, contours = null, advance = null, components = [], draw = null, masters = null, designed = null }) => { // (a form that is there stays as it is)
    const there = gidOf(name); if (there >= 0) return there; const g = q.glyphs[from]; const own = contours || [];
    q = addGlyph(q, { name, advance: advance ?? g.advance, contours: own.map(c => c.map(pt => ({ ...pt }))), components }); const id = q.glyphs.length - 1; if (draw) q = inMasters(q, id, from, draw); made++;
    q = setMeta(q, [id], { madeAs: components.length ? partsKey(components) : shapeKey(own), ...(!components.length && { madeWide: q.glyphs[id].advance }), ...(masters && { masters }), ...(designed && { designed }) }); return id;
  };
  /** A copy of a glyph as an outline, to be redrawn. One that is not drawn yet is the glyph itself until then: text in the language shows that, and no gap. */
  const copy = (name, gid) => { const g = p.glyphs[gid]; if (!resolveContours(p, gid).length) return put(name, { from: gid, components: [{ glyph: gid, a: 1, b: 0, c: 0, d: 1, dx: 0, dy: 0 }] }); return put(name, { from: gid, contours: resolveContours(p, gid), draw: m => ({ contours: resolveContours(m, gid), advance: m.glyphs[gid].advance }), designed: g?.components?.length ? noteOfParts(p, gid) : null }); };
  const upright = Math.abs(p.post?.italicAngle || 0) < 1;
  setsOf(s.which, script).forEach((set) => {
    const style = (from, to) => { if (set.feature) rules.push({ kind: 'sub', feature: set.feature, input: [from], output: to }); }; const bySet = (from, to, more = {}) => set.langs.forEach(lang => rules.push({ kind: 'sub', feature: 'locl', lang, input: [from], output: to, ...more }));
    // an accent of its own, drawn once: the letters made of a letter and the accent are made of the new one
    const accent = (set.mark || []).map(cp => withCode(String.fromCodePoint(cp))).find(i => i >= 0 && p.glyphs.some(g => !g.removed && [...set.letters].some(ch => g.unicodes.includes(ch.codePointAt(0))) && g.components?.some(c => c.glyph === i)));
    const mark = accent === undefined ? null : copy(`${p.glyphs[accent].name}.${set.suffix}`, accent);
    [...new Set(set.letters)].forEach((ch) => {
      const gid = withCode(ch); if (gid < 0 || ownLocal(p, gid, script, set.langs)) return; const g = p.glyphs[gid]; const name = `${g.name}.${set.suffix}`;
      if (mark !== null && g.components?.some(c => c.glyph === accent)) { const there = Object.entries(g.meta?.masters || {}).filter(([, m]) => m.parts && !m.contours?.length); put(name, { from: gid, components: g.components.map(c => ({ ...c, ...(c.glyph === accent && { glyph: mark }) })), masters: there.length ? Object.fromEntries(there) : null }); } else copy(name, gid);
      style(g.name, name); if (!set.only || set.only.includes(ch) || !upright) bySet(g.name, name); // (Serbian г д п т differ in italics only: an upright font leaves them to the set)
      (set.joined?.[ch] || []).forEach((form) => { const from = formOf(p, gid, form); if (from === undefined) return; copy(`${name}.${form}`, from); rules.push({ kind: 'sub', feature: form, input: [name], output: `${name}.${form}` }); style(p.glyphs[from].name, `${name}.${form}`); });
    });
    // letters that have a code of their own for the right shape (ș beside ş)
    Object.entries(set.instead || {}).forEach(([from, to]) => { const a = withCode(from); if (a < 0 || ownLocal(p, a, script, set.langs)) return; const b = withCode(to); if (b >= 0) bySet(p.glyphs[a].name, p.glyphs[b].name, { local: set.suffix }); else { const name = `${p.glyphs[a].name}.${set.suffix}`; copy(name, a); bySet(p.glyphs[a].name, name); } });
    localParts(p, set).forEach((x) => {
      if (x.link === x.from && ownLocal(p, x.from, script, set.langs)) return;
      if (x.draw && !x.draw(p).contours.length) return; // (its letters are not drawn yet: no form, and no rule to an empty one)
      if (x.link !== undefined) put(x.name, { from: x.from, components: [{ glyph: x.link, a: 1, b: 0, c: 0, d: 1, dx: 0, dy: 0 }] }); else put(x.name, { from: x.from, ...x.draw(p), draw: x.draw }); rules.push(...x.rules);
    });
  });
  if (!rules.length) return { project: p, made: 0 }; q = withCopies(q); // (a form of a letter that shows designs was made from the letter's drawing)
  const key = (x) => JSON.stringify([x.kind, x.feature, x.lang || '', x.backtrack || [], x.input, x.lookahead || []]); const kept = (q.rules || []).filter(x => !isForm(x, script)); const had = new Set(kept.map(key)); // a rule of the person's own stays and decides
  return { project: { ...q, rules: [...kept, ...rules.filter(x => !had.has(key(x)))] }, made };
};
/** Take away what the making design made: its rules, and the copies nobody redrew (a form somebody redrew stays, as a glyph the font no longer switches to). */
const unmake = (p, script = null) => {
  const at = new Map(p.glyphs.flatMap((g, i) => (g.removed ? [] : [[g, i]]))); const drawing = (g) => designedBase(g)?.contours || (g.components?.length ? resolveContours(drawnBefore(p), at.get(g)) : g.contours);
  const rules = (p.rules || []).filter(x => !isForm(x, script)); const byName = new Map(p.glyphs.filter(g => !g.removed).map(g => [g.name, g])); let gone = 0;
  // (a width given to the form is work too; one that goes with its letter is not)
  const wide = (g) => designedBase(g)?.advance ?? g.advance; const asMade = (g, set) => { const from = g.name.endsWith(`.${set.suffix}`) && byName.get(g.name.slice(0, -set.suffix.length - 1)); const made = g.meta?.madeWide; if (made !== undefined && !g.components?.length && wide(g) !== made && !(from && wide(from) === wide(g))) return false; const was = g.meta?.madeAs; if (was !== undefined && was === (g.components?.length ? partsKey(g.components) : shapeKey(drawing(g)))) return true; return !!from && same(drawing(from), drawing(g)); };
  const glyphs = p.glyphs.map((g) => { if (g.removed) return g; const set = setOfName(g.name, script); if (!set || !asMade(g, set)) return g; gone++; return { ...g, removed: true }; });
  return { ...p, glyphs: gone ? glyphs : p.glyphs, rules: rules.length === (p.rules || []).length ? p.rules : rules };
};

// --- putting designs on and taking them back --------------------------------------------------------

const noted = (p, on) => { const d = sourceOf(p); const { designs: _, ...rest } = d.settings || {}; return { ...p, design: { ...d, settings: { ...rest, ...(Object.keys(on).length ? { designs: on } : {}) } } }; };
/** A font with a design noted as on (with these settings) or off (`settings` null); no glyph is touched. */
export const noteDesign = (p, id, settings) => { const d = DESIGN_BY_ID[id]; const now = sourceOf(p).settings?.designs || {}; const { [id]: _, ...rest } = now; return noted(p, settings && d ? { ...rest, [id]: cleanSettings(d, settings, profileOf(mainScriptOf(p), kindOf(p, mainScriptOf(p))).pen) } : rest); };
/**
 * `p` with the outline designs that are on put on every glyph they are for (again from the drawings).
 * `ready`: glyphs worked out beforehand (a Map of number → glyph, or null for one that stays), see `designMaker`.
 * @returns {{ project, changed }}
 */
export const withDesigns = (p, gids = null, ready = null) => toolOnDrawings(p, d => putOn(d, gids, ready));
/** The same for the whole font, giving way before each letter that gets its headline style again (pieces.js). */
export const puttingDesigns = function* (p, ready) { const d = drawnOf(p); const res = putOn(d, null, ready); return res.project === d ? { ...res, project: p } : { ...res, project: d === p ? res.project : yield* dressing(res.project, p, d) }; };
const putOn = (d, gids, ready) => {
  const steps = designsOn(d); const all = gids || d.glyphs.map((_, i) => i); const done = [...(ready ? [...ready].filter(([i, g]) => g && d.glyphs[i] && !d.glyphs[i].components?.length) : []), ...designMaker(d, steps)(ready ? all.filter(i => !ready.has(i)) : all)];
  const glyphs = d.glyphs.slice(); done.forEach(([i, g]) => { glyphs[i] = g; }); const project = partsPlaced(done.length ? { ...d, glyphs } : d, steps); if (project === d) return { project: d, changed: 0 };
  return { project, changed: project.glyphs.reduce((n, g, i) => (g !== d.glyphs[i] ? n + 1 : n), 0) };
};
/**
 * Switch a design on with these settings (or change its settings), across the font.
 * @returns {{ project, changed: number, made?: number }} changed: glyphs redrawn
 */
export const useDesign = (p, id, settings = {}, ready = null) => {
  const d = DESIGN_BY_ID[id]; if (!d || d.how === 'link') return { project: p, changed: 0 };
  const on = { ...(sourceOf(p).settings?.designs || {}), [id]: cleanSettings(d, settings, profileOf(mainScriptOf(p), kindOf(p, mainScriptOf(p))).pen) }; const q = noted(p, on);
  if (d.how === 'guided') return { project: withGuided(q, on), changed: 0, guided: true };
  if (d.how === 'make') { const res = toolOnDrawings(q, x => makeForms(unmake(x, d.for.scripts[0]), on[id], d.for.scripts[0])); return { project: res.project, changed: 0, made: res.made }; }
  const res = withDesigns(q, null, ready); return { project: res.project, changed: res.changed };
};
/** Take one design back: the others stay on, made again from the drawings. @returns {{ project, changed }} */
export const dropDesign = (p, id, ready = null) => {
  const now = sourceOf(p).settings?.designs || {}; if (!now[id]) return { project: p, changed: 0 };
  const { [id]: _, ...on } = now; const d = DESIGN_BY_ID[id]; const q = noted(p, on);
  if (d?.how === 'guided') return { project: withGuided(q, on), changed: 0 };
  if (d?.how === 'make') return { project: unmake(q, d.for.scripts[0]), changed: 0 };
  return withDesigns(q, null, ready);
};
/** A font with no design noted any more, without the guides and the forms they made; the letters still show them. */
export const noteNone = (p) => { const now = sourceOf(p).settings?.designs || {}; let q = withGuided(noted(p, {}), {}); Object.keys(now).forEach((id) => { const d = DESIGN_BY_ID[id]; if (d?.how === 'make') q = unmake(q, d.for.scripts[0]); }); return q; };
/** Every design taken back: the font as it was drawn. */
export const dropAllDesigns = (p, ready = null) => (Object.keys(sourceOf(p).settings?.designs || {}).length ? withDesigns(noteNone(p), null, ready) : { project: p, changed: 0 });

/** The guides a guided setting would lay with these settings: [{ key, y, name }]. */
export const guidesOfDesign = (p, id, settings, script = null) => { const d = DESIGN_BY_ID[id]; if (d?.how !== 'guided') return []; const font = fontContext(p, drawnBefore(p)); return (d.guide?.(cleanSettings(d, settings), { ...font, script: script || scriptsOf(p).find(x => fits(d, x)) || font.main }) || []).map(g => ({ ...g, y: r(g.y) })); };
/** The lines of a font's script with the guides of its guided settings, for a small picture: [{ y, name, own }]. */
export const linesWithGuides = (p, id) => {
  const profile = profileOf(id, kindOf(p, id)); const m = metricsIn(p, headlineBand(drawnBefore(p))?.hi ?? null);
  const own = (sourceOf(p).guides || []).filter(g => String(g.id).startsWith('design-') && g.y !== undefined).map(g => ({ y: g.y, name: g.name, own: true }));
  return [...linesOf(profile, id === mainScriptOf(p) ? m : null, p.upm), ...own].sort((a, b) => b.y - a.y);
};
/** Whether a letter was drawn with the brush, so that another pen can write it again. */
export const hasStrokes = (g) => strokesOf(g).length > 0;
/** Whether a letter of a font can show what a design does (for choosing sample letters). */
export const showsDesign = (p, g, id, script = null) => { const d = DESIGN_BY_ID[id]; if (!d || !drawable(g, 1)) return false; const own = scriptOfGlyph(p, g, mainScriptOf(p)); return applies(d, asLetter(p, g), own) && (!script || own === script) && (d.how !== 'pen' || hasStrokes(g)); };
