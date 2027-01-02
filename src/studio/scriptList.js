// The scripts a new font can be for, as the list shows them (a script, not a language): each stands for its usual set of characters. Where languages
// of one script need other letters or shapes, they are chosen beside the styles (PRESETS in typePictures.js).

import { SCRIPTS, SCRIPT_BY_ID, scriptAnswers, scriptOf } from '../fontlab/engine/scripts';
import { composed, noCodeLetters } from '../fontlab/engine/sequenceLetters';
import { typeScriptOf } from '../fontlab/engine/fontTypes';
import { recipeOf } from '../fontlab/engine/families';
import { formsWanted } from '../fontlab/engine/localForms';
import { LANGUAGES, languageName, languagesOf, targetSet } from './glyphSets';
import { firstStep } from './stepSets';
import { PRESETS } from './typePictures';

const USUAL = {
  Latn: 'lang:en', Hani: 'step:zh:first', Kana: 'step:ja:school1', Hang: 'step:ko:jamo', Arab: 'lang:ar', Deva: 'lang:hi', Beng: 'bengali', Cyrl: 'lang:ru', Grek: 'lang:el', Hebr: 'lang:he', Armn: 'lang:hy', Geor: 'lang:ka', Guru: 'lang:pa', Gujr: 'lang:gu', Orya: 'lang:or',
  Taml: 'lang:ta', Telu: 'lang:te', Knda: 'lang:kn', Mlym: 'lang:ml', Sinh: 'lang:si', Thai: 'lang:th', Laoo: 'lang:lo', Khmr: 'lang:km', Mymr: 'lang:my', Tibt: 'lang:bo', Ethi: 'ethiopic', Tfng: 'lang:zgh', Mong: 'mong-trad',
};
const NAMES = { Hani: 'Han', Kana: 'Kana', Tglg: 'Baybayin' };
/** A script's name in the list. Kana is the Japanese set: both kana, and kanji with them. */
export const shortName = (id) => NAMES[id] || SCRIPT_BY_ID[id]?.name || id;
/** What a font of this script begins with. */
export const usualSet = (id) => USUAL[id] || `script:${id}`;
/** The entry a character set belongs to. */
export const entryOf = (set) => typeScriptOf(targetSet(set));

/** By how many people write them, then by place. */
export const GROUPS = [
  ['Most used', ['Latn', 'Hani', 'Arab', 'Deva', 'Beng', 'Cyrl', 'Kana', 'Hang']], ['South Asia', ['Telu', 'Taml', 'Gujr', 'Knda', 'Orya', 'Mlym', 'Guru', 'Sinh', 'Tibt']], ['South-East Asia', ['Thai', 'Mymr', 'Khmr', 'Laoo']],
  ['Middle East and Africa', ['Hebr', 'Ethi', 'Tfng']], ['Europe and Central Asia', ['Grek', 'Armn', 'Geor', 'Mong']],
];
const NAMED = new Set(GROUPS.flatMap(g => g[1]));
/** Every other script, by name. (Hiragana goes with katakana, as Kana.) */
export const OTHERS = SCRIPTS.filter(s => !['Zsym', 'Hira'].includes(s.id) && !NAMED.has(s.id)).map(s => s.id).sort((a, b) => shortName(a).localeCompare(shortName(b)));
export const COUNT = SCRIPTS.length - 1;

