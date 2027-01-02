// A letter of each script as an outline (tools/script-letters.mjs): twelve come with the first page, the others when a list of scripts asks for them.
import { useEffect, useState } from 'react';
import first from '../data/letters/first.json';

export const FIRST_LETTERS = first;
/** The scripts on the first page, as people see them, in the order they stand in. */
export const SHOWN = [['Latn', 'Latin'], ['Arab', 'Arabic'], ['Deva', 'Devanagari'], ['Hani', 'Han'], ['Cyrl', 'Cyrillic'], ['Beng', 'Bengali'], ['Hang', 'Hangul'], ['Thai', 'Thai'], ['Ethi', 'Ethiopic'], ['Hebr', 'Hebrew'], ['Taml', 'Tamil'], ['Grek', 'Greek']];
let all = null;
/** Every letter there is: { [script]: { ch, d, w, from, lines } }. */
export const useLetters = () => {
  const [now, setNow] = useState(all || first);
  useEffect(() => { let on = true; if (!all) import('../data/letters/more.json').then((m) => { all = { ...first, ...m.default }; if (on) setNow(all); }).catch(() => { /* offline: names without letters */ }); return () => { on = false; }; }, []);
  return now;
};

const SHORT = new Set(['eb', 'pt', 'gfs', 'sil', 'sc', 'tc', 'jp', 'kr']);
/** The name of the font a letter was taken from: 'eb-garamond|latin' is EB Garamond. */
export const fontOf = (l) => (l?.from || '').split('|')[0].split('-').map(w => (SHORT.has(w) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1))).join(' ');

const read = new WeakMap();
/** The parts of an outline: its steps [letter, x, y, …] and the box around all its points, handles too. */
export const partsOf = (l) => {
  if (!read.has(l)) {
    const steps = (l.d.match(/[MLQCZ][^MLQCZ]*/g) || []).map(s => [s[0], ...(s.slice(1).match(/-?\d+/g) || []).map(Number)]); const xs = []; const ys = []; steps.forEach(([, ...v]) => v.forEach((n, i) => (i % 2 ? ys : xs).push(n)));
    read.set(l, { steps, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] });
  }
  return read.get(l);
};
