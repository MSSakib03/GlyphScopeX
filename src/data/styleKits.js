// What draws each style: for every type of fontTypes.json the steps one takes on the canvas, in order. One step is one press.
//
//   brush   a brush (brushSet.js `cleanRecord`): its nib, its serifs, its edge; `size`: the width of its stem as a share of the em, measured
//           from the style's model (audit: thickness of upright and of level strokes, the angle where it is thinnest)
//           (`base`: the brush of the set it is made from); `caps`: how much wider it is for a capital
//   tool    a tool of the canvas instead, with what it is set to: { id: 'bricks', set: { … }, units: { shares of the em } };
//           `begin`: what an empty letter offers in its card, where the style begins with a tool: [name, what it is]
//   design  a finish for the whole font (designs.js), with its settings
//   for     what it draws, in a line
//
// A new style, or a new script, needs nothing but lines here: styleKits.js reads them, the picker and the Tool tab show them, and
// tests/style-kits.test.js asks that every type has a kit, that what it names exists, and that it paints as thick and as thin as the style.

/** A flat nib: as thick as 1 on one stroke, `thin` on the other, thinnest along `angle`. */
const flat = (angle, thin, o = {}) => ({ nib: { shape: 'rect', thinness: thin, round: 0.25, angle }, least: 0.02, ...o });
/** A soft nib, oval: curves without corners. */
const oval = (angle, thin, o = {}) => ({ nib: { shape: 'ellipse', thinness: thin, angle }, least: 0.02, ...o });
const both = (kind) => ({ entry: { kind }, exit: { kind } });
/** The same thickness all round, with ends of a kind. */
const even = (end, o = {}) => ({ nib: { shape: 'ellipse', thinness: 1, angle: 0 }, ends: both(end), ...o });
const serif = (style, reach, thick, o = {}) => ({ style, reach, thick, letter: true, ...o });
/** No serif, but every end of an upright or slanted stroke cut level. */
const level = { ends: both('flat'), serif: { style: 'plain' } };
/** The serif of the heavy pen on a thin one: as long and as thick as on the stems beside it. `from`, `to`: the two sizes. */
const footed = (s, from, to) => ({ ...s, reach: Math.round(s.reach * from / to * 100) / 100, thick: Math.round(s.thick * from / to * 100) / 100, drop: 0 });
const worn = (amount, grain, fill, soft) => ({ amount, grain, fill, soft });
const brush = (id, name, size, rec, about) => ({ id, name, size, brush: rec, for: about });
/** A pen that is so much wider for capitals, as the stems of the model's capitals are. */
const heavier = (caps, step) => ({ ...step, caps });
const design = (id, name, set, about) => ({ id: `fin-${id}`, name, design: id, set, for: about });

