// Split a line of text into runs of one script each, so every run can be shaped with the
// right HarfBuzz shaper ("A বাংলা" shaped as one Latin run would leave the Bengali unshaped).
// Spaces, digits and punctuation (Common / Inherited script) stay with the run around them.

const SCRIPTS = [
  ['Latin', /\p{Script=Latin}/u],
  ['Greek', /\p{Script=Greek}/u],
  ['Cyrillic', /\p{Script=Cyrillic}/u],
  ['Armenian', /\p{Script=Armenian}/u],
  ['Hebrew', /\p{Script=Hebrew}/u, true],
  ['Arabic', /\p{Script=Arabic}/u, true],
  ['Syriac', /\p{Script=Syriac}/u, true],
  ['Thaana', /\p{Script=Thaana}/u, true],
  ['Nko', /\p{Script=Nko}/u, true],
  ['Samaritan', /\p{Script=Samaritan}/u, true],
  ['Mandaic', /\p{Script=Mandaic}/u, true],
  ['Adlam', /\p{Script=Adlam}/u, true],
  ['HanifiRohingya', /\p{Script=Hanifi_Rohingya}/u, true],
  ['MendeKikakui', /\p{Script=Mende_Kikakui}/u, true],
  ['Devanagari', /\p{Script=Devanagari}/u],
  ['Bengali', /\p{Script=Bengali}/u],
  ['Gurmukhi', /\p{Script=Gurmukhi}/u],
  ['Gujarati', /\p{Script=Gujarati}/u],
  ['Oriya', /\p{Script=Oriya}/u],
  ['Tamil', /\p{Script=Tamil}/u],
  ['Telugu', /\p{Script=Telugu}/u],
  ['Kannada', /\p{Script=Kannada}/u],
  ['Malayalam', /\p{Script=Malayalam}/u],
  ['Sinhala', /\p{Script=Sinhala}/u],
  ['Thai', /\p{Script=Thai}/u],
  ['Lao', /\p{Script=Lao}/u],
  ['Tibetan', /\p{Script=Tibetan}/u],
  ['Myanmar', /\p{Script=Myanmar}/u],
  ['Georgian', /\p{Script=Georgian}/u],
  ['Hangul', /\p{Script=Hangul}/u],
  ['Ethiopic', /\p{Script=Ethiopic}/u],
  ['Khmer', /\p{Script=Khmer}/u],
  ['Mongolian', /\p{Script=Mongolian}/u],
  ['Javanese', /\p{Script=Javanese}/u],
  ['Balinese', /\p{Script=Balinese}/u],
  ['Sundanese', /\p{Script=Sundanese}/u],
  ['Chakma', /\p{Script=Chakma}/u],
  ['TaiTham', /\p{Script=Tai_Tham}/u],
  ['Cherokee', /\p{Script=Cherokee}/u],
  ['CanadianAboriginal', /\p{Script=Canadian_Aboriginal}/u],
  ['Tifinagh', /\p{Script=Tifinagh}/u],
  // Chinese and Japanese mix Han with kana in one run
  ['CJK', /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Bopomofo}]/u],
];

// Every other script, as Unicode names them; made into patterns when one is first met.
// A browser with older Unicode data skips the names it doesn't know.
const MORE = 'Ahom Anatolian_Hieroglyphs Avestan Bamum Bassa_Vah Batak Bhaiksuki Brahmi Braille Buginese Buhid Carian Caucasian_Albanian Cham Chorasmian Coptic Cuneiform Cypriot Cypro_Minoan Deseret Dives_Akuru Dogra Duployan Egyptian_Hieroglyphs Elbasan Elymaic Garay Glagolitic Gothic Grantha Gunjala_Gondi Gurung_Khema Hanunoo Hatran Imperial_Aramaic Inscriptional_Pahlavi Inscriptional_Parthian Kaithi Kawi Kayah_Li Kharoshthi Khitan_Small_Script Khojki Khudawadi Kirat_Rai Lepcha Limbu Linear_A Linear_B Lisu Lycian Lydian Mahajani Makasar Manichaean Marchen Masaram_Gondi Medefaidrin Meetei_Mayek Meroitic_Cursive Meroitic_Hieroglyphs Miao Modi Mro Multani Nabataean Nag_Mundari Nandinagari New_Tai_Lue Newa Nushu Nyiakeng_Puachue_Hmong Ogham Ol_Chiki Ol_Onal Old_Hungarian Old_Italic Old_North_Arabian Old_Permic Old_Persian Old_Sogdian Old_South_Arabian Old_Turkic Old_Uyghur Osage Osmanya Pahawh_Hmong Palmyrene Pau_Cin_Hau Phags_Pa Phoenician Psalter_Pahlavi Rejang Runic Saurashtra Sharada Shavian Siddham SignWriting Sogdian Sora_Sompeng Soyombo Sunuwar Syloti_Nagri Tagalog Tagbanwa Tai_Le Tai_Viet Takri Tangsa Tangut Tirhuta Todhri Toto Tulu_Tigalari Ugaritic Vai Vithkuqi Wancho Warang_Citi Yezidi Yi Zanabazar_Square';
let more = null;
const moreScripts = () => (more ||= MORE.split(' ').flatMap((name) => { try { return [[name, new RegExp(`\\p{Script=${name}}`, 'u')]]; } catch { return []; } }));
const NO_SCRIPT = /[\p{Script=Common}\p{Script=Inherited}\p{Script=Unknown}]/u;
// The blocks Unicode keeps for right-to-left scripts
const inRtlBlock = (cp) => (cp >= 0x10800 && cp <= 0x10FFF) || (cp >= 0x1E800 && cp <= 0x1EFFF);

