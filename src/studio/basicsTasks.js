// The Basics (H6): a small font whose letters are tasks of a minute each, done with the real tools in the real editor. The font
// itself is asked whether a task is done, so there is nothing to tick off and more than one way to do it.

import { familyName, hasInk, inkBounds } from '../fontlab/engine/project';
import { sourceOf } from '../fontlab/engine/source';
import { sidesSetByHand } from '../fontlab/engine/sidesAfterStroke';
import { wallOf } from '../fontlab/engine/lineUp';

export const BASICS = 'Basics';
export const BASICS_PICKS = ['lang:en'];
const gidOf = (p, ch) => p.glyphs.findIndex(g => !g.removed && g.unicodes.includes(ch.codePointAt(0)));
const inked = (p, ch) => { const i = gidOf(p, ch); return i > 0 && hasInk(p, p.glyphs[i]) ? i : -1; };
const wide = (p, ch, least) => { const i = inked(p, ch); const b = i < 0 ? null : inkBounds(p, i); return !!b && b.xMax - b.xMin > p.upm * least; };
/**
 * The tasks in their order. `where`: { letter } to open it, or { type, page, name }: a page of the window (areas.js) and what it is called there. `done(p)`: asked of the font after every change.
 */
export const TASKS = [
  { id: 'stroke', title: 'Draw l with one stroke', text: 'Take the Brush (B). Draw from the top line straight down to the baseline and let go. Not happy? Ctrl+Z, or the round arrow, takes it back.', where: { letter: 'l' }, done: p => inked(p, 'l') > 0 },
  { id: 'arch', title: 'Draw n: a stem, then the arch', text: 'One stroke down to the baseline. Then begin inside the stem, go up over and down again. The pale letter shows the way; it need not be followed.', where: { letter: 'n' }, done: p => wide(p, 'n', 0.18) },
  { id: 'line', title: 'Stand n on its line', text: 'A letter that floats or sinks shows in a word at once. Design, Line up: press n and use the arrows, or “Put it on the line”.', where: { type: 'design', page: 'wall', name: 'Line up' }, done: (p) => { const i = inked(p, 'n'); return i > 0 && !wallOf(p).find(x => x.gid === i)?.off; } },
  { id: 'space', title: 'Give n its room', text: 'Space, Sides: find n and set how much white stands left and right of it, about 60 units. Later letters are measured against it.', where: { type: 'kerning', page: 'sides', name: 'Sides' }, done: (p) => { const i = inked(p, 'n'); return i > 0 && sidesSetByHand(p.glyphs[i]); } },
  { id: 'begin', title: 'Begin h from n', text: 'Letters share their parts. On Progress, in “Arches and stems”, press “h from n”: the taller stem is there already.', where: { type: 'progress', name: 'Progress' }, done: p => inked(p, 'h') > 0 },
  { id: 'design', title: 'Try a design on the whole font', text: 'Design, Designs: pull a slider and watch the words at the top, then use it. “As drawn” always brings your letters back.', where: { type: 'design', page: 'designs', name: 'Designs' }, done: p => Object.keys(sourceOf(p).settings?.designs || {}).length > 0 },
  { id: 'name', title: 'Give the font a name of your own', text: 'Info, Names and licence: the family name is what a program lists. After that it can be exported and used.', where: { type: 'info', page: 'names', name: 'Names and licence' }, done: p => !!familyName(p).trim() && familyName(p).trim() !== BASICS },
];
export const isBasics = (p) => !!sourceOf(p).settings?.basics;
/** How far one is: { done: Set of ids, next: task|null } */
export const basicsNow = (p) => { const done = new Set(TASKS.filter((t) => { try { return t.done(p); } catch { return false; } }).map(t => t.id)); return { done, next: TASKS.find(t => !done.has(t.id)) || null }; };
/** The task on the card: the first that was neither done nor skipped; null when there is none left, and the card can be put away. */
export const taskNow = (done, skipped) => TASKS.find(t => !done.has(t.id) && !skipped.has(t.id)) || null;
