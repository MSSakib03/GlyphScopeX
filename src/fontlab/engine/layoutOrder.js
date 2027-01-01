// A GPOS table for a font whose glyphs stand in another order: every subtable is written again with the numbers the
// glyphs have there, and what is about glyphs that font lacks is left out. Lookups, features and languages stay as they are.
// (A table whose glyphs all move by one amount is joined as it is: layoutMerge.js.)

import { Writer } from './binary';
import { chainSubtable, mergeLayout, readGdef, readLayout, writeClassDef, writeCoverage } from './layoutMerge';
import { readClassDef, readCoverage } from './layout';
import { readFontAnchors, readLigAnchors } from './anchors';
import { joins, numbers, pairsOf, rulesOf, singles, sizeOf } from './varAdjust';
import { variableMarkSubtables } from './varLayout';

const NONE = [null, null, null, null, null, null, null, null];
const TOO_LARGE = 'The positions are too large for one table.';

/** Several of a list in as few tables as hold them: `write` gives null for what is too much for one. */
const inParts = (list, write) => {
  if (!list.length) return []; const one = write(list); if (one) return [one]; if (list.length < 2) throw new Error(TOO_LARGE);
  const half = list.length >> 1; return [...inParts(list.slice(0, half), write), ...inParts(list.slice(half), write)];
};
/** Offsets that count from `from` are 16 bits. */
const OVER = {}; const point = (w, at, from) => { const off = w.pos - from; if (off > 0xFFFF) throw OVER; w.setU16(at, off); };
const fitting = (fn) => { try { const w = new Writer(4096); fn(w); return w.toBytes(); } catch (e) { if (e === OVER) return null; throw e; } };

/**
 * @param {Uint8Array} gpos
 * @param {(number|undefined)[]} to  a glyph's number → its number there
 * @param {{ drop?: (lookup: number, sub: number, role: 'marks'|'bases', cls: number, gid: number) => boolean, joined?: boolean, zero?: boolean, keep?: (lookup: number) => boolean, look?: (lookup: object) => object }} [o]
 *   drop: places of marks to leave out; joined: false without the places where letters join; zero: every adjustment and pair says 0; keep: the lookups wanted (the others are empty); look: see mergeLayout
 * @returns {Uint8Array}
 */
