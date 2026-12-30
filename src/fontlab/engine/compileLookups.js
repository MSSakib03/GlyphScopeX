// The lookups of code (codeLookups.js) as the bytes of GSUB and GPOS subtables, the way other font compilers lay them out.

import { Writer } from './binary';
import { alternateSubtable, chainSubtable, ligatureSubtable, multipleSubtable, singleSubtable } from './layoutMerge';
import { hasDrawing, needsDrawing } from './drawn';

// --- bytes ------------------------------------------------------------------------------------------------

const BITS = [1, 2, 4, 8];
const formatOf = (values) => values.reduce((f, v) => f | (v || []).reduce((s, x, i) => (x ? s | BITS[i] : s), 0), 0);
const putValue = (w, v, f) => BITS.forEach((b, i) => { if (f & b) w.i16(v?.[i] || 0); });
const coverage = (w, gids) => { const s = [...gids].sort((a, b) => a - b); w.u16(1).u16(s.length); s.forEach(g => w.u16(g)); };
/** SinglePos format 2: { gid → value }. */
const onePos = (map) => {
  const gids = [...map.keys()].sort((a, b) => a - b); const f = formatOf([...map.values()]) || 4; const w = new Writer(64 + gids.length * 8);
  w.u16(2).u16(0).u16(f).u16(gids.length); gids.forEach(g => putValue(w, map.get(g), f)); w.setU16(2, w.pos); coverage(w, gids); return w.toBytes();
};
/** PairPos format 1: { left → { right → [value, second] } }, in parts that stay under 64 KB. */
const pairsApart = (byLeft) => {
  const all = [...byLeft.values()].flatMap(m => [...m.values()]); const f1 = formatOf(all.map(v => v[0])) || 4; const f2 = formatOf(all.map(v => v[1])); const size = 2 + 2 * (BITS.filter(b => f1 & b).length + BITS.filter(b => f2 & b).length);
  const chunks = [[]]; let n = 0; [...byLeft.keys()].sort((a, b) => a - b).forEach((l) => { const s = 6 + byLeft.get(l).size * size; if (n + s > 60000 && chunks[chunks.length - 1].length) { chunks.push([]); n = 0; } chunks[chunks.length - 1].push(l); n += s; });
  return chunks.map((ls) => {
    const w = new Writer(1024); w.u16(1).u16(0).u16(f1).u16(f2).u16(ls.length); const rec = ls.map(() => { const at = w.pos; w.u16(0); return at; });
    w.setU16(2, w.pos); coverage(w, ls);
    ls.forEach((l, i) => { w.setU16(rec[i], w.pos); const m = byLeft.get(l); w.u16(m.size); [...m.keys()].sort((a, b) => a - b).forEach((r) => { w.u16(r); putValue(w, m.get(r)[0], f1); putValue(w, m.get(r)[1], f2); }); });
    return w.toBytes();
  });
};
const classDef = (w, sets, from) => {
  const of = new Map(); sets.forEach((s, i) => s.forEach(g => of.set(g, i + from))); const gids = [...of.keys()].filter(g => of.get(g)).sort((a, b) => a - b); const runs = [];
  gids.forEach((g) => { const r = runs[runs.length - 1]; if (r && r.end === g - 1 && r.c === of.get(g)) r.end = g; else runs.push({ start: g, end: g, c: of.get(g) }); });
  w.u16(2).u16(runs.length); runs.forEach(r => w.u16(r.start).u16(r.end).u16(r.c));
};
/** PairPos format 2: classes of first glyphs (`lefts`) against classes of second ones, `at(i, j)` → [value, second] or undefined. */
const pairsByClass = (lefts, rights, at) => {
  const cells = lefts.flatMap((_, i) => rights.map((__, j) => at(i, j) || [])); const f1 = formatOf(cells.map(c => c[0])) || 4; const f2 = formatOf(cells.map(c => c[1])); const w = new Writer(1024);
  w.u16(2).u16(0).u16(f1).u16(f2).u16(0).u16(0).u16(lefts.length).u16(rights.length + 1);
  lefts.forEach((_, i) => { putValue(w, null, f1); putValue(w, null, f2); rights.forEach((__, j) => { const c = cells[i * rights.length + j]; putValue(w, c[0], f1); putValue(w, c[1], f2); }); });
  if (w.pos > 60000) return null;
  w.setU16(2, w.pos); coverage(w, lefts.flat()); w.setU16(8, w.pos); classDef(w, lefts, 0); w.setU16(10, w.pos); classDef(w, rights, 1);
  return w.toBytes();
};
const putAnchor = (w, [x, y]) => w.u16(1).i16(x).i16(y);
/** CursivePos: { gid → [entry, exit] }. */
const cursivePos = (map) => {
  const gids = [...map.keys()].sort((a, b) => a - b); const w = new Writer(64 + gids.length * 20); w.u16(1).u16(0).u16(gids.length);
  const rec = gids.map(() => { const at = w.pos; w.u16(0).u16(0); return at; }); w.setU16(2, w.pos); coverage(w, gids);
  gids.forEach((g, i) => map.get(g).forEach((a, k) => { if (a) { w.setU16(rec[i] + k * 2, w.pos); putAnchor(w, a); } })); return w.toBytes();
};
/** Marks on letters or marks (one place each) or on ligatures (one for each letter): `marks` gid → [class, place]; `on` gid → [[place|undefined by class] per letter]. */
const marksPos = (marks, on, classes, lig) => {
  const m = [...marks.keys()].sort((a, b) => a - b); const b = [...on.keys()].sort((x, y) => x - y); const w = new Writer(512 + (m.length + b.length * classes) * 10);
  w.u16(1).u16(0).u16(0).u16(classes).u16(0).u16(0); w.setU16(2, w.pos); coverage(w, m); w.setU16(4, w.pos); coverage(w, b);
  const slots = (n) => Array.from({ length: n }, () => { const at = w.pos; w.u16(0); return at; });
  const ma = w.pos; w.setU16(8, ma); w.u16(m.length); const mRec = m.map((g) => { w.u16(marks.get(g)[0]); return slots(1)[0]; }); m.forEach((g, i) => { w.setU16(mRec[i], w.pos - ma); putAnchor(w, marks.get(g)[1]); });
  const ba = w.pos; w.setU16(10, ba); w.u16(b.length);
  const rows = (parts, from) => { const rec = parts.map(() => slots(classes)); parts.forEach((row, k) => row.forEach((a, c) => { if (a) { w.setU16(rec[k][c], w.pos - from); putAnchor(w, a); } })); };
  if (!lig) rows(b.map(g => on.get(g)[0]), ba);
  else { const rec = slots(b.length); b.forEach((g, i) => { const at = w.pos; w.setU16(rec[i], at - ba); const parts = on.get(g); w.u16(parts.length); rows(parts, at); }); }
  if (w.pos > 0xFFFF) throw new Error('Too many mark positions in one lookup (it is over 64 KB).');
  return w.toBytes();
};
/** ReverseChainSingleSubst. */
const reverseSub = (back, map, look) => {
  const w = new Writer(256); const gids = [...map.keys()].sort((a, b) => a - b); const at = [];
  const list = (n) => { w.u16(n); for (let i = 0; i < n; i++) { at.push(w.pos); w.u16(0); } };
  w.u16(1).u16(0); list(back.length); list(look.length); w.u16(gids.length); gids.forEach(g => w.u16(map.get(g)));
  w.setU16(2, w.pos); coverage(w, gids); [...back.slice().reverse(), ...look].forEach((s, i) => { w.setU16(at[i], w.pos); coverage(w, s); }); return w.toBytes();
};

