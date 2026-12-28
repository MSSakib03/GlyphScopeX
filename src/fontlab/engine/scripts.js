// Every writing system the Studio knows, in one table: its OpenType tags, direction, how it
// shapes, the proportions a new font starts from, a test line and the letters spacing is set
// against. Which script a character belongs to comes from the browser (\p{Script=…}), so any
// character Unicode knows is placed without a data file.

import { UNICODE_BLOCKS } from '../../blocks';
import { MORE_SCRIPTS } from './moreScripts';
import { perFont } from './perFont';

// Shaping models (what the shaper does and what the font must supply):
//  simple  – letters and marks; ccmp, locl, kern, mark/mkmk, liga
//  arabic  – joining forms (isol/init/medi/fina), rlig, calt, curs, mark/mkmk, right to left
//  hebrew  – marks and right to left
//  indic   – consonant clusters through a virama: nukt, akhn, rphf, blwf, half, pstf, vatu, cjct, pres, abvs, blws, psts, haln
//  use     – the Universal Shaping Engine (Tibetan, Myanmar, Khmer, Balinese, Javanese…): clusters, stacking, pref/blwf/pstf
//  thai    – tall marks stacked above, marks that dodge descenders (Thai, Lao)
//  hangul  – syllables, or jamo composed with ljmo/vjmo/tjmo
//  cjk     – ideographs in an em box; vertical writing (vert, vrt2, vhea, vmtx); halt/palt
//  mongolian – joining forms written top to bottom
// Metrics are in 1000 units: ascender, descender, xHeight, capHeight, lineGap and, where the
// script has one, the headline (matra) height.

const M = (ascender, descender, xHeight, capHeight, extra = {}) => ({ ascender, descender, xHeight, capHeight, lineGap: 0, ...extra });