export const layoutInOrder = (gpos, to, { drop = null, joined = true, zero = false, keep = null, named = keep, look = null } = {}) => {
  const v = new DataView(gpos.buffer, gpos.byteOffset, gpos.byteLength); const u16 = (p) => v.getUint16(p); const { lookups } = readLayout(gpos, 'GPOS');
  const places = new Map([...readFontAnchors(gpos), ...readLigAnchors(gpos)].map(s => [`${s.lookup} ${s.sub}`, s]));
  const moved = (list) => [...new Set(list.map(g => to[g]).filter(g => g !== undefined))].sort((a, b) => a - b); const classes = (off) => { const m = new Map(); readClassDef(gpos, off).forEach((c, g) => { if (to[g] !== undefined) m.set(to[g], c); }); return m; };
  const said = (list) => (zero ? list.map(() => 0) : list); const firsts = (cov) => cov.map((g, i) => [to[g], i, g]).filter(([g]) => g !== undefined).sort((a, b) => a[0] - b[0]);

  const pairSub = (s) => {
    const cov = readCoverage(gpos, s + u16(s + 2)); const [f1, f2] = [u16(s + 4), u16(s + 6)]; const [n1, n2] = [sizeOf(f1), sizeOf(f2)]; const at = (q) => said([...numbers(v, q, f1), ...numbers(v, q + n1, f2)]);
    if (u16(s) === 1) {
      const rows = firsts(cov).flatMap(([l, i]) => { const set = s + u16(s + 10 + i * 2); const seen = new Set(); return Array.from({ length: u16(set) }, (_, k) => set + 2 + k * (2 + n1 + n2)).flatMap((q) => { const r = to[u16(q)]; if (r === undefined || seen.has(r)) return []; seen.add(r); return [{ l, r, now: at(q + 2), inner: NONE }]; }); });
      return pairsOf(rows, [f1 & 15, f2 & 15]);
    }
    const [c1, c2] = [classes(s + u16(s + 8)), classes(s + u16(s + 10))]; const cols = u16(s + 14); const lefts = moved(cov); const [v1, v2] = [f1 & 15, f2 & 15];
    return inParts([...new Set(lefts.map(g => c1.get(g) || 0))], rows => fitting((w) => {
      const own = lefts.filter(g => rows.includes(c1.get(g) || 0)); const row = new Map(rows.map((r, i) => [r, i]));
      w.u16(2).u16(0).u16(v1).u16(v2).u16(0).u16(0).u16(rows.length).u16(cols);
      rows.forEach((r) => { for (let c = 0; c < cols; c++) { const x = at(s + 16 + (r * cols + c) * (n1 + n2)); for (let b = 0; b < 4; b++) if (v1 & (1 << b)) w.i16(x[b]); for (let b = 0; b < 4; b++) if (v2 & (1 << b)) w.i16(x[4 + b]); } });
      point(w, 2, 0); writeCoverage(w, own); point(w, 8, 0); writeClassDef(w, new Map(own.map(g => [g, row.get(c1.get(g) || 0)]))); point(w, 10, 0); writeClassDef(w, c2);
    }));
  };
  const markSub = (s, type, li, k) => {
    const from = places.get(`${li} ${k}`); if (!from) return []; const cc = from.classCount; const out = (role, cls, g) => drop?.(li, k, role, cls, g);
    const marks = new Map([...from.marks].flatMap(([g, { cls, at }]) => (to[g] === undefined || out('marks', cls, g) ? [] : [[to[g], { cls, at, inner: null }]])));
    const bases = new Map([...from.bases].flatMap(([g, list]) => { const own = list.map((at, i) => (at && !out('bases', i % cc, g) ? { at, inner: null } : null)); return to[g] === undefined || !own.some(Boolean) ? [] : [[to[g], own]]; }));
    if (!marks.size || !bases.size) return []; const made = variableMarkSubtables(marks, bases, cc, type === 5); if (!made) throw new Error(TOO_LARGE); return made;
  };
  /** The parts of a rule from `q` on: the glyphs or classes before (of a chain), in and after it, and what it calls. */
  const ruleAt = (q, chain) => {
    const run = (n) => { const list = Array.from({ length: n }, (_, i) => u16(q + i * 2)); q += n * 2; return list; }; const count = () => { q += 2; return u16(q - 2); };
    if (!chain) { const n = count(); const calls = count(); return { sets: [run(n - 1)], calls: run(calls * 2) }; }
    const sets = [0, 1, 2].map(i => run(count() - (i === 1 ? 1 : 0))); return { sets, calls: run(count() * 2) };
  };
  const writeRule = (w, { sets, calls }, chain) => {
    if (!chain) { w.u16(sets[0].length + 1).u16(calls.length / 2); [...sets[0], ...calls].forEach(x => w.u16(x)); return; }
    sets.forEach((list, i) => { w.u16(list.length + (i === 1 ? 1 : 0)); list.forEach(x => w.u16(x)); }); w.u16(calls.length / 2); calls.forEach(x => w.u16(x));
  };
  const writeRules = (w, rules, chain) => { const from = w.pos; w.u16(rules.length); const rec = rules.map(() => { const at = w.pos; w.u16(0); return at; }); rules.forEach((r, i) => { point(w, rec[i], from); writeRule(w, r, chain); }); };
  const context = (s, type) => {
    const f = u16(s); const chain = type === 8; const setAt = (head, i) => { const off = u16(s + head + 2 + i * 2); const set = off && s + off; return set ? Array.from({ length: u16(set) }, (_, j) => ruleAt(set + u16(set + 2 + j * 2), chain)) : []; };
    if (f === 3) {
      const [rule] = rulesOf(gpos, { type, subtables: [s] }); const [backtrack, input, lookahead] = [rule.before, rule.input, rule.after].map(list => list.map(moved)); if ([...backtrack, ...input, ...lookahead].some(x => !x.length)) return [];
      const records = rule.calls.map(c => ({ seq: c.place, lookup: c.lookup })); if (chain) return [chainSubtable({ backtrack: backtrack.reverse(), input, lookahead, records })];
      const made = fitting((w) => { w.u16(3).u16(input.length).u16(records.length); const rec = input.map(() => { const at = w.pos; w.u16(0); return at; }); records.forEach(r => w.u16(r.seq).u16(r.lookup)); input.forEach((x, i) => { point(w, rec[i], 0); writeCoverage(w, x); }); }); if (!made) throw new Error(TOO_LARGE); return [made];
    }
    const cov = readCoverage(gpos, s + u16(s + 2));
    if (f === 1) {
      const rows = firsts(cov).map(([g, i]) => [g, setAt(4, i).map(r => ({ ...r, sets: r.sets.map(x => x.map(n => to[n])) })).filter(r => r.sets.every(x => !x.includes(undefined)))]).filter(([, rules]) => rules.length);
      return inParts(rows, list => fitting((w) => { w.u16(1).u16(0).u16(list.length); const rec = list.map(() => { const at = w.pos; w.u16(0); return at; }); point(w, 2, 0); writeCoverage(w, list.map(x => x[0])); list.forEach(([, rules], i) => { point(w, rec[i], 0); writeRules(w, rules, chain); }); }));
    }
    if (f !== 2) return [];
    const defs = (chain ? [4, 6, 8] : [4]).map(at => classes(s + u16(s + at))); const own = defs[chain ? 1 : 0]; const head = chain ? 10 : 6; const lefts = moved(cov);
    const rows = [...new Set(lefts.map(g => own.get(g) || 0))].filter(c => c < u16(s + head)).map(c => [c, setAt(head, c)]).filter(([, rules]) => rules.length);
    return inParts(rows, list => fitting((w) => {
      const has = new Map(list); const n = Math.max(...has.keys()) + 1; w.u16(2).u16(0); defs.forEach(() => w.u16(0)); w.u16(n); const rec = Array.from({ length: n }, () => { const at = w.pos; w.u16(0); return at; });
      point(w, 2, 0); writeCoverage(w, lefts.filter(g => has.has(own.get(g) || 0))); defs.forEach((d, i) => { point(w, 4 + i * 2, 0); writeClassDef(w, d); }); list.forEach(([c, rules]) => { point(w, rec[c], 0); writeRules(w, rules, chain); });
    }));
  };
  const expand = (type, s, li, k) => {
    if (keep && !keep(li)) return [];
    if (type === 1) { const cov = readCoverage(gpos, s + u16(s + 2)); const vf = u16(s + 4); return singles(firsts(cov).map(([l, i]) => ({ l, now: said(numbers(v, u16(s) === 2 ? s + 8 + i * sizeOf(vf) : s + 6, vf)), inner: NONE })), [vf & 15, 0]); }
    if (type === 2) return pairSub(s);
    if (type === 3) return joined ? joins(firsts(readCoverage(gpos, s + u16(s + 2))).map(([l, i]) => ({ l, now: [0, 2].flatMap((x) => { const off = u16(s + 6 + i * 4 + x); return off ? [v.getInt16(s + off + 2), v.getInt16(s + off + 4)] : [null, null]; }), inner: NONE }))) : [];
    if (type < 7) return markSub(s, type, li, k);
    return type < 9 ? context(s, type) : [];
  };
  return lookups.length ? mergeLayout('GPOS', null, gpos, { glyphOffset: 0, expand, look, keep: named }) : gpos;
};

