// What the Kerning tab's Pairs view works out, apart from drawing it: a word as glyphs with the gaps
// one can drag, the pairs worth checking first in each script, which pairs are between classes and
// which are exceptions to them, and kerning proposals as groups that are accepted or left one by one.

import { kernFor } from '../fontlab/engine/kerning';
import { sourceOf } from '../fontlab/engine/source';
import { hasInk, resolveContours } from '../fontlab/engine/project';
import { roomsIn } from '../fontlab/engine/contextKern';
import { sideProfile } from '../fontlab/engine/kernGroups';
import { SCRIPT_BY_ID, scriptOf, scriptOfName } from '../fontlab/engine/scripts';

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
 * (The room three glyphs have together is in it too: only the pair's part is the `value` of a gap.)
 * @returns {{ items: { gid, x }[], gaps: { at, left, right, value, x }[], width: number, rtl: boolean }}
 *   gaps[k]: between glyph k and k + 1 in reading order; left/right: their ids in reading order; x: where the gap is drawn
 */
export const layoutWord = (p, gids, held = null) => {
  const rtl = glyphsRtl(p, gids); const n = gids.length;
  const value = (k) => (held && held.at === k ? held.value : kernFor(p, p.glyphs[gids[k]].name, p.glyphs[gids[k + 1]].name).value);
  const values = Array.from({ length: Math.max(0, n - 1) }, (_, k) => value(k)); const more = roomsIn(p, gids);
  // on the page the first glyph of a right-to-left word stands at the right end
  const order = rtl ? gids.map((_, i) => n - 1 - i) : gids.map((_, i) => i);
  const items = new Array(n); const gaps = []; let x = 0;
  order.forEach((i, k) => {
    items[i] = { gid: gids[i], x };
    x += p.glyphs[gids[i]].advance;
    if (k < n - 1) { const at = rtl ? i - 1 : i; const room = values[at] + more[at]; x += room; gaps.push({ at, left: gids[at], right: gids[at + 1], value: values[at], x: x - room / 2 }); }
  });
  return { items, gaps: gaps.sort((a, b) => a.at - b.at), width: x, rtl };
};

/**
 * The gap a drag on letter `i` of a laid-out word changes, and which way: the gap at its left on the page (it grows as the
 * letter is pulled to the right: sign 1), or for the letter at the left end the gap at its right (sign −1). Whichever way
 * the word runs, the letter then follows the pointer. Null for a word of one letter.
 * @returns {{ gap: object, sign: 1|-1 }|null}
 */
export const gapOfLetter = (lay, i) => {
  if (!lay.items[i] || !lay.gaps.length) return null; const left = lay.rtl ? i : i - 1; // (by its number, not its place: a sign without a width has both its gaps at one place)
  const before = lay.gaps.find(g => g.at === left); return before ? { gap: before, sign: 1 } : { gap: lay.gaps.find(g => g.at === (lay.rtl ? i - 1 : i)), sign: -1 };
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
  Object.entries(groups || {}).forEach(([k, members]) => { const to = k.startsWith('@kern1.') ? left : k.startsWith('@kern2.') ? right : null; if (to) members.forEach(n => to.has(n) || to.set(n, k)); });
  return { left, right };
};

/** The class pair a pair is an exception to (a wider pair that would decide it were it not there), or null. */
export const exceptionTo = (row, kerning, sides) => {
  if (isGroup(row.left) && isGroup(row.right)) return null;
  const L = isGroup(row.left) ? row.left : sides.left.get(row.left); const R = isGroup(row.right) ? row.right : sides.right.get(row.right);
  const wider = [[row.left, R], [L, row.right], [L, R]].filter(([l, r]) => l && r && `${l}|${r}` !== row.key).map(([l, r]) => `${l}|${r}`);
  return wider.find(k => kerning[k] !== undefined) || null;
};

/**
 * The row of the list the pair shown large stands for: the one picked, else the first. Two glyphs that were typed (`typed`:
 * { left, right }) are shown themselves when no row is theirs alone: `row` is null then, and `at` the row of the class that
 * gives them their value (−1 when none does).
 */
export const shownRow = (p, rows, picked, typed) => {
  const at = rows.findIndex(x => x.key === picked); if (at >= 0) return { row: rows[at], at };
  if (!typed) return { row: rows[0] || null, at: rows.length ? 0 : -1 };
  const names = [typed.left, typed.right].map(i => p.glyphs[i].name); const own = rows.findIndex(x => x.left === names[0] && x.right === names[1]); if (own >= 0) return { row: rows[own], at: own };
  const { key } = kernFor(p, ...names); return { row: null, at: rows.findIndex(x => x.key === key) };
};

/**
 * The two glyphs a row of the list is shown by: of a class the first letter there is, but one the class decides. A letter
 * with an exception of its own would show another value than the row, and a drag on it would change the exception.
 * @returns {[string, string]|null}  null when one side has no glyph left
 */
export const rowNames = (p, row, groups, has) => {
  const [ls, rs] = [row.left, row.right].map(n => (isGroup(n) ? groups[n] || [] : [n]).filter(has).slice(0, 24)); if (!ls.length || !rs.length) return null;
  if (!row.own && ls.length * rs.length > 1) for (const l of ls) for (const r of rs) if (kernFor(p, l, r).key === row.key) return [l, r];
  return [ls[0], rs[0]];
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

/**
 * What a list of proposals leaves out, said once above it: a letter beside itself is the font's rhythm, which the
 * sides set. `gids`: the letters that were measured (the first three are the example).
 */
export const proposalNote = (p, gids) => {
  const eg = gids.map(i => p.glyphs[i]).filter(g => g && g.unicodes.length).slice(0, 3).map((g) => { const ch = String.fromCodePoint(g.unicodes[0]); return ch + ch; });
  return `A letter beside itself${eg.length ? ` (${eg.join(', ')})` : ''} is never kerned: that white is what the sides are for. If such a pair looks uneven, set the sides first.`;
};

/** The first to look at first: by its rank where one was given, else by how much it changes. */
const byWorth = (a, b) => (a.rank && b.rank ? a.rank - b.rank : b.change - a.change);
/** Proposals by their first glyph, the group with the largest change first; in a group the largest change first. */
export const groupProposals = (p, list) => {
  const by = new Map();
  list.forEach((x) => { const g = by.get(x.left) || by.set(x.left, { key: `l${x.left}`, gid: x.left, name: p.glyphs[x.left].name, items: [] }).get(x.left); g.items.push(x); });
  const groups = [...by.values()]; groups.forEach((g) => { g.items.sort(byWorth); g.worst = g.items[0]; });
  return groups.sort((a, b) => byWorth(a.worst, b.worst) || a.gid - b.gid);
};

/** The `n` proposals that change most, each a group of its own. */
export const worstProposals = (p, list, n = 20) => list.slice().sort((a, b) => byWorth(a, b) || a.left - b.left || a.right - b.right).slice(0, n).map(x => ({ key: `p${x.left}-${x.right}`, gid: x.left, name: p.glyphs[x.left].name, items: [x], worst: x }));

/** Proposals without those of some groups (after they were accepted or left). */
export const withoutGroups = (list, groups) => { const gone = new Set(groups.flatMap(g => g.items.map(x => `${x.left}|${x.right}`))); return list.filter(x => !gone.has(`${x.left}|${x.right}`)); };

// a proposal is kept with the project (design.settings.kernProposal) until it is finished or closed, so opening the
// project again shows what is still to look at. It is written by name: glyph numbers may change between two openings.
const hashOf = (text) => { let h = 2166136261; for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
/** What the measured letters looked like: changes when one of them is drawn again or gets other sides. */
export const proposalSig = (p, gids) => hashOf([...new Set(gids)].sort((a, b) => a - b).map((i) => { const g = p.glyphs[i]; return g ? `${g.name}:${g.advance}:${(g.contours || []).map(c => c.map(pt => `${pt.x},${pt.y}`).join(' ')).join('/')}:${(g.components || []).map(c => `${c.glyph},${c.dx},${c.dy}`).join(' ')}` : ''; }).join('|'));
/**
 * A project that keeps a proposal: `state` { list, total, mode, replace, sig? } as the Kerning tab holds it, or null to
 * forget it. Kept out of the undo history by whoever calls (apply with record: false), but taking pairs is one step
 * together with the list getting shorter, so Undo brings both back.
 */
export const keepProposal = (p, state) => {
  const settings = { ...(p.design?.settings || {}) };
  // (a list with nothing left is done with: it is not kept, so it does not come back as an empty panel when the project is opened again)
  if (!state || !state.list.length) { if (!('kernProposal' in settings)) return p; delete settings.kernProposal; } else {
    const gids = state.list.flatMap(x => [x.left, x.right]);
    settings.kernProposal = { pairs: state.list.map(x => [p.glyphs[x.left].name, p.glyphs[x.right].name, x.value]), total: state.total, mode: state.mode === 'worst' ? 'worst' : 'groups', replace: !!state.replace, ...((state.ranked || state.list.some(x => x.rank)) && { ranked: true }), sig: state.sig ?? proposalSig(p, gids), names: state.names || [...new Set(gids)].map(i => p.glyphs[i].name) };
  }
  return { ...p, design: { ...(p.design || {}), settings } };
};
/**
 * The proposal a project keeps, as the Kerning tab shows it: { list, total, mode, replace, stale, sig, names }, or null.
 * Pairs whose glyph is gone are left out; `stale`: a measured letter changed since, so the values no longer hold.
 */
export const keptProposal = (p) => {
  const k = p.design?.settings?.kernProposal; if (!k || !Array.isArray(k.pairs)) return null;
  const at = new Map(); p.glyphs.forEach((g, i) => { if (!g.removed && !at.has(g.name)) at.set(g.name, i); });
  const list = k.pairs.flatMap((row, i) => {
    if (!Array.isArray(row) || typeof row[2] !== 'number') return [];
    const left = at.get(row[0]); const right = at.get(row[1]); if (left === undefined || right === undefined) return [];
    const hit = kernFor(p, row[0], row[1]); const now = hit.value; if (row[2] === now || (!k.replace && (hit.key !== null || now))) return []; // (kerned meanwhile, by hand or with its class: taking it would change nothing)
    return [{ left, right, value: row[2], now, change: Math.abs(row[2] - now), ...(k.ranked && { rank: i + 1 }) }]; // (the pairs learned from one's own come in the order of their worth: kernWorth.js)
  });
  if (!list.length) return null; // (nothing left of it: every pair was looked at, or its glyphs are gone)
  const names = Array.isArray(k.names) ? k.names.filter(n => typeof n === 'string') : []; const gids = names.map(n => at.get(n)).filter(i => i !== undefined);
  return { list, total: Math.max(list.length, Number(k.total) || 0), mode: k.mode === 'worst' ? 'worst' : 'groups', replace: !!k.replace, sig: k.sig, names, stale: gids.length !== names.length || proposalSig(p, gids) !== k.sig };
};

/** How many pairs the kerning holds, and how many of them are between classes. */
export const kerningCounts = (p) => { const keys = Object.keys(sourceOf(p).kerning || {}); return { pairs: keys.length, classes: keys.filter(k => k.split('|').some(isGroup)).length }; };

/**
 * Which letters of a group have another side than the rest.
 * @param {number[]} gids  @param {'left'|'right'} edge  the edge of the letters the group is about
 * @returns {{ gid: number, by: number }[]}  by: how far off its edge runs on average, in units
 */
export const misfitsOf = (p, gids, edge, { bottom, top }) => {
  if (gids.length < 3) return []; // of two, nobody can say which is the odd one
  const far = p.upm * 0.25; const lines = gids.map((gid) => sideProfile(resolveContours(p, gid), p.glyphs[gid].advance, { bottom, top })[edge].map(v => Math.min(far, v ?? far)));
  const mid = lines[0].map((_, i) => { const s = lines.map(l => l[i]).sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; });
  return gids.flatMap((gid, k) => { const by = Math.round(lines[k].reduce((s, v, i) => s + Math.abs(v - mid[i]), 0) / mid.length); return by > p.upm * 0.03 ? [{ gid, by }] : []; }).sort((a, b) => b.by - a.by);
};

/** Whether a pair is written from right to left: by a character of either glyph, else by a name (joining forms have no character; a name read as Latin says nothing). */
export const pairRtl = (p, l, r) => {
  const both = [p.glyphs[l], p.glyphs[r]]; const bare = both.filter(g => !g.unicodes.length).map(g => scriptOfName(g.name || '')).filter(id => id !== 'Latn');
  return [...both.filter(g => g.unicodes.length).map(g => scriptOf(g.unicodes[0])), ...bare].map(id => SCRIPT_BY_ID[id]).find(Boolean)?.dir === 'rtl';
};
/**
 * Which side of a pair (as `setKernGroup` takes it: 'left' is the glyph written first) meets its neighbour with this edge:
 * written from left to right the first glyph does with its right edge, from right to left with its left one.
 * @param {'left'|'right'} edge
 */
export const pairSideOf = (p, gid, edge) => ((edge === 'right') !== (!!p.glyphs[gid] && !!pairRtl(p, gid, gid)) ? 'left' : 'right');
/** The edge of its letters a kerning group is about: 'left' or 'right', as one sees them. */
export const groupEdge = (p, name, members) => { const gid = p.glyphs.findIndex(g => !g.removed && members.includes(g.name)); return name.startsWith('@kern1.') !== (gid >= 0 && !!pairRtl(p, gid, gid)) ? 'right' : 'left'; };
