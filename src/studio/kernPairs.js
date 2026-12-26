// What the Kerning tab's Pairs view works out, apart from drawing it: a word as glyphs with the gaps
// one can drag, the pairs worth checking first in each script, which pairs are between classes and
// which are exceptions to them, and kerning proposals as groups that are accepted or left one by one.

import { kernFor } from '../fontlab/engine/kerning';
import { sourceOf } from '../fontlab/engine/source';
import { hasInk } from '../fontlab/engine/project';
import { SCRIPT_BY_ID, scriptOf } from '../fontlab/engine/scripts';

export const show = (name) => (name.startsWith('@kern1.') || name.startsWith('@kern2.') ? `@${name.slice(7)}` : name);
const isGroup = (n) => n.startsWith('@');

// --- a word with gaps ----------------------------------------------------------------------------------

/** Glyph for each character of a text, by the font's characters (no shaping): `/name ` works as in the text tabs. Characters the font lacks are left out. */
export const wordGlyphs = (p, text) => {
  const byCp = new Map(); const byName = new Map();
  p.glyphs.forEach((g, i) => { if (g.removed) return; if (!byName.has(g.name)) byName.set(g.name, i); g.unicodes.forEach((cp) => { if (!byCp.has(cp)) byCp.set(cp, i); }); });
  const out = []; const s = text || '';
  for (let i = 0; i < s.length;) {
    const named = s[i] === '/' ? /^\/([A-Za-z_.][\w.-]*) ?/.exec(s.slice(i)) : null;
    if (named && byName.has(named[1])) { out.push(byName.get(named[1])); i += named[0].length; continue; }
    const cp = s.codePointAt(i); i += cp > 0xFFFF ? 2 : 1;
    if (byCp.has(cp) && !/\s/.test(String.fromCodePoint(cp))) out.push(byCp.get(cp)); else if (/\s/.test(String.fromCodePoint(cp)) && byCp.has(0x20)) out.push(byCp.get(0x20));
  }
  return out;
};

/** Is a row of glyphs written from right to left (by its first character that says)? */
export const glyphsRtl = (p, gids) => { for (const gid of gids) { const cp = p.glyphs[gid]?.unicodes[0]; const sc = cp === undefined ? null : SCRIPT_BY_ID[scriptOf(cp)]; if (sc) return sc.dir === 'rtl'; } return false; };

/**
 * A word laid out with the kerning as it is: where each glyph stands and the gaps between them.
 * @param {number[]} gids  in reading order
 * @param {{ at: number, value: number }|null} held  a gap whose value is being dragged: shown before it is kept
 * @returns {{ items: { gid, x }[], gaps: { at, left, right, value, x }[], width: number, rtl: boolean }}
 *   gaps[k]: between glyph k and k + 1 in reading order; left/right: their ids in reading order; x: where the gap is drawn
 */
export const layoutWord = (p, gids, held = null) => {
  const rtl = glyphsRtl(p, gids); const n = gids.length;
  const value = (k) => (held && held.at === k ? held.value : kernFor(p, p.glyphs[gids[k]].name, p.glyphs[gids[k + 1]].name).value);
  const values = Array.from({ length: Math.max(0, n - 1) }, (_, k) => value(k));
  // on the page the first glyph of a right-to-left word stands at the right end
  const order = rtl ? gids.map((_, i) => n - 1 - i) : gids.map((_, i) => i);
  const items = new Array(n); const gaps = []; let x = 0;
  order.forEach((i, k) => {
    items[i] = { gid: gids[i], x };
    x += p.glyphs[gids[i]].advance;
    if (k < n - 1) { const at = rtl ? i - 1 : i; x += values[at]; gaps.push({ at, left: gids[at], right: gids[at + 1], value: values[at], x: x - values[at] / 2 }); }
  });
  return { items, gaps: gaps.sort((a, b) => a.at - b.at), width: x, rtl };
};

/** A drag of `dx` units on a gap: the new value, in whole units (Shift: in tens). */
export const draggedValue = (from, dx, coarse = false) => { const v = from + dx; return coarse ? Math.round(v / 10) * 10 : Math.round(v); };

// --- pairs worth checking first ------------------------------------------------------------------------

/** The pairs that most often need kerning, by script: the ones a type designer looks at before any other. */
export const FIRST_PAIRS = {
  Latn: 'AV AT AY AW Av Ay Aw FA LT LV LY PA TA Ta Te To Tr Ty VA Va Ve Vo WA Wa We Wo YA Ya Ye Yo r. r, f. y. v. w. T. V. Y. P. ry rt ft',
  Cyrl: 'ГА ГД Гд Го ТА Та То УА Уд Уа РА АТ АУ АЧ ЬТ ЪТ гд та ть',
  Grek: 'ΑΤ ΑΥ ΑΔ ΓΑ ΤΑ ΥΑ Τα Το Υα Υο ΡΑ ΛΤ ΛΥ ΔΤ ΔΥ',
  Armn: 'ՏԱ ԱՏ ԼՏ ՐԱ',
  Hebr: 'לך וי רו דו',
  Arab: 'رو وا ور دو ار زا',
};