export const scriptOf = (ch) => {
  if (NO_SCRIPT.test(ch)) return null; // joins its neighbour
  for (const [name, re, rtl] of SCRIPTS) if (re.test(ch)) return { name, rtl: !!rtl };
  const rtl = inRtlBlock(ch.codePointAt(0));
  for (const [name, re] of moreScripts()) if (re.test(ch)) return { name, rtl };
  return { name: 'Other', rtl };
};

/**
 * @returns {{ text: string, start: number, rtl: boolean, level: number }[]} runs in logical
 *          order; `start` is the UTF-16 offset of the run in `text` and `level` its bidi level.
 */
/** A paragraph's direction: that of its first letter with a direction, as in the Unicode bidi rules. */
export const isRtlParagraph = (text) => {
  for (const ch of String(text)) { const s = scriptOf(ch); if (s) return s.rtl; }
  return false;
};

/** `paragraphRtl`: the direction of the whole paragraph, for a line that wrapping cut out of it. */
export const splitScriptRuns = (text, paragraphRtl) => {
  const runs = [];
  let current = null;
  let offset = 0;
  for (const ch of String(text)) {
    const script = scriptOf(ch);
    if (!current) {
      current = { text: ch, start: offset, script: script?.name ?? null, rtl: script?.rtl ?? false };
    } else if (script && current.script && script.name !== current.script) {
      runs.push(current);
      current = { text: ch, start: offset, script: script.name, rtl: script.rtl };
    } else {
      current.text += ch;
      if (script && !current.script) { current.script = script.name; current.rtl = script.rtl; }
    }
    offset += ch.length;
  }
  if (current) runs.push(current);

  // Spaces and punctuation between a left-to-right and a right-to-left run follow the line's
  // own direction (the direction of its first script), as in the Unicode bidi rules
  const baseRtl = typeof paragraphRtl === 'boolean' ? paragraphRtl : (runs.find(r => r.script)?.rtl ?? false);
  for (let i = 0; i < runs.length - 1; i++) {
    const a = runs[i];
    const b = runs[i + 1];
    if (a.rtl === b.rtl || a.rtl === baseRtl) continue;
    const tail = movableTail(a.text);
    if (!tail || tail.length === a.text.length) continue;
    a.text = a.text.slice(0, -tail.length);
    b.text = tail + b.text;
    b.start -= tail.length;
  }
  // ...and so do those at the very end of the line
  const last = runs[runs.length - 1];
  if (last && last.rtl !== baseRtl) {
    const tail = movableTail(last.text);
    if (tail && tail.length < last.text.length) {
      last.text = last.text.slice(0, -tail.length);
      runs.push({ text: tail, start: last.start + last.text.length, script: null, rtl: baseRtl });
    }
  }

  // Numbers inside right-to-left text still read left to right
  const out = [];
  for (const run of runs) {
    if (!run.rtl || !NUMBER.test(run.text)) { out.push({ text: run.text, start: run.start, rtl: run.rtl, level: run.rtl ? 1 : (baseRtl ? 2 : 0) }); continue; }
    let pos = 0;
    // Digits count as Arabic numbers only after an Arabic-script letter; before it they are
    // ordinary numbers that keep their signs ("50% خصم")
    const firstArabic = ARABIC_LETTER_SCRIPTS.has(run.script) ? run.text.search(ARABIC_LETTER) : -1;
    const matches = firstArabic < 0
      ? [...run.text.matchAll(NUMBERS)]
      : [...run.text.slice(0, firstArabic).matchAll(NUMBERS),
        ...[...run.text.slice(firstArabic).matchAll(ARABIC_NUMBERS)].map(m => Object.assign(m, { index: m.index + firstArabic }))];
    for (const m of matches) {
      if (m.index > pos) out.push({ text: run.text.slice(pos, m.index), start: run.start + pos, rtl: true, level: 1 });
      out.push({ text: m[0], start: run.start + m.index, rtl: false, level: 2 });
      pos = m.index + m[0].length;
    }
    if (pos < run.text.length) out.push({ text: run.text.slice(pos), start: run.start + pos, rtl: true, level: 1 });
  }
  return out;
};

