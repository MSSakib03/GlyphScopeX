// What CLDR's exemplar lists leave out though every text of a language needs it. Used by
// build-languages.mjs, and by the tests, which check that languages.json has it all.

/** Letters CLDR lists only as auxiliary, or not at all (some stand in its own names of the months: ॅ of Kuvi, ऑ and ॒ of Sindhi). */
export const MAIN_TOO = {
  ur: '\u06BA\u0622\u0623\u0624\u0626\u06C2\u06D3\u064B\u064C\u064D\u064E\u064F\u0650\u0651\u0652\u0670\u06C3\u0629', ug: '\u0626', hy: '\u0587',
  ks: '\u0626\u064E\u064F\u0650\u0654\u0655\u0656\u0657\u065F', sd: '\u0626', ps: '\u06C0\u06D2', ckb: '\u06BE', as: '\u09CE', mr: '\u0931\u0901',
  // the noon and the lam with a small tah of Shahmukhi (Unicode L2/19-111R, table 1)
  'pa-Arab': '\u0768\u08C7',
  bho: 'अआइईउऊऋएऐओऔ', mai: 'अआइईउऊऋएऐओऔ\u0901\u0943\u094D', raj: 'आइईउऊऋएऐओऔ', bgc: '\u0902', 'kxv-Deva': '\u0911\u0949\u0945\u093C', 'sd-Deva': '\u0911\u0952',
  // the vowel signs, anusvara, visarga, virama and the six chillu letters
  ml: '\u0D02\u0D03\u0D3E\u0D3F\u0D40\u0D41\u0D42\u0D43\u0D46\u0D47\u0D48\u0D4A\u0D4B\u0D4C\u0D4D\u0D57\u0D7A\u0D7B\u0D7C\u0D7D\u0D7E\u0D7F',
  km: '\u17CC\u17CE\u17CF\u17D1\u17D7', bo: '\u0F71', dz: '\u0F4A\u0F4C\u0F71\u0F7D\u0F84', syr: '\u0308',
  so: 'aeiou', ky: 'вфцщъь', sah: 'вежзфцшщъьюяё', 'uz-Cyrl': 'цъь',
};
/** Letters with a dot below that a language writes and its lists leave out. */
export const SEQS_TOO = { hi: 'क़ ख़ ग़ ज़ ड़ ढ़ फ़', bho: 'ड़ ढ़', mai: 'ड़ ढ़', xnr: 'ड़ ढ़' };
/** Signs: the tsheg between Tibetan syllables and the shad, dandas, the Ethiopic comma, the Sindhi ampersand, its comma and semicolon,
 * and the eastern digits, which chapter 9 of the Unicode Standard gives Sindhi (CLDR has the others). */
export const SIGNS_TOO = {
  bo: '\u0F0B\u0F0C\u0F0D\u0F0E', dz: '\u0F0B\u0F0C\u0F0D\u0F0E', ti: '\u1363', sd: '\u06FD\u2E41\u204F\u06F0\u06F1\u06F2\u06F3\u06F4\u06F5\u06F6\u06F7\u06F8\u06F9', be: '’',
  ...Object.fromEntries(['bho', 'brx', 'mai', 'pa', 'raj', 'sa', 'xnr'].map(l => [l, '\u0964\u0965'])),
};
/** The script's own digits (CLDR's native numbering system) where the exemplar list has only 0-9 or no zero. */
export const DIGIT_ZERO = {
  sd: 0x660, lrc: 0x6F0, mzn: 0x6F0, 'pa-Arab': 0x6F0, ccp: 0x11136, km: 0x17E0, th: 0xE50, lo: 0xED0, gu: 0xAE6,
  brx: 0x966, doi: 0x966, mai: 0x966, 'ks-Deva': 0x966, 'sd-Deva': 0x966, 'kxv-Deva': 0x966, 'kxv-Orya': 0xB66, 'kxv-Telu': 0xC66,
};
/** The characters added to the letters, and those added to the signs of a locale. */
export const additionsFor = (loc) => {
  const zero = DIGIT_ZERO[loc];
  return { letters: [...(MAIN_TOO[loc] || '')], signs: [...(SIGNS_TOO[loc] || ''), ...(zero ? Array.from({ length: 10 }, (_, i) => String.fromCodePoint(zero + i)) : [])], seqs: SEQS_TOO[loc]?.normalize('NFD').split(' ') || [] };
};
