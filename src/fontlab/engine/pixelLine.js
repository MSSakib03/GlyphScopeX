// A line of text as the pixels of a low-resolution screen, from a finished font file: with its hints and without them.

import { inkOf } from './raster';

export const PIXEL_SIZES = [9, 10, 11, 12, 13, 14, 16, 18, 20, 24];

/**
 * One line at one size, made glyph by glyph (a generator, for pieces.js).
 * @param {{ glyph: (gid: number) => object }} letters  the font at this size (ttInterp.js)
 * @param {{ glyphs: { id, x, y }[], width: number }} line  the glyphs where they stand, in font units
 * @param {{ upm, top, bottom }} font  the height of the line in font units, `bottom` below the baseline negative
 * @returns {{ width: number, height: number, ink: Uint8ClampedArray }}  0 to 255, row by row
 */
export const pixelLine = function* (letters, line, { upm, top, bottom }, ppem) {
  const k = ppem / upm; const marks = [];
  // (across a glyph stands where the text has it, to a part of a pixel; up and down on whole pixels, as text is drawn)
  for (const g of line.glyphs) { const ink = inkOf(letters.glyph(g.id), g.x * k, Math.round(g.y * k)); if (ink.width) marks.push(ink); yield; }
  const up = Math.max(Math.ceil(top * k), ...marks.map(m => m.top)); const down = Math.max(Math.ceil(-bottom * k), ...marks.map(m => m.height - m.top)); const left = Math.min(0, ...marks.map(m => m.left)); const right = Math.max(Math.ceil(line.width * k), ...marks.map(m => m.left + m.width));
  const width = Math.max(1, right - left); const height = Math.max(1, up + down); const ink = new Uint8ClampedArray(width * height);
  marks.forEach((m) => { for (let r = 0; r < m.height; r++) for (let c = 0; c < m.width; c++) { const v = m.ink[r * m.width + c]; if (!v) continue; const i = (up - m.top + r) * width + m.left - left + c; ink[i] = v + ink[i] * (255 - v) / 255; } });
  return { width, height, ink };
};