// Trailing spaces and punctuation; combining marks are left with the letter they belong to
const MOVABLE_TAIL = /[\p{White_Space}\p{P}\p{S}]+$/u;
const OPENERS = { ')': '(', ']': '[', '}': '{', '»': '«', '›': '‹' };
/** The trailing neutrals of a run that may move to the next run; a bracket that closes one opened in the run stays with it. */
const movableTail = (text) => {
  const m = text.match(MOVABLE_TAIL);
  if (!m) return '';
  const open = [];
  for (const ch of text.slice(0, -m[0].length)) {
    if (Object.values(OPENERS).includes(ch)) open.push(ch);
    else if (OPENERS[ch] && open[open.length - 1] === OPENERS[ch]) open.pop();
  }
  // Everything up to the last bracket that closes one opened in the run stays
  let keep = 0;
  let pos = 0;
  for (const ch of m[0]) {
    pos += ch.length;
    if (OPENERS[ch] && open.includes(OPENERS[ch])) {
      while (open.length && open.pop() !== OPENERS[ch]);
      keep = pos;
    }
  }
  return m[0].slice(keep);
};
// A number: digits, with one separator between digits (1,234.5, 12:30, 3-4 or the Arabic ١٢٫٥),
// and the percent, currency and degree signs that the Unicode bidi rules keep with it (50%, ₪50)
// Digits that read left to right; N'Ko and Adlam digits are right-to-left letters in the bidi rules
const D = '(?![\\u07C0-\\u07C9\\u{1E950}-\\u{1E959}])\\p{Nd}';
const NUMBER = new RegExp(D, 'u');
const NUMBERS = new RegExp(`[\\p{Sc}%\\u066A\\u2030\\u2031\\u00B0#]*(?:${D})+(?:[.,:/+\\-\\u2212\\u00A0\\u066B\\u066C](?:${D})+)*[\\p{Sc}%\\u066A\\u2030\\u2031\\u00B0]*`, 'gu');
// After Arabic-script letters digits are Arabic numbers: only a separator joins them, and
// signs (%, $, +, -) stay on their own (Unicode bidi rules W2, W4, W5)
const ARABIC_LETTER_SCRIPTS = new Set(['Arabic', 'Syriac', 'Thaana']);
// Letters only: the Arabic digits, ٪ and separators (٫ ٬) are Arabic-script characters too
const ARABIC_LETTER = /(?=\p{L})[\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}]/u;
const ARABIC_NUMBERS = new RegExp(`(?:${D})+(?:[.,:/\\u00A0\\u066B\\u066C](?:${D})+)*`, 'gu');

/**
 * Put runs in the order they are drawn from left to right, using each run's bidi level
 * (0 left to right, 1 right to left, 2 left to right inside right-to-left text): from the
 * highest level down to 1, every stretch of runs at that level or above is reversed.
 */
export const visualRunOrder = (runs) => {
  if (runs.length < 2) return runs;
  const level = (r) => r.level ?? (r.rtl ? 1 : 0);
  const out = [...runs];
  const max = Math.max(...out.map(level));
  for (let lvl = max; lvl >= 1; lvl--) {
    let i = 0;
    while (i < out.length) {
      if (level(out[i]) < lvl) { i++; continue; }
      let j = i;
      while (j < out.length && level(out[j]) >= lvl) j++;
      out.splice(i, j - i, ...out.slice(i, j).reverse());
      i = j;
    }
  }
  return out;
};
