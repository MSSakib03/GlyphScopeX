/** Private Use Area code points (the BMP area and planes 15 and 16). */
export const isPua = (c) => (c >= 0xE000 && c <= 0xF8FF) || c >= 0xF0000;

/** Every code point the cmap maps to this opentype.js glyph. */
export const glyphCodes = (glyph) => (glyph?.unicodes?.length ? glyph.unicodes : glyph?.unicode !== undefined ? [glyph.unicode] : []);

// An icon font keeps its icons in the Private Use Area: there that code is the one people use
const puaFonts = new WeakMap();
export const isMostlyPua = (font) => {
  if (!font || typeof font !== 'object') return false;
  if (!puaFonts.has(font)) {
    const codes = Object.keys(font.tables?.cmap?.glyphIndexMap || {}).map(Number);
    puaFonts.set(font, codes.length > 0 && codes.filter(isPua).length * 2 > codes.length);
  }
  return puaFonts.get(font);
};

/**
 * The code point a glyph is shown under: the first one outside the Private Use Area
 * (fi is both U+F001 and U+FB01), else the first. In an icon font (pass the font),
 * the Private Use Area code comes first instead. undefined when it has none.
 */
export const mainCode = (glyph, font = null) => {
  const codes = glyphCodes(glyph);
  if (!codes.length) return undefined;
  const pua = isMostlyPua(font);
  return codes.find(c => isPua(c) === pua) ?? codes[0];
};
