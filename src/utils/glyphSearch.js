// Searching the glyphs of a font by character, code point or name (the box above the glyph grid).

import { codesOf, hasUnicode, toHex } from './utils';

const PREFIX = /^(u\+|0x|\\u)/;

/** A word that glyph and Unicode names are made of ("hyphen", "letter ka"), so it may be a name or just text. */
const isNameText = (term) => Array.from(term).length > 1 && /^[a-z0-9 ._-]+$/i.test(term) && /[a-z]/i.test(term);

/**
 * The glyphs that match what was typed.
 * @param {object[]} glyphs
 * @param {string} input
 * @param {{ unicode: boolean, character: boolean, name: boolean }} by  what to search by
 * @param {boolean} [asText]  show the letters of a word even where names hold it
 * @returns {{ glyphs: object[], named: boolean }} `named`: names were found for a word whose letters could be meant as well
 */
export const searchGlyphs = (glyphs, input, by, asText = false) => {
  const term = input.trim();
  if (!term) return { glyphs, named: false };
  const found = (list, named = false) => ({ glyphs: list, named });
  const lower = term.toLowerCase();
  const codePoints = Array.from(term);
  const isSingleChar = codePoints.length === 1;
  const hexQuery = lower.replace(PREFIX, '');
  const isHexQuery = /^[0-9a-f]+$/.test(hexQuery);

  // Several hex values ("0041 0042, U+0995") or a code point range ("0041-005A")
  const hexTokens = lower.split(/[\s,;]+/).map(t => t.replace(PREFIX, '')).filter(Boolean);
  // Each side needs 2+ hex digits or a U+ prefix, so words such as "a-f" stay text searches
  const rangeMatch = /^(?:u\+([0-9a-f]{1,6})|([0-9a-f]{2,6}))\s*(?:-|–|\.\.)\s*(?:u\+([0-9a-f]{1,6})|([0-9a-f]{2,6}))$/.exec(lower);
  if (by.unicode && rangeMatch) {
    const a = parseInt(rangeMatch[1] || rangeMatch[2], 16), b = parseInt(rangeMatch[3] || rangeMatch[4], 16);
    const [lo, hi] = a <= b ? [a, b] : [b, a];
    return found(glyphs.filter(g => codesOf(g).some(c => c >= lo && c <= hi)));
  }
  if (by.unicode && hexTokens.length > 1 && hexTokens.every(t => /^[0-9a-f]{2,6}$/.test(t))) {
    const wanted = new Set(hexTokens.map(t => parseInt(t, 16)));
    const list = glyphs.filter(g => codesOf(g).some(c => wanted.has(c)));
    if (list.length) return found(list); // else "bad cafe" is text
  }
  // Treat as hex when prefixed (U+, 0x), all digits, or 4+ hex digits; otherwise "cafe" etc. are words
  const looksLikeHex = isHexQuery && (PREFIX.test(lower) || /^[0-9]+$/.test(hexQuery) || hexQuery.length >= 4);
  // Pasted text: every character it contains ("Hello", "বাংলা")
  const byCharacters = () => {
    const wanted = new Set(codePoints.filter(c => c.trim()).map(c => c.codePointAt(0)));
    // …plus the ligatures / conjuncts / variants that the text can produce ("ক্ষমা" → ক্ষ)
    return glyphs.filter(g => (hasUnicode(g) ? codesOf(g).some(c => wanted.has(c)) : !!g.seq && term.includes(g.seq)));
  };
  const nameText = by.name && isNameText(term);
  if (asText && nameText && by.character) return found(byCharacters(), true);
  if (by.character && codePoints.length > 1 && !looksLikeHex && !nameText) return found(byCharacters());

  // One character typed alone is that character, not every name with an "a" in it
  const byName = by.name && !(isSingleChar && by.character);
  let named = false;
  const list = glyphs.filter(g => {
    // Smart character: a single typed character matches that character exactly
    if (by.character && isSingleChar && hasUnicode(g)) {
      if (codesOf(g).some(c => { const ch = String.fromCodePoint(c); return ch === term || ch.toLowerCase() === lower; })) return true;
    }
    if (by.character && g.seq && g.seq === term) return true;
    if (byName && (g.name?.toLowerCase().includes(lower) || g.unicodeName?.toLowerCase().includes(lower))) { named = true; return true; }
    return !!(by.unicode && isHexQuery && hasUnicode(g) && !(by.character && isSingleChar) && codesOf(g).some(c => toHex(c).toLowerCase().includes(hexQuery)));
  });
  // No name or code holds it: "Hello", "cafe" and "bad" are words, so show their characters
  if (list.length === 0 && by.character && codePoints.length > 1) return found(byCharacters());
  return found(list, named && nameText && by.character);
};