// --- compiling --------------------------------------------------------------------------------------------

/** A pair of single glyphs, which stands before every table of classes. */
const alone = (i) => i.sure || (i.left.length === 1 && i.right.length === 1 && !i.classes);
/** The pairs of a lookup up to a break, as compilers share them out: the single ones, then tables of classes. */
const pairTables = (list) => {
  const single = new Map(); const tables = []; const key = (s) => [...s].sort().join();
  const side = () => ({ sets: [], keys: new Map(), all: new Set() }); const fits = (have, s) => have.keys.has(key(s)) || !s.some(g => have.all.has(g));
  const at = (have, s) => { const k = key(s); if (!have.keys.has(k)) { have.keys.set(k, have.sets.length); have.sets.push(s); s.forEach(g => have.all.add(g)); } return have.keys.get(k); };
  list.forEach((i) => {
    if (alone(i)) { i.left.forEach(l => i.right.forEach((r) => { const m = single.get(l) || single.set(l, new Map()).get(l); if (!m.has(r)) m.set(r, [i.value, i.second, i]); })); return; }
    // a pair of classes goes with those before it as long as none of its classes shares a glyph with another one there
    let t = tables[tables.length - 1]; if (!t || !fits(t.left, i.left) || !fits(t.right, i.right)) tables.push(t = { left: side(), right: side(), cells: new Map() });
    const cell = `${at(t.left, i.left)},${at(t.right, i.right)}`; if (!t.cells.has(cell)) t.cells.set(cell, [i.value, i.second, i]);
  });
  return { single, tables: tables.map(t => ({ lefts: t.left.sets, rights: t.right.sets, cells: t.cells })) };
};
const partsOf = (items) => { const out = [items.filter(i => i.k !== 'break' && alone(i))]; items.forEach(i => (i.k === 'break' ? out.push([]) : !alone(i) && out[out.length - 1].push(i))); return out; }; // (a break is for the classes)
/** The pairs that (partly) never act: a table of classes before theirs has their first glyph, and a text program looks no further then. */
export const pairsShadowed = (items) => {
  const out = new Set(); const before = []; // the tables of classes so far: first glyphs, and what each has a value with
  const put = (l, r, i) => { const hid = before.filter(t => t.all.has(l)); if (hid.length && !hid.some(t => t.has(l, r))) out.add(i); };
  partsOf(items).forEach((list) => {
    const { single, tables } = pairTables(list); if (before.length) single.forEach((m, l) => m.forEach(([, , i], r) => put(l, r, i)));
    tables.forEach((t) => {
      if (before.some(b => t.lefts.some(s => s.some(g => b.all.has(g))))) t.cells.forEach(([, , i]) => i.left.forEach(l => i.right.forEach(r => put(l, r, i))));
      const [row, col] = [t.lefts, t.rights].map(sets => new Map(sets.flatMap((s, k) => s.map(g => [g, k])))); before.push({ all: new Set(row.keys()), has: (l, r) => t.cells.has(`${row.get(l)},${col.get(r)}`) });
    });
  });
  return out;
};
const pairSubtables = (items) => {
  const out = [];
  partsOf(items).forEach((list) => {
    const { single, tables } = pairTables(list);
    // (where a table has values for second glyphs, a pair in it uses its second glyph up, and that one is not looked at with the glyph
    // behind it: the pairs without such a value stand in a table of their own)
    [true, false].forEach((both) => { const some = new Map([...single].map(([l, m]) => [l, new Map([...m].filter(([, v]) => !!v[1] === both))]).filter(([, m]) => m.size)); if (some.size) out.push(...pairsApart(some)); });
    tables.forEach((t) => {
      const whole = pairsByClass(t.lefts, t.rights, (i, j) => t.cells.get(`${i},${j}`)); if (whole) { out.push(whole); return; }
      for (let i = 0; i < t.lefts.length; i += 40) { const some = pairsByClass(t.lefts.slice(i, i + 40), t.rights, (a, j) => t.cells.get(`${a + i},${j}`)); if (!some) throw new Error('Too many classes in one kerning lookup (it is over 64 KB).'); out.push(some); }
    });
  });
  return out;
};

