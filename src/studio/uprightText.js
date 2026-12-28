// A script written downwards, shown as it is read wherever the drawn letters stand: the cells, the tabs, the line of words
// (the canvas: viewTurn.js). Only what is shown is turned; the outlines go on lying as the format wants them.

import { createContext, useContext } from 'react';
import { standsUpright } from './viewTurn';
import { glyphOf, lettersOf } from './wordBank';

/** Whether such scripts are stood upright: the switch in the card of the canvas's turn. */
export const Upright = createContext(false);
/** Whether this text, or this glyph, is shown turned. */
export const useStands = (text, glyph = null) => { const on = useContext(Upright); return on && standsUpright(text, glyph); };

/**
 * How large words can be set as columns, one word in each, so that the longest one fits `room` px: never above `most`, nor
 * below `least` (then the columns scroll). By the widths of the font's own letters: joined ones are no wider.
 */
export const columnSize = (project, line, room, most, least = 12) => {
  const em = (word) => lettersOf(word).reduce((sum, c) => { const i = project ? glyphOf(project, c) : -1; return sum + (i > 0 ? project.glyphs[i].advance / project.upm : 0.6); }, 0);
  const longest = Math.max(0, ...(line || '').split(/\s+/).filter(Boolean).map(em));
  return Math.max(least, Math.min(most, longest ? Math.floor(room / longest) : most));
};
