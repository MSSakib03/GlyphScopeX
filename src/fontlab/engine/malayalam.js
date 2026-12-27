// Malayalam is written in two orthographies, and OpenType has a language tag for each: MAL (traditional) and MLR (reformed). A
// font of the traditional type joins many more letters. Where a text asks for the reformed orthography, those extra ones stay
// apart: their rules act everywhere but in MLR. This follows from the type of the font whenever it is written out, so conjuncts
// added later are held by it too, and nothing is stored.

import { typeOf } from './fontTypes';

/** What both orthographies join: doubled letters and those with their nasal. */
export const REFORMED = 'ക്ക ങ്ക ങ്ങ ച്ച ഞ്ച ഞ്ഞ ട്ട ണ്ട ണ്ണ ത്ത ന്ത ന്ന ന്റ പ്പ മ്പ മ്മ യ്യ ല്ല വ്വ ള്ള റ്റ';
const BOTH = new Set(REFORMED.split(' ')); const JOINS = new Set(['akhn', 'cjct', 'blwf', 'pres', 'blws', 'psts', 'liga', 'half', 'haln']);
const VIRAMA = '\u0D4D'; const LA = '\u0D32'; const SIGN_U = /[\u0D41-\u0D43]$/;
/** The rules of a font; those of the traditional Malayalam orthography alone get `not: 'MLR'`. */
export const inOrthographies = (p, rules) => {
  if (typeOf(p, 'Mlym')?.id !== 'traditional') return rules;
  const chars = new Map(p.glyphs.filter(g => !g.removed && g.unicodes.length).map(g => [g.name, String.fromCodePoint(g.unicodes[0])]));
  return rules.map((r) => {
    if (r.kind !== 'sub' || r.lang || r.not || !JOINS.has(r.feature) || !r.input || r.input.length < 2) return r;
    const parts = r.input.flat().map(n => chars.get(n) || '?'); const text = parts.join('');
    if (!/[\u0D00-\u0D7F]/.test(text) || text === VIRAMA + LA || BOTH.has(text)) return r;
    const whole = !text.includes('?') && text.includes(VIRAMA) && /^[\u0D15-\u0D3A].*[\u0D15-\u0D3A]$/.test(text);
    return SIGN_U.test(text) || (r.feature === 'blwf' && parts[0] === VIRAMA) || whole ? { ...r, not: 'MLR' } : r;
  });
};