/** The set a language is chosen by: its first step where it has steps, and the script's own set where that holds the language whole. */
export const setOfLanguage = (code) => (/^latin-|^mong-|:/.test(code) ? code : ['bn', 'as'].includes(code) ? 'bengali' : ['am', 'ti'].includes(code) ? 'ethiopic' : firstStep(code) || `lang:${code}`);
/** What is found for some words: scripts by name, then scripts by a language written in them: [{ id, set, name, of }]. */
export const findScripts = (words) => {
  const q = words.trim().toLowerCase(); if (!q) return [];
  const byName = [...NAMED, ...OTHERS].filter(id => shortName(id).toLowerCase().includes(q) || scriptAnswers(id, q) || (id === 'Kana' && 'japanese hiragana kanji'.includes(q))).map(id => ({ id, set: usualSet(id), name: shortName(id), of: '' }))
    .sort((a, b) => b.name.toLowerCase().startsWith(q) - a.name.toLowerCase().startsWith(q));
  const had = new Set(byName.map(x => x.set));
  const word = (name) => ` ${name.toLowerCase().replace(/[()]/g, ' ')}`.includes(` ${q}`); // (from the beginning of a word: "hin" is not in "Chinese")
  const byLanguage = LANGUAGES.filter(l => !/^zh-Hant-M/.test(l.code) && (word(l.name) || word(languageName(l.code, l.code)))).sort((a, b) => b.name.toLowerCase().startsWith(q) - a.name.toLowerCase().startsWith(q)).slice(0, 12)
    .map((l) => { const set = setOfLanguage(l.code); const id = entryOf(set); return { id, set, name: l.name, of: shortName(id) }; }).filter(x => x.id && SCRIPT_BY_ID[x.id] && !had.has(x.set) && had.add(x.set));
  return [...byName, ...byLanguage];
};

/** How a script is written, in a few words for its heading. */
export const howWritten = (id) => {
  const s = SCRIPT_BY_ID[id]; if (!s) return ''; if (id === 'Kana') return 'Hiragana, katakana and kanji, each in a square'; if (id === 'Hang') return 'Syllables built from 51 jamo';
  const way = s.dir === 'rtl' ? 'Written from right to left' : s.dir === 'ttb' ? 'Written from top to bottom' : ''; const join = ['arabic', 'mongolian'].includes(s.model) ? 'letters join' : s.metrics.headline ? 'Letters hang from a headline' : s.virama ? 'Consonants join into clusters' : s.model === 'cjk' ? 'Each character in a square' : s.model === 'thai' ? 'Signs stand above and below the letters' : '';
  return [way, join].filter(Boolean).join(', ');
};

