// What the canvas can show beside the letter itself: each aid with a name, one line that says what it is for, and
// whether it is on when nothing was chosen. One list for the "View" button of the toolbar and for the chips on the canvas.

import { PaintBucket, Spline, AudioWaveform, MoveRight, Activity, Grid3x3, Ruler, MoveHorizontal, Rainbow, Type, Cloud, AlignVerticalSpaceAround, ArrowLeftRight, Palette, Wrench } from 'lucide-react';

/** { key (of the window's `display`), name, about, on: the default, chip: named on the canvas while it is on } */
export const VIEW_AIDS = [
  { key: 'points', name: 'Points', icon: Spline, about: 'The points and handles of the outline.', on: true },
  { key: 'fill', name: 'Filled letter', icon: PaintBucket, about: 'The letter filled in, as it prints. Off: only its outline.', on: true },
  { key: 'ghost', name: 'Pale letter', icon: Type, about: 'A pale letter of another font behind yours, to draw over.', on: true },
  { key: 'metrics', name: 'Metric lines', icon: AlignVerticalSpaceAround, about: 'The baseline, the heights and the two sides of the letter.', on: true },
  { key: 'rulers', name: 'Rulers', icon: Ruler, about: 'The rulers with numbers along the edges of the window.', on: true },
  { key: 'stems', name: 'Stem under the pointer', icon: MoveHorizontal, about: 'The thickness of the stroke under the pointer, in units.', on: true },
  { key: 'grid', name: 'Grid', icon: Grid3x3, about: 'A grid of units to place points by.', on: false, chip: true },
  { key: 'comb', name: 'Curvature comb', icon: AudioWaveform, about: 'Hairs along the outline: the longer, the tighter the curve. A smooth curve has an even comb.', on: false, chip: true },
  { key: 'thick', name: 'Thickness map', icon: Rainbow, about: 'Colours the letter by how thick its strokes are. One colour means even strokes.', on: false, chip: true },
  { key: 'directions', name: 'Contour directions', icon: MoveRight, about: 'An arrow where each contour starts: outer shapes run one way, holes the other.', on: false, chip: true },
  { key: 'inflections', name: 'Inflections', icon: Activity, about: 'Marks where a curve stops bending one way and begins to bend the other.', on: false, chip: true },
  { key: 'weak', name: 'Weak spots', icon: Wrench, about: 'The worst places of the outline, three at a time, each with a button that mends it: kinks, loops, flat curves, missing extremes.', on: false, chip: true },
  { key: 'kerning', name: 'Kerning values', icon: ArrowLeftRight, about: 'In a line of text: the kerning between two letters, in units.', on: true },
  { key: 'color', name: 'Colour layers', icon: Palette, about: 'The colours of a letter that has colour layers.', on: true },
  { key: 'cloud', name: 'Marks at the anchors', icon: Cloud, about: 'The vowel signs and accents that sit on this letter’s anchors.', on: false, chip: true },
];

/** Is an aid on? `tool`: the anchor tool shows the marks unless they were switched off. */
export const aidOn = (aid, display = {}, tool = null) => (display[aid.key] === undefined ? (aid.key === 'cloud' ? tool === 'anchor' : aid.on) : !!display[aid.key]);
/** The aids to name on the canvas: those that are on and are not part of the everyday picture. */
export const chipsOf = (display = {}, tool = null) => VIEW_AIDS.filter(a => a.chip && aidOn(a, display, tool));
/** Is an aid on when nothing was chosen? */
export const usualOn = (aid, tool = null) => (aid.key === 'cloud' ? tool === 'anchor' : aid.on);
/** How many aids differ from the usual. */
export const changedAids = (display = {}, tool = null) => VIEW_AIDS.filter(a => aidOn(a, display, tool) !== (a.key === 'cloud' ? tool === 'anchor' : a.on)).length;