/**
 * The pairs to check first in this font: those of its scripts whose two letters are both drawn.
 * @returns {{ text: string, left: number, right: number, names: string[], value: number, kerned: boolean }[]}  kerned: the pair has kerning (its own, its class's, or the font's)
 */
export const pairsToCheck = (p) => {
  const byCp = new Map(); p.glyphs.forEach((g, i) => { if (hasInk(p, g)) g.unicodes.forEach((cp) => { if (!byCp.has(cp)) byCp.set(cp, i); }); });
  const out = [];
  Object.values(FIRST_PAIRS).forEach((list) => list.split(' ').forEach((text) => {
    const [a, b] = [...text].map(c => byCp.get(c.codePointAt(0))); if (a === undefined || b === undefined) return;
    const names = [p.glyphs[a].name, p.glyphs[b].name]; const hit = kernFor(p, names[0], names[1]);
    out.push({ text, left: a, right: b, names, value: hit.value, kerned: hit.key !== null || hit.value !== 0 });
  }));
  return out;
};

// --- classes and exceptions ----------------------------------------------------------------------------

/** For each glyph, the class it is in on each side: { left: Map name → '@kern1.X', right: Map name → '@kern2.X' }. */
export const classesBySide = (groups) => {
  const left = new Map(); const right = new Map();
  Object.entries(groups || {}).forEach(([k, members]) => { const to = k.startsWith('@kern1.') ? left : k.startsWith('@kern2.') ? right : null; if (to) members.forEach(n => to.set(n, k)); });
  return { left, right };
};

/** The class pair a pair is an exception to (a wider pair that would decide it were it not there), or null. */
export const exceptionTo = (row, kerning, sides) => {
  if (isGroup(row.left) && isGroup(row.right)) return null;
  const L = isGroup(row.left) ? row.left : sides.left.get(row.left); const R = isGroup(row.right) ? row.right : sides.right.get(row.right);
  const wider = [[row.left, R], [L, row.right], [L, R]].filter(([l, r]) => l && r && `${l}|${r}` !== row.key).map(([l, r]) => `${l}|${r}`);
  return wider.find(k => kerning[k] !== undefined) || null;
};

/** `only`: 'all' | 'classes' (a class on either side) | 'exceptions' | 'glyphs' (two glyphs, no class). */
export const keepRow = (row, only, kerning, sides) => (only === 'classes' ? isGroup(row.left) || isGroup(row.right) : only === 'exceptions' ? !!exceptionTo(row, kerning, sides) : only === 'glyphs' ? !isGroup(row.left) && !isGroup(row.right) : true);

// --- proposals -----------------------------------------------------------------------------------------

/**
 * Measured values (`autoKernValues`) as proposals: only pairs that would change, each with what it has now.
 * @param {{ replace?: boolean }} opts  replace: pairs that have kerning already are proposed too
 * @returns {{ left: number, right: number, value: number, now: number, change: number }[]}
 */
export const proposalsFor = (p, values, { replace = false } = {}) => values.flatMap(({ left, right, value }) => {
  const hit = kernFor(p, p.glyphs[left].name, p.glyphs[right].name);
  if (!replace && (hit.key !== null || hit.value)) return [];
  return value === hit.value ? [] : [{ left, right, value, now: hit.value, change: Math.abs(value - hit.value) }];
});

/** Proposals by their first glyph, the group with the largest change first; in a group the largest change first. */
export const groupProposals = (p, list) => {
  const by = new Map();
  list.forEach((x) => { const g = by.get(x.left) || by.set(x.left, { key: `l${x.left}`, gid: x.left, name: p.glyphs[x.left].name, items: [] }).get(x.left); g.items.push(x); });
  const groups = [...by.values()]; groups.forEach((g) => { g.items.sort((a, b) => b.change - a.change); g.worst = g.items[0]; });
  return groups.sort((a, b) => b.worst.change - a.worst.change || a.gid - b.gid);
};

/** The `n` proposals that change most, each a group of its own. */
export const worstProposals = (p, list, n = 20) => list.slice().sort((a, b) => b.change - a.change || a.left - b.left || a.right - b.right).slice(0, n).map(x => ({ key: `p${x.left}-${x.right}`, gid: x.left, name: p.glyphs[x.left].name, items: [x], worst: x }));

/** Proposals without those of some groups (after they were accepted or left). */
export const withoutGroups = (list, groups) => { const gone = new Set(groups.flatMap(g => g.items.map(x => `${x.left}|${x.right}`))); return list.filter(x => !gone.has(`${x.left}|${x.right}`)); };

/** How many pairs the kerning holds, and how many of them are between classes. */
export const kerningCounts = (p) => { const keys = Object.keys(sourceOf(p).kerning || {}); return { pairs: keys.length, classes: keys.filter(k => k.split('|').some(isGroup)).length }; };
