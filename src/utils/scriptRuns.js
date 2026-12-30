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

// The scripts whose letters join into one line of writing: letter spacing would tear their words apart
const JOINED = new Set(['Arabic', 'Syriac', 'Nko', 'Mandaic', 'Mongolian', 'Adlam', 'HanifiRohingya', 'Phags_Pa', 'Sogdian', 'Manichaean', 'Psalter_Pahlavi', 'Chorasmian', 'Old_Uyghur']);
/** Whether every letter of a text is of a script whose letters join. (A text without letters is not.) */
export const isJoinedText = (text) => {
  let any = false;
  for (const ch of String(text)) { const s = scriptOf(ch); if (!s) continue; if (!JOINED.has(s.name)) return false; any = true; }
  return any;
};

// ---------------------------------------------------------------------------
// Direction: the Unicode bidi algorithm (UAX #9) for one line, without embeddings and isolates
// ---------------------------------------------------------------------------

// Bidi classes: L; R, AL (letters of right-to-left scripts); EN, AN (digits); ES, CS (separators between
// digits); ET (%, $, ° beside digits); NSM (marks); BN (invisible); WS, ON (what follows its surroundings)
const BN = /[\p{Cf}\p{Cc}\p{Default_Ignorable_Code_Point}]/u;
const EN = /[0-9²³¹\u06F0-\u06F9\u2070\u2074-\u2079\u2080-\u2089\u2488-\u249B\uFF10-\uFF19\u{1D7CE}-\u{1D7FF}\u{1FBF0}-\u{1FBF9}]/u;
const AN = /[\u0600-\u0605\u0660-\u0669\u066B\u066C\u06DD\u0890\u0891\u08E2\u{10D30}-\u{10D39}\u{10E60}-\u{10E7E}]/u;
const ES = /[+\-\u207A\u207B\u208A\u208B\u2212\uFB29\uFE62\uFE63\uFF0B\uFF0D]/u;
const CS = /[,./:\u00A0\u060C\u202F\u2044\uFE50\uFE52\uFE55\uFF0C\uFF0E\uFF0F\uFF1A]/u;
const ET = /[#%°±\u0609\u060A\u066A\u2030-\u2034\u212E\u2213\uA839\uFE5F\uFE6A\uFF03\uFF05]|(?![\u060B\u07FE\u07FF\uFDFC\u{1ECB0}])\p{Sc}/u;
// Neutral though they are letters, or of a script that is written left to right
const ALSO_ON = /[\u02B9\u02BA\u02C2-\u02CF\u02D2-\u02DF\u02EC\u02ED\u02EF-\u02FF\u0374\u0375\u037E\u0384\u0385\u0387\u058A\u058D\u058E\u0606\u0607\u060E\u060F\u06DE\u06E9\u07F6-\u07F9\u0BF3-\u0BF8\u0BFA\u0C78-\u0C7E\u0F3A-\u0F3D\u1390-\u1399\u1400\u169B\u169C\u17F0-\u17F9\u1800-\u180A\uFD3E\uFD3F]/u;
const LETTER = /[\u0900-\u167F\u16A0-\u17FF\u200E\p{L}\p{Mc}\p{Nl}\p{Nd}\p{Alphabetic}]|\p{RI}/u;
const ARABIC_KIND = new Set(['Arabic', 'Syriac', 'Thaana', 'HanifiRohingya', 'Sogdian']);
const classes = new Map(); // character → class: asked for again and again while a text is wrapped
const classOf = (ch) => {
  if (ch === '\u200E') return 'L'; if (ch === '\u200F') return 'R'; if (ch === '\u061C') return 'AL';
  if (EN.test(ch)) return 'EN'; if (AN.test(ch)) return 'AN'; if (ES.test(ch)) return 'ES'; if (CS.test(ch)) return 'CS'; if (ET.test(ch)) return 'ET';
  if (/\p{White_Space}/u.test(ch)) return 'WS'; if (/[\p{Mn}\p{Me}]/u.test(ch)) return 'NSM'; if (BN.test(ch)) return 'BN';
  if (ALSO_ON.test(ch)) return 'ON';
  const script = scriptOf(ch); if (script?.rtl) return ARABIC_KIND.has(script.name) ? 'AL' : 'R';
  if (/[\u061B\u061F\u066D]/.test(ch)) return 'AL'; // Arabic marks that several scripts share
  return LETTER.test(ch) ? 'L' : 'ON';
};
const bidiClass = (ch) => { let c = classes.get(ch); if (!c) { if (classes.size > 20000) classes.clear(); c = classOf(ch); classes.set(ch, c); } return c; };

const PAIRS = '()[]{}\u0F3A\u0F3B\u0F3C\u0F3D\u169B\u169C\u2045\u2046\u207D\u207E\u208D\u208E\u2308\u2309\u230A\u230B\u2329\u232A\u2768\u2769\u276A\u276B\u276C\u276D\u276E\u276F\u2770\u2771\u2772\u2773\u2774\u2775\u27C5\u27C6\u27E6\u27E7\u27E8\u27E9\u27EA\u27EB\u27EC\u27ED\u27EE\u27EF\u2983\u2984\u2985\u2986\u2987\u2988\u2989\u298A\u298B\u298C\u2991\u2992\u2993\u2994\u2995\u2996\u2997\u2998\u29FC\u29FD\u2E22\u2E23\u2E24\u2E25\u2E26\u2E27\u2E28\u2E29\u3008\u3009\u300A\u300B\u300C\u300D\u300E\u300F\u3010\u3011\u3014\u3015\u3016\u3017\u3018\u3019\u301A\u301B\uFE59\uFE5A\uFE5B\uFE5C\uFE5D\uFE5E\uFF08\uFF09\uFF3B\uFF3D\uFF5B\uFF5D\uFF5F\uFF60\uFF62\uFF63';
const CLOSER_OF = new Map(); for (let i = 0; i < PAIRS.length; i += 2) CLOSER_OF.set(PAIRS[i], PAIRS[i + 1]);
const CLOSERS = new Set(CLOSER_OF.values());
/** Pairs of brackets as [opening, closing] places, in the order they open (rule BD16). */
const bracketPairs = (chars, at, types) => {
  const open = []; const pairs = [];
  at.forEach((c, i) => {
    if (types[i] !== 'ON') return;
    const closer = CLOSER_OF.get(chars[c]);
    if (closer) open.push([closer, i]);
    else if (CLOSERS.has(chars[c])) for (let k = open.length - 1; k >= 0; k--) if (open[k][0] === chars[c]) { pairs.push([open[k][1], i]); open.length = k; break; }
  });
  return pairs.sort((x, y) => x[0] - y[0]);
};

/** The bidi level of each character of a line: even left to right, odd right to left. */
const bidiLevels = (chars, baseRtl) => {
  const base = baseRtl ? 1 : 0; const was = chars.map(bidiClass);
  if (!baseRtl && !was.some(c => c === 'R' || c === 'AL' || c === 'AN')) return chars.map(() => 0);
  const at = []; was.forEach((c, i) => { if (c !== 'BN') at.push(i); }); // invisible characters go with what stands before them
  const t = at.map(i => was[i]); const n = t.length; const edge = baseRtl ? 'R' : 'L';
  for (let i = 0; i < n; i++) if (t[i] === 'NSM') t[i] = i ? t[i - 1] : edge; // W1
  for (let i = 0, strong = edge; i < n; i++) { if (/^(L|R|AL)$/.test(t[i])) strong = t[i]; else if (t[i] === 'EN' && strong === 'AL') t[i] = 'AN'; } // W2
  for (let i = 0; i < n; i++) if (t[i] === 'AL') t[i] = 'R'; // W3
  for (let i = 1; i < n - 1; i++) if (t[i - 1] === t[i + 1] && ((t[i] === 'ES' && t[i - 1] === 'EN') || (t[i] === 'CS' && /^[EA]N$/.test(t[i - 1])))) t[i] = t[i - 1]; // W4
  for (let i = 0; i < n; i++) { // W5
    if (t[i] !== 'ET') continue;
    let j = i; while (j < n && t[j] === 'ET') j++;
    if (t[i - 1] === 'EN' || t[j] === 'EN') t.fill('EN', i, j);
    i = j - 1;
  }
  for (let i = 0; i < n; i++) if (/^(E[ST]|CS)$/.test(t[i])) t[i] = 'ON'; // W6
  for (let i = 0, strong = edge; i < n; i++) { if (t[i] === 'L' || t[i] === 'R') strong = t[i]; else if (t[i] === 'EN' && strong === 'L') t[i] = 'L'; } // W7

  // N0: a pair of brackets goes one way: the line's own when something inside does, else that of the text inside where the text before agrees
  const side = (c) => (c === 'L' ? 'L' : c === 'R' || c === 'EN' || c === 'AN' ? 'R' : null);
  bracketPairs(chars, at, t).forEach(([a, b]) => {
    let other = false; let dir = null;
    for (let i = a + 1; i < b && !dir; i++) { const s = side(t[i]); if (s === edge) dir = edge; else if (s) other = true; }
    if (!dir && other) { dir = edge; for (let i = a - 1; i >= 0; i--) { const s = side(t[i]); if (s) { dir = s; break; } } }
    if (!dir) return;
    [a, b].forEach((i) => { t[i] = dir; for (let k = i + 1; k < n && was[at[k]] === 'NSM'; k++) t[k] = dir; });
  });
  // N1, N2: what stands between text of one direction takes it, the rest the line's
  for (let i = 0; i < n; i++) {
    if (side(t[i])) continue;
    let j = i; while (j < n && !side(t[j])) j++;
    const before = i ? side(t[i - 1]) : edge; const after = j < n ? side(t[j]) : edge;
    t.fill(before === after ? before : edge, i, j); i = j - 1;
  }
  const levels = chars.map(() => -1);
  at.forEach((c, i) => { levels[c] = baseRtl ? (t[i] === 'R' ? 1 : 2) : t[i] === 'L' ? 0 : t[i] === 'R' ? 1 : 2; });
  for (let i = 0; i < chars.length; i++) if (levels[i] < 0) levels[i] = i ? levels[i - 1] : base;
  for (let i = chars.length - 1; i >= 0 && (was[i] === 'WS' || was[i] === 'BN'); i--) levels[i] = base; // L1: spaces at the end of the line
  return levels;
};

/** A paragraph's direction: that of its first letter with a direction, as in the Unicode bidi rules. */
export const isRtlParagraph = (text) => {
  for (const ch of String(text)) { const c = bidiClass(ch); if (c === 'L') return false; if (c === 'R' || c === 'AL') return true; }
  return false;
};

/**
 * `paragraphRtl`: the direction of the whole paragraph, for a line that wrapping cut out of it.
 * @returns {{ text: string, start: number, rtl: boolean, level: number }[]} runs in logical
 *          order, each of one direction and one script; `start` is the UTF-16 offset of the run
 *          in `text`, `level` its bidi level and `joined` whether its letters join (digits and signs that make
 *          a run of their own go with the writing before them, as in browsers).
 */
export const splitScriptRuns = (text, paragraphRtl) => {
  const chars = Array.from(String(text));
  const levels = bidiLevels(chars, typeof paragraphRtl === 'boolean' ? paragraphRtl : isRtlParagraph(text));
  const runs = [];
  let run = null; let script = null; let offset = 0;
  chars.forEach((ch, i) => {
    const own = scriptOf(ch)?.name ?? null;
    if (!run || run.level !== levels[i] || (own && script && own !== script)) {
      run = { text: '', start: offset, rtl: levels[i] % 2 === 1, level: levels[i] }; runs.push(run); script = null;
    }
    run.text += ch; run.script = script ||= own; offset += ch.length;
  });
  let near = runs.find(r => r.script)?.script ?? null;
  runs.forEach((r) => { near = r.script || near; r.joined = JOINED.has(near); delete r.script; });
  return runs;
};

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
