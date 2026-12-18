// Reading font files: decoding containers (WOFF, WOFF2, TTC/OTC) and parsing each face
// into the app's font entry (glyph list, names, ligature sources, colour layers).

import { buildGlyphSources, SOURCE_KINDS } from './ligatures';
import { isWoff2 } from './woff2';
import {
  toHex, isWoff, woffToSfnt, isFontCollection, extractCollectionFaces, readColorFont, parseFontBuffer,
  getFontFamilyName, getFontName, checkSfntStructure, capAndXHeight,
} from './utils';

const GLYPH_PARSE_BATCH = 500;

export const yieldToBrowser = () => new Promise(resolve => setTimeout(resolve, 0));
export const fileExtension = (name) => name.split('.').pop().toLowerCase();

/** Binary search in the (sorted, non-overlapping) Unicode block table. */
export const findBlockIndex = (blocks, cp) => {
  let lo = 0, hi = blocks.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (cp < blocks[mid].start) hi = mid - 1;
    else if (cp > blocks[mid].end) lo = mid + 1;
    else return mid;
  }
  return -1;
};

/**
 * Raw file bytes → one sfnt per face: WOFF / WOFF2 are decoded, collections split.
 * @returns {Promise<{buffer: ArrayBuffer, sourceFormat: string}[]>}
 */
export const decodeFontFile = async (raw, ext = '') => {
  if (!raw || raw.byteLength < 12) throw new Error('The file is empty or too short to be a font.');
  let buffer = raw;
  let sourceFormat = ext.toUpperCase();
  if (isWoff(buffer)) {
    buffer = await woffToSfnt(buffer);
    sourceFormat = 'WOFF';
  } else if (isWoff2(buffer)) {
    const { woff2ToSfnt } = await import('./woff2');
    buffer = await woff2ToSfnt(buffer);
    sourceFormat = 'WOFF2';
  }
  if (isFontCollection(buffer)) {
    const faces = extractCollectionFaces(buffer);
    return faces.map((face, i) => ({ buffer: face, sourceFormat: `${sourceFormat} ${i + 1}/${faces.length}` }));
  }
  checkSfntStructure(buffer);
  return [{ buffer, sourceFormat }];
};

/** Parse one font file into the app's font entry structure. */
export const parseFontFile = async ({ buffer, fileName, fileSize, sourceFormat }, id, unicodeNames) => {
  const parsedFont = parseFontBuffer(buffer);
  const fontMetrics = {
    ascender: parsedFont.ascender,
    descender: parsedFont.descender,
    unitsPerEm: parsedFont.unitsPerEm,
    // From OS/2, or measured from "H" and "x" when the font leaves them out
    capHeight: capAndXHeight(parsedFont).capHeight,
    xHeight: capAndXHeight(parsedFont).xHeight,
  };

  // Which characters produce the unencoded glyphs (ligatures, conjuncts, alternates)
  let sources = new Map();
  try { sources = buildGlyphSources(parsedFont); } catch (e) { console.warn('GSUB analysis failed', e); }
  let color = null;
  try { color = readColorFont(parsedFont); } catch (e) { console.warn('COLR/CPAL read failed', e); }

  const glyphs = [];
  const total = parsedFont.glyphs.length;
  for (let start = 0; start < total; start += GLYPH_PARSE_BATCH) {
    const end = Math.min(start + GLYPH_PARSE_BATCH, total);
    for (let i = start; i < end; i++) {
      const glyph = parsedFont.glyphs.get(i);
      // A glyph can be mapped from several code points: show it under one outside the Private Use Area
      // (fi is both U+F001 and U+FB01), and never show .notdef as a character
      const codes = i === 0 ? [] : (glyph.unicodes?.length ? glyph.unicodes : glyph.unicode !== undefined ? [glyph.unicode] : []);
      const isPua = (c) => (c >= 0xE000 && c <= 0xF8FF) || c >= 0xF0000;
      const unicode = codes.length ? (codes.find(c => !isPua(c)) ?? codes[0]) : undefined;
      const alts = codes.filter(c => c !== unicode);
      const hexStr = unicode !== undefined ? toHex(unicode) : null;
      const source = hexStr ? null : sources.get(i);
      glyphs.push({
        ...(source ? { seq: source.seq, seqKind: source.kind, seqFeature: source.feature } : {}),
        index: i,
        glyph,
        unicode,
        ...(alts.length ? { alts } : {}),
        name: glyph.name,
        unicodeName: (hexStr && unicodeNames(hexStr))
          || (source ? `${SOURCE_KINDS[source.kind]} ${source.seq}${source.feature ? ` (${source.feature})` : ''}` : null)
          || glyph.name || (hexStr ? 'Unnamed' : `Glyph ${i}`),
        hex: hexStr ? `U+${hexStr}` : 'No Unicode',
        fontMetrics,
        ...(color?.layers.has(i) ? { colorLayers: color.layers.get(i), palettes: color.palettes } : {}),
      });
    }
    if (end < total) await yieldToBrowser();
  }

  const family = getFontFamilyName(parsedFont, '');
  const style = getFontName(parsedFont, 'preferredSubfamily') || getFontName(parsedFont, 'fontSubfamily');
  const displayName = family ? `${family}${style && !/^regular$/i.test(style) ? ` ${style}` : ''}` : '';

  return {
    id,
    name: displayName || fileName.replace(/\.(ttf|otf|woff2?|ttc|otc)$/i, ''),
    fileName,
    fileSize,
    sourceFormat,
    color: color ? { palettes: color.palettes, glyphCount: color.layers.size } : null,
    fontObj: parsedFont,
    buffer,
    glyphs,
    originalCount: glyphs.length,
  };
};

