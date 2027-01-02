// What kind of glyph each one is (script, category, section), for the Font tab's sidebar and
// sections, and the character sets a font can aim for (its targets).

import { uniName } from '../fontlab/engine/project';
import { hasDrawing, isBlank, needsDrawing } from '../fontlab/engine/drawn';
import { setMeta } from '../fontlab/engine/source';
import { validGlyphName } from '../fontlab/engine/kerning';
import { inOneGo } from '../fontlab/engine/pieces';
import { keptWhile } from '../fontlab/engine/keep';
import { composed } from '../fontlab/engine/sequenceLetters';
import { buildOwn } from '../fontlab/engine/families';
import { SCRIPTS, SCRIPT_BY_ID, scriptOf as scriptOfCp, scriptOfName, scriptName, isConsonant, isIndependentVowel, scriptsOfText, charactersOfScript, sharedByScript, mainScriptOf } from '../fontlab/engine/scripts';
import LANGUAGES_DATA from '../data/languages.json';
import { nextStep, stepSet } from './stepSets';
import { blockByName, assignedIn, scriptOfBlock } from '../fontlab/engine/unicodeBlocks';
import { plural } from '../utils/utils';

const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const has = (re) => (cp) => re.test(String.fromCodePoint(cp));
const CASED = new Set(['Latn', 'Grek', 'Cyrl', 'Armn', 'Geor', 'Copt', 'Cher', 'Osge', 'Adlm']);

// ---------------------------------------------------------------------------
// Sections: each script gets its own (vowels, consonants, capitals, signs, digits…),
// then the shared ones (figures, punctuation, symbols, marks, spaces)
// ---------------------------------------------------------------------------
const KINDS = [
  ['vowels', 'vowels'], ['consonants', 'consonants'], ['upper', 'capitals'], ['lower', 'small letters'],
  ['letters', 'letters'], ['jamo', 'jamo'], ['syllables', 'syllables'], ['kana', 'kana'], ['ideographs', 'ideographs'],
  ['marks', 'vowel signs and marks'], ['digits', 'digits'], ['other', 'signs and punctuation'],
];
// Scripts whose letters are better split: Hangul jamo and syllables, Japanese kana, Han ideographs
const LETTER_KIND = (sc, cp) => {
  if (sc === 'Hang') return cp >= 0xAC00 && cp <= 0xD7A3 ? 'syllables' : 'jamo';
  if (sc === 'Hira' || sc === 'Kana') return 'kana';
  if (sc === 'Hani') return 'ideographs';
  return 'letters';
};
const COMMON = [
  { id: 'digits', label: 'Figures', test: has(/\p{N}/u) },
  { id: 'punct', label: 'Punctuation', test: has(/\p{P}/u) },
  { id: 'symbols', label: 'Symbols and currency', test: has(/\p{S}/u) },
  { id: 'marks', label: 'Marks and accents', test: has(/\p{M}/u) },
  { id: 'spaces', label: 'Spaces and controls', test: has(/[\p{Z}\p{C}]/u) },
  { id: 'letters', label: 'Other letters', test: () => true },
];
export const OTHER_SECTION = { id: 'unencoded', label: 'Other glyphs (conjuncts, ligatures, alternates)' };

/** The section a character goes in: 'Deva:consonants', 'Latn:upper', or a shared one ('punct'). */
export const sectionOfCp = (cp) => { let id = sections.get(cp); if (id === undefined) { id = findSection(cp); sections.set(cp, id); } return id; };
const sections = new Map();
const findSection = (cp) => {
  const sc = scriptOfCp(cp);
  if (SCRIPT_BY_ID[sc] && sc !== 'Zsym') {
    const ch = String.fromCodePoint(cp);
    let kind = 'other';
    if (isIndependentVowel(sc, cp)) kind = 'vowels';
    else if (isConsonant(sc, cp)) kind = 'consonants';
    else if (/\p{M}/u.test(ch)) kind = 'marks';
    else if (/\p{Nd}/u.test(ch)) kind = 'digits';
    else if (CASED.has(sc) && /\p{Lu}|\p{Lt}/u.test(ch)) kind = 'upper';
    else if (CASED.has(sc) && /\p{Ll}/u.test(ch)) kind = 'lower';
    else if (/\p{L}/u.test(ch)) kind = LETTER_KIND(sc, cp);
    return `${sc}:${kind}`;
  }
  return (COMMON.find(s => s.test(cp)) || COMMON[COMMON.length - 1]).id;
};

export const sectionOf = (g) => {
  const cp = g.unicodes?.[0];
  return cp === undefined ? OTHER_SECTION.id : sectionOfCp(cp);
};

const SCRIPT_ORDER = new Map(SCRIPTS.map((s, i) => [s.id, i]));
/** Sort key and label of a section id, for the sidebar. */
export const sectionInfo = (id, main = null) => {
  const [sc, kind] = id.split(':');
  if (kind) {
    const k = KINDS.findIndex(([x]) => x === kind);
    return { label: `${scriptName(sc)} ${KINDS[k]?.[1] || kind}`, order: (sc === main ? -10000 : 0) + (SCRIPT_ORDER.get(sc) ?? 99) * 10 + k };
  }
  if (id === OTHER_SECTION.id) return { label: OTHER_SECTION.label, order: 100000 };
  const c = COMMON.findIndex(s => s.id === id);
  return { label: COMMON[c]?.label || id, order: 90000 + c };
};

