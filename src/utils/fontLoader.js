// Reading font files: decoding containers (WOFF, WOFF2, TTC/OTC) and parsing each face
// into the app's font entry (glyph list, names, ligature sources, colour layers).

import { buildGlyphSources, SOURCE_KINDS } from './ligatures';
import { glyphCodes, mainCode } from './codepoints';
import { isWoff2 } from './woff2';
import {
  toHex, isWoff, woffToSfnt, isFontCollection, extractCollectionFaces, readColorFont, parseFontBuffer,
  getFontFamilyName, getFontName, checkSfntStructure, capAndXHeight,
} from './utils';

const PIECE_MS = 12; // how long the glyphs are read before the page gets its turn

export const yieldToBrowser = () => new Promise(resolve => setTimeout(resolve, 0));
export const fileExtension = (name) => name.split('.').pop().toLowerCase();

// The control characters have no names of their own in Unicode, only these aliases
const CONTROLS = ['Null', 'Start of Heading', 'Start of Text', 'End of Text', 'End of Transmission', 'Enquiry', 'Acknowledge', 'Alert', 'Backspace', 'Character Tabulation', 'Line Feed', 'Line Tabulation', 'Form Feed', 'Carriage Return', 'Shift Out', 'Shift In', 'Data Link Escape', 'Device Control One', 'Device Control Two', 'Device Control Three', 'Device Control Four', 'Negative Acknowledge', 'Synchronous Idle', 'End of Transmission Block', 'Cancel', 'End of Medium', 'Substitute', 'Escape', 'Information Separator Four', 'Information Separator Three', 'Information Separator Two', 'Information Separator One'];
const CONTROLS_1 = ['Delete', 'Padding Character', 'High Octet Preset', 'Break Permitted Here', 'No Break Here', 'Index', 'Next Line', 'Start of Selected Area', 'End of Selected Area', 'Character Tabulation Set', 'Character Tabulation with Justification', 'Line Tabulation Set', 'Partial Line Forward', 'Partial Line Backward', 'Reverse Line Feed', 'Single Shift Two', 'Single Shift Three', 'Device Control String', 'Private Use One', 'Private Use Two', 'Set Transmit State', 'Cancel Character', 'Message Waiting', 'Start of Guarded Area', 'End of Guarded Area', 'Start of String', 'Single Graphic Character Introducer', 'Single Character Introducer', 'Control Sequence Introducer', 'String Terminator', 'Operating System Command', 'Privacy Message', 'Application Program Command'];
/** The name of a control character (U+0000–001F, U+007F–009F), or undefined. */
export const controlName = (cp) => CONTROLS[cp] ?? CONTROLS_1[cp - 0x7F];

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
  const parsedFont = parseFontBuffer(buffer); await yieldToBrowser();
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
  await yieldToBrowser();
  let color = null;
  try { color = readColorFont(parsedFont); } catch (e) { console.warn('COLR/CPAL read failed', e); }

  const glyphs = [];
  const total = parsedFont.glyphs.length;
  for (let i = 0; i < total;) {
    for (const until = performance.now() + PIECE_MS; i < total && performance.now() < until; i++) {
      const glyph = parsedFont.glyphs.get(i);
      // A glyph can be mapped from several code points: show it under one outside the Private Use Area
      // (fi is both U+F001 and U+FB01), and never show .notdef as a character
      const codes = i === 0 ? [] : glyphCodes(glyph);
      const unicode = i === 0 ? undefined : mainCode(glyph, parsedFont);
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
        unicodeName: (hexStr && (unicodeNames(hexStr) || controlName(unicode)))
          || (source ? `${SOURCE_KINDS[source.kind]} ${source.seq}${source.feature ? ` (${source.feature})` : ''}` : null)
          || glyph.name || (hexStr ? 'Unnamed' : `Glyph ${i}`),
        hex: hexStr ? `U+${hexStr}` : 'No Unicode',
        fontMetrics,
        ...(color?.layers.has(i) ? { colorLayers: color.layers.get(i), palettes: color.palettes } : {}),
      });
    }
    if (i < total) await yieldToBrowser();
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

