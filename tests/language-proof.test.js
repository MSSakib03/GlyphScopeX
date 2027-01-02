// Every language of the data: a font of boxes with the app's own set for it is shaped with HarfBuzz on its letters and on words of
// it (the longest names of its days and months, from Unicode CLDR): no glyph missing, no dotted circle put in, and joined letters in the right forms.
import { beforeAll, describe, expect, it } from 'vitest';
import * as opentype from 'opentype.js';
import DATA from '../src/data/languages.json';
import WORDS from './language-words.json';
import { LANGUAGES, targetSet } from '../src/studio/glyphSets.js';
import { METRIC_PRESETS, createFont } from '../src/fontlab/engine/newFont.js';
import { compileProject } from '../src/fontlab/engine/project.js';
import { joiningType, makeJoiningForms } from '../src/fontlab/engine/joining.js';
import { SCRIPT_BY_ID, isConsonant } from '../src/fontlab/engine/scripts.js';
import { getHarfBuzz, layoutLine } from '../src/utils/hb.js';

let hb = null; beforeAll(async () => { hb = await getHarfBuzz(); });
const box = [[60, 0], [60, 500], [400, 500], [400, 0]].map(([x, y]) => ({ x, y, on: true }));
const MOST = 400; // characters of one language that are asked (Chinese, Japanese and Korean have thousands, all alike)
const CIRCLE = 0x25CC; const isMark = (ch) => /\p{M}/u.test(ch) || ch === '\u{1E94B}'; // (the nasal sign of Adlam is a letter by its class, and looked through like a mark)
/** The form each letter of a word takes, by Unicode's joining types. */
const formsIn = (word) => {
  const l = [...word].filter(c => !isMark(c)); const type = l.map(c => (c === '\u200D' || c === '\u0640' ? 'C' : joiningType(c.codePointAt(0)))); const on = (i) => i >= 0 && i < l.length - 1 && 'DLC'.includes(type[i]) && 'DRC'.includes(type[i + 1]);
  return l.flatMap((c, i) => ('DRL'.includes(type[i]) ? [[c, on(i - 1) ? (on(i) ? 'medi' : 'fina') : on(i) ? 'init' : '']] : []));
};
const prove = async (lang) => {
  const { code } = lang; const row = DATA[code]; const model = SCRIPT_BY_ID[lang.script]?.model; const set = new Set(targetSet(`lang:${code}`).cps); const cps = [...set];
  let p = await createFont({ family: 'P', upm: 1000, metrics: METRIC_PRESETS.latin, cps, opentype, parseCff: b => opentype.parse(b) }); const fill = () => { p = { ...p, glyphs: p.glyphs.map(g => (g.unicodes.includes(0x20) || g.components?.length ? g : { ...g, contours: [box], advance: 500, edited: true })) }; };
  const joined = model === 'arabic' || model === 'mongolian'; fill(); if (joined) { p = makeJoiningForms(p).project; fill(); }
  const bytes = compileProject(p); const say = (text) => layoutLine(hb, bytes.buffer || bytes, text, { fontSize: 1000, language: code }).glyphs.map(g => p.glyphs[g.id]); const wrong = []; const nameOf = new Map(p.glyphs.flatMap(g => g.unicodes.map(cp => [cp, g.name])));
  const ask = (text) => { const line = say(text); if (line.some(g => !g || g.name === '.notdef')) wrong.push(`${code} ${text}: missing`); else if (!text.includes('\u25CC') && line.some(g => g.unicodes.includes(CIRCLE))) wrong.push(`${code} ${text}: dotted circle`); return line; };
  const letters = [...row[0]].slice(0, MOST); const base = letters.find(c => isConsonant(lang.script, c.codePointAt(0))) || letters.find(c => /\p{L}/u.test(c)) || '';
  letters.forEach(c => ask(isMark(c) ? base + c : c)); (row[3] || '').split(' ').filter(Boolean).forEach(s => ask(isMark([...s][0]) ? base + s : s));
  const words = (WORDS[code] || '').split(' ').filter(w => w && [...w.normalize('NFC')].every(c => set.has(c.codePointAt(0)) || /\p{Cf}/u.test(c) || [...c.normalize('NFD')].every(x => set.has(x.codePointAt(0)))));
  const typed = [...words, ...(model === 'arabic' ? letters.filter(c => joiningType(c.codePointAt(0)) !== 'U').flatMap((c, i, all) => [`${c}${all[(i + 1) % all.length]}${c}`]) : [])];
  typed.forEach((w) => {
    const line = ask(w); if (model !== 'arabic') return; const got = line.map(g => g?.name || '').filter(n => !n.includes('_')); // (لا is one glyph)
    const want = formsIn(w).map(([c, form]) => `${nameOf.get(c.normalize('NFC').codePointAt(0))}${form && `.${form}`}`); const left = [...got]; const lost = want.filter((n) => { const i = left.indexOf(n); if (i >= 0) left.splice(i, 1); return i < 0; }); const pairs = line.filter(g => g?.name.includes('_')).length; if (lost.length > pairs * 2) wrong.push(`${code} ${w}: ${lost.join(' ')}`);
  });
  return { wrong, words: words.length };
};
const SCRIPTS = [['the Arabic script', l => l.script === 'Arab'], ['Cyrillic', l => l.script === 'Cyrl'], ['Devanagari', l => l.script === 'Deva'], ['Latin', l => l.script === 'Latn'], ['every other script', l => !['Arab', 'Cyrl', 'Deva', 'Latn'].includes(l.script)]];

describe('the set of each language writes it', () => {
  SCRIPTS.forEach(([name, test]) => it(name, async () => {
    const wrong = []; let asked = 0; let words = 0; for (const l of LANGUAGES.filter(test)) { const r = await prove(l); wrong.push(...r.wrong); words += r.words; asked++; }
    console.log(`${name}: ${asked} languages, ${words} words`); expect(wrong).toEqual([]);
  }, 240000));
});
