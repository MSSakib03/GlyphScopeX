// Vowel signs as a shaper sets them. A sign that is written before its letter is typed after it (ক + ি), and one written on both
// sides is typed as one character (ো): by the time ligatures are looked for the first stands in front, and the second is in two
// pieces, wherever the font has them (ে + ক + া). A rule made from the typed text has to name them like that, or it never acts.

import { SCRIPT_BY_ID, scriptOf } from './scripts';

// signs that stand before their letter, as HarfBuzz sets them (Myanmar's and Khmer's ra after a letter among them)
const BEFORE = new Set(('093F 094E 09BF 09C7 09C8 0A3F 0ABF 0B47 0BC6 0BC7 0BC8 0D46 0D47 0D48 0DD9 0DDB 1031 103C 1084 17C1 17C2 17C3 1A6E 1A6F 1A70 1A71 1A72 1B3E 1B3F 1BA6 A9BA A9BB AAEB AAEE '
  + '110B1 111B4 111CE 114B1 114B9 115B0 115B8 115B9 11436 11347 11348 113C2 11935 11937 119D2 119E4 116AE 1182D 1112C 11F3E 11F3F').split(' ').map(h => parseInt(h, 16)));
// the vowels of Khmer on both sides: their left part is a sign of its own, the right part keeps the glyph
const KHMER = new Set([0x17BE, 0x17BF, 0x17C0, 0x17C4, 0x17C5]); const KHMER_E = 0x17C1;
/** A sign in the pieces a font has for it: ো → ে া. */
const piecesOf = (cp, has) => {
  if (KHMER.has(cp)) return has(KHMER_E) ? [KHMER_E, cp] : [cp];
  const all = [...String.fromCodePoint(cp).normalize('NFD')]; if (all.length < 2) return [cp];
  const last = all.pop().codePointAt(0); const rest = [...all.join('').normalize('NFC')]; if (rest.length !== 1 || !has(last)) return [cp];
  const first = rest[0].codePointAt(0); const more = piecesOf(first, has); return more.length > 1 || has(first) ? [...more, last] : [cp];
};
const isSign = (cp) => /\p{M}/u.test(String.fromCodePoint(cp));
/**
 * Characters as they stand once a shaper has set them.
 * @param {number[]} cps  as typed; other things (glyphs without a character) may stand among them
 * @param {(cp: number) => boolean} has  whether the font has a character
 * @param {{ move?: boolean }} o  move: false before the signs are put in their places
 */
export const asSet = (cps, has, { move = true } = {}) => {
  const all = cps.flatMap(cp => (typeof cp === 'number' && isSign(cp) && SCRIPT_BY_ID[scriptOf(cp)]?.dir === 'ltr' ? piecesOf(cp, has) : [cp])); const same = all.length === cps.length;
  if (!move) return same ? cps : all; const first = all.findIndex(cp => !BEFORE.has(cp)); const front = all.filter((cp, i) => i > first && BEFORE.has(cp)); if (first < 0 || !front.length) return same ? cps : all;
  return [...all.slice(0, first), ...front.reverse(), ...all.slice(first).filter(cp => !BEFORE.has(cp))];
};