const KITS = {
  Latn: {
    sans: [
      brush('main', 'Strokes', 0.084, oval(0, 0.8, level), 'Every stroke of a letter: nearly one thickness, cut square at its ends'),
      design('ends', 'Plain ends', { shape: 'flat' }, 'Every stroke end cut level, also in letters drawn another way'),
    ],
    rounded: [
      brush('main', 'Strokes', 0.096, oval(0, 0.82, { ends: both('round') }), 'Every stroke of a letter: nearly one thickness, round at its ends'),
      design('ends', 'Round ends', { shape: 'round' }, 'Every stroke end round, also in letters drawn another way'),
    ],
    serif: [
      heavier(1.14, brush('main', 'Stems and bowls', 0.07, flat(18, 0.28, { serif: serif('bracket', 0.52, 0.2, { drop: 1.3 }) }), 'The flat pen of old book hands. Draw each stem from top to bottom: its serifs come by themselves')),
      brush('fine', 'Bars and thin tails', 0.03, even('flat', { serif: footed(serif('bracket', 0.52, 0.2, { drop: 1.3 }), 0.07, 0.03) }), 'Bars and tails, and the thin legs of A, V, N, M, which get their serifs too'),
    ],
    transitional: [
      heavier(1.1, brush('main', 'Stems and bowls', 0.081, oval(6, 0.38, { serif: serif('bracket', 0.66, 0.2, { drop: 1.3 }) }), 'Held nearly level: upright strokes are heavy, tops and feet thin. Each stem gets crisp serifs by itself')),
      brush('fine', 'Bars and thin legs', 0.033, even('flat', { serif: footed(serif('bracket', 0.66, 0.2), 0.081, 0.033) }), 'Bars and tails, and the thin legs of A, V, N, M, which get their serifs too'),
    ],
    modern: [
      heavier(1.2, brush('main', 'Stems and bowls', 0.11, oval(0, 0.1, { serif: serif('hair', 0.7, 0.1, { low: 'left', drop: 1.15 }) }), 'Held level: upright strokes are heavy, level ones a hairline. Each stem stands on a thin flat serif')),
      brush('fine', 'Hairlines', 0.018, even('flat', { serif: footed(serif('hair', 0.7, 0.1, { low: 'left', drop: 1.15 }), 0.11, 0.018) }), 'Bars, and the thin strokes of A, V, N, M'),
    ],
    slab: [
      brush('main', 'Stems and bowls', 0.073, oval(0, 0.85, { ends: both('flat'), serif: serif('slab', 0.85, 0.82, { low: 'left' }) }), 'An even stroke. Each stem stands on a square serif as thick as itself'),
      brush('plain', 'Strokes with no serif', 0.066, even('flat'), 'Bars, tails, and arms that end plainly'),
    ],
    mono: [
      brush('main', 'Strokes', 0.084, oval(0, 0.84, level), 'Every stroke of a letter, one thickness. All letters get the same width by themselves'),
      brush('bars', 'Stems with bars', 0.084, oval(0, 0.84, { ends: both('flat'), serif: serif('slab', 1.35, 0.82, { low: 'left' }) }), 'The stem of i, l, r and j: bars make these narrow letters as wide as the others'),
    ],
    script: [
      brush('main', 'Hairlines and swells', 0.064, { base: 'pointed', moves: [{ from: 'pressure', to: 'size', gate: 1, synth: true, curve: { x0: 0, x1: 1, y0: 0.32, y1: 1, ease: 'smooth' } }] }, 'Lean every letter and keep the hand going: a stroke swells on its way down and is a hairline on its way up'),
      design('slant', 'Lean', { angle: 35 }, 'For letters you drew upright: all of them lean as a formal hand does'),
    ],
    hand: [
      brush('main', 'The pen', 0.062, even('round', { moves: [{ from: 'speed', to: 'size', curve: [[0.5, 1.05], [2.4, 0.88]], damp: 0.6 }] }), 'One felt tip for everything. Write as you write: uneven is right here'),
    ],
    brushscript: [
      brush('main', 'The loaded brush', 0.1, { nib: { shape: 'ellipse', thinness: 0.75, angle: 30 }, ends: { entry: { kind: 'round' }, exit: { kind: 'taper', length: 1.4, tip: 0.18 } }, least: 0.02, moves: [{ from: 'pressure', to: 'size', gate: 1, synth: true, curve: { x0: 0, x1: 1, y0: 0.78, y1: 1.05, ease: 'smooth' } }] }, 'Press on the way down, lift at the end: strokes swell, and run out in a point'),
      design('slant', 'Lean', { angle: 12 }, 'For letters you drew upright: all of them lean forward'),
    ],
    marker: [
      brush('main', 'The marker', 0.126, { nib: { shape: 'rect', thinness: 0.62, round: 0.6, angle: 0 }, least: 0.02 }, 'A felt marker held level: broad uprights, lighter tops, soft ends'),
    ],
    blackletter: [
      heavier(1.2, brush('main', 'The broad pen', 0.113, flat(36, 0.13, { least: 0.06 }), 'Draw in short straight strokes, never round: the pen’s edge makes the diamonds at the heads and feet')),
      brush('fine', 'Hairline flicks', 0.016, even('round'), 'The fine ticks and the loops of capitals'),
    ],
    display: [
      brush('main', 'Strokes', 0.11, oval(0, 0.92, level), 'Heavy, even strokes cut square. Draw narrow and set the letters close'),
      design('weight', 'Heavier still', { amount: 20 }, 'Every letter bolder at once'),
    ],
    uncial: [
      heavier(1.12, brush('main', 'The level pen', 0.15, flat(10, 0.1, { serif: serif('wedge', 0.22, 0.5, { low: 'flag' }) }), 'Held nearly level: wide round letters with heavy sides and thin tops')),
      brush('fine', 'Thin strokes', 0.03, even('round'), 'Bars and the joins of a and e'),
    ],
    letterpress: [
      heavier(1.18, brush('main', 'Stems and bowls', 0.082, flat(12, 0.4, { least: 0.05, serif: serif('bracket', 0.64, 0.34, { drop: 1.25 }), worn: worn(0.085, 0.5, 0.4, 0.24) }), 'Draw each stem from top to bottom: its serifs come by themselves, and every edge prints uneven')),
      brush('fine', 'Thin strokes', 0.045, even('round', { serif: footed(serif('bracket', 0.64, 0.34, { drop: 1.25 }), 0.082, 0.045), worn: worn(0.13, 0.9, 0.5, 0.4) }), 'Bars, tails, and the thin legs of A, V, N, M, which get their feet too'),
      design('wear', 'Ink in the corners', { amount: 2, grain: 46, fill: 26, soft: 10 }, 'Ink gathers where strokes meet and rounds every tip, in all letters, also those drawn clean'),
    ],
    oldbook: [
      heavier(1.27, brush('main', 'Stems and bowls', 0.073, flat(8, 0.16, { serif: serif('hair', 0.62, 0.13, { low: 'left', drop: 1.45 }) }), 'Strong upright contrast. Stems get thin serifs, and a curve that hangs over ends in a curl')),
      brush('fine', 'Hairlines', 0.022, even('flat', { serif: footed(serif('hair', 0.62, 0.13, { low: 'left', drop: 1.45 }), 0.073, 0.022) }), 'Bars, and the thin strokes of A, V, N, M'),
    ],
    typewriter: [
      brush('main', 'Strokes', 0.07, even('round', { serif: serif('slab', 1.15, 0.9, { low: 'left', drop: 1.35 }), worn: worn(0.15, 0.55, 0.55, 0.55) }), 'One thickness with wide feet, as a struck letter leaves it: blotted and worn'),
      brush('plain', 'Strokes with no feet', 0.074, even('round', { worn: worn(0.15, 0.55, 0.55, 0.55) }), 'Bars, tails and dots'),
      design('wear', 'Blotted edge', { amount: 8, grain: 34, fill: 30, soft: 24 }, 'The ribbon’s edge for letters drawn clean, and ink where strokes meet'),
    ],
    roman: [
      brush('main', 'Strokes', 0.066, flat(15, 0.3, { serif: { style: 'bracket', reach: 0.5, thick: 0.16, head: 'both', foot: 'both' } }), 'Capitals only, as a flat brush drew them before the chisel: small sharp serifs come at the ends of stems'),
      brush('fine', 'Thin strokes', 0.028, even('flat', { serif: footed({ style: 'bracket', reach: 0.5, thick: 0.16, head: 'both', foot: 'both' }, 0.066, 0.028) }), 'Bars, and the thin strokes of A, N, V, M'),
    ],
    gothic: [
      brush('main', 'The broad pen', 0.122, flat(35, 0.3, { least: 0.08 }), 'Short, straight, heavy strokes set close: the letter is broken, not round'),
      brush('fine', 'Thin strokes', 0.045, flat(35, 0.5), 'Bars and ticks'),
    ],
    wood: [
      brush('main', 'Stems and bowls', 0.15, flat(0, 0.55, { serif: { style: 'tuscan', reach: 0.42, thick: 0.34, head: 'both', foot: 'both', spur: true } }), 'Heavy stems that part in two at both ends and have a spur in the middle'),
      brush('plain', 'Strokes with no serif', 0.08, even('flat'), 'Bars and tails'),
      design('inline', 'Line inside', { inset: 48, width: 11 }, 'The white line cut along the middle of every heavy stroke'),
    ],
    slabblock: [
      heavier(1.2, brush('main', 'Stems and bowls', 0.23, oval(0, 0.66, { ends: both('flat'), serif: serif('slab', 0.19, 0.65, { low: 'left' }) }), 'Very heavy, with square feet. Draw wide: the counters stay small')),
      brush('plain', 'Bars and thin parts', 0.12, even('flat'), 'Bars, arms and the joins that would clot'),
    ],
    block: [
      brush('main', 'Strokes', 0.26, oval(0, 0.75, level), 'Capitals from very heavy strokes, cut square'),
      design('corners', 'Soft corners', { radius: 22 }, 'Every corner a little round'),
    ],
    fatface: [
      brush('main', 'Stems and bowls', 0.19, oval(0, 0.1, { serif: serif('hair', 0.42, 0.1, { low: 'left', drop: 1 }) }), 'Very heavy upright strokes, hairlines across, thin flat serifs'),
      brush('fine', 'Hairlines', 0.02, even('flat', { serif: footed(serif('hair', 0.42, 0.1, { low: 'left', drop: 1 }), 0.19, 0.02) }), 'Bars, and the thin strokes of A, V, N, M'),
    ],
    stencil: [
      heavier(1.17, brush('main', 'Stems and bowls', 0.104, flat(5, 0.26, { serif: serif('bracket', 0.45, 0.24, { drop: 1.05 }) }), 'Draw the letter whole: thick stems with serifs, thin tops')),
      brush('fine', 'Thin strokes', 0.035, even('flat', { serif: footed(serif('bracket', 0.45, 0.24, { drop: 1.05 }), 0.104, 0.035) }), 'Bars and the thin strokes of A'),
      design('stencil', 'Cut the bridges', { bridge: 30 }, 'Bridges through the thin places hold the counters, so the letter can be cut from a sheet'),
    ],
    deco: [
      heavier(1.19, brush('main', 'Heavy stems', 0.2, even('flat', { serif: { style: 'plain' } }), 'One heavy upright in each letter, on its left side')),
      brush('half', 'Filled halves', 0.02, { nib: { shape: 'ellipse', thinness: 1, angle: 0 }, filled: true }, 'Draw the outer curve of a bowl: it is closed by a straight line and filled'),
      brush('fine', 'Thin lines', 0.032, even('round'), 'The other side of the letter: one thin even line'),
    ],
    inline: [
      brush('main', 'Four lines at once', 0.246, { nib: { shape: 'rect', thinness: 0.142, round: 0, angle: 0, tines: 4, gap: 0.43 }, follow: 0, ends: both('flat') }, 'One stroke draws four lines side by side, and they stay side by side in the turns'),
      brush('one', 'One line', 0.035, even('flat'), 'A single line to close or to join'),
    ],
    pixel: [
      { id: 'main', name: 'Squares', tool: { id: 'bricks', set: { brick: 'square' }, units: { cellSize: 0.08 } }, begin: ['Set it in squares', 'On a grid, cell by cell'], for: 'Press or drag on the grid: each cell becomes a square. Hold Alt to take one away' },
    ],
  },
};
export default KITS;
