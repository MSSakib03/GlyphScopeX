// Lookups that came from feature code and hold what the rules, kerning and marks of the project have no
// place for: a rule in context that calls other lookups, exceptions (`ignore`), glyphs taken away, moves in
// context, value records, kerning for one language, marks that only some features place.
//
// They are kept as they were written, in `p.design.lookups`, in the order they act. An entry is a lookup,
//   { name, table: 'GSUB'|'GPOS', flag?, attach?|filter?: [glyphs], uses: [{ feature, in?, not? }], items }
// or a place: { plain: 'liga', not? } says where the rules of that feature act between them ('kern' and 'mark'
// stand for the kerning and the mark positions of the project), and in which languages they do not.
// `in` and `not` list scripts ('latn') and languages ('latn TRK'); without `in` a lookup acts everywhere, and
// without a use it is there for other lookups to call. Items go by glyph name; a set is a list of names:
//   { k: 'sub', from: [glyphs], to: [glyphs] }              one or more glyphs → one, several or none
//   { k: 'alt', from: glyph, to: [glyphs] }
//   { k: 'rev', back: [sets], input: set, look: [sets], to: [glyphs] }
//   { k: 'chain', back, input: [sets], look, ignore?, do: [[call]] }   call: { lookup } | { sub: [items] } | { value }
//   { k: 'one', glyphs: set, value: [x, y, advance x, advance y] }
//   { k: 'pair', left: set, right: set, value, second?, sure? }        `sure`: for every pair by itself, before the classes
//   { k: 'curs', glyphs: set, entry, exit }                            places or null
//   { k: 'mark', to: 'base'|'mark'|'lig', glyphs: set, at: [{ class: place }] }   one per letter of a ligature
//   { k: 'break' }                                                     a new part of the lookup (pairs)
// A lookup of marks has `marks`: { class: { glyph: place } }.
//
// This file has the data only and imports nothing (source.js needs it); compileLookups.js makes the tables.

/** The lookups of a project's own code (places left out). */
export const codeLookups = (p) => (p.design?.lookups || []).filter(l => l.items);
export const hasCodeLookups = (p) => codeLookups(p).some(l => l.uses?.length);
/** Which table a place or a lookup belongs to. */
export const tableOf = (l) => l.table || (l.plain === 'kern' || l.plain === 'mark' ? 'GPOS' : 'GSUB');
/** Whether an entry acts in a script and language (`lang` null: the text's language has nothing of its own). */
export const actsIn = ({ in: only, not }, script, lang) => {
  const s = script.trim(); const both = lang && `${s} ${lang.trim()}`;
  return (!only || only.includes(s) || (!!both && only.includes(both))) && !not?.includes(s) && !(both && not?.includes(both));
};
/** The languages an entry names: [[script, language]]. */
export const languagesOf = ({ in: only = [], not = [] }) => [...only, ...not].map(x => x.split(' ')).filter(x => x[1]);

// --- names, sizes -----------------------------------------------------------------------------------------