export const SCRIPTS = [
  // Europe
  { id: 'Latn', name: 'Latin', ot: ['latn'], dir: 'ltr', model: 'simple', metrics: M(800, -200, 500, 700), sample: 'Hamburgefonstiv Ölçü Łódź', space: ['n', 'o', 'H', 'O'] },
  { id: 'Grek', name: 'Greek', ot: ['grek'], dir: 'ltr', model: 'simple', metrics: M(800, -200, 500, 700), sample: 'Αβγδε ζηθικλ μνξοπ', space: ['ν', 'ο', 'Η', 'Ο'] },
  { id: 'Cyrl', name: 'Cyrillic', ot: ['cyrl'], dir: 'ltr', model: 'simple', metrics: M(800, -200, 500, 700), sample: 'Съешь же ещё этих мягких булок', space: ['н', 'о', 'Н', 'О'] },
  { id: 'Armn', name: 'Armenian', ot: ['armn'], dir: 'ltr', model: 'simple', metrics: M(800, -220, 500, 700), sample: 'Բարեւ աշխարհ', space: ['ն', 'ո', 'Ն', 'Ո'] },
  { id: 'Geor', name: 'Georgian', ot: ['geor'], dir: 'ltr', model: 'simple', metrics: M(820, -250, 520, 700), sample: 'გამარჯობა მსოფლიო', space: ['ნ', 'ო'] },
  { id: 'Runr', name: 'Runic', ot: ['runr'], dir: 'ltr', model: 'simple', metrics: M(750, -50, 700, 700), sample: 'ᚠᚢᚦᚨᚱᚲ', space: ['ᛁ', 'ᛟ'] },
  { id: 'Ogam', name: 'Ogham', ot: ['ogam'], dir: 'ltr', model: 'simple', metrics: M(750, -250, 500, 700), sample: '᚛ᚁᚂᚃᚄᚅ᚜', space: ['ᚁ', 'ᚐ'] },
  // Middle East and Africa
  { id: 'Arab', name: 'Arabic', ot: ['arab'], dir: 'rtl', model: 'arabic', metrics: M(850, -400, 450, 700), sample: 'بسم الله الرحمن الرحيم', space: ['ه', 'ب'] },
  { id: 'Hebr', name: 'Hebrew', ot: ['hebr'], dir: 'rtl', model: 'hebrew', metrics: M(800, -250, 550, 650), sample: 'שלום עולם, אבגדהוזחט', space: ['ה', 'ס'] },
  { id: 'Syrc', name: 'Syriac', ot: ['syrc'], dir: 'rtl', model: 'arabic', metrics: M(850, -400, 450, 700), sample: 'ܫܠܡܐ ܥܠܡܐ', space: ['ܐ', 'ܒ'] },
  { id: 'Thaa', name: 'Thaana', ot: ['thaa'], dir: 'rtl', model: 'hebrew', metrics: M(850, -350, 450, 650), sample: 'ދިވެހިބަސް', space: ['ހ', 'ނ'] },
  { id: 'Nkoo', name: "N'Ko", ot: ['nko '], dir: 'rtl', model: 'arabic', metrics: M(850, -350, 500, 700), sample: 'ߒߞߏ ߞߊ߲ߜߍ', space: ['ߊ', 'ߋ'] },
  { id: 'Samr', name: 'Samaritan', ot: ['samr'], dir: 'rtl', model: 'hebrew', metrics: M(800, -250, 550, 650), sample: 'ࠀࠁࠂࠃࠄ', space: ['ࠀ', 'ࠄ'] },
  { id: 'Mand', name: 'Mandaic', ot: ['mand'], dir: 'rtl', model: 'arabic', metrics: M(850, -350, 450, 700), sample: 'ࡀࡁࡂࡃࡄ', space: ['ࡀ', 'ࡄ'] },
  { id: 'Adlm', name: 'Adlam', ot: ['adlm'], dir: 'rtl', model: 'arabic', metrics: M(800, -250, 500, 700), sample: '𞤀𞤣𞤤𞤢𞤥', space: ['𞤢', '𞤮'] },
  { id: 'Ethi', name: 'Ethiopic', ot: ['ethi'], dir: 'ltr', model: 'simple', metrics: M(800, -200, 600, 700), sample: 'ሰላም ለዓለም', space: ['ለ', 'ሀ'] },
  { id: 'Tfng', name: 'Tifinagh', ot: ['tfng'], dir: 'ltr', model: 'simple', metrics: M(750, -100, 650, 650), sample: 'ⴰⵣⵓⵍ ⴼⵍⵍⴰⵡⵏ', space: ['ⵏ', 'ⵓ'] },
  { id: 'Vaii', name: 'Vai', ot: ['vai '], dir: 'ltr', model: 'simple', metrics: M(800, -200, 600, 700), sample: 'ꕙꔤ ꕢꕌ', space: ['ꔀ', 'ꔁ'] },
  { id: 'Bamu', name: 'Bamum', ot: ['bamu'], dir: 'ltr', model: 'simple', metrics: M(800, -200, 600, 700), sample: 'ꚠꚡꚢꚣ', space: ['ꚠ', 'ꚡ'] },
  { id: 'Copt', name: 'Coptic', ot: ['copt'], dir: 'ltr', model: 'simple', metrics: M(800, -200, 500, 700), sample: 'ⲁⲃⲅⲇⲉ', space: ['ⲛ', 'ⲟ'] },
  // South Asia (virama scripts)
  { id: 'Deva', name: 'Devanagari', ot: ['dev2', 'deva'], dir: 'ltr', model: 'indic', virama: 0x094D, vowels: [[0x0904, 0x0914]], consonants: [[0x0915, 0x0939], [0x0958, 0x095F], [0x0978, 0x097F]], metrics: M(900, -350, 520, 650, { headline: 520 }), sample: 'नमस्ते दुनिया क्षत्रज्ञ', space: ['न', 'व'] },
  { id: 'Beng', name: 'Bangla (Bengali)', ot: ['bng2', 'beng'], dir: 'ltr', model: 'indic', virama: 0x09CD, vowels: [[0x0985, 0x0994]], consonants: [[0x0995, 0x09B9], [0x09DC, 0x09DF], [0x09F0, 0x09F1]], metrics: M(850, -300, 520, 650, { headline: 520 }), sample: 'আমার সোনার বাংলা ক্ষ ন্ত স্ত্র', space: ['ক', 'ব'] },
  { id: 'Guru', name: 'Gurmukhi', ot: ['gur2', 'guru'], dir: 'ltr', model: 'indic', virama: 0x0A4D, vowels: [[0x0A05, 0x0A14]], consonants: [[0x0A15, 0x0A39], [0x0A59, 0x0A5E]], metrics: M(880, -330, 520, 650, { headline: 520 }), sample: 'ਸਤਿ ਸ੍ਰੀ ਅਕਾਲ', space: ['ਨ', 'ਗ'] },
  { id: 'Gujr', name: 'Gujarati', ot: ['gjr2', 'gujr'], dir: 'ltr', model: 'indic', virama: 0x0ACD, vowels: [[0x0A85, 0x0A94]], consonants: [[0x0A95, 0x0AB9], [0x0AF9, 0x0AF9]], metrics: M(880, -330, 500, 650), sample: 'નમસ્તે દુનિયા', space: ['ન', 'ગ'] },
  { id: 'Orya', name: 'Odia', ot: ['ory2', 'orya'], dir: 'ltr', model: 'indic', virama: 0x0B4D, vowels: [[0x0B05, 0x0B14]], consonants: [[0x0B15, 0x0B39], [0x0B5C, 0x0B5F], [0x0B71, 0x0B71]], metrics: M(900, -350, 520, 650), sample: 'ନମସ୍କାର ବିଶ୍ୱ', space: ['ନ', 'ଗ'] },
  { id: 'Taml', name: 'Tamil', ot: ['tml2', 'taml'], dir: 'ltr', model: 'indic', virama: 0x0BCD, vowels: [[0x0B85, 0x0B94]], consonants: [[0x0B95, 0x0BB9]], metrics: M(850, -250, 500, 650), sample: 'வணக்கம் உலகம்', space: ['ந', 'ப'] },
  { id: 'Telu', name: 'Telugu', ot: ['tel2', 'telu'], dir: 'ltr', model: 'indic', virama: 0x0C4D, vowels: [[0x0C05, 0x0C14]], consonants: [[0x0C15, 0x0C39], [0x0C58, 0x0C5A]], metrics: M(950, -450, 500, 650), sample: 'నమస్కారం ప్రపంచం', space: ['న', 'ప'] },
  { id: 'Knda', name: 'Kannada', ot: ['knd2', 'knda'], dir: 'ltr', model: 'indic', virama: 0x0CCD, vowels: [[0x0C85, 0x0C94]], consonants: [[0x0C95, 0x0CB9], [0x0CDE, 0x0CDE]], metrics: M(950, -450, 500, 650), sample: 'ನಮಸ್ಕಾರ ಜಗತ್ತು', space: ['ನ', 'ಪ'] },
  { id: 'Mlym', name: 'Malayalam', ot: ['mlm2', 'mlym'], dir: 'ltr', model: 'indic', virama: 0x0D4D, vowels: [[0x0D05, 0x0D14]], consonants: [[0x0D15, 0x0D3A]], metrics: M(850, -300, 500, 650), sample: 'നമസ്കാരം ലോകം', space: ['ന', 'പ'] },
  { id: 'Sinh', name: 'Sinhala', ot: ['sinh'], dir: 'ltr', model: 'use', virama: 0x0DCA, vowels: [[0x0D85, 0x0D96]], consonants: [[0x0D9A, 0x0DC6]], metrics: M(900, -350, 500, 650), sample: 'ආයුබෝවන් ලෝකය', space: ['න', 'ප'] },
  { id: 'Olck', name: 'Ol Chiki', ot: ['olck'], dir: 'ltr', model: 'simple', metrics: M(800, -200, 600, 700), sample: 'ᱚᱞ ᱪᱤᱠᱤ', space: ['ᱚ', 'ᱟ'] },
  { id: 'Limb', name: 'Limbu', ot: ['limb'], dir: 'ltr', model: 'use', metrics: M(850, -300, 520, 650), sample: 'ᤕᤠᤰᤌᤢᤱ', space: ['ᤁ', 'ᤂ'] },
  { id: 'Mtei', name: 'Meetei Mayek', ot: ['mtei'], dir: 'ltr', model: 'use', virama: 0xAAF6, consonants: [[0xABC0, 0xABCD], [0xABD0, 0xABD0], [0xABD2, 0xABDA]], metrics: M(850, -250, 520, 650), sample: 'ꯃꯩꯇꯩ ꯃꯌꯦꯛ', space: ['ꯀ', 'ꯃ'] },
  // Southeast Asia
  { id: 'Thai', name: 'Thai', ot: ['thai'], dir: 'ltr', model: 'thai', consonants: [[0x0E01, 0x0E2E]], metrics: M(950, -300, 500, 650), sample: 'สวัสดีชาวโลก ปู่ ญี่ ฐู', space: ['น', 'อ'] },
  { id: 'Laoo', name: 'Lao', ot: ['lao '], dir: 'ltr', model: 'thai', consonants: [[0x0E81, 0x0EAE]], metrics: M(950, -300, 500, 650), sample: 'ສະບາຍດີ ໂລກ', space: ['ນ', 'ອ'] },
  { id: 'Khmr', name: 'Khmer', ot: ['khmr'], dir: 'ltr', model: 'use', virama: 0x17D2, vowels: [[0x17A3, 0x17B3]], consonants: [[0x1780, 0x17A2]], metrics: M(950, -500, 520, 650), sample: 'សួស្ដី​ពិភពលោក', space: ['ន', 'អ'] },
  { id: 'Mymr', name: 'Myanmar', ot: ['mym2', 'mymr'], dir: 'ltr', model: 'use', virama: 0x1039, vowels: [[0x1023, 0x102A]], consonants: [[0x1000, 0x1021]], metrics: M(1000, -450, 500, 650), sample: 'မင်္ဂလာပါ ကမ္ဘာ', space: ['င', 'ဝ'] },
  { id: 'Bali', name: 'Balinese', ot: ['bali'], dir: 'ltr', model: 'use', virama: 0x1B44, vowels: [[0x1B05, 0x1B12]], consonants: [[0x1B13, 0x1B33]], metrics: M(950, -450, 500, 650), sample: 'ᬳᬸᬦᬶᬩᬮᬶ', space: ['ᬦ', 'ᬳ'] },
  { id: 'Java', name: 'Javanese', ot: ['java'], dir: 'ltr', model: 'use', virama: 0xA9C0, vowels: [[0xA984, 0xA98E]], consonants: [[0xA98F, 0xA9B2]], metrics: M(950, -450, 500, 650), sample: 'ꦲꦏ꧀ꦱꦫꦗꦮ', space: ['ꦤ', 'ꦲ'] },
  { id: 'Sund', name: 'Sundanese', ot: ['sund'], dir: 'ltr', model: 'use', virama: 0x1BAB, vowels: [[0x1B83, 0x1B89]], consonants: [[0x1B8A, 0x1BA0]], metrics: M(900, -350, 500, 650), sample: 'ᮃᮊ᮪ᮞᮛ ᮞᮥᮔ᮪ᮓ', space: ['ᮔ', 'ᮃ'] },
  { id: 'Tglg', name: 'Tagalog (Baybayin)', ot: ['tglg'], dir: 'ltr', model: 'use', metrics: M(800, -250, 520, 650), sample: 'ᜊᜌ᜔ᜊᜌᜒᜈ᜔', space: ['ᜈ', 'ᜀ'] },
  { id: 'Cham', name: 'Cham', ot: ['cham'], dir: 'ltr', model: 'use', metrics: M(900, -350, 500, 650), sample: 'ꨌꩌ', space: ['ꨘ', 'ꨀ'] },
  { id: 'Tavt', name: 'Tai Viet', ot: ['tavt'], dir: 'ltr', model: 'use', metrics: M(900, -300, 500, 650), sample: 'ꪼꪕꪒꪾꪙ', space: ['ꪙ', 'ꪮ'] },
  { id: 'Talu', name: 'New Tai Lue', ot: ['talu'], dir: 'ltr', model: 'use', metrics: M(900, -300, 500, 650), sample: 'ᦟᦲᧅᦺᦑᦟᦹᧉ', space: ['ᦓ', 'ᦀ'] },
  { id: 'Lana', name: 'Tai Tham', ot: ['lana'], dir: 'ltr', model: 'use', virama: 0x1A60, consonants: [[0x1A20, 0x1A4C]], metrics: M(950, -450, 500, 650), sample: 'ᨽᩣᩈᩣ ᩃᩣ᩠ᨶᨶᩣ', space: ['ᨶ', 'ᩋ'] },
  // Central Asia
  { id: 'Tibt', name: 'Tibetan', ot: ['tibt'], dir: 'ltr', model: 'use', consonants: [[0x0F40, 0x0F6C]], metrics: M(800, -700, 500, 650, { headline: 650 }), sample: 'བཀྲ་ཤིས་བདེ་ལེགས།', space: ['ན', 'ཨ'] },
  { id: 'Mong', name: 'Mongolian', ot: ['mong'], dir: 'ttb', model: 'mongolian', metrics: M(880, -120, 500, 700), sample: 'ᠮᠣᠩᠭᠣᠯ ᠪᠢᠴᠢᠭ', space: ['ᠠ', 'ᠨ'] },
  // East Asia
  { id: 'Hani', name: 'Han (Chinese characters)', ot: ['hani'], dir: 'ltr', vertical: true, model: 'cjk', metrics: M(880, -120, 500, 733, { ideographic: true }), sample: '永和九年歲在癸丑', space: ['国', '口'] },
  { id: 'Hira', name: 'Hiragana', ot: ['kana'], dir: 'ltr', vertical: true, model: 'cjk', metrics: M(880, -120, 500, 733, { ideographic: true }), sample: 'いろはにほへと', space: ['の', 'あ'] },
  { id: 'Kana', name: 'Katakana', ot: ['kana'], dir: 'ltr', vertical: true, model: 'cjk', metrics: M(880, -120, 500, 733, { ideographic: true }), sample: 'イロハニホヘト', space: ['ロ', 'ア'] },
  { id: 'Hang', name: 'Hangul', ot: ['hang'], dir: 'ltr', vertical: true, model: 'hangul', metrics: M(880, -120, 500, 733, { ideographic: true }), sample: '다람쥐 헌 쳇바퀴에 타고파', space: ['ㅁ', 'ㅇ'] },
  { id: 'Bopo', name: 'Bopomofo', ot: ['bopo'], dir: 'ltr', vertical: true, model: 'cjk', metrics: M(880, -120, 500, 733, { ideographic: true }), sample: 'ㄅㄆㄇㄈ', space: ['ㄇ', 'ㄛ'] },
  { id: 'Yiii', name: 'Yi', ot: ['yi  '], dir: 'ltr', model: 'cjk', metrics: M(880, -120, 500, 733, { ideographic: true }), sample: 'ꆈꌠꁱꂷ', space: ['ꀀ', 'ꀁ'] },
  // Americas
  { id: 'Cher', name: 'Cherokee', ot: ['cher'], dir: 'ltr', model: 'simple', metrics: M(800, -200, 500, 700), sample: 'ᏣᎳᎩ ᎦᏬᏂᎯᏍᏗ', space: ['Ꮕ', 'Ꭴ'] },
  { id: 'Cans', name: 'Canadian Syllabics', ot: ['cans'], dir: 'ltr', model: 'simple', metrics: M(750, -150, 600, 650), sample: 'ᐃᓄᒃᑎᑐᑦ ᓀᐦᐃᔭᐍᐏᐣ', space: ['ᓀ', 'ᐅ'] },
  { id: 'Osge', name: 'Osage', ot: ['osge'], dir: 'ltr', model: 'simple', metrics: M(800, -200, 500, 700), sample: '𐓏𐓘𐓻𐓘𐓻𐓟', space: ['𐓘', '𐓟'] },
  // Historic scripts and those of smaller communities
  ...MORE_SCRIPTS,
  // Symbols and anything else
  { id: 'Zsym', name: 'Symbols and icons', ot: ['DFLT'], dir: 'ltr', model: 'simple', metrics: M(800, -200, 500, 700), sample: '→ ★ ✓ ☂ ♫', space: [] },
];