/**
 * The glyphs in reading order, for the grids: the main script's letters, signs and digits, then the
 * other scripts, figures and punctuation; glyphs without a character (conjuncts first) at the end.
 */
export const readyOrder = (p) => orderOf.ahead(p, p.design?.settings?.scripts); // worked out in pieces before it is asked for
export const letterOrder = (p) => orderOf(p, p.design?.settings?.scripts); // (the scripts chosen for the font decide which is the main one)
const orderOf = keptWhile([g => g.unicodes, g => !!g.removed, g => !!g.meta?.conjunct], function* (p) {
  const main = mainScriptOf(p); const orders = new Map(); // each section's place, asked once
  const key = (g, gid) => {
    const id = sectionOf(g); let order = orders.get(id); if (order === undefined) { ({ order } = sectionInfo(id, main)); orders.set(id, order); }
    if (gid === 0 && !g.unicodes?.length) return 200000; // .notdef
    if (id === OTHER_SECTION.id) return g.meta?.conjunct ? order : order + 1;
    return order;
  };
  const list = [];
  for (let gid = 0; gid < p.glyphs.length; gid++) { const g = p.glyphs[gid]; if (!g.removed) list.push({ gid, k: key(g, gid), cp: g.unicodes?.[0] ?? 0 }); if (gid % 256 === 255) yield; }
  return list.sort((a, b) => a.k - b.k || a.cp - b.cp || a.gid - b.gid).map(x => x.gid);
});

export { needsDrawing, isBlank };

/** Script of a glyph, as a display name, for the sidebar. */
export const scriptOf = (g) => scriptName(scriptIdOf(g));
/** Script of a glyph as an ISO 15924 id (from its code point, else its name). */
export const scriptIdOf = (g) => {
  const cp = g.unicodes?.[0];
  if (cp === undefined) return scriptOfName(g.name) || 'Zzzz';
  const id = scriptOfCp(cp);
  return id === 'Zinh' ? 'Zyyy' : id;
};

// ---------------------------------------------------------------------------
// Character sets a font aims for (Progress, ghosts of missing glyphs):
// fixed Latin sets, every CLDR language ('lang:bn') and every script ('script:Arab')
// ---------------------------------------------------------------------------
const LATIN_KERNEL = range(0x20, 0x7E);
const LATIN_CORE = [...LATIN_KERNEL, ...range(0xA0, 0xFF), 0x131, 0x152, 0x153, 0x160, 0x161, 0x178, 0x17D, 0x17E, 0x192, 0x2C6, 0x2DC, 0x2013, 0x2014, 0x2018, 0x2019, 0x201A, 0x201C, 0x201D, 0x201E, 0x2020, 0x2021, 0x2022, 0x2026, 0x2030, 0x2039, 0x203A, 0x20AC, 0x2122, 0x2212];
const LATIN_PLUS = [...LATIN_CORE, ...range(0x100, 0x17F), 0x218, 0x219, 0x21A, 0x21B, 0x1E9E, 0x2044, 0x2070, 0x2074, 0x2075, 0x2076, 0x2077, 0x2078, 0x2079, 0x2080, 0x2081, 0x2082, 0x2083, 0x2084, 0x20B9, 0x2116, 0x2190, 0x2191, 0x2192, 0x2193, 0x2215, 0x2260, 0x2264, 0x2265, 0x25CA, 0x2248, 0x221E];

const langNames = new Map();
/** A language's name ('bn' → 'Bangla'), in English or in the interface language. */
export const languageName = (code, ui = 'en') => {
  const key = `${ui}|${code}`;
  if (!langNames.has(key)) {
    let name = code;
    try { name = new Intl.DisplayNames([ui], { type: 'language' }).of(code) || code; } catch { /* unknown code */ }
    // Some browsers know fewer names: fall back to the English and own names stored with the data
    const row = LANGUAGES_DATA[code];
    if (name === code && row) name = (ui === code ? row[5] : '') || row[4] || code;
    langNames.set(key, name);
  }
  return langNames.get(key);
};

// Scripts whose text needs the joiners and the dotted circle (shown under a lone mark)
const NEEDS_CONTROLS = new Set(['indic', 'use', 'arabic', 'mongolian', 'thai']);
const cpsOf = (str) => [...(str || '')].map(ch => ch.codePointAt(0)).filter(cp => cp > 0x20);

/** Every language with its main script, sorted by name: { code, name, script, count }. */
export const LANGUAGES = Object.entries(LANGUAGES_DATA).map(([code, row]) => ({
  // (its script is found out when it is asked for: all at once they would hold the page up as it opens)
  code, name: languageName(code), get script() { const script = scriptsOfText(row[0])[0] || 'Zyyy'; Object.defineProperty(this, 'script', { value: script, enumerable: true }); return script; }, count: [...row[0]].length,
})).sort((a, b) => a.name.localeCompare(b.name));

