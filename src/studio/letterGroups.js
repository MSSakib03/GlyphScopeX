// Letters of other languages that a font's shapes could give (families.js, `moreLetters`), by the groups of languages that New font has, then by language.

import { LANGUAGES, languagesOf, targetSet } from './glyphSets';
import { PRESETS } from './typePictures';

const list = (x) => (Array.isArray(x) ? x : [x]);
const count = (rows) => [...new Set(rows.flatMap(r => r.cps))];
/**
 * @param {number[]} cps the letters not in the font yet
 * @returns {{ id: string, name: string, cps: number[], languages: { code, name, cps }[] }[]} a letter stands under every language that has it; those of no
 *   language in the data come last, with no languages
 */
export const otherLetters = (script, cps) => {
  const want = new Set(cps); const of = (l) => ({ code: l.code, name: l.name, cps: (targetSet(`lang:${l.code}`)?.cps || []).filter(cp => want.has(cp)) });
  const rows = new Map(LANGUAGES.filter(l => l.script === script).map(l => [l.code, of(l)]).filter(([, r]) => r.cps.length)); const grouped = new Set();
  const out = (PRESETS[script] || []).map(([sets, name], i) => { const languages = list(sets).flatMap(languagesOf).filter(c => rows.has(c) && !grouped.has(c)).map((c) => { grouped.add(c); return rows.get(c); }); return { id: i ? list(sets)[0] : 'basic', name, languages }; });
  out.push({ id: 'rest', name: 'Other languages', languages: [...rows.values()].filter(r => !grouped.has(r.code)) });
  const groups = out.filter(g => g.languages.length).map(g => ({ ...g, cps: count(g.languages) })); const had = new Set(groups.flatMap(g => g.cps)); const none = cps.filter(cp => !had.has(cp));
  return none.length ? [...groups, { id: 'none', name: 'Of no language listed here', cps: none, languages: [] }] : groups;
};
/** The languages a search finds, by name, code, group or a letter typed. */
export const findLetters = (groups, words) => {
  const q = words.trim().toLowerCase(); if (!q) return []; const typed = [...words].map(c => c.codePointAt(0)).filter(cp => cp > 0x24F);
  return groups.flatMap(g => (g.languages.length ? g.languages : [{ code: g.id, name: g.name, cps: g.cps }]).filter(l => l.name.toLowerCase().includes(q) || l.code.toLowerCase() === q || (g.languages.length > 0 && g.name.toLowerCase().includes(q)) || (typed.length > 0 && typed.every(cp => l.cps.includes(cp)))));
};