/** The marks that lookups of a table look at, as far as it has such: `sets`, its sets of marks, and `attach`, its classes of marks, as glyph numbers. To be kept with a table that stands alone. */
export const marksSeen = (gpos, gdef) => {
  if (!gpos || !gdef) return {}; const { lookups } = readLayout(gpos, 'GPOS'); const { markSets, markAttach } = readGdef(gdef); const attach = [];
  if (lookups.some(l => l.flag & 0xFF00)) markAttach.forEach((c, g) => { if (c) (attach[c] ||= []).push(g); });
  return { ...(lookups.some(l => l.markSet !== null) && markSets.length && { sets: markSets }), ...(attach.length && { attach: Array.from(attach, x => x || []) }) };
};
/**
 * What the lookups of such a table say of marks, in a font with the GDEF `gdef`: a set that font has too goes by its number there, another one is added.
 * @returns {{ look: (lookup: object) => object, added: number[][] }} added: sets to put behind those of that GDEF, once `look` was asked of all lookups
 */
export const marksThere = (gdef, { sets = null, attach = null }, to) => {
  const { markSets, markAttach } = readGdef(gdef); const added = []; const key = (list) => [...list].sort((a, b) => a - b).join(); const have = markSets.map(key); const there = (list) => [...new Set((list || []).map(g => to[g]).filter(g => g !== undefined))].sort((a, b) => a - b);
  const number = (list) => { let i = have.indexOf(key(list)); if (i < 0) { i = have.push(key(list)) - 1; added.push(list); } return i; };
  const look = ({ flag, markSet }) => {
    if (markSet !== null) return sets?.[markSet] ? { flag, markSet: number(there(sets[markSet])) } : { flag, markSet };
    const c = flag >> 8; if (!c || !attach) return { flag, markSet }; const mine = there(attach[c]); const same = key(mine) === key([...markAttach].flatMap(([g, x]) => (x === c ? [g] : [])));
    return same ? { flag, markSet } : { flag: (flag & 0xFF) | 0x10, markSet: number(mine) };
  };
  return { look, added };
};