/** The capital a font needs with a small letter, or null. Georgian's (Mtavruli) are for all-capital headlines only. */
const capitalOf = (ch) => { const up = ch.toUpperCase(); const cp = up.codePointAt(0); return [...up].length === 1 && up !== ch && !(cp >= 0x1C90 && cp <= 0x1CBF) ? up : null; };

// Letters with a dot below that keyboards type as one character (য় ড় ढ़ ਸ਼ ଡ଼), by their letter and dot
const NUKTA = new Map([[0x0929, 0x0934], [0x0958, 0x095F], [0x09DC, 0x09DF], [0x0A33, 0x0A5E], [0x0B5C, 0x0B5D]].flatMap(([a, b]) => range(a, b))
  .map(cp => [String.fromCodePoint(cp).normalize('NFD'), cp]).filter(([parts, cp]) => parts !== String.fromCodePoint(cp)));
// Quotation marks, for the few languages whose lists have none
const QUOTES = /[\u201C\u201E\u201D\u2018\u00AB\u300C\u05F4]/;

/** Glyphs of letters with a dot below that wait for a drawing are made from their letter and the dot: now, or when both are drawn. */
export const linkNukta = (p) => {
  const byCp = new Map(); p.glyphs.forEach((g) => { if (!g.removed) g.unicodes.forEach((cp) => { if (!byCp.has(cp)) byCp.set(cp, g.name); }); });
  let q = p;
  NUKTA.forEach((cp, parts) => {
    const gid = q.glyphs.findIndex(g => !g.removed && g.unicodes.includes(cp)); const g = q.glyphs[gid];
    if (!g || g.contours?.length || g.components?.length || g.meta?.built) return;
    const [base, mark] = [...parts].map(ch => byCp.get(ch.codePointAt(0)));
    if (!base || !mark) return;
    const made = buildOwn(q, { to: g.name, base, mark, at: 'below' });
    q = made.error ? setMeta(q, [gid], { built: { base, mark, n: 1, at: 'below' } }) : made.project;
  });
  return q;
};

// The signs on every keyboard: an email address, a price, a sum
const ASCII_SIGNS = [...range(0x21, 0x40), ...range(0x5B, 0x60), ...range(0x7B, 0x7E)];
const A_TO_Z = range(0x61, 0x7A);
// Currency signs of the countries a language is most at home in ($ is in the list above; złoty, Kč and the like are letters)
const CURRENCY = Object.fromEntries(Object.entries({
  '€': 'ast bg br ca de dsb el el-polyton es et eu fi fr fur fy ga gl hr hsb it ksh lb lij lld lmo lt lv mt nds nds-NL nl oc pms pt sc scn se sk sl smn sr-Latn-ME sr-Latn-XK vec',
  '£€': 'cy en gd gv kw', '¥': 'bo ii ja kk-Arab ug yue yue-Hans za zh zh-Hant zh-Hant-HK zh-Hant-MO zh-Hant-MY', '₩': 'ko',
  '৳₹': 'bn', '৳': 'ccp', '₹': 'as bgc bho brx doi gu hi hi-Latn kn kok kok-Latn ks ks-Deva kxv kxv-Deva kxv-Orya kxv-Telu mai ml mni mr or pa raj sa sat sd-Deva ta te xnr',
  '₪': 'he yi', '฿': 'th', '₭': 'lo', '៛': 'km', '₫': 'vi', '₮': 'mn', '₸': 'kk', '⃀': 'ky', '₺': 'ku tr', '₴': 'uk', '₼': 'az az-Cyrl', '₾': 'ka', '֏': 'hy',
  '₽': 'ady ba bua ce cv kbd os ru sah tt tyv', '؋': 'ps uz-Arab', '₱': 'ceb fil', '₦': 'ff-Adlm-NG ha ig pcm yo', '₵': 'ak ee ff-Adlm-GH gaa',
}).flatMap(([signs, codes]) => codes.split(' ').map(c => [c, signs])));
/** The characters of the letters a list gives only as sequences (Yiddish פֿ, Uyghur ئه), in the form the font holds them. */
const seqLetters = (row) => cpsOf((row[3] || '').split(' ').map(s => (NUKTA.has(s.normalize('NFD')) ? '' : s.normalize('NFC'))).join(''));
/** The two parts of a vowel sign that stands on both sides of its letter (ৌ = ে + ৗ): a shaper takes it apart when the font has both. */
const signParts = (cp) => { const ch = String.fromCodePoint(cp); return /\p{M}/u.test(ch) ? cpsOf(ch.normalize('NFD')) : []; };

