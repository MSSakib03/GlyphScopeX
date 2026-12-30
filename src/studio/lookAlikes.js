// Letters readers easily take for each other, by script: only those that surely are (they differ by a dot, a small stroke or an opening).

const ALIKE = {
  Beng: 'বর ঘয যষ ডড় ঢঢ় যয় খথ',
  Deva: 'घध भम बव डङ डड़ ढढ़ पष थय',
  Latn: 'Il1 O0 S5 B8 Z2 ce ao hn uv ij',
  Cyrl: 'шщ ий её ЗЭ О0 З3 цщ',
  Grek: 'νυ οσ ΟΘ Ο0 ιί',
  Arab: 'بتث جحخ دذ رز سش صض طظ عغ فق',
  Hebr: 'דר הח וז ון בכ םס גנ',
  Thai: 'กถภ คด ดต ชซ ฎฏ ผฝ พฟ บป ขฃ',
  Guru: 'ਸਮ ਪਧ',
  Gujr: 'ઘધ ડઙ',
  Taml: 'எஏ ஒஓ',
  Telu: 'పఫ దధ డఢ',
  Knda: 'ದಧ ಡಢ ಪಫ',
  Mlym: 'എഏ ഒഓ',
  Hira: 'ぬめ るろ はほ さき わね',
  Kana: 'シツ ソン ウワ クケ',
  Hani: '己已 土士 未末 日曰 人入',
};
const WHOLE = { '\u09A1\u09BC': '\u09DC', '\u09A2\u09BC': '\u09DD', '\u09AF\u09BC': '\u09DF', '\u0921\u093C': '\u095C', '\u0922\u093C': '\u095D' }; // letter and dot → the character for both, which a font can have instead
const lettersIn = (s) => s.normalize('NFC').match(/\P{M}\p{Mn}?/gu) || [];
/** Two letters of the Latin script side by side can look like a third one. */
const RUNS = { Latn: [['m', 'rn'], ['d', 'cl'], ['w', 'vv']] };

/**
 * The sets of look-alikes a font can show: those of its scripts with at least two of the letters in it.
 * @param {(text: string) => string[]} lacking  what the font cannot write of a text (proofTexts.js `writerOf`)
 * @returns {string[][]}
 */
export const lookAlikes = (script, lacking) => {
  const scripts = script === 'Hira' || script === 'Kana' ? ['Hira', 'Kana'] : [script]; const ok = (s) => !lacking(s).length || (!!WHOLE[s] && !lacking(WHOLE[s]).length);
  return scripts.flatMap(s => [...(ALIKE[s] || '').split(' ').filter(Boolean).map(lettersIn), ...(RUNS[s] || [])]).map(set => set.filter(ok)).filter(set => set.length > 1);
};

/** The grey (0 to 255) that stands out from its paper as much as `ratio` to 1, as the web's rules for contrast count it. @param {boolean} dark  light text on black */
export const greyFor = (ratio, dark = false) => {
  const light = dark ? ratio * 0.05 - 0.05 : 1.05 / ratio - 0.05; const l = Math.max(0, Math.min(1, light)); const v = l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055;
  return Math.round(v * 255);
};
