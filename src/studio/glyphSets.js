// What kind of glyph each one is (script, category, section), for the Font tab's sidebar and
// sections, and the character sets a font can aim for (its targets).

import { uniName } from '../fontlab/engine/project';

const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const has = (re) => (cp) => re.test(String.fromCodePoint(cp));
const isBengali = has(/\p{Script=Bengali}/u);
const isLatin = has(/\p{Script=Latin}/u);

// Bangla, in the order a Bangla speaker learns it
const BN_VOWELS = range(0x985, 0x994).filter(has(/\p{L}/u));
const BN_CONSONANTS = [...range(0x995, 0x9B9).filter(has(/\p{L}/u)), 0x9CE, 0x9DC, 0x9DD, 0x9DF];
const BN_VOWEL_SIGNS = [...range(0x9BE, 0x9CC).filter(has(/\p{M}/u)), 0x9D7, 0x9E2, 0x9E3];
const BN_SIGNS = [0x981, 0x982, 0x983, 0x9BC, 0x9CD, 0x9BD, 0x9FA, 0x9FB, 0x9F2, 0x9F3, 0x964, 0x965];
const BN_DIGITS = range(0x9E6, 0x9EF);

/** The section a glyph goes in (Font tab, sections view). */
export const SECTIONS = [
  { id: 'bn-vowels', label: 'Bangla vowels', test: (cp) => BN_VOWELS.includes(cp) },
  { id: 'bn-consonants', label: 'Bangla consonants', test: (cp) => BN_CONSONANTS.includes(cp) },
  { id: 'bn-signs', label: 'Bangla vowel signs and marks', test: (cp) => BN_VOWEL_SIGNS.includes(cp) || BN_SIGNS.includes(cp) },
  { id: 'bn-digits', label: 'Bangla digits', test: (cp) => BN_DIGITS.includes(cp) },
  { id: 'bn-other', label: 'Other Bangla', test: (cp) => isBengali(cp) },
  { id: 'upper', label: 'Capitals', test: has(/\p{Lu}/u) },
  { id: 'lower', label: 'Small letters', test: has(/\p{Ll}/u) },
  { id: 'letters', label: 'Other letters', test: has(/\p{L}/u) },
  { id: 'digits', label: 'Figures', test: has(/\p{N}/u) },
  { id: 'punct', label: 'Punctuation', test: has(/\p{P}/u) },
  { id: 'symbols', label: 'Symbols and currency', test: has(/\p{S}/u) },
  { id: 'marks', label: 'Marks and accents', test: has(/\p{M}/u) },
  { id: 'spaces', label: 'Spaces and controls', test: has(/[\p{Z}\p{C}]/u) },
];
export const OTHER_SECTION = { id: 'unencoded', label: 'Other glyphs (conjuncts, ligatures, alternates)' };

export const sectionOf = (g) => {
  const cp = g.unicodes?.[0];
  if (cp === undefined) return OTHER_SECTION.id;
  return (SECTIONS.find(s => s.test(cp)) || SECTIONS[SECTIONS.length - 1]).id;
};

/** Script of a glyph, for the sidebar. */
export const scriptOf = (g) => {
  const cp = g.unicodes?.[0];
  if (cp === undefined) {
    if (/^(?:uni09|u09|bn|beng)|[\u0980-\u09FF]/i.test(g.name) || /_(?:uni09|u09)/i.test(g.name)) return 'Bangla';
    return 'No character';
  }
  if (isBengali(cp)) return 'Bangla';
  if (isLatin(cp)) return 'Latin';
  if (has(/\p{Script=Common}|\p{Script=Inherited}/u)(cp)) return 'Common';
  try { return new Intl.DisplayNames(['en'], { type: 'script' }).of(scriptCode(cp)) || 'Other'; } catch { return 'Other'; }
};
const SCRIPT_TESTS = [['Grek', /\p{Script=Greek}/u], ['Cyrl', /\p{Script=Cyrillic}/u], ['Arab', /\p{Script=Arabic}/u], ['Deva', /\p{Script=Devanagari}/u], ['Hebr', /\p{Script=Hebrew}/u]];
const scriptCode = (cp) => (SCRIPT_TESTS.find(([, re]) => re.test(String.fromCodePoint(cp))) || ['Zyyy'])[0];

