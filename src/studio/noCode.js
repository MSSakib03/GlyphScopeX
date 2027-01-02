// Letters with marks that Unicode has no code for (engine/sequenceLetters.js), where characters are added: what is said of them, and what a typed text brings.

import { putGlyph } from '../fontlab/engine/edits';
import { dotlessFor, makeSequenceLetters, noCodeLetters } from '../fontlab/engine/sequenceLetters';
import { parseGlyphList } from './glyphSets';

/** Of one, of several. */
export const NO_CODE = ['has no code of its own: it becomes a glyph made of its parts, with its rule.', 'have no code of their own: each becomes a glyph made of its parts, with its rule.'];

/** What typed text adds to a font: { list: glyphs as parseGlyphList has them (with the ı that i̋ stands on), noCode: its letters without a code, fresh: those not in the font yet }. */
export const typedGlyphs = (text, project) => {
  const noCode = noCodeLetters(text); const list = parseGlyphList([text, ...dotlessFor(noCode).map(cp => `U+${cp.toString(16).padStart(4, '0')}`)].join(' '), project); if (!noCode.length) return { list, noCode, fresh: [] };
  const full = list.reduce((p, it) => putGlyph(p, { name: it.name, unicodes: it.unicodes }).project, project); return { list, noCode, fresh: makeSequenceLetters(full, noCode, { wait: true }).made.map(x => x.text) };
};
/** The typed glyphs put in the font. */
export const withTyped = (p, list, noCode = []) => { const q = list.reduce((acc, it) => putGlyph(acc, { name: it.name, unicodes: it.unicodes }).project, p); return noCode.length ? makeSequenceLetters(q, noCode, { wait: true }).project : q; };
