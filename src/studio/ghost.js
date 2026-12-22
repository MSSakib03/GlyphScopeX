// The pale letter behind an empty glyph (FontLab 9's placeholders): the character in a system font,
// sized so its headline or capital height meets the font's own line.

import { sourceOf } from '../fontlab/engine/source';

export const GHOST_FONT = '"Noto Sans Bengali", "Noto Sans Devanagari", "Nirmala UI", "Bangla Sangam MN", "Segoe UI", system-ui, sans-serif';
const HEADLINE = [[/[\u0980-\u09FF]/, 'ক'], [/[\u0900-\u097F]/, 'न'], [/[\u0A00-\u0A7F]/, 'ਨ']];

const heights = new Map();
/** Height of a letter above the baseline in the system font, as a part of the font size. */
const heightOf = (ch) => {
  if (!heights.has(ch)) {
    let v = 0.7;
    try { const c = document.createElement('canvas').getContext('2d'); c.font = `1000px ${GHOST_FONT}`; v = c.measureText(ch).actualBoundingBoxAscent / 1000 || 0.7; } catch { /* no canvas */ }
    heights.set(ch, v);
  }
  return heights.get(ch);
};

/** Font size, in font units, that sets the ghost of `text` to the project's proportions. */
export const ghostSize = (p, text) => {
  const headline = sourceOf(p).settings?.headline;
  const ref = headline && HEADLINE.find(([re]) => re.test(text))?.[1];
  const size = ref ? headline / heightOf(ref) : (p.os2.sCapHeight || p.upm * 0.7) / heightOf('H');
  return Math.max(p.upm * 0.4, Math.min(p.upm * 1.6, size));
};