/** Digits of their own that languages of a script write seldom beside 0–9: they come with the larger set. (The Ethiopic ones go on to 100 and 10,000.) */
const OWN_DIGITS = { Ethi: range(0x1369, 0x137C), Mlym: range(0xD66, 0xD6F), Sinh: range(0xDE6, 0xDEF), Taml: range(0xBE6, 0xBEF), Telu: range(0xC66, 0xC6F), Knda: range(0xCE6, 0xCEF), Gujr: range(0xAE6, 0xAEF), Guru: range(0xA66, 0xA6F), Orya: range(0xB66, 0xB6F), Thai: range(0xE50, 0xE59), Laoo: range(0xED0, 0xED9), Khmr: range(0x17E0, 0x17E9) };

const langSet = (code, withAux) => {
  const row = LANGUAGES_DATA[code];
  if (!row) return null;
  const sc = scriptsOfText(row[0])[0];
  const out = new Set([0x20, ...cpsOf(row[0]), ...cpsOf(row[2]), ...seqLetters(row), ...ASCII_SIGNS, ...cpsOf(CURRENCY[code]), ...(sc === 'Latn' ? A_TO_Z : [])]);
  if (withAux) cpsOf(row[1]).forEach((cp) => { if (!/\p{Cf}/u.test(String.fromCodePoint(cp))) out.add(cp); });
  if (withAux) (OWN_DIGITS[sc] || []).forEach(cp => out.add(cp));
  (row[3] || '').split(' ').forEach((s) => { const cp = NUKTA.get(s.normalize('NFD')); if (cp) out.add(cp); });
  if (!QUOTES.test(row[2])) cpsOf('“”‘’').forEach(cp => out.add(cp));
  [...out].forEach(cp => signParts(cp).forEach(x => out.add(x)));
  // Capitals of a cased alphabet (CLDR lists small letters only)
  [...out].forEach((cp) => { const up = capitalOf(String.fromCodePoint(cp)); if (up) out.add(up.codePointAt(0)); });
  if (NEEDS_CONTROLS.has(SCRIPT_BY_ID[sc]?.model)) [0x200C, 0x200D, 0x25CC].forEach(cp => out.add(cp));
  // Hangul: the 51 jamo (ㄱ…ㅣ) the syllables are built from
  if (sc === 'Hang') HANGUL_JAMO.forEach(cp => out.add(cp));
  return [...out].sort((a, b) => a - b);
};
const HANGUL_JAMO = Array.from({ length: 0x3163 - 0x3131 + 1 }, (_, i) => 0x3131 + i);

// Blocks a new font never needs (old compatibility encodings, decomposed in modern text)
const SKIP_BLOCK = /Presentation Forms|Compatibility|Halfwidth|Enclosed|Kangxi|Radicals Supplement|Extension [B-Z]/;
const SHARED_SKIP = /Presentation Forms|Compatibility|Halfwidth|Enclosed|Kangxi|Kanbun|Radicals Supplement|Extension [B-Z]|Counting Rod|Siyaq|Vedic|Supplemental Punctuation|Combining|Superscripts|Currency/;
const EUROPE = new Set(['Latn', 'Grek', 'Cyrl']);
// accents typed after a letter: enough for Vietnamese, Yoruba, Lithuanian, Greek and Cyrillic stress marks
const EUROPE_MARKS = [...Array.from({ length: 13 }, (_, i) => 0x300 + i), 0x30F, 0x311, 0x313, 0x314, 0x31B, 0x323, 0x324, 0x325, 0x326, 0x327, 0x328, 0x32D, 0x32E, 0x330, 0x331, 0x342, 0x345];
const EVERYDAY_SIGNS = [...ASCII_SIGNS, ...cpsOf('–—‘’“”…')];
const scriptSet = (id) => {
  if (id === 'Hani') return [...new Set([...langSet('zh', false), ...cpsOf(SCRIPT_BY_ID.Hani.sample)])].sort((a, b) => a - b); // tens of thousands of ideographs: start from everyday Chinese
  if (id === 'Hang') return [...new Set([...charactersOfScript(id, SKIP_BLOCK), ...HANGUL_JAMO])].sort((a, b) => a - b);
  // its own characters, those it shares (harakat, dandas, the long vowel mark, brackets), a line to read, and everyday signs
  const sc = SCRIPT_BY_ID[id];
  const shared = EUROPE.has(id) ? EUROPE_MARKS : sharedByScript(id, SHARED_SKIP);
  const out = new Set([0x20, ...charactersOfScript(id, SKIP_BLOCK), ...shared, ...cpsOf(sc?.sample), ...(id === 'Zsym' ? [] : EVERYDAY_SIGNS)]);
  if (NEEDS_CONTROLS.has(sc?.model)) [0x200C, 0x200D, 0x25CC].forEach(cp => out.add(cp));
  return [...out].sort((a, b) => a - b);
};

const FIXED_SETS = [
  { id: 'latin-kernel', label: 'Latin: basic (English)', script: 'Latn', cps: LATIN_KERNEL },
  { id: 'latin-core', label: 'Latin: Western Europe', script: 'Latn', cps: LATIN_CORE },
  { id: 'latin-plus', label: 'Latin: most of Europe', script: 'Latn', cps: LATIN_PLUS },
  // traditional Mongolian itself: the block also holds Todo, Sibe and Manchu, which few fonts need
  { id: 'mong-trad', label: 'Mongolian, traditional', script: 'Mong', cps: [0x20, 0x202F, 0x200C, 0x200D, 0x25CC, ...range(0x1800, 0x180E), ...range(0x1810, 0x1819), ...range(0x1820, 0x1842)] },
];
/** The sets offered as quick picks (the dialogs search every language and script besides). */
export const TARGET_SETS = FIXED_SETS;