/**
 * The lookups of one table, ready for writeLayout.
 * @param {object[]} entries  code lookups of that table, in order
 * @param {{ sets?: number }} o  how many mark sets the font has already
 * @returns {{ made: (null|{ type, flag, markSet, build: (indexOf, nest) => Uint8Array[] })[], sets: number[][], marks: Set<number>, bases: Set<number> }}
 *   `made[i]` is null for one with nothing left to do; `build` is called when every lookup has its number
 */
export const compileLookups = (p, entries, { sets: had = 0 } = {}) => {
  const byName = new Map(); p.glyphs.forEach((g, i) => { if (!g.removed && !byName.has(g.name)) byName.set(g.name, i); });
  const id = (n) => byName.get(n); const ids = (list) => [...new Set(list.map(id).filter(g => g !== undefined))];
  const empty = (n) => needsDrawing(p.glyphs[id(n)], p); const drawn = (n) => hasDrawing(p, p.glyphs[id(n)]);
  // (a glyph that is not drawn yet does not take the place of a drawn one, as with the rules)
  const there = (from, to) => from.every(n => byName.has(n)) && to.every(n => byName.has(n)) && !(from.some(drawn) && to.some(empty));
  const sets = []; const marks = new Set(); const bases = new Set();
  const setOf = (l) => { const list = l.filter || l.attach; if (!list) return null; const gids = ids(list).sort((a, b) => a - b); let at = sets.findIndex(s => s.join() === gids.join()); if (at < 0) at = sets.push(gids) - 1; return had + at; };
  const altLookup = (items) => { const map = new Map(); items.forEach((i) => { const to = i.to.filter(n => there([i.from], [n])).map(id); if (byName.has(i.from) && to.length && !map.has(id(i.from))) map.set(id(i.from), to); }); return map.size ? { type: 3, subtables: [alternateSubtable(map)] } : null; };
  const subLookup = (items) => {
    if (items[0]?.k === 'alt') return altLookup(items);
    const list = items.filter(i => there(i.from, i.to)).map(i => [i.from.map(id), i.to.map(id)]); if (!list.length) return null;
    if (list.some(([f]) => f.length > 1)) return { type: 4, subtables: [ligatureSubtable(list.map(([input, to]) => ({ input, out: to[0] })))] };
    const map = new Map(); list.forEach(([[f], to]) => { if (!map.has(f)) map.set(f, to); });
    return list.some(([, to]) => to.length !== 1) ? { type: 2, subtables: [multipleSubtable(map)] } : { type: 1, subtables: [singleSubtable(new Map([...map].map(([f, [t]]) => [f, t])))] };
  };
  const made = entries.map((l) => {
    const items = l.items; const rows = items.filter(i => i.k !== 'break'); const kind = rows[0]?.k; if (!kind) return null;
    const base = { flag: l.flag || 0, markSet: setOf(l) }; const done = (type, subtables) => (subtables.length ? { ...base, type, build: () => subtables } : null);
    if (kind === 'sub' || kind === 'alt') { const s = subLookup(rows); return s && { ...base, type: s.type, build: () => s.subtables }; }
    if (kind === 'rev') {
      return done(8, rows.flatMap((i) => { const map = new Map(); i.input.forEach((n, k) => { const to = i.to.length === 1 ? i.to[0] : i.to[k]; if (there([n], [to]) && !map.has(id(n))) map.set(id(n), id(to)); }); const [b, a] = [i.back.map(ids), i.look.map(ids)]; return map.size && [...b, ...a].every(s => s.length) ? [reverseSub(b, map, a)] : []; }));
    }
    if (kind === 'one') { const map = new Map(); rows.forEach(i => ids(i.glyphs).forEach((g) => { if (!map.has(g)) map.set(g, i.value); })); return done(1, map.size ? [onePos(map)] : []); }
    if (kind === 'pair') return done(2, pairSubtables(items.map(i => (i.k === 'break' ? i : { ...i, left: ids(i.left), right: ids(i.right) })).filter(i => i.k === 'break' || (i.left.length && i.right.length))));
    if (kind === 'curs') { const map = new Map(); rows.forEach(i => ids(i.glyphs).forEach((g) => { if (!map.has(g) && (i.entry || i.exit)) map.set(g, [i.entry, i.exit]); })); return done(3, map.size ? [cursivePos(map)] : []); }
    if (kind === 'mark') {
      const to = rows[0].to; const names = Object.keys(l.marks || {}); const of = new Map(); names.forEach((c, k) => Object.entries(l.marks[c]).forEach(([n, at]) => { if (byName.has(n) && !of.has(id(n))) of.set(id(n), [k, at]); }));
      const on = new Map(); rows.forEach(i => ids(i.glyphs).forEach((g) => { const parts = on.get(g) || on.set(g, i.at.map(() => [])).get(g); i.at.forEach((c, k) => { parts[k] ||= []; names.forEach((n, j) => { if (c[n]) parts[k][j] = c[n]; }); }); }));
      if (!of.size || !on.size) return null;
      of.forEach((_, g) => marks.add(g)); on.forEach((_, g) => (to === 'mark' ? marks : bases).add(g));
      return done({ base: 4, lig: 5, mark: 6 }[to], [marksPos(of, on, names.length, to === 'lig')]);
    }
    const type = l.table === 'GPOS' ? 8 : 6; const cases = rows.map(i => ({ i, back: i.back.map(ids), input: i.input.map(ids), look: i.look.map(ids) })).filter(c => [...c.back, ...c.input, ...c.look].every(s => s.length)); if (!cases.length) return null;
    return { ...base, type, build: (indexOf, nest) => cases.map(({ i, back, input, look }) => chainSubtable({ backtrack: back, input, lookahead: look, records: i.ignore ? [] : (i.do || []).flatMap((calls, seq) => calls.flatMap((c) => {
      if (c.lookup) { const at = indexOf(c.lookup); return at === undefined ? [] : [{ seq, lookup: at }]; }
      const s = c.sub ? subLookup(c.sub) : { type: 1, subtables: [onePos(new Map(input[seq].map(g => [g, c.value])))] };
      return s ? [{ seq, lookup: nest({ ...base, ...s }, JSON.stringify([base, c, c.value ? input[seq] : 0])) }] : [];
    })) })) };
  });
  return { made, sets, marks, bases };
};
