// The words the collision finder sets (S23), made from the font itself: the sample and extreme words
// of its scripts, the texts typed in its text tabs, every conjunct it should write, each mark on each
// letter, the reph over a letter with ি or ী, and (for scripts whose letters stand apart) every letter
// beside every other. Also: the list of what was found, kept as the words come in, and the small
// picture of a place.

import { hasInk } from '../fontlab/engine/project';
import { sourceOf } from '../fontlab/engine/source';
import { SCRIPT_BY_ID, extremeWords, isConsonant, scriptOf } from '../fontlab/engine/scripts';
import { clusterList, clusterScriptsOf } from '../fontlab/engine/conjuncts';
import { joiningType } from '../fontlab/engine/joining';

const MOST = 16000; // words in one run
const RA = { Beng: 'র', Deva: 'र', Gujr: 'ર', Orya: 'ର' };
const isMarkChar = (ch) => /\p{M}/u.test(ch);

/** Letters of a script touch on purpose when it writes under a headline, joins, or builds clusters. */
export const standsApart = (id) => { const sc = SCRIPT_BY_ID[id]; return !!sc && sc.model === 'simple' && sc.dir !== 'rtl'; };

/**
 * The words to set.
 * @param {{ texts?: string[], most?: number }} opts  texts: lines typed in the text tabs (the project keeps its own too)
 * @returns {{ text: string, bases: boolean, from: string }[]}  bases: letters against letters count in this word; from: where the word comes from
 */
export const collisionWords = (p, { texts = [], most = MOST } = {}) => {
  const out = []; const seen = new Set();
  const has = new Set(p.glyphs.flatMap(g => (g.removed ? [] : g.unicodes)));
  // (a word with a character the font lacks would be set with the empty box of a missing glyph: left out)
  const add = (text, from, bases = false) => { const t = (text || '').trim(); if (!t || seen.has(t) || out.length >= most || [...t].some(c => !has.has(c.codePointAt(0)) && !/[\u200C\u200D]/.test(c))) return; seen.add(t); out.push({ text: t, bases, from }); };
  const byScript = new Map(); // script id → { letters: [ch], marks: [ch] } of the drawn glyphs
  p.glyphs.forEach((g) => { if (!hasInk(p, g)) return; g.unicodes.forEach((cp) => { const ch = String.fromCodePoint(cp); const mark = isMarkChar(ch); if (!mark && !/\p{L}/u.test(ch)) return; const id = scriptOf(cp); const s = byScript.get(id) || byScript.set(id, { letters: [], marks: [] }).get(id); (mark ? s.marks : s.letters).push(ch); }); });
  const scripts = [...byScript.keys()].filter(id => SCRIPT_BY_ID[id]);
  // 1. what was typed, and the scripts' own words
  [...texts, ...(sourceOf(p).textHistory || [])].forEach(line => (line || '').split(/\s+/).forEach(w => add(w, 'typed', [...w].some(c => standsApart(scriptOf(c.codePointAt(0)))))));
  scripts.forEach((id) => { [...(SCRIPT_BY_ID[id].sample || '').split(/\s+/), ...extremeWords(id)].forEach(w => add(w, 'words', standsApart(id))); });
  // 2. conjuncts, bare and with the signs that reach over or under them
  clusterScriptsOf(p).forEach((sc) => {
    const signs = (byScript.get(sc.id)?.marks || []).filter(m => m.codePointAt(0) !== sc.virama);
    clusterList(p, sc.id).forEach((c) => { add(c, 'conjuncts'); });
    // the reph over each consonant, alone and with every sign (reph against ি and ী is the classic one)
    const ra = RA[sc.id]; const virama = String.fromCodePoint(sc.virama); const cons = (byScript.get(sc.id)?.letters || []).filter(ch => isConsonant(sc.id, ch.codePointAt(0)));
    if (ra && cons.includes(ra)) cons.forEach((c) => { add(`${ra}${virama}${c}`, 'reph'); signs.forEach(s => add(`${ra}${virama}${c}${s}`, 'reph')); });
    clusterList(p, sc.id).slice(0, 400).forEach((c) => { signs.forEach(s => add(c + s, 'conjuncts')); });
  });
  // 3. each mark on each letter of its script (shared marks go on every script's letters), then the letter after it
  const shared = [...(byScript.get('Zinh')?.marks || []), ...(byScript.get('Zyyy')?.marks || [])];
  scripts.forEach((id) => {
    const { letters, marks } = byScript.get(id); const all = [...marks, ...(standsApart(id) ? shared : [])]; if (!all.length || !letters.length) return;
    const next = letters[0];
    letters.slice(0, 120).forEach((l) => { all.forEach(m => add(`${l}${m}${next}`, 'marks')); });
  });
  // 4. letters that stand apart: each beside each (the first 70 of a script), so that an overhang or a tight side shows
  scripts.filter(standsApart).forEach((id) => { const ls = byScript.get(id).letters.filter(ch => joiningType(ch.codePointAt(0)) === 'U').slice(0, 70); ls.forEach(a => ls.forEach(b => add(a + b, 'pairs', true))); });
  return out;
};

/** A new, empty list of what was found. */
export const newHits = () => ({ seen: new Map(), rows: [] });

/**
 * Put one shaped word's collisions (`wordCollisions`) into the list: the same two glyphs meeting the
 * same way are one row, with the first word and how many words have it.
 */
export const addHits = (hits, word, found, from = '') => {
  found.forEach((c) => {
    const ga = word.glyphs[c.a]; const gb = word.glyphs[c.b]; const dx = Math.round(gb.x - ga.x); const dy = Math.round(gb.y - ga.y);
    const key = `${c.gids[0]}|${c.gids[1]}|${dx}|${dy}`; const had = hits.seen.get(key);
    if (had) { had.count++; return; }
    const row = { key, text: word.text, from, count: 1, gids: c.gids, names: c.names, distance: c.distance, kind: c.kind, dx: gb.x - ga.x, dy: gb.y - ga.y, x: c.x - ga.x, y: c.y - ga.y, clusters: [ga.cluster, gb.cluster] };
    hits.seen.set(key, row); hits.rows.push(row);
  });
  return hits;
};

/** Worst first: glyphs that overlap before those that only come near, the nearer before the further, then the place more words have. */
export const sortHits = (rows) => rows.slice().sort((a, b) => a.distance - b.distance || b.count - a.count || a.text.localeCompare(b.text));

/** In words, what a row says. */
export const hitText = (row, show = n => n) => (row.kind === 'overlap' ? `${show(row.names[0])} touches ${show(row.names[1])}` : `${show(row.names[0])} comes within ${Math.round(row.distance)} of ${show(row.names[1])}`);

/**
 * The frame of the small picture of a place: a square round the spot where the two glyphs meet, in
 * the first glyph's coordinates (y up), large enough to tell the letters.
 */
export const hitFrame = (row, upm) => { const r = upm * 0.3; return { x: row.x - r, y: row.y - r, size: 2 * r }; };

/** The rows that have to do with what was typed: a glyph by its character or name, or a word. */
export const filterHits = (rows, q, show = n => n) => { const s = (q || '').trim(); if (!s) return rows; const low = s.toLowerCase(); return rows.filter(r => r.text.includes(s) || r.names.some(n => n === s || show(n) === s || ([...s].length > 1 && n.toLowerCase().startsWith(low)))); };
