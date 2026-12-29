/** Private Use Area code points (the BMP area and planes 15 and 16). */
export const isPua = (c) => (c >= 0xE000 && c <= 0xF8FF) || c >= 0xF0000;

/** Every code point the cmap maps to this opentype.js glyph. */
export const glyphCodes = (glyph) => (glyph?.unicodes?.length ? glyph.unicodes : glyph?.unicode !== undefined ? [glyph.unicode] : []);

/** Whether a font file's only map of characters is a symbol one (Wingdings, Symbol): its characters sit at U+F020 to F0FF. */
export const hasSymbolMap = (buffer) => {
  try {
    const v = new DataView(buffer); let at = 0;
    for (let i = 0, n = v.getUint16(4); i < n && !at; i++) if (v.getUint32(12 + i * 16) === 0x636D6170 /* cmap */) at = v.getUint32(12 + i * 16 + 8);
    const kinds = at ? Array.from({ length: v.getUint16(at + 2) }, (_, i) => [v.getUint16(at + 4 + i * 8), v.getUint16(at + 6 + i * 8)]) : [];
    return kinds.some(([p, e]) => p === 3 && e === 0) && !kinds.some(([p, e]) => (p === 3 && (e === 1 || e === 10)) || (p === 0 && e !== 5));
  } catch { return false; }
};
/** In a symbol font programs draw U+0020 to 00FF with the glyphs of U+F020 to F0FF: that other code, or undefined. */
export const symbolCode = (cp) => (cp >= 0x20 && cp <= 0xFF ? 0xF000 + cp : undefined);
/** The way back: the plain character that a code of a symbol font is typed as (any other code is itself). */
export const typedAs = (cp) => (cp >= 0xF020 && cp <= 0xF0FF ? cp - 0xF000 : cp);
/** The glyph id a program draws for a character, 0 when the font (opentype.js) has none. */
export const glyphIdOf = (font, cp) => {
  const map = font?.tables?.cmap?.glyphIndexMap || {};
  return map[cp] || (font?.symbolMap && map[symbolCode(cp)]) || 0;
};

/** The characters an opentype.js font has a glyph for. Some fonts also list characters they lack, pointed at .notdef (glyph 0). */
export const mappedCodes = (font) => new Set(Object.entries(font?.tables?.cmap?.glyphIndexMap || {}).filter(([, id]) => id > 0).map(([cp]) => Number(cp)));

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
