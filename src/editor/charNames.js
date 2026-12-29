// The names characters are searched by: their Unicode names (a compact table of the scripts the
// Studio knows well: charNamesData.js, about 74 KB, 22 KB sent) and the names people call them.

import { TOKENS, NAMES } from './charNamesData';
import { SCRIPTS } from '../fontlab/engine/scripts';

let table = null;
const build = () => {
  const map = new Map(); const T = (s) => s.replace(/[A-Z]/g, c => TOKENS[c.charCodeAt(0) - 65]);
  NAMES.split('\n').forEach((line) => {
    const a = line.indexOf(':'); const b = line.indexOf(':', a + 1); const start = parseInt(line.slice(0, a), 16); const first = line.slice(a + 1, b);
    line.slice(b + 1).split(',').forEach((rest, i) => { if (rest) map.set(start + i, first ? `${first} ${T(rest)}` : T(rest)); });
  });
  return map;
};
/** The Unicode name of a character in small letters ("bengali letter ka"), or '' when the table has none. */
export const charName = (cp) => { if (!table) table = build(); return table.get(cp) || ''; };

// What people say → words of the Unicode name, or the characters themselves
const SAID = {
  alif: 'alef', umlaut: 'diaeresis', trema: 'diaeresis', period: 'full stop', dot: 'full stop', hash: 'number sign', pound: 'pound sign', at: 'commercial at', slash: 'solidus', backslash: 'reverse solidus',
  underscore: 'low line', pipe: 'vertical line', bar: 'vertical line', paren: 'parenthesis', bracket: 'square bracket', brace: 'curly bracket', star: 'asterisk', caret: 'circumflex accent', hyphen: 'hyphen',
  quote: 'quotation mark', quotes: 'quotation mark', minus: 'minus', dash: 'dash', ellipsis: 'horizontal ellipsis', dots: 'horizontal ellipsis', matra: 'vowel sign', kar: 'vowel sign', chandrabindu: 'candrabindu',
  anusvar: 'anusvara', onushar: 'anusvara', bisarga: 'visarga', bishorgo: 'visarga', dari: 'danda', nuqta: 'nukta', hamzah: 'hamza', shadda: 'shadda', tashdid: 'shadda', zabar: 'fatha', zer: 'kasra', pesh: 'damma',
  taka: 'rupee', euro: 'euro sign', dollar: 'dollar sign', yen: 'yen sign', copyright: 'copyright sign', registered: 'registered sign', degree: 'degree sign', bullet: 'bullet', nbsp: 'no-break space',
  eszett: 'sharp s', thorn: 'thorn', schwa: 'schwa', dotless: 'dotless', khanda: 'khanda ta', khondo: 'khanda ta', ref: 'letter ra', reph: 'letter ra', zwj: 'zero width joiner', zwnj: 'zero width non-joiner',
};
// the sign that takes the vowel off a consonant, under each of its names
const VIRAMAS = new Set(SCRIPTS.map(s => s.virama).filter(Boolean));
const SIGN_WORDS = new Set(['hasant', 'hasanta', 'hosonto', 'hoshonto', 'halant', 'halanta', 'virama', 'viram', 'pulli', 'chandrakkala', 'coeng']);

/** Whether a text is words to look names up by: Latin letters, at least two, with spaces or hyphens ("acute", "ka", "vowel sign aa"). */
export const isNameQuery = (s) => /^[a-z][a-z -]*[a-z]$/i.test(s) && !/^u\+/i.test(s);

/**
 * Whether a character is called by these words: every word is a whole word of its name, and the last
 * one may be the beginning of a word once it is three letters long ("acut" finds the acute while it is typed).
 */
export const namedBy = (cp, query) => {
  const words = query.toLowerCase().split(/[\s]+/).filter(Boolean); if (!words.length) return false;
  if (words.length === 1 && SIGN_WORDS.has(words[0])) return VIRAMAS.has(cp);
  const name = charName(cp); if (!name) return false;
  const has = name.split(/[\s-]+/);
  // two letters name a letter ("ka", "no" in kana), so they are the last word of its name: "no" is not the no-break space
  if (words.length === 1 && words[0].length < 3) return has[has.length - 1] === words[0];
  const plain = (list) => list.every((w, i) => has.includes(w) || (i === list.length - 1 && w.length > 2 && has.some(h => h.startsWith(w))));
  if (plain(words)) return true;
  const said = words.map(w => (Object.hasOwn(SAID, w) ? SAID[w] : undefined)); // ("constructor" is a word like any other)
  return said.some(Boolean) && plain(words.flatMap((w, i) => (said[i] || w).split(' ')));
};
let wordsOfNames = null;
/**
 * Whether these are words of the names of characters at all (in this font or not): then they are a name, and not
 * their letters one by one. Whole words only: "the" is no name because theta begins with it.
 */
export const namesAnything = (query) => {
  if (!wordsOfNames) { if (!table) table = build(); wordsOfNames = new Set([...Object.keys(SAID), ...SIGN_WORDS]); table.forEach((name) => name.split(/[\s-]+/).forEach(w => wordsOfNames.add(w))); }
  const words = query.toLowerCase().split(/\s+/).filter(Boolean); return words.length > 0 && words.every(w => wordsOfNames.has(w));
};
/** How well a name fits: 0 the name is just these words (after its script and kind), 1 they are in it. For putting the plain letter before those built on it. */
export const nameRank = (cp, query) => { const q = query.toLowerCase().trim(); const name = charName(cp); return !name.includes(' with ') && (name === q || name.endsWith(` ${q}`) || name.replace(/ (accent|sign|mark)$/, '').endsWith(q)) ? 0 : 1; };
