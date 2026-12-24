// Building new font files: subsets, static instances, licence checks.
// HarfBuzz (keeps every OpenType feature) with an opentype.js fallback (outlines only).

import { createSubset, getVariedGlyph, renameSfnt, getEmbeddingPermissions, codesOf } from './utils';
import { symbolCode } from './codepoints';

/** 'OTTO' = CFF outlines (→ .otf), otherwise TrueType (→ .ttf) */
export const isCffData = (buffer) => new DataView(buffer).getUint32(0) === 0x4F54544F;

// "0980 - 09FF" → "0980-09FF", so a range with spaces stays one token
const rangeTokens = (ranges) => (ranges || '').replace(/\s*(-|–|\.\.)\s*/g, '$1').split(/[\s,;]+/).filter(Boolean)
  .map(token => ({ token, m: /^(?:u\+)?([0-9a-f]{1,6})(?:(?:-|–|\.\.)(?:u\+)?([0-9a-f]{1,6}))?$/i.exec(token) }));
/** The parts of typed ranges that are not code points or ranges, to tell the person about ("0980-09FG"). */
export const badRangeTokens = (ranges) => rangeTokens(ranges).filter(t => !t.m).map(t => t.token);

/**
 * Code points from typed text plus ranges such as "0980-09FF, U+0041".
 * With `available` (the font's own code points), ranges keep just those, however wide the
 * range; without it, each range is limited to its first 0x30000 code points. Parts that are not
 * a range are left out (see badRangeTokens).
 */
export const parseSubsetCodePoints = (text, ranges, available = null, symbolMap = false) => {
  const cps = new Set();
  // Keep the spaces of real text (a subset for "Hello world" needs U+0020), but skip line
  // breaks and tabs, and ignore text that is only whitespace.
  const chars = Array.from(text || '');
  if (chars.some(ch => ch.trim())) chars.forEach((ch) => {
    if (/[\n\r\t]/.test(ch)) return;
    const cp = ch.codePointAt(0); const other = symbolMap && !available?.has(cp) ? symbolCode(cp) : undefined;
    cps.add(available?.has(other) ? other : cp);
  });
  rangeTokens(ranges).forEach(({ m }) => {
    if (!m) return;
    const a = parseInt(m[1], 16);
    const b = m[2] ? parseInt(m[2], 16) : a;
    const lo = Math.min(a, b);
    const hi = Math.min(Math.max(a, b), 0x10FFFF);
    if (available) available.forEach(c => { if (c >= lo && c <= hi) cps.add(c); });
    else for (let c = lo; c <= hi && c - lo < 0x30000; c++) cps.add(c);
  });
  return cps;
};

/** Every code point mapped to these glyph entries. */
export const codepointsOfGlyphs = (glyphs) => {
  const cps = new Set();
  glyphs.forEach(g => codesOf(g).forEach(c => cps.add(c)));
  return cps;
};

/** What the font's licence (OS/2 fsType) says against this kind of action. */
export const getLicenseProblems = (font, kind) => {
  const perm = getEmbeddingPermissions(font);
  const problems = [];
  if (perm.restricted) problems.push('its licence restricts embedding (fsType: Restricted License)');
  if (kind === 'subset' && perm.noSubsetting) problems.push('it may not be subsetted (fsType: No subsetting)');
  if (perm.bitmapOnly) problems.push('it may only be embedded as bitmaps');
  return problems;
};

/**
 * Subset (and optionally instance) a font.
 * @param {object} p
 * @param {ArrayBuffer} p.buffer      the original sfnt
 * @param {object} p.font             its opentype.js font (for the fallback)
 * @param {Set<number>} p.unicodes
 * @param {Set<number>} [p.glyphIds]
 * @param {object|null} [p.pin]       axis values: makes a static instance
 * @param {boolean} [p.dropHinting]
 * @param {{family: string, style: string}} [p.names]  names for an instance
 * @param {object} [p.fallback]       opentype.js fallback: { coords, styleName, familySuffix }
 * @returns {Promise<{ sfnt: ArrayBuffer, engine: 'HarfBuzz' | 'basic' }>}
 */
export const buildSubset = async ({ buffer, font, unicodes, glyphIds = new Set(), pin = null, dropHinting = false, names = null, fallback = {} }) => {
  try {
    const { subsetFont } = await import('./hb');
    let sfnt = await subsetFont(buffer, { unicodes, glyphIds, pin, dropHinting });
    if (pin && names) sfnt = renameSfnt(sfnt, names.family, names.style);
    return { sfnt, engine: 'HarfBuzz' };
  } catch (hbError) {
    console.warn('HarfBuzz subset failed, falling back to opentype.js', hbError);
    const indices = new Set(glyphIds);
    for (let i = 0; i < font.glyphs.length; i++) {
      const g = font.glyphs.get(i);
      if ((g.unicodes || []).some(c => unicodes.has(c))) indices.add(i);
    }
    const coords = fallback.coords || pin;
    const sfnt = createSubset(font, indices, {
      getGlyph: (i) => (coords ? getVariedGlyph(font, font.glyphs.get(i), coords) : font.glyphs.get(i)),
      styleName: fallback.styleName,
      ...(fallback.familySuffix !== undefined ? { familySuffix: fallback.familySuffix } : {}),
    }).toArrayBuffer();
    return { sfnt, engine: 'basic' };
  }
};