export const SCRIPT_BY_ID = Object.fromEntries(SCRIPTS.map(s => [s.id, s]));

const testers = new Map();
const tester = (id) => {
  if (!testers.has(id)) {
    let re = null;
    try { re = new RegExp(`^\\p{Script=${id}}$`, 'u'); } catch { re = null; }
    testers.set(id, re);
  }
  return testers.get(id);
};

const extTesters = new Map();
const extTester = (id) => {
  if (!extTesters.has(id)) { let re = null; try { re = new RegExp(`^\\p{Script_Extensions=${id}}$`, 'u'); } catch { re = null; } extTesters.set(id, re); }
  return extTesters.get(id);
};

const CHECK_ORDER = SCRIPTS.filter(s => s.id !== 'Zsym').map(s => s.id);
// signs shared by an everyday script and rare ones stay with the everyday script
const EVERYDAY = SCRIPTS.filter(s => s.id !== 'Zsym' && !s.rare).map(s => s.id);
const scriptCache = new Map();

let lastScript = 'Latn'; const SHARED = /^[\p{Script=Zyyy}\p{Script=Zinh}]$/u;
/** The script of a code point as an ISO 15924 id from the table ('Zyyy' common, 'Zinh' inherited, 'Zzzz' unknown). */
export const scriptOf = (cp) => {
  if (scriptCache.has(cp)) return scriptCache.get(cp);
  const ch = String.fromCodePoint(cp);
  let id = 'Zzzz';
  // (a character is of one script only, and the next one asked about is mostly of the same: that one is tried first; what all scripts share is of none)
  if (tester(lastScript)?.test(ch)) id = lastScript;
  else if (!SHARED.test(ch)) for (const sid of CHECK_ORDER) { if (tester(sid)?.test(ch)) { id = sid; lastScript = sid; break; } }
  if (id === 'Zzzz') {
    // Marks and signs shared by one or two scripts (Arabic harakat, the Bengali script’s
    // digits) go with the first of them; those many scripts share (dandas, Latin accents) stay common
    const ext = EVERYDAY.filter(sid => extTester(sid)?.test(ch));
    if (ext.length && ext.length <= 2) id = ext[0];
  }
  if (id === 'Zzzz') {
    if (/^\p{Script=Zinh}$/u.test(ch)) id = 'Zinh';
    else if (/^\p{Script=Zyyy}$/u.test(ch)) id = 'Zyyy';
    else if (/^\p{L}$/u.test(ch)) id = 'Other';
  }
  scriptCache.set(cp, id);
  return id;
};