// Sets made of several languages. One script, one set: Bengali holds the two letters Assamese has of its own, Ethiopic those of Amharic and of Tigrinya.
const JOINED = {
  bengali: ['Bengali', 'bn as', 'bn'], ethiopic: ['Ethiopic', 'am ti', 'am'],
  'reach:slavic': ['Cyrillic: Slavic', 'ru uk be bg sr mk bs-Cyrl rue'], 'reach:caucasus': ['Cyrillic: Caucasus', 'ab abq ady av ce dar inh kbd krc kum lbe lez nog os tab xdq az-Cyrl'],
  'reach:volga': ['Cyrillic: Volga and Urals', 'ba cv koi kv mdf mhr mrj myv tt udm xal'], 'reach:central-asia': ['Cyrillic: Central Asia', 'kk ky tg uz-Cyrl kaa tk-Cyrl dng'], 'reach:siberia': ['Cyrillic: Siberia and Mongolia', 'mn bua sah tyv alt kjh eve evn'],
  'reach:urdu': ['Arabic: Urdu and Punjabi', 'ur pa-Arab skr hno phr'], 'reach:kurdish': ['Arabic: Kurdish', 'ckb ku-Arab sdh'], 'reach:jawi': ['Arabic: Malay (Jawi)', 'ms-Arab tsg-Arab'],
  'reach:ajami': ['Arabic: Africa (Ajami)', 'dje-Arab dyo-Arab ff-Arab fuf-Arab fuv-Arab ha-Arab kdh-Arab kr-Arab man-Arab rif-Arab sav-Arab snk-Arab srr-Arab sw-Arab tmh-Arab wo-Arab ary shu'],
  'reach:balochi': ['Arabic: Balochi and Brahui', 'bal bgn brh'], 'reach:north-pakistan': ['Arabic: Northern Pakistan', 'bft gju gwc gwt khw mvy phl scl trw'], 'reach:arab-central-asia': ['Arabic: Central Asia', 'kk-Arab ky-Arab uz-Arab tk-Arab sgh-Arab az-Arab'],
  'reach:africa': ['Latin: Africa', 'agq ak asa bas bem bez blo bm cgg dav dje dua dyo ebu ee ewo ff guz ha ig jgo jmc kab kam kde kea khq ki kkj kln ksb ksf lag lg ln lu luo luy mas mer mfe mg mgh mgo mua naq nd nmg nnh nso nus nyn om rn rof rw rwk saq sbp seh ses sg shi-Latn sn so st sw teo tn twq tzm vai-Latn vmw vun wo xh xog yav yo yo-BJ zu pcm af aa ada ann bba bci bin bss bwr cch dag din dyu fon gaa gux kaj kbp kcg ken kpe kr kri lgg men mfq mos nr nup ny rif sef shk sid snk srr ss ssy sus tem tiv tmh ts ve'],
  'reach:americas': ['Latin: the Americas and the Pacific', 'arn cad cho cic dgr gn haw hop ht iu-Latn kek kgp kl ksd lkt meu mh mi mic moh mus nv oka pap pis qu quc rop tet to tpi trv wbp yap yrl'], 'reach:europe': ['Latin: smaller languages of Europe', 'cy csb liv ltg lzz prg sgs smn sms szl'],
};
/** The languages of the two European sets that write some letters their own way, beside those of Europe that go beyond them. */
const FIXED_LANGS = { 'latin-core': 'ca nl', 'latin-plus': 'ca nl pl ro tr' };
/** The languages a set is for, by code: one, those of a preset, or every language of a script. */
export const languagesOf = (id) => { const own = /^lang\+?:(.+)$/.exec(id || '')?.[1]; const every = /^every:(\w+)$/.exec(id || '')?.[1]; return own ? [own] : every ? LANGUAGES.filter(l => l.script === every).map(l => l.code) : (JOINED[id]?.[1] || FIXED_LANGS[id] || '').split(' ').filter(Boolean); };
/** `lang`: the language whose shapes it goes by, where it has one. */
const joined = (codes, lang) => { const sets = codes.map(c => targetSet(`lang:${c}`)).filter(Boolean); return { script: sets[0]?.script, ...(lang && { lang }), cps: [...new Set(sets.flatMap(x => x.cps))] }; };