const mapCall = (c, o) => (c.sub ? { ...c, sub: c.sub.map(i => mapItem(i, o)) } : c.value ? { ...c, value: o.value(c.value) } : c);
const keyed = (map, o) => Object.fromEntries(Object.entries(map).map(([n, at]) => [o.name(n), o.place(at)]));
const mapItem = (i, o) => {
  const set = (l) => l.map(o.name); const sets = (l) => l.map(set); const at = (x) => (x ? o.place(x) : x);
  switch (i.k) {
    case 'sub': return { ...i, from: set(i.from), to: set(i.to) };
    case 'alt': return { ...i, from: o.name(i.from), to: set(i.to) };
    case 'rev': return { ...i, back: sets(i.back), input: set(i.input), look: sets(i.look), to: set(i.to) };
    case 'chain': return { ...i, back: sets(i.back), input: sets(i.input), look: sets(i.look), ...(i.do && { do: i.do.map(l => l.map(c => mapCall(c, o))) }) };
    case 'one': return { ...i, glyphs: set(i.glyphs), value: o.value(i.value) };
    case 'pair': return { ...i, left: set(i.left), right: set(i.right), value: o.value(i.value), ...(i.second && { second: o.value(i.second) }) };
    case 'curs': return { ...i, glyphs: set(i.glyphs), entry: at(i.entry), exit: at(i.exit) };
    case 'mark': return { ...i, glyphs: set(i.glyphs), at: i.at.map(c => Object.fromEntries(Object.entries(c).map(([k, v]) => [k, o.place(v)]))) };
    default: return i;
  }
};
const same = (x) => x;
const mapLookups = (list, { name = same, value = same, place = same }) => {
  const o = { name, value, place };
  return list.map(l => (l.items ? { ...l, ...(l.attach && { attach: l.attach.map(name) }), ...(l.filter && { filter: l.filter.map(name) }), ...(l.marks && { marks: Object.fromEntries(Object.entries(l.marks).map(([c, m]) => [c, keyed(m, o)])) }), items: l.items.map(i => mapItem(i, o)) } : l));
};
/** The entries with a glyph called something else. */
export const renameInLookups = (list, from, to) => mapLookups(list, { name: n => (n === from ? to : n) });
/** The entries for letters `k` times as large. */
export const scaleLookups = (list, k) => { const by = (v) => v.map(x => Math.round(x * k)); return mapLookups(list, { value: by, place: by }); };
/** The entries with every place on a glyph (marks, joins) where `to(name, [x, y])` says it goes. */
export const movePlaces = (list, to) => {
  const at = (n, x) => (x ? to(n, x) : x);
  // (letters that shared a place may part)
  const each = (i, moved) => { const by = new Map(); i.glyphs.forEach((n) => { const next = moved(n); const key = JSON.stringify(next); if (by.has(key)) by.get(key).glyphs.push(n); else by.set(key, { ...i, ...next, glyphs: [n] }); }); return [...by.values()]; };
  return list.map(l => (l.items ? {
    ...l, ...(l.marks && { marks: Object.fromEntries(Object.entries(l.marks).map(([c, m]) => [c, Object.fromEntries(Object.entries(m).map(([n, x]) => [n, at(n, x)]))])) }),
    items: l.items.flatMap(i => (i.k === 'curs' ? each(i, n => ({ entry: at(n, i.entry), exit: at(n, i.exit) })) : i.k === 'mark' ? each(i, n => ({ at: i.at.map(c => Object.fromEntries(Object.entries(c).map(([k, x]) => [k, at(n, x)]))) })) : [i])),
  } : l));
};
/** The entries that place glyphs, and the others. */
export const positionLookups = (p) => (p.design?.lookups || []).filter(l => tableOf(l) === 'GPOS');
/** What is left of an item of a lookup (in a list) without the glyphs that are not in the font: a class goes on without them, what can't act is gone. */
export const itemHere = (has) => {
  const set = (l) => l.filter(n => has.has(n));
  const one = (i) => {
    if (i.k === 'break') return [i];
    if (i.k === 'sub') return [...i.from, ...i.to].every(n => has.has(n)) ? [i] : [];
    if (i.k === 'alt') return has.has(i.from) && set(i.to).length ? [{ ...i, to: set(i.to) }] : [];
    if (i.k === 'pair') { const [left, right] = [set(i.left), set(i.right)]; return left.length && right.length ? [{ ...i, left, right }] : []; }
    if (i.glyphs) { const glyphs = set(i.glyphs); return glyphs.length ? [{ ...i, glyphs }] : []; }
    const sides = { back: i.back.map(set), look: i.look.map(set) }; if ([...sides.back, ...sides.look].some(s => !s.length)) return [];
    if (i.k === 'rev') { const at = i.input.flatMap((n, k) => (has.has(n) && has.has(i.to.length === 1 ? i.to[0] : i.to[k]) ? [k] : [])); return at.length ? [{ ...i, ...sides, input: at.map(k => i.input[k]), to: i.to.length === 1 ? i.to : at.map(k => i.to[k]) }] : []; }
    // (letters with nothing to become are out of the class, so that it still matches what they become)
    const inline = i.do?.[0]?.find(c => c.sub); const sub = inline?.sub.flatMap(one); if (inline && !sub.length) return i.input.every(s => set(s).length) ? [{ ...i, ...sides, input: i.input.map(set), ignore: true, do: undefined }] : [];
    const input = inline && i.input.length === 1 && sub[0].k === 'sub' ? [sub.map(s => s.from[0])] : i.input.map(set); return input.every(s => s.length) ? [{ ...i, ...sides, input, ...(inline && { do: [[{ sub }], ...i.do.slice(1)] }) }] : [];
  };
  return one;
};
/** The entries without glyphs that are not in the font any more, for code that another app reads: what can't act without them is left out, as when the font is built. */
export const lookupsHere = (p) => {
  const has = new Set(p.glyphs.flatMap(g => (g.removed ? [] : [g.name]))); const set = (l) => l.filter(n => has.has(n)); const keep = (m) => Object.fromEntries(Object.entries(m).filter(([n]) => has.has(n)));
  const all = (p.design?.lookups || []); if (all.every(l => !l.items || [...namesInLookup(l)].every(n => has.has(n)))) return all;
  const one = itemHere(has);
  const left = all.flatMap((l) => { if (!l.items) return [l]; const items = l.items.flatMap(one); return items.some(i => i.k !== 'break') ? [{ ...l, items, ...(l.attach && { attach: set(l.attach) }), ...(l.filter && { filter: set(l.filter) }), ...(l.marks && { marks: Object.fromEntries(Object.entries(l.marks).map(([c, m]) => [c, keep(m)])) }) }] : []; });
  const names = new Set(left.map(l => l.name)); // a call of one that is gone
  return left.map(l => (l.items ? { ...l, items: l.items.map(i => (i.do?.flat().some(c => c.lookup && !names.has(c.lookup)) ? { ...i, do: i.do.map(d => d.filter(c => !c.lookup || names.has(c.lookup))) } : i)) } : l));
};
/** The entries of changed code, with what the code did not show since its glyphs were deleted: an entry that stands as it was shown is the whole one again, and one that was not in the code stays behind the one before it. */
export const withLost = (p, list) => {
  const all = p.design?.lookups || []; const shown = lookupsHere(p); if (shown === all) return list;
  const here = new Map(shown.filter(l => l.items).map(l => [l.name, JSON.stringify(l)])); const whole = new Map(all.filter(l => l.items).map(l => [l.name, l]));
  const out = list.map(l => (l.items && here.get(l.name) === JSON.stringify(l) ? whole.get(l.name) : l));
  all.forEach((l, i) => { if (!l.items || here.has(l.name) || out.some(x => x.name === l.name)) return; const before = all.slice(0, i).findLast(x => x.items && out.some(y => y.name === x.name)); out.splice(before ? out.findIndex(x => x.name === before.name) + 1 : 0, 0, l); });
  return out;
};
/** Every glyph name an entry holds. */
export const namesInLookup = (l) => { const out = new Set(); mapLookups([l], { name: (n) => { out.add(n); return n; } }); return out; };