const list = (x) => (Array.isArray(x) ? x : [x]); const ownOf = (picks, script) => picks.filter(p => entryOf(p) === script);
/** What "All" ticks: every language of the script in the data, and the presets that hold more than languages (points, other alphabets). */
const allOf = (script) => [...(targetSet(`every:${script}`)?.cps.length ? [`every:${script}`] : []), ...(PRESETS[script] || []).slice(1).flatMap(([x]) => list(x)).filter(x => /^(lang\+|script):/.test(x))];
/** The picks with `next` in the place of the script's own ones, and its basic set always among them. */
const withOwn = (picks, script, next) => { const basic = PRESETS[script]?.[0][0]; const all = [...new Set([...(basic ? [basic] : []), ...next])]; let put = false; const out = picks.flatMap((p) => { if (entryOf(p) !== script) return [p]; if (put) return []; put = true; return all; }); return put ? out : [...out, ...all]; };
/** Each script of the picks with its basic set. */
export const withBasics = (picks) => Object.keys(PRESETS).reduce((l, s) => (ownOf(l, s).length ? withOwn(l, s, ownOf(l, s)) : l), picks);
/** The presets of a script: { all: true | false | 'mixed', rows: [{ sets, name, on, basic, more: it stands under More }] }, or null where there is no choice. */
export const presetsOf = (picks, script) => {
  if (!PRESETS[script]) return null; const own = ownOf(picks, script); const every = own.includes(`every:${script}`); const has = (x) => own.includes(x) || (every && !/^(lang\+|script):/.test(x));
  const rows = PRESETS[script].map(([x, name, more = false], i) => ({ sets: list(x), name, more, basic: !i, on: !i || list(x).every(has) })); const full = allOf(script).every(x => own.includes(x));
  return { all: full || (own.some(p => p !== PRESETS[script][0][0] && !p.startsWith('block:')) ? 'mixed' : false), rows };
};
/** How many things are chosen that stand under More only: presets there, languages and blocks by themselves, an alphabet of one's own. */
export const underMore = (picks, script, extra = '') => {
  const rows = presetsOf(picks, script)?.rows || []; const own = ownOf(picks, script); const every = own.includes(`every:${script}`); const known = new Set(rows.flatMap(r => r.sets));
  return (every ? 0 : rows.filter(r => r.more && r.on).length) + (rows.length ? own.filter(p => !known.has(p) && /^(lang|block):/.test(p)).length : 0) + (extra.trim() ? 1 : 0);
};
/** All of them, or the basic set again. What was ticked by Unicode block stays. */
export const toggleAll = (picks, script) => withOwn(picks, script, [...(presetsOf(picks, script).all === true ? [] : allOf(script)), ...ownOf(picks, script).filter(p => p.startsWith('block:'))]);
/** One preset (or a language, or a block) on or off. Taken out of "All", the other presets stay. */
export const toggleSets = (picks, script, sets) => {
  const own = ownOf(picks, script); const every = `every:${script}`; const rows = presetsOf(picks, script)?.rows; const asOne = rows?.find(r => r.sets.join() === sets.join());
  if (asOne ? asOne.on : sets.every(x => own.includes(x))) { const kept = own.includes(every) && asOne ? [...own.filter(p => p !== every), ...rows.filter(r => r !== asOne && r.on).flatMap(r => r.sets)] : own; return withOwn(picks, script, kept.filter(p => !sets.includes(p))); }
  return withOwn(picks, script, [...own, ...sets]);
};
/** One of Han's three shapes, with the size of set nearest to the one that was on. */
export const withShape = (picks, script, set) => withOwn(picks, script, [set, ...ownOf(picks, script).filter(p => p.startsWith('block:'))]);
/** Whether the app puts a letter together: from a letter and its marks as Unicode has it, or from an Arabic shape and dots (families.js). */
const isBuilt = (cp) => { const how = recipeOf(cp); return /\p{M}/u.test(String.fromCodePoint(cp).normalize('NFD').slice(1)) || (!!how?.shape && how.base !== cp); };
const letters = (sets) => new Set(sets.flatMap(x => targetSet(x)?.cps || []).filter(cp => /\p{L}/u.test(String.fromCodePoint(cp))));
/** The letters of a script's picks and of an alphabet of one's own (`extra`, those without a code too): { all, more: beyond the basic set, built: how many of those are a letter with marks }. */
export const lettersOf = (picks, script, extra = '') => { const now = letters(ownOf(picks, script)); const mine = (ch) => /\p{L}/u.test(ch) && scriptOf(ch.codePointAt(0)) === script; [...composed(extra)].forEach((ch) => { if (mine(ch)) now.add(ch.codePointAt(0)); }); const noCode = noCodeLetters(extra).filter(x => mine(x.parts[0])).length; const base = letters([PRESETS[script]?.[0][0] || usualSet(script)]); const more = [...now].filter(cp => !base.has(cp)); return { all: now.size + noCode, more: more.length + noCode, built: more.filter(isBuilt).length + noCode }; };
/** The letters that languages of a script's picks write their own way (localForms.js), in a font with these characters. `drawn`: its letters begin with a drawing. */
export const ownWays = (picks, script, cps, drawn = false) => formsWanted(ownOf(picks, script).flatMap(languagesOf), new Set(cps), { drawn }).filter(x => x.set.script === script);
/** Who writes what its own way: { who: names of languages, letters }. */
export const waysText = (ways) => ({ who: [...new Set(ways.flatMap(({ id, set, codes }) => (id !== 'turkish' && codes.length > 1 && codes.length === set.codes.split(' ').length ? set.label.split(' and ') : codes.map(c => languageName(c)))))], letters: [...new Set(ways.flatMap(x => x.shows.split(' ')))].join(' ') });