const setCache = new Map();
/** A target set by id: 'latin-core', 'lang:bn', 'lang+:bn' (with less common letters), 'every:Latn' (all its languages), 'script:Arab' (all its characters). */
export const targetSet = (id) => {
  if (setCache.has(id)) return setCache.get(id);
  let set = FIXED_SETS.find(t => t.id === id) || null;
  if (!set && id === 'bangla') set = { ...targetSet('lang:bn'), id };
  if (!set && JOINED[id]) { const [label, codes, lang] = JOINED[id]; set = { id, label, ...joined(codes.split(' '), lang) }; }
  const every = /^every:(\w+)$/.exec(id || '')?.[1]; if (!set && SCRIPT_BY_ID[every]) set = { // (Latin with the signs of its larger sets too)
    id, label: `${scriptName(every)}: every language`, ...joined(LANGUAGES.filter(l => l.script === every).map(l => l.code), null), script: every };
  if (every === 'Latn') set.cps = [...new Set([...set.cps, ...LATIN_PLUS])];
  const m = /^(lang\+?|script):(.+)$/.exec(id || '');
  if (!set && m && m[1] !== 'script') {
    const cps = langSet(m[2], m[1] === 'lang+');
    if (cps) set = { id, label: `${languageName(m[2])}${m[1] === 'lang+' ? ' (all letters)' : ''}`, script: scriptsOfText(LANGUAGES_DATA[m[2]][0])[0], lang: m[2], cps };
  }
  if (!set && m && m[1] === 'script' && SCRIPT_BY_ID[m[2]]) set = { id, label: `${scriptName(m[2])}: every character`, script: m[2], cps: scriptSet(m[2]) };
  if (!set) set = stepSet(id);
  if (!set && String(id || '').startsWith('block:')) {
    const b = blockByName(id.slice(6));
    const sc = b ? scriptOfBlock(b) : null;
    if (b) set = { id, label: `Unicode block: ${b.name}`, block: b.name, script: SCRIPT_BY_ID[sc] ? sc : undefined, cps: assignedIn(b) };
  }
  setCache.set(id, set);
  return set;
};

/** The larger set of a language, with its less common letters (Hebrew points, Persian harakat) and the digits of its script: { id, more: how many are added, words: what they are }, or null when it has none. */
export const largerSet = (id) => {
  const step = nextStep(id); if (step) return { id: step, more: targetSet(step).cps.length - targetSet(id).cps.length, step: true };
  const m = /^lang:(.+)$/.exec(id || ''); const all = m && targetSet(`lang+:${m[1]}`); if (!all) return null;
  const more = all.cps.length - targetSet(id).cps.length; if (more <= 0) return null;
  const has = new Set(targetSet(id).cps); const digits = all.cps.filter(cp => !has.has(cp) && /\p{N}/u.test(String.fromCodePoint(cp))).length;
  return { id: all.id, more, words: !digits ? plural(more, 'less common letter') : digits === more ? `${digits} digits of its own` : `${plural(more - digits, 'less common letter')} and ${digits} digits of its own` };
};

/** Every character the font aims for (its target sets plus extra characters). */
export const targetChars = (targets) => {
  if (!targets) return [];
  const out = new Set();
  (targets.sets || []).forEach(id => (targetSet(id)?.cps || []).forEach(cp => out.add(cp)));
  [...(targets.extra || '')].forEach(ch => { const cp = ch.codePointAt(0); if (cp > 0x20) out.add(cp); });
  return [...out];
};

/** How far each target set is: { id, label, done, total, missing: cps[], empty: gids[] } */
export const targetProgress = (p, targets) => {
  const byCp = new Map();
  p.glyphs.forEach((g, i) => { if (!g.removed) g.unicodes.forEach(cp => { if (!byCp.has(cp)) byCp.set(cp, i); }); });
  const drawn = (gid) => hasDrawing(p, p.glyphs[gid]) || isBlank(p.glyphs[gid], p);
  const rows = (targets?.sets || []).map(id => targetSet(id)).filter(Boolean).map((t) => {
    const missing = []; const empty = []; let done = 0;
    t.cps.forEach((cp) => {
      const gid = byCp.get(cp);
      if (gid === undefined) missing.push(cp);
      else if (!drawn(gid)) empty.push(gid);
      else done++;
    });
    return { id: t.id, label: t.label, done, total: t.cps.length, missing, empty };
  });
  return rows;
};

