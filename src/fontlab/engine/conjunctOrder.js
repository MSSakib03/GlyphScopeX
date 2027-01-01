// Which conjunct first: how often each one stands in running text, counted by tools/count-conjuncts.py (where the text is from, when
// and under which licence stands in the data). Reph, ra-phala and ya-phala are drawn once and join to every letter, so a
// conjunct is asked for without them: র্ত is the reph and ত, ন্ত্য is ন্ত and the ya-phala.

import DATA from '../../data/conjunctCounts.json';

const RA = { Beng: 'র', Deva: 'र' }; const VIRAMA = { Beng: '\u09CD', Deva: '\u094D' };
/** What has to be drawn for a conjunct of its own besides the letters and those forms: another conjunct, itself, or '' for nothing. */
export const conjunctToDraw = (script, text) => {
  const v = VIRAMA[script]; if (!v) return text; let t = text; const parts = () => t.split(v).length;
  if (t.startsWith(RA[script] + v)) t = t.slice(2); else if (t.startsWith(`${RA[script]}\u200D${v}`)) t = t.slice(3);
  if (script === 'Beng') { while (t.endsWith(`${v}য`)) t = t.slice(0, -2); if (parts() === 2 && t.endsWith(`${v}র`)) t = t.slice(0, -2); }
  return parts() > 1 ? t : '';
};

const read = new Map();
/**
 * The counts of a script, or null where none were made: { source, url, date, licence, words, conjuncts, all: [[text, times]],
 * order: [[conjunct to draw, times with and without reph and phalas]], forms: times of those that need no drawing of their own }.
 */
export const conjunctCounts = (script) => {
  if (!DATA[script]) return null;
  if (!read.has(script)) {
    const { counts, ...about } = DATA[script]; const flat = counts.split(' '); const all = []; for (let i = 0; i < flat.length; i += 2) all.push([flat[i], Number(flat[i + 1])]);
    const by = new Map(); let forms = 0; all.forEach(([text, n]) => { const t = conjunctToDraw(script, text); if (t) by.set(t, (by.get(t) || 0) + n); else forms += n; });
    read.set(script, { ...about, all, order: [...by].sort((a, b) => b[1] - a[1]), forms });
  }
  return read.get(script);
};
/** A list of conjuncts as running text needs them: the counted ones first, those of `list` that the text did not have behind them. */
export const inTextOrder = (script, list) => { const c = conjunctCounts(script); return c ? [...new Set([...c.order.map(([t]) => t), ...list])] : list; };
/** The share of the conjuncts in running text (0 to 1) that the first `n` make up, with reph and the phalas. */
export const shareOfFirst = (script, n) => { const c = conjunctCounts(script); return (c.forms + c.order.slice(0, n).reduce((s, [, k]) => s + k, 0)) / c.conjuncts; };
/** The share of them a font can write: `joins(text)` says whether it does one. */
export const shareWritten = (script, joins) => { const c = conjunctCounts(script); return c.all.reduce((s, [t, k]) => s + (joins(t) ? k : 0), 0) / c.conjuncts; };
/** Shares as they are told: whole per cents, never 100 while something is missing nor 0 while something is there. */
export const perCent = (share) => { const n = Math.round(share * 100); return n === 100 && share < 1 ? 99 : n === 0 && share > 0 ? 1 : n; };
