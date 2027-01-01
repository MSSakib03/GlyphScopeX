// A glyph as people call it: its letter, not its name in the font. "uni0041" is A, "uni0628.init" is ب at the start.
// The name stays where a name is meant (the Font tab, feature code, the field that renames a glyph).

import { EVERYDAY_CLUSTERS, SCRIPT_BY_ID, mainScriptOf } from '../fontlab/engine/scripts';
import { controlLetters } from '../fontlab/engine/scriptProfiles';
import { followerOf, nearName } from '../fontlab/engine/nastaliq';

const FORM = {
  init: 'at the start', medi: 'in the middle', fina: 'at the end', isol: 'alone',
  sc: 'as a small capital', smcp: 'as a small capital', half: 'as a half form', vert: 'for upright lines', alt: 'in its other shape',
  below: 'written below', post: 'written after', pref: 'written before', tall: 'in its tall shape', short: 'in its short shape',
};
const shownChar = (cp) => { const ch = String.fromCodePoint(cp); return /\p{M}/u.test(ch) ? `◌${ch}` : ch; };
const visible = (cp) => /[\p{L}\p{M}\p{N}\p{P}\p{S}]/u.test(String.fromCodePoint(cp));
// the character a name like uni0628 or u1F600 stands for
const cpOfName = (name) => { const m = /^(?:uni([0-9A-F]{4})|u([0-9A-F]{5,6}))$/.exec(name); return m ? parseInt(m[1] || m[2], 16) : null; };

/**
 * What to call a glyph in a sentence: its character where it has one, the text a conjunct stands for, "ب at the start" for a form of a letter,
 * and its name where nothing better is known (a ligature, .notdef).
 * @param {{ glyphs: object[] }} p
 * @param {{ name: string, unicodes?: number[] }|undefined} g
 */
export const glyphWord = (p, g) => {
  if (!g) return '';
  if (g.unicodes?.length && visible(g.unicodes[0])) return shownChar(g.unicodes[0]);
  if (g.meta?.conjunct?.text) return g.meta.conjunct.text; // (ক্ক, not uni0995_uni0995)
  const dot = g.name.indexOf('.'); if (dot <= 0) return g.name;
  const base = g.name.slice(0, dot); const near = nearName(g.name); const form = near?.group ? `${FORM[near.form]}, before ${followerOf(near.group)}` : FORM[g.name.slice(dot + 1)]; if (!form) return g.name;
  const of = p?.glyphs?.find(x => !x.removed && x.name === base && x.unicodes?.length); const cp = of ? of.unicodes[0] : cpOfName(base);
  return cp !== null && cp !== undefined && visible(cp) ? `${shownChar(cp)} ${form}` : g.name;
};
/** The same for a glyph id. */
export const wordOf = (p, gid) => glyphWord(p, p.glyphs[gid]);

/**
 * What to put in a search field to find a glyph: its character when that character leads to this very glyph, else its name
 * (a form of a letter has no character of its own).
 */
export const searchWord = (p, gid) => {
  const g = p.glyphs[gid]; if (!g) return '';
  const cp = g.unicodes?.[0]; if (cp === undefined || !visible(cp) || /\s/.test(String.fromCodePoint(cp))) return g.name;
  const first = p.glyphs.findIndex(x => !x.removed && x.unicodes?.includes(cp));
  return first === gid ? String.fromCodePoint(cp) : g.name;
};

/**
 * Examples for a page's hints, from the font's own letters: a Hindi font is not told about A and V.
 * `pair`: two letters that meet; `group`: up to four letters; `ligature`: letters written as one (a conjunct, fi).
 * @returns {{ pair: [string, string], group: string[], ligature: string, latin: boolean }}
 */
export const examplesOf = (p) => {
  const has = new Set(p.glyphs.flatMap(g => (g.removed ? [] : g.unicodes || []))); const there = (text) => [...text].every(ch => has.has(ch.codePointAt(0)));
  const main = mainScriptOf(p);
  if (main === 'Latn' || !SCRIPT_BY_ID[main]) return { pair: there('AV') ? ['A', 'V'] : ['n', 'o'], group: there('OCGQ') ? ['O', 'C', 'G', 'Q'] : ['o', 'c', 'e'], ligature: 'fi', latin: true };
  const letters = [...new Set([...controlLetters(main), ...(SCRIPT_BY_ID[main].space || [])])].filter(ch => there(ch) && !/\p{M}/u.test(ch));
  const more = letters.length >= 2 ? letters : [...has].filter(cp => /\p{L}/u.test(String.fromCodePoint(cp))).slice(0, 4).map(cp => String.fromCodePoint(cp));
  const cluster = (EVERYDAY_CLUSTERS[main] || '').split(' ').find(c => c && there(c.replace(/[\u200c\u200d]/g, '')));
  return { pair: [more[0] || 'A', more[1] || more[0] || 'V'], group: more.slice(0, 4), ligature: cluster || more.slice(0, 2).join(''), latin: false };
};

/**
 * An anchor's name in a narrow column: "Bengali: above" is "above" when every anchor listed with it belongs to
 * the same script (the script says nothing then, and it used to be all that fitted), else "Bengali: above" in full.
 * @param {string} name
 * @param {string[]} among  the names shown together
 */
export const anchorWord = (name, among = [name]) => {
  const cut = (n) => { const i = n.indexOf(': '); return i > 0 ? [n.slice(0, i), n.slice(i + 2)] : ['', n]; };
  const [script, what] = cut(name); if (!script) return name;
  return among.every(n => cut(n)[0] === script) ? what : `${script.replace(/\s*\(.*\)\s*$/, '')}: ${what}`;
};

/** What a step of the history was done to, for its place in the list: "a: redraw bowl". '' when no single glyph changed. */
export const stepWord = (before, after, at = null) => {
  if (!before || !after || before.glyphs === after.glyphs) return ''; const changed = (i) => before.glyphs[i] !== after.glyphs[i];
  if (at !== null && at !== undefined && changed(at)) return wordOf(after, at);
  let one = -1; for (let i = 0; i < after.glyphs.length; i++) if (changed(i)) { if (one >= 0) return ''; one = i; } return one > 0 ? wordOf(after, one) : '';
};