/** A name for a new glyph of a character. */
export const nameForChar = (cp) => (cp === 0x20 ? 'space' : cp === 0xA0 ? 'nbspace' : cp === 0x25CC ? 'dottedcircle' : (cp >= 0x41 && cp <= 0x5A) || (cp >= 0x61 && cp <= 0x7A) ? String.fromCharCode(cp) : (cp >= 0x30 && cp <= 0x39) ? ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'][cp - 0x30] : uniName(cp));

/** New glyphs for the characters a font lacks ({ name, unicodes }[]), named as parseGlyphList names them; with `cut: true` when they are more than a font can hold. */
export const glyphListForCps = (cps, project) => {
  const out = [];
  const seenNames = new Set(project.glyphs.filter(g => !g.removed).map(g => g.name));
  const seenCps = new Set(project.glyphs.filter(g => !g.removed).flatMap(g => g.unicodes));
  cps.forEach((cp) => {
    if (seenCps.has(cp) || cp < 0x20) return;
    if (out.length + project.glyphs.length >= MOST_GLYPHS) { out.cut = true; return; }
    seenCps.add(cp);
    let name = nameForChar(cp);
    while (seenNames.has(name)) name += '.1';
    seenNames.add(name);
    out.push({ name, unicodes: [cp] });
  });
  return out;
};

const isCharacter = (cp) => cp >= 0x20 && cp <= 0x10FFFF && !(cp >= 0xD800 && cp <= 0xDFFF);
/**
 * Code points typed for a glyph: 0995, U+995, uni0995, or the character itself (ক, A). The ones it already has may stay.
 * @returns {{ cps: number[], bad: string | null }} bad = the first part that cannot be read
 */
export const parseCodePoints = (text, had = []) => {
  const typed = String(text).trim(); const cps = new Set();
  const toks = /^,+$/.test(typed) ? [','] : typed.split(/[\s,]+/).filter(Boolean);
  for (const tok of toks) {
    const m = /^(?:u\+?|uni|0x)?([0-9a-f]{2,6})$/i.exec(tok) || /^u\+([0-9a-f])$/i.exec(tok);
    const cp = [...tok].length === 1 ? tok.codePointAt(0) : m ? parseInt(m[1], 16) : NaN;
    if (!isCharacter(cp) && !had.includes(cp)) return { cps: [], bad: tok };
    cps.add(cp);
  }
  return { cps: [...cps], bad: null };
};

const MOST_GLYPHS = 65535; // what a font has room for
const GLYPH_NAME = /^[A-Za-z][A-Za-z0-9-]*[._][A-Za-z0-9._-]+$/;
const CODE = /^(?:u\+?([0-9a-f]{4,6})(?:[-–]u\+?([0-9a-f]{4,6}))?|uni([0-9A-F]{4}))$/i;
const codeOf = (tok) => { const m = CODE.exec(tok); return m && !(m[3] && !/^uni[0-9A-F]{4}$/.test(tok)) ? m : null; }; // "uniface" is letters, uni0995 a code
/**
 * What to add from typed text: characters (কখ, abc), code points and ranges (U+0995, uni0995, U+0995-U+09A0),
 * glyph names (/a.ss01 or words with a dot or underscore: a.sc f_i beh-ar.init). A comma parts codes and names; anywhere
 * else it is a character like the rest.
 * @returns {{ name: string, unicodes: number[] }[]} with `cut: true` when a range holds more than a font can,
 *   and `refused`: the names a glyph may not have
 */
export const parseGlyphList = (text, project) => {
  const out = []; out.refused = [];
  const seenNames = new Set(project.glyphs.filter(g => !g.removed).map(g => g.name));
  const seenCps = new Set(project.glyphs.filter(g => !g.removed).flatMap(g => g.unicodes));
  const addCp = (cp) => { if (seenCps.has(cp) || !isCharacter(cp)) return; seenCps.add(cp); let name = nameForChar(cp); while (seenNames.has(name)) name += '.1'; seenNames.add(name); out.push({ name, unicodes: [cp] }); };
  const addName = (name) => {
    if (seenNames.has(name)) return;
    if (!validGlyphName(name)) { out.refused.push(name); return; }
    seenNames.add(name); out.push({ name, unicodes: [] }); };
  const isWord = (tok) => !!codeOf(tok) || GLYPH_NAME.test(tok) || /^\/./.test(tok);
  const tokens = composed(String(text)).replace(/(u\+?[0-9a-f]{4,6})\s*([-–])\s*(?=u\+?[0-9a-f]{4,6})/gi, '$1$2').split(/\s+/).filter(Boolean)
    .flatMap((tok) => { const parts = tok.split(',').filter(Boolean); return parts.some(isWord) ? parts : [tok]; });
  tokens.forEach((tok) => {
    const r = codeOf(tok);
    if (r) {
      const a = parseInt(r[1] || r[3], 16); const b = r[2] ? parseInt(r[2], 16) : a; const last = Math.min(Math.max(a, b), 0x10FFFF);
      for (let cp = Math.min(a, b); cp <= last; cp++) {
        if (out.length + project.glyphs.length >= MOST_GLYPHS) { out.cut = true; break; }
        if (/\P{Cn}/u.test(String.fromCodePoint(cp))) addCp(cp);
      }
      return;
    }
    if (tok.startsWith('/') && tok.length > 1) { addName(tok.slice(1)); return; }
    if (GLYPH_NAME.test(tok)) { addName(tok); return; }
    [...tok].forEach(ch => addCp(ch.codePointAt(0)));
  });
  return out;
};

// Letters of the sequences count; their marks only where they are part of the spelling: not the stress
// marks of Russian or Dutch, but the points of Yiddish and the tones on letters such as ɛ and ɔ
const needed = (row) => {
  const european = EUROPE.has(scriptsOfText(row[0])[0]);
  return (row[3] || '').split(' ').filter(s => s && !NUKTA.has(s.normalize('NFD'))).flatMap((s) => { const l = [...s.normalize('NFC')]; return european && !/[\u0180-\u02AF]/.test(l[0]) ? l.filter(ch => !/\p{M}/u.test(ch)) : l; });
};
/**
 * Which languages a font writes (in the manner of Hyperglot): a language counts when every letter
 * of its main set, those given only as sequences included, is drawn, either as itself or as its letter and marks (NFD). `toDraw` has the
 * languages whose letters are all in the font, some of them still empty.
 * @returns {{ supported: { code, name, script }[], toDraw: { code, name, script }[], near: { code, name, script, missing: number[] }[] }}
 */
export const languageCoverage = (p, opts) => inOneGo(readLanguages(p, opts));
/** The same, language by language (pieces.js). */
export const readLanguages = function* (p, { nearLimit = 5 } = {}) {
  const has = new Set(); const drawn = new Set();
  p.glyphs.forEach((g) => { if (g.removed || !g.unicodes.length) return; const ink = isBlank(g, p) || hasDrawing(p, g); g.unicodes.forEach((cp) => { has.add(cp); if (ink) drawn.add(cp); }); });
  // the same characters, drawn and waiting, as the last time: the same answer, and the very same object, so nothing
  // that is made from it is made again (most changes to a font are to a drawing, and leave both sets as they were)
  if (lastCoverage && lastCoverage.nearLimit === nearLimit && sameSet(has, lastCoverage.has) && sameSet(drawn, lastCoverage.drawn)) return lastCoverage.result;
  const ok = (l, set) => set.has(l.cp) || (l.parts.length > 0 && l.parts.every(c => set.has(c)));
  const known = new Map(); // (a letter that hundreds of languages share is asked for once: 0 not there, 1 waits for a drawing, 2 drawn)
  const stateOf = (l) => { let s = known.get(l.cp); if (s === undefined) { s = ok(l, has) ? (ok(l, drawn) ? 2 : 1) : 0; known.set(l.cp, s); } return s; };
  const supported = []; const near = []; const toDraw = [];
  for (let i = 0; i < LANGUAGES.length; i++) {
    const letters = lettersOfLanguage(i); const missing = []; let undrawn = 0;
    for (const l of letters) { const s = stateOf(l); if (s === 0) missing.push(l.cp); if (s < 2) undrawn++; }
    const waits = undrawn > missing.length; const lang = LANGUAGES[i];
    if (!missing.length) (waits ? toDraw : supported).push(lang);
    else if (!waits && missing.length <= nearLimit && missing.length < letters.length / 3) near.push({ ...lang, missing });
    yield i;
  }
  const result = { supported, near, toDraw }; lastCoverage = { has, drawn, nearLimit, result };
  return result;
};
let lastCoverage = null;
const sameSet = (a, b) => { if (a.size !== b.size) return false; for (const v of a) if (!b.has(v)) return false; return true; };
// What each language asks for does not depend on the font: its letters, their capitals, and for each the letter and
// marks it can be made of. Working that out (normal forms, the letters' classes) was nearly all of the time this took.
const LETTERS = [];
const lettersOfLanguage = (i) => {
  if (!LETTERS[i]) {
    const l = LANGUAGES[i];
    const row = LANGUAGES_DATA[l.code];
    const letters = new Set([...row[0], ...needed(row)].filter(ch => /[\p{L}\p{M}]/u.test(ch)));
    [...letters].forEach((ch) => { const up = capitalOf(ch); if (up) letters.add(up); });
    LETTERS[i] = [...letters].map(ch => ({ cp: ch.codePointAt(0), parts: [...ch.normalize('NFD')].map(c => c.codePointAt(0)) }));
  }
  return LETTERS[i];
};
/** `languageCoverage` as it was first written, every language read anew at each call: kept to prove the quick one says the same (tests/extras-coverage.test.js). */
export const languageCoverageSlow = (p, { nearLimit = 5 } = {}) => {
  const has = new Set(); const drawn = new Set();
  p.glyphs.forEach((g) => { if (g.removed || !g.unicodes.length) return; const ink = isBlank(g, p) || hasDrawing(p, g); g.unicodes.forEach((cp) => { has.add(cp); if (ink) drawn.add(cp); }); });
  const ok = (ch, set) => set.has(ch.codePointAt(0)) || [...ch.normalize('NFD')].every(c => set.has(c.codePointAt(0)));
  const supported = []; const near = []; const toDraw = [];
  LANGUAGES.forEach((l) => {
    const row = LANGUAGES_DATA[l.code];
    const letters = new Set([...row[0], ...needed(row)].filter(ch => /[\p{L}\p{M}]/u.test(ch)));
    [...letters].forEach((ch) => { const up = capitalOf(ch); if (up) letters.add(up); });
    const missing = [...letters].filter(ch => !ok(ch, has)); const waits = [...letters].filter(ch => !ok(ch, drawn)).length > missing.length;
    if (!missing.length) (waits ? toDraw : supported).push(l);
    else if (!waits && missing.length <= nearLimit && missing.length < letters.size / 3) near.push({ ...l, missing: missing.map(ch => ch.codePointAt(0)) });
  });
  return { supported, near, toDraw };
};