/** The scripts used by a text, most used first (common characters and marks are not counted). */
export const scriptsOfText = (text) => {
  const n = new Map();
  for (const ch of text) {
    const id = scriptOf(ch.codePointAt(0));
    if (SCRIPT_BY_ID[id]) n.set(id, (n.get(id) || 0) + 1);
  }
  return [...n.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
};

/** Every character Unicode assigns to a script (letters, marks, digits and signs), in order. */
export const charactersOfScript = (id, skipBlocks = null) => {
  const re = tester(id);
  if (!re) return [];
  const out = [];
  for (const b of UNICODE_BLOCKS) {
    if (b.start >= 0xE000 && b.start <= 0xF8FF) continue;
    if (skipBlocks?.test(b.name)) continue;
    for (let cp = b.start; cp <= b.end; cp++) if (re.test(String.fromCodePoint(cp))) out.push(cp);
  }
  return out;
};

/** The characters a script shares with others: its harakat, dandas, prolonged sound mark, brackets… */
export const sharedByScript = (id, skipBlocks = null) => {
  const re = extTester(id);
  if (!re) return [];
  const out = [];
  for (const b of UNICODE_BLOCKS) {
    if ((b.start >= 0xE000 && b.start <= 0xF8FF) || skipBlocks?.test(b.name)) continue;
    for (let cp = b.start; cp <= b.end; cp++) { const ch = String.fromCodePoint(cp); if (re.test(ch) && !tester(id).test(ch)) out.push(cp); }
  }
  return out;
};

/** The model's OpenType features, in the order a shaper applies them. */
export const FEATURES_BY_MODEL = {
  simple: ['ccmp', 'locl', 'mark', 'mkmk', 'kern', 'liga', 'calt'],
  arabic: ['ccmp', 'locl', 'isol', 'fina', 'medi', 'init', 'rlig', 'calt', 'liga', 'curs', 'kern', 'mark', 'mkmk'],
  hebrew: ['ccmp', 'locl', 'kern', 'mark', 'mkmk', 'liga'],
  indic: ['locl', 'nukt', 'akhn', 'rphf', 'blwf', 'half', 'pstf', 'vatu', 'cjct', 'pres', 'abvs', 'blws', 'psts', 'haln', 'calt', 'kern', 'dist', 'abvm', 'blwm'],
  use: ['locl', 'ccmp', 'nukt', 'akhn', 'rphf', 'pref', 'rkrf', 'abvf', 'blwf', 'half', 'pstf', 'vatu', 'cjct', 'pres', 'abvs', 'blws', 'psts', 'haln', 'calt', 'liga', 'kern', 'dist', 'abvm', 'blwm'],
  thai: ['ccmp', 'locl', 'kern', 'mark', 'mkmk', 'liga'],
  hangul: ['ccmp', 'ljmo', 'vjmo', 'tjmo', 'locl', 'kern', 'palt', 'vert', 'vrt2'],
  cjk: ['ccmp', 'locl', 'kern', 'palt', 'halt', 'vert', 'vrt2', 'vkrn', 'vpal'],
  mongolian: ['ccmp', 'locl', 'isol', 'init', 'medi', 'fina', 'rlig', 'calt', 'kern', 'mark', 'mkmk', 'vert'],
};

const inRanges = (ranges, cp) => !!ranges?.some(([a, b]) => cp >= a && cp <= b);
/** Whether a code point is one of a script's consonants (the letters clusters are built from). */
export const isConsonant = (script, cp) => inRanges(SCRIPT_BY_ID[script]?.consonants, cp);
/** Whether a code point is one of a script's independent vowels. */
export const isIndependentVowel = (script, cp) => inRanges(SCRIPT_BY_ID[script]?.vowels, cp);
/** Hebrew vav, zayin and yod: too narrow for a dagesh inside, which stands at their left. */
export const DAGESH_LEFT = new Set([0x05D5, 0x05D6, 0x05D9]);
/** A script's consonants, as code points. */
export const consonantsOf = (script) => (SCRIPT_BY_ID[script]?.consonants || []).flatMap(([a, b]) => Array.from({ length: b - a + 1 }, (_, i) => a + i)).filter(cp => /\p{L}/u.test(String.fromCodePoint(cp)));

/** The display name of a script id, including the shared ones. */
export const scriptName = (id) => SCRIPT_BY_ID[id]?.name || { Zyyy: 'Common', Zinh: 'Shared marks', Zzzz: 'No character', Other: 'Other scripts' }[id] || id;

// Glyphs-style name suffixes that tell a glyph's script when it has no code point (beh-ar.init, ka-deva)
const SUFFIX_SCRIPTS = { ar: 'Arab', arab: 'Arab', hb: 'Hebr', hebr: 'Hebr', syriac: 'Syrc', syr: 'Syrc', thaana: 'Thaa', nko: 'Nkoo', deva: 'Deva', beng: 'Beng', bn: 'Beng', guru: 'Guru', gujr: 'Gujr', gujarati: 'Gujr', orya: 'Orya', odia: 'Orya', taml: 'Taml', tamil: 'Taml', telu: 'Telu', telugu: 'Telu', knda: 'Knda', kannada: 'Knda', mlym: 'Mlym', malayalam: 'Mlym', sinh: 'Sinh', sinhala: 'Sinh', thai: 'Thai', lao: 'Laoo', khmer: 'Khmr', khmr: 'Khmr', myanmar: 'Mymr', mymr: 'Mymr', tibet: 'Tibt', tibt: 'Tibt', mong: 'Mong', ethiopic: 'Ethi', ethi: 'Ethi', armn: 'Armn', geor: 'Geor', cy: 'Cyrl', cyr: 'Cyrl', gr: 'Grek', grek: 'Grek', hang: 'Hang', kore: 'Hang', hira: 'Hira', kata: 'Kana', jpan: 'Hani', hani: 'Hani', cher: 'Cher', cans: 'Cans', tfng: 'Tfng', java: 'Java', bali: 'Bali' };

// names the tools give the marks and signs they make: words, but not of Latin letters
const TOOL_NAMES = /^(?:dot\.nuqta|\w+\.mark|orn\..*|(?:reph|hamza|nukta|virama|kinzi)(?:[._].*)?)$/i;

/** The script a glyph name points to (uni0995_uni09CD, ka-deva, beh-ar.init, f_i), or null. */
export const scriptOfName = (name) => {
  if (TOOL_NAMES.test(name)) return null;
  const hex = /(?:uni|u)([0-9A-F]{4,6})/i.exec(name);
  if (hex) { const id = scriptOf(parseInt(hex[1], 16)); if (SCRIPT_BY_ID[id]) return id; }
  const chars = [...name].filter(ch => ch.codePointAt(0) > 0x7F);
  if (chars.length) { const id = scriptOf(chars[0].codePointAt(0)); if (SCRIPT_BY_ID[id]) return id; }
  const suf = /-([a-z]+)(?:[._]|$)/i.exec(name);
  if (suf && SUFFIX_SCRIPTS[suf[1].toLowerCase()]) return SUFFIX_SCRIPTS[suf[1].toLowerCase()];
  const base = name.split(/[._]/)[0];
  if (/^[A-Za-z]+$/.test(base) && base.length <= 12) return 'Latn';
  return null;
};

/** A few everyday clusters per virama script, to start a new font with (the Bangla list is in conjuncts.js; the other scripts join through their below forms). */
export const CLUSTER_SEEDS = {
  Deva: 'क्ष ज्ञ त्र श्र क्त क्र क्क ग्न ङ्क ङ्ग च्च ज्ज ञ्च ञ्ज ट्ट ट्ठ ड्ड ड्ढ त्त द्द द्ध द्भ द्म द्य द्व न्न प्त प्र ब्र ल्ल श्च श्व ष्ट ष्ठ स्त्र ह्न ह्म ह्य ह्र ह्ल ह्व',
  Guru: 'ਪ੍ਰ ਕ੍ਰ ਸ੍ਰ ਤ੍ਰ ਗ੍ਰ ਸ੍ਵ ੜ੍ਹ',
  Gujr: 'ક્ષ જ્ઞ ત્ર શ્ર દ્દ દ્ધ દ્વ દ્ય દ્મ ક્ર પ્ર ત્ત ટ્ટ ટ્ઠ ડ્ડ હ્ન હ્મ હ્ય હ્ર શ્વ શ્ચ સ્ત્ર',
  Orya: 'କ୍ଷ ଜ୍ଞ ତ୍ର ଶ୍ର ନ୍ତ ସ୍ତ ଙ୍କ ଙ୍ଗ ଞ୍ଚ ଞ୍ଜ ଣ୍ଟ ଣ୍ଡ ତ୍ତ ନ୍ଦ ମ୍ପ ମ୍ବ ଷ୍ଟ ଷ୍ଣ',
  Taml: 'க்ஷ ஸ்ரீ',
  Mlym: 'ക്ക ക്ഷ ങ്ക ങ്ങ ച്ച ഞ്ച ഞ്ഞ ജ്ഞ ട്ട ണ്ട ണ്ണ ത്ത ത്ഥ ദ്ദ ദ്ധ ന്ത ന്ദ ന്ധ ന്ന ന്റ പ്പ ബ്ബ മ്പ മ്മ യ്യ ല്ല വ്വ ശ്ച സ്ഥ സ്സ ള്ള റ്റ',
  Sinh: 'ක්‍ෂ ඤ්‍ඤ ත්‍ථ ත්‍ව න්‍ථ න්‍ද න්‍ධ ද්‍ධ ද්‍ව',
};
/** Everyday clusters of each script to try a font with. Telugu, Kannada, Khmer and Myanmar need no conjuncts to begin with: their below forms join every pair, with every vowel sign. */
export const EVERYDAY_CLUSTERS = {
  ...CLUSTER_SEEDS,
  Telu: 'క్ష జ్ఞ త్ర శ్ర న్త క్క త్త స్త్ర',
  Knda: 'ಕ್ಷ ಜ್ಞ ತ್ರ ಶ್ರ ನ್ತ ಕ್ಕ ತ್ತ ಸ್ತ್ರ',
  Khmr: 'ក្ក ស្ត ន្ត ក្រ',
  Mymr: 'က္က မ္ဘ',
};
/** Scripts whose shapers join through the below forms before anything else: a conjunct there takes the place of a letter and a below form. */
export const JOINS_BELOW = new Set(['Telu', 'Knda', 'Khmr', 'Mymr']);

/**
 * Proportions for a font that writes several scripts: the tallest ascender and deepest descender
 * of them, Latin's x-height and capitals where Latin is one of them, and the headline of the
 * first script that has one.
 */
export const metricsForScripts = (ids, heights = {}) => {
  const list = ids.map(id => SCRIPT_BY_ID[id]).filter(Boolean).map(s => (heights[s.id] ? { ...s, metrics: { ...s.metrics, ...heights[s.id] } } : s)); // (`heights`: what the type of a script changes: Nastaliq wants far more room)
  if (!list.length) return { ...SCRIPT_BY_ID.Latn.metrics, headline: 0 };
  const latin = list.find(s => ['Latn', 'Grek', 'Cyrl'].includes(s.id)) || list[0];
  const head = list.find(s => s.metrics.headline);
  return {
    ascender: Math.max(...list.map(s => s.metrics.ascender)),
    descender: Math.min(...list.map(s => s.metrics.descender)),
    xHeight: latin.metrics.xHeight,
    capHeight: latin.metrics.capHeight,
    lineGap: 0,
    headline: head ? head.metrics.headline : 0,
  };
};

const mostLetters = perFont((p) => {
  const n = new Map();
  p.glyphs.forEach(g => { if (!g.removed && g.unicodes.length) { const id = scriptOf(g.unicodes[0]); if (SCRIPT_BY_ID[id] && id !== 'Zsym') n.set(id, (n.get(id) || 0) + (id === 'Latn' ? 0.5 : 1)); } });
  return [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || 'Latn';
});
/** The main script of a project: the one it was made for, else the one most of its letters are in. */
export const mainScriptOf = (p) => {
  // the first chosen script that isn't Latin (Latin is usually the companion), else Latin
  const chosen = (p.design?.settings?.scripts || []).filter(id => SCRIPT_BY_ID[id]);
  if (chosen.length) return chosen.find(id => id !== 'Latn') || chosen[0];
  return mostLetters(p);
};

/** A first line to draw in: the current glyph between the script's straight and round letters, or others the project has where it lacks those. */
export const spacingText = (main, p = null) => (p ? firstLine(p, main) : lineOf(main, null));
const lineOf = (main, p) => {
  // a font with kana begins with kana (they are the first letters to draw): its first line is theirs, not the kanji's
  const kana = main === 'Hani' && p ? ['Hira', 'Kana'].find(k => p.glyphs.some(g => !g.removed && g.unicodes.some(cp => scriptOf(cp) === k && /\p{L}/u.test(String.fromCodePoint(cp))))) : null;
  const id = kana || main;
  let sp = SCRIPT_BY_ID[id]?.space || [];
  if (p) {
    const mine = p.glyphs.filter(g => !g.removed).flatMap(g => g.unicodes.filter(cp => scriptOf(cp) === id && /\p{L}/u.test(String.fromCodePoint(cp))).map(cp => [String.fromCodePoint(cp), !!(g.contours?.length || g.components?.length)]));
    const has = new Set(mine.map(([ch]) => ch));
    if (!sp.every(ch => has.has(ch))) {
      const pick = [...new Set([...sp, ...(id === 'Arab' ? ['ہ', 'ا', 'د'] : []), ...mine.filter(x => x[1]).map(x => x[0]), ...mine.map(x => x[0])])].filter(ch => has.has(ch));
      sp = pick.slice(0, 2); if (sp.length === 1) return `${sp[0]}${sp[0]}/?${sp[0]}${sp[0]}`;
    }
  }
  if (sp.length >= 4) return `${sp[2]}${sp[2]}/?${sp[2]}${sp[2]} ${sp[0]}${sp[0]}/?${sp[0]}${sp[0]}`;
  if (sp.length >= 2) return `${sp[0]}${sp[0]}/?${sp[0]}${sp[0]} ${sp[1]}${sp[1]}/?${sp[1]}${sp[1]}`;
  return '/?';
};
const firstLine = perFont((p, main) => lineOf(main, p));

// Letters that reach highest and lowest in each script: what a line-height check needs to see
const EXTREMES = {
  Beng: '১২৩ ক্ষ ক্ক র্কি শ্রী রূপ ঋণ ঐ ঔ শত্রু গ্রুপ ভ্রূণ স্ক্রু হৃদয় ড়ু ঢ়ৃ র্ঠিঁ হুঁ।', Deva: 'क्ष र्कि श्री रूप ऋण ऐ औ ॐ ट्रू द्रु र्ट्रीं।',
  Gujr: 'ક્ષ ર્કિ શ્રી રૂપ ઋણ ઐ ઔ ટ્રૂ દ્રુ હૃ ર્ટ્રીં', Guru: 'ਸ੍ਰੀ ਪ੍ਰੂ ਸ੍ਰੁ ਲੂ ਕੈਂ ਉੱ ਐ ਔ', Arab: 'إلى ﷲ كِتَابٌ لَجٌ أَلَّا ۝١٢٣', Hebr: 'שָׁלוֹם לְךָ ק ך ף',
  Thai: 'ปฏิบัติ ญี่ปุ่น เปี๊ยะ ปิ๊ ฐ ฎ ฤ ๑๒๓', Laoo: 'ເຈົ້າ ປີ້ ປູ່ ໝູ່ ຫຼ', Khmr: 'ស្ត្រី ក្ខ ញ្ញ ខ្ញុំ ប៉ុន្តែ ៗ', Mymr: 'မြန်မာ ကျွန်ုပ် နှုတ် ရွှေ ဿ', Tibt: 'བོད་ཡིག་ སྒྲ་ ཀྵ རྒྱུ ཧཱུྃ', Sinh: 'ශ්‍රී ක්‍ෂ ඥ',
  Viet: 'Ỡ ỡ Ậ ậ Ể ể', Latn: 'Ýy Ǻǻ Hxgjy 1234',
};

/** Words of a script with its highest and lowest letters and marks. */
export const extremeWords = (id) => (EXTREMES[id] || SCRIPT_BY_ID[id]?.sample || '').split(/\s+/).filter(Boolean);

/** A line for checking line spacing: the tallest and deepest letters of the font's scripts, then Latin. */
export const extremesText = (p) => {
  const chosen = (p.design?.settings?.scripts || []).filter(id => SCRIPT_BY_ID[id] && id !== 'Latn');
  const ids = chosen.length ? chosen : [mainScriptOf(p)].filter(id => id !== 'Latn');
  const parts = ids.slice(0, 3).map(id => EXTREMES[id] || SCRIPT_BY_ID[id]?.sample).filter(Boolean);
  return [...parts, EXTREMES.Latn].join(' ');
};