// ---------------------------------------------------------------------------
// Character sets a font aims for (Progress, ghosts of missing glyphs)
// ---------------------------------------------------------------------------
const LATIN_KERNEL = range(0x20, 0x7E);
const LATIN_CORE = [...LATIN_KERNEL, ...range(0xA0, 0xFF), 0x131, 0x152, 0x153, 0x160, 0x161, 0x178, 0x17D, 0x17E, 0x192, 0x2C6, 0x2DC, 0x2013, 0x2014, 0x2018, 0x2019, 0x201A, 0x201C, 0x201D, 0x201E, 0x2020, 0x2021, 0x2022, 0x2026, 0x2030, 0x2039, 0x203A, 0x20AC, 0x2122, 0x2212];
const LATIN_PLUS = [...LATIN_CORE, ...range(0x100, 0x17F), 0x218, 0x219, 0x21A, 0x21B, 0x1E9E, 0x2044, 0x2070, 0x2074, 0x2075, 0x2076, 0x2077, 0x2078, 0x2079, 0x2080, 0x2081, 0x2082, 0x2083, 0x2084, 0x20B9, 0x2116, 0x2190, 0x2191, 0x2192, 0x2193, 0x2215, 0x2260, 0x2264, 0x2265, 0x25CA, 0x2248, 0x221E];
const BANGLA_LETTERS = [...BN_VOWELS, ...BN_CONSONANTS, ...BN_VOWEL_SIGNS, ...BN_SIGNS, ...BN_DIGITS, 0x200C, 0x200D, 0x25CC];

export const TARGET_SETS = [
  { id: 'latin-kernel', label: 'Latin: basic (English)', script: 'Latin', cps: LATIN_KERNEL },
  { id: 'latin-core', label: 'Latin: Western Europe', script: 'Latin', cps: LATIN_CORE },
  { id: 'latin-plus', label: 'Latin: most of Europe', script: 'Latin', cps: LATIN_PLUS },
  { id: 'bangla', label: 'Bangla letters, signs and digits', script: 'Bangla', cps: BANGLA_LETTERS },
];
export const targetSet = (id) => TARGET_SETS.find(t => t.id === id) || null;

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
  const drawn = (gid) => { const g = p.glyphs[gid]; return !!(g.contours?.length || g.components?.length) || /\p{Z}|\p{Cf}/u.test(String.fromCodePoint(g.unicodes[0] ?? 0x41)); };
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

/**
 * What to add from typed text: characters (কখ, abc), code points and ranges (U+0995, U+0995-U+09A0),
 * glyph names (/a.ss01 or words with a dot or underscore: a.sc f_i).
 * @returns {{ name: string, unicodes: number[] }[]}
 */
export const parseGlyphList = (text, project) => {
  const out = [];
  const seenNames = new Set(project.glyphs.filter(g => !g.removed).map(g => g.name));
  const seenCps = new Set(project.glyphs.filter(g => !g.removed).flatMap(g => g.unicodes));
  const addCp = (cp) => { if (seenCps.has(cp) || cp < 0x20) return; seenCps.add(cp); let name = nameForChar(cp); while (seenNames.has(name)) name += '.1'; seenNames.add(name); out.push({ name, unicodes: [cp] }); };
  const addName = (name) => { if (seenNames.has(name)) return; seenNames.add(name); out.push({ name, unicodes: [] }); };
  String(text).split(/[\s,]+/).filter(Boolean).forEach((tok) => {
    const r = /^u\+?([0-9a-f]{4,6})(?:\s*[-–]\s*u\+?([0-9a-f]{4,6}))?$/i.exec(tok);
    if (r) { const a = parseInt(r[1], 16); const b = r[2] ? parseInt(r[2], 16) : a; for (let cp = Math.min(a, b); cp <= Math.max(a, b) && cp - a < 5000; cp++) if (/\P{Cn}/u.test(String.fromCodePoint(cp))) addCp(cp); return; }
    if (tok.startsWith('/') && tok.length > 1) { addName(tok.slice(1)); return; }
    if (/^[A-Za-z][A-Za-z0-9]*[._][A-Za-z0-9._]+$/.test(tok)) { addName(tok); return; }
    [...tok].forEach(ch => addCp(ch.codePointAt(0)));
  });
  return out;
};
