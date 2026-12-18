/** Private Use Area code points (the BMP area and planes 15 and 16). */
export const isPua = (c) => (c >= 0xE000 && c <= 0xF8FF) || c >= 0xF0000;

/** Every code point the cmap maps to this opentype.js glyph. */
export const glyphCodes = (glyph) => (glyph?.unicodes?.length ? glyph.unicodes : glyph?.unicode !== undefined ? [glyph.unicode] : []);

/**
 * The code point a glyph is shown under: the first one outside the Private Use Area
 * (fi is both U+F001 and U+FB01), else the first. undefined when it has none.
 */
export const mainCode = (glyph) => {
  const codes = glyphCodes(glyph);
  return codes.length ? (codes.find(c => !isPua(c)) ?? codes[0]) : undefined;
};
