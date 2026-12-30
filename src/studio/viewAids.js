// What the canvas can show beside the letter itself: each aid with a name, one line that says what it is for, and
// whether it is on when nothing was chosen. One list for the "View" button of the toolbar, the sheet of a phone and the strip of icons at the canvas's right edge.

import { createContext } from 'react';
import { PaintBucket, Spline, AudioWaveform, MoveRight, Activity, Grid3x3, Ruler, MoveHorizontal, Rainbow, Type, Users, ListOrdered, Cloud, AlignVerticalSpaceAround, ArrowLeftRight, Palette, Wrench, MessageCircle } from 'lucide-react';

/** { key (of the window's `display`), name, about, on: the default, group: where it stands in the strip } */
export const VIEW_AIDS = [
  { key: 'points', name: 'Points', icon: Spline, about: 'The points and handles of the outline.', on: true },
  { key: 'fill', name: 'Filled letter', icon: PaintBucket, about: 'The letter filled in, as it prints. Off: only its outline.', on: true },
  { key: 'ghost', name: 'Pale letter', icon: Type, about: 'A pale letter of another font behind yours, to draw over.', on: true },
  { key: 'kin', name: 'Related letter', icon: Users, about: 'A letter of your own font with a shape in common, pale behind this one: n behind h, ব behind র. Its menu (right-click, or a long press) copies a part or shows another.', on: false },
  { key: 'metrics', name: 'Metric lines', icon: AlignVerticalSpaceAround, about: 'The baseline, the heights and the two sides of the letter.', on: true },
  { key: 'rulers', name: 'Edge numbers', icon: Ruler, about: 'The rulers with numbers along the edges of the window.', on: true },
  { key: 'stems', name: 'Stem under the pointer', icon: MoveHorizontal, about: 'The thickness of the stroke under the pointer, in units, and beside it the stem of H, of n, or of the letter a script is spaced by.', on: true },
  { key: 'parts', name: 'Shapes apart', icon: ListOrdered, about: 'Every shape of the letter in a colour and with a number of its own, as the list in Layers counts them.', on: false, group: 'check' },
  { key: 'grid', name: 'Grid', icon: Grid3x3, about: 'A grid of units to place points by.', on: false, group: 'check' },
  { key: 'comb', name: 'Curvature comb', icon: AudioWaveform, about: 'Hairs along the outline: the longer, the tighter the curve. A smooth curve has an even comb.', on: false, group: 'check' },
  { key: 'thick', name: 'Thickness map', icon: Rainbow, about: 'Colours the letter by how thick its strokes are. One colour means even strokes.', on: false, group: 'check' },
  { key: 'directions', name: 'Contour directions', icon: MoveRight, about: 'An arrow where each contour starts: outer shapes run one way, holes the other.', on: false, group: 'check' },
  { key: 'inflections', name: 'Inflections', icon: Activity, about: 'Marks where a curve stops bending one way and begins to bend the other.', on: false, group: 'check' },
  { key: 'weak', name: 'Weak spots', icon: Wrench, about: 'The worst places of the outline, three at a time, each with a button that mends it: kinks, loops, flat curves, missing extremes, a stem or a flat end a little off the rest of the font.', on: false, group: 'check' },
  { key: 'advice', name: 'Advice while drawing', icon: MessageCircle, about: 'Says in a word what does not agree with the rest of the font, once your hand rests: a stem a little too thick, a top a little too low, a stem that leans. Never over the canvas.', on: true, group: 'check' },
  { key: 'kerning', name: 'Kerning values', icon: ArrowLeftRight, about: 'In a line of text: the kerning between two letters, in units.', on: true },
  { key: 'color', name: 'Colour layers', icon: Palette, about: 'The colours of a letter that has colour layers.', on: true },
  { key: 'cloud', name: 'Marks at the anchors', icon: Cloud, about: 'The vowel signs and accents that sit on this letter’s anchors.', on: false, group: 'check' },
];

/** The grid as the window has it: { snap, cell: units, own: whether the size was set by hand, set(patch of the aids) }. */
export const GridHold = createContext(null);

/** Is an aid on? `tool`: the anchor tool shows the marks unless they were switched off. */
export const aidOn = (aid, display = {}, tool = null) => (display[aid.key] === undefined ? (aid.key === 'cloud' ? tool === 'anchor' : aid.on) : !!display[aid.key]);
/**
 * The strip of icons at the right edge of the canvas while a letter is drawn: every aid, always at its place (the kerning
 * values belong to a line of text). `height`: the room of the canvas; the buttons get lower, then stand in two columns.
 */
export const stripAids = () => [VIEW_AIDS.filter(a => a.key !== 'kerning' && a.group !== 'check'), VIEW_AIDS.filter(a => a.group === 'check')];
export const stripFit = (height, n, coarse = false) => {
  const room = height - 24; const need = (size) => n * size + 11; // (the line between the two groups, and the card's edge)
  const size = coarse ? 40 : need(28) <= room ? 28 : need(24) <= room ? 24 : 22;
  return { size, columns: need(size) <= room ? 1 : 2 };
};
/** How many aids differ from the usual. */
export const changedAids = (display = {}, tool = null) => VIEW_AIDS.filter(a => aidOn(a, display, tool) !== (a.key === 'cloud' ? tool === 'anchor' : a.on)).length;
