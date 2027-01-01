// Kerning and mark positions that change from master to master, for a variable font built from
// static masters. Each master's pairs and anchors are read by glyph name; where any master
// differs from the default one, the font gets:
//   - kerning: one more pair lookup in 'kern' whose values are 0 at the default and vary (a
//     device table pointing into GDEF's variation store), added to the default master's own;
//   - marks: the default master's mark lookups themselves, with anchors that vary. They keep their number and
//     their place among the others: some only act where a contextual lookup calls them, or before one that does;
//   - adjustments of single glyphs, pairs that a contextual rule calls and joins: see varAdjust.js.
// GSUB can't vary, so the default master's substitutions are kept for every style.

import { Writer } from './binary';
import { readGdef, readLayout, writeLayout, readKernPairs, kernAsGpos, mergeLayout, rightToLeftPairs } from './layoutMerge';
import { readCoverage, readClassDef } from './layout';
import { inOneGo } from './pieces';
import { ligPlaces, markGlyphs, readFontAnchors, readLigAnchors } from './anchors';
import { StoreBuilder } from './varStore';
import { varyingAdjustments, varyingRest } from './varAdjust';
import { withRoomLayers } from './roomLayers';
import { styleName } from './project';
import { laneKey, laneOf, pairTags } from './kerning';
import { withLanguages } from './layoutLanguages';

const valueSize = (vf) => { let n = 0; for (let b = 0; b < 8; b++) if (vf & (1 << b)) n++; return n * 2; };
const xAdvanceAt = (v, p, vf) => {
  if (!(vf & 4)) return 0;
  let at = p; if (vf & 1) at += 2; if (vf & 2) at += 2;
  return v.getInt16(at);
};

/**
 * Horizontal kerning (x advance of the first glyph) of every pair the 'kern' feature holds,
 * by glyph name, plus an old 'kern' table's pairs when the font has no GPOS kerning. Of a pair that lookups of
 * several scripts hold, the value is the one in its own script: they never act together.
 * `limit` keeps a font that kerns whole classes from filling the memory; what is written to a file asks for ALL_PAIRS.
 * @param {(look: object, index: number) => boolean} [opts.take]  counts the lookups of which it is true only
 * @returns {Map<string, number>} "left right" → value; its `truncated` is true when the limit left some out
 */
export const ALL_PAIRS = 4e6;
export const readKerning = (p, o) => inOneGo(readingKerning(p, o));
/** The same in pieces (pieces.js): a font that kerns whole classes has hundreds of thousands of pairs. */
export const readingKerning = function* (p, { limit = 300000, only = null, take = null } = {}) {
  const out = new Map();
  const name = (g) => p.glyphs[g]?.name;
  const gpos = p.raw.GPOS;
  const L = gpos ? readLayout(gpos, 'GPOS') : null;
  const kernLookups = L ? [...new Set(L.features.filter(f => f.tag === 'kern').flatMap(f => f.lookups))].sort((a, b) => a - b) : [];
  // the lookups that kern the text of each script, first those for any language of it
  const listOf = (ls) => [...new Set((ls?.features || []).flatMap(i => (L.features[i]?.tag === 'kern' ? L.features[i].lookups : [])))].sort((a, b) => a - b);
  const byScript = new Map(L ? L.scripts.map(s => [s.tag, [s.dflt, ...s.langs.values()].map(listOf).filter(l => l.length)]).filter(([, l]) => l.length) : []);
  const lists = new Map([...byScript.values()].flat().map(l => [l.join(), l]));
  if (!only && lists.size > 1) {
    const read = new Map(); for (const [key, l] of lists) read.set(key, yield* readingKerning(p, { limit, only: l, take })); const mapsOf = (tag) => (byScript.get(tag) || []).map(l => read.get(l.join()));
    const all = [...new Set([...mapsOf('DFLT'), ...mapsOf('latn'), ...read.values()])]; const usual = [mapsOf('DFLT'), mapsOf('latn'), all].find(l => l.length); const glyphOf = new Map(); p.glyphs.forEach((g) => { if (g && !glyphOf.has(g.name)) glyphOf.set(g.name, { ...g, unicodes: g.unicodes || [] }); });
    let k = 0; for (const m of all) { if (m.truncated) out.truncated = true; for (const key of m.keys()) {
      if (!(++k % 256)) yield; if (out.has(key)) continue; const tags = pairTags(...key.split(' ').map(n => glyphOf.get(n))); const tag = tags?.find(t => byScript.has(t));
      const from = (tags ? (tag ? mapsOf(tag) : usual) : all).find(x => x.has(key)); if (!from) continue;
      if (out.size < limit) out.set(key, from.get(key)); else out.truncated = true;
    } }
  } else if (L && kernLookups.length) {
    const v = new DataView(gpos.buffer, gpos.byteOffset, gpos.byteLength);
    const u16 = (q) => v.getUint16(q);
    const firstOf = new Map(); p.glyphs.forEach((g, i) => { if (!firstOf.has(g?.name)) firstOf.set(g?.name, i); }); const alone = firstOf.size === p.glyphs.length; // (every glyph with a name of its own)
    const one = alone ? (g) => g : (g) => firstOf.get(name(g)) ?? g;
    for (const li of only || [...lists.values()][0] || kernLookups) {
      const look = L.lookups[li];
      if (!look || look.type !== 2 || (take && !take(look, li))) continue;
      // pairs this lookup already decided (first subtable wins): glyph → the glyphs after it. Two glyphs of one name count as one
      const done = new Map(); const seen = (a, b) => { const l = one(a); const r = one(b); let set = done.get(l); if (!set) done.set(l, set = new Set()); if (set.has(r)) return true; set.add(r); return false; };
      const closed = new Set(); // first glyphs a class subtable covers: it decides all their pairs, 0 for the rest
      for (const st of look.subtables) {
        yield;
        const fmt = u16(st); const cov = readCoverage(gpos, st + u16(st + 2));
        const vf1 = u16(st + 4); const vf2 = u16(st + 6); const s1 = valueSize(vf1); const s2 = valueSize(vf2);
        if (fmt === 1) {
          for (const [i, first] of cov.entries()) {
            yield; if (closed.has(first)) continue;
            const ps = st + u16(st + 10 + i * 2); const n = u16(ps);
            for (let j = 0; j < n; j++) {
              const rec = ps + 2 + j * (2 + s1 + s2);
              const second = u16(rec); if (seen(first, second)) continue;
              const key = `${name(first)} ${name(second)}`;
              const val = xAdvanceAt(v, rec + 2, vf1);
              if (val) out.set(key, (out.get(key) || 0) + val);
            }
          }
        } else if (fmt === 2) {
          const cd1 = readClassDef(gpos, st + u16(st + 8)); const cd2 = readClassDef(gpos, st + u16(st + 10));
          const c1n = u16(st + 12); const c2n = u16(st + 14);
          const byClass2 = new Map(); cd2.forEach((c, g) => (byClass2.get(c) || byClass2.set(c, []).get(c)).push(g));
          for (const first of cov) {
            yield; if (closed.has(first)) continue;
            closed.add(first);
            const c1 = cd1.get(first) || 0;
            if (c1 >= c1n) continue; const had = done.get(first); const left = name(first);
            for (let c2 = 0; c2 < c2n; c2++) {
              const val = xAdvanceAt(v, st + 16 + (c1 * c2n + c2) * (s1 + s2), vf1);
              if (!c2 && !val) continue;
              if (!c2 && !byClass2.has(0)) byClass2.set(0, p.glyphs.flatMap((g, i) => (cd2.get(i) || !g?.name ? [] : [i]))); // class 0: every glyph that no other class has
              if (!val && alone) continue; // (nothing after this subtable asks for `first` again)
              (byClass2.get(c2) || []).forEach(second => {
                if (alone ? had?.has(second) : seen(first, second)) return;
                if (!val) return;
                const key = `${left} ${name(second)}`;
                if (out.size < limit || out.has(key)) out.set(key, (out.get(key) || 0) + val); else out.truncated = true;
              });
            }
          }
        }
      }
    }
  } else if (p.raw.kern) {
    readKernPairs(p.raw.kern).forEach((val, key) => { if (val) out.set(`${name(key >>> 16)} ${name(key & 0xFFFF)}`, val); });
  }
  return out;
};

/**
 * Who gets a lookup of the kerning, where a language of a script has other ones than the script: { in, not } as code lookups
 * have it (codeLookups.js), or null for a lookup that every language of its scripts has.
 */
const usersOf = (L, i) => {
  const has = (ls) => !!ls?.features.some(k => L.features[k]?.tag === 'kern' && L.features[k].lookups.includes(i)); const whole = []; const more = []; const not = [];
  L.scripts.forEach((s) => { const all = has(s.dflt); if (all) whole.push(s.tag.trim()); s.langs.forEach((ls, l) => { if (has(ls) !== all) (all ? not : more).push(`${s.tag.trim()} ${l.trim()}`); }); });
  return not.length || more.length ? { in: [...whole, ...more], ...(not.length && { not }) } : null;
};
const keyFor = (lane, use) => `${laneKey(lane)}${use ? `~${JSON.stringify(use)}` : ''}`;
/**
 * A master's kerning by the marks its lookups look past, and by who gets them: lane (kerning.js) → { flag, markSet, use, pairs }. A set of marks
 * is told by its number in the font of `main`; where that has no such set, the lookup counts as one that looks past none.
 */
const kerningByLane = (p, main) => {
  const L = p.raw.GPOS ? readLayout(p.raw.GPOS, 'GPOS') : null; const looks = L ? [...new Set(L.features.filter(f => f.tag === 'kern').flatMap(f => f.lookups))].filter(i => L.lookups[i]?.type === 2) : [];
  if (!looks.length) { const pairs = readKerning(p, { limit: ALL_PAIRS }); return new Map(pairs.size ? [[laneKey({ flag: 8 }), { flag: 8, markSet: null, pairs }]] : []); } // (an old 'kern' table: text engines look past marks)
  const named = (q, list, has) => list.map(set => set.map(g => q.glyphs[g]?.name).filter(n => has.has(n)).sort().join(' ')); const setsOf = (q) => named(q, q.raw.GDEF ? readGdef(q.raw.GDEF).markSets : [], names); const names = new Set(p.glyphs.map(g => g.name).filter(Boolean)); let sets = null;
  const place = (look) => {
    const lane = laneOf(look); if (lane.markSet === null || p === main) return lane;
    // (what was kept with a master before did not say its sets: a family numbers them alike)
    sets ||= [(p.marks?.sets ? named(p, p.marks.sets, new Set(main.glyphs.map(g => g.name))) : setsOf(p)), setsOf(main)]; const at = sets[1].indexOf(sets[0][lane.markSet]); const markSet = at >= 0 || (sets[0].length && !p.marks?.sets) ? at : sets[1].length > lane.markSet ? lane.markSet : -1;
    return markSet < 0 ? { flag: lane.flag & ~0x10, markSet: null } : { ...lane, markSet };
  };
  const laneAt = new Map(looks.map((i) => { const lane = { ...place(L.lookups[i]), use: usersOf(L, i) }; return [i, { lane, key: keyFor(lane, lane.use) }]; }));
  const lanes = new Map([...laneAt.values()].map(({ lane, key }) => [key, lane]));
  return new Map([...lanes].map(([key, lane]) => [key, { ...lane, pairs: readKerning(p, { limit: ALL_PAIRS, take: lanes.size > 1 ? (_, i) => laneAt.get(i)?.key === key : null }) }]));
};

/** A VariationIndex device table. */
const writeVarIdx = (w, inner) => w.u16(0).u16(inner).u16(0x8000);

/** PairPos format 1 subtables: x advance 0 plus a device table into the variation store; right-to-left pairs (`moved`) move as much. */
const variablePairSubtables = (byLeft, moved = false) => {
  const bytes = moved ? 16 : 12; const most = 4000; const chunks = []; let cur = []; let size = 0;
  // (a first glyph with more pairs than one set holds goes on in the next subtable)
  [...byLeft].sort((a, b) => a[0] - b[0]).forEach(([l, list]) => { const all = list.slice().sort((x, y) => x[0] - y[0]); for (let i = 0; i < all.length; i += most) { const part = all.slice(i, i + most); const s = 6 + part.length * bytes; if (cur.length && (i || size + s > 50000)) { chunks.push(cur); cur = []; size = 0; } cur.push([l, part]); size += s; } });
  if (cur.length) chunks.push(cur);
  return chunks.map((sets) => {
    const w = new Writer(1024);
    w.u16(1).u16(0).u16(moved ? 0x0055 : 0x0044).u16(0).u16(sets.length);
    const setRec = sets.map(() => { const at = w.pos; w.u16(0); return at; });
    w.setU16(2, w.pos); w.u16(1).u16(sets.length); sets.forEach(([l]) => w.u16(l));
    // a device table's offset counts from the start of its PairSet (OpenType spec)
    sets.forEach(([, recs], i) => {
      const set = w.pos; w.setU16(setRec[i], set);
      w.u16(recs.length);
      const fix = [];
      recs.forEach(([r, inner]) => { w.u16(r).i16(0); if (moved) w.i16(0); fix.push({ at: w.pos, inner }); w.u16(0); if (moved) { fix.push({ at: w.pos, inner }); w.u16(0); } });
      const devAt = new Map();
      fix.forEach(({ at, inner }) => {
        if (!devAt.has(inner)) { devAt.set(inner, w.pos - set); writeVarIdx(w, inner); }
        w.setU16(at, devAt.get(inner));
      });
    });
    if (w.pos > 0xFFFF) throw new Error('The kerning that varies is too large for one subtable.');
    return w.toBytes();
  });
};

const writeAnchor = (w, at, inner) => {
  if (inner === null) { w.u16(1).i16(at[0]).i16(at[1]); return; }
  const start = w.pos;
  w.u16(3).i16(at[0]).i16(at[1]).u16(0).u16(0);
  if (inner.x !== null) { w.setU16(start + 6, w.pos - start); writeVarIdx(w, inner.x); }
  if (inner.y !== null) { w.setU16(start + 8, w.pos - start); writeVarIdx(w, inner.y); }
};

/** MarkBasePos / MarkMarkPos (or, `lig`, MarkLigPos: see readLigAnchors) format 1 with several classes; anchors may vary. */
const variableMarkSubtable = (marks, bases, classCount, lig = false) => {
  const m = [...marks.keys()].sort((a, b) => a - b); const b = [...bases.keys()].sort((x, y) => x - y);
  const w = new Writer(512);
  w.u16(1).u16(0).u16(0).u16(classCount).u16(0).u16(0);
  w.setU16(2, w.pos); w.u16(1).u16(m.length); m.forEach(g => w.u16(g));
  w.setU16(4, w.pos); w.u16(1).u16(b.length); b.forEach(g => w.u16(g));
  const ma = w.pos; w.setU16(8, ma); w.u16(m.length);
  const mRec = m.map(g => { w.u16(marks.get(g).cls); const at = w.pos; w.u16(0); return at; });
  m.forEach((g, i) => { w.setU16(mRec[i], w.pos - ma); writeAnchor(w, marks.get(g).at, marks.get(g).inner); });
  const ba = w.pos; w.setU16(10, ba); w.u16(b.length);
  if (lig) {
    const rec = b.map(() => { const at = w.pos; w.u16(0); return at; });
    b.forEach((g, i) => {
      const list = bases.get(g); const from = w.pos; w.setU16(rec[i], from - ba); w.u16(list.length / classCount); list.forEach(() => w.u16(0));
      list.forEach((a, k) => { if (!a) return; w.setU16(from + 2 + k * 2, w.pos - from); writeAnchor(w, a.at, a.inner); });
    });
  } else {
    const bRec = b.map(() => { const at = w.pos; for (let c = 0; c < classCount; c++) w.u16(0); return at; });
    b.forEach((g, i) => bases.get(g).forEach((a, c) => { if (!a) return; w.setU16(bRec[i] + c * 2, w.pos - ba); writeAnchor(w, a.at, a.inner); }));
  }
  return w.pos > 0xFFFF ? null : w.toBytes();
};
/** The same in as many subtables as it needs, each with some of the bases; null when the marks alone are too many for one. */
export const variableMarkSubtables = (marks, bases, classCount, lig) => {
  const one = variableMarkSubtable(marks, bases, classCount, lig); if (one) return [one];
  if (bases.size < 2) return null;
  const all = [...bases]; const half = all.length >> 1; const parts = [all.slice(0, half), all.slice(half)].map(list => variableMarkSubtables(marks, new Map(list), classCount, lig));
  return parts.every(Boolean) ? parts.flat() : null;
};

/** GDEF with an ItemVariationStore (version 1.3); the table's other parts are kept. */
export const gdefWithStore = (gdef, store) => {
  if (!gdef) {
    const w = new Writer(18 + store.length);
    w.u16(1).u16(3).u16(0).u16(0).u16(0).u16(0).u16(0).u32(18).bytes(store);
    return w.toBytes();
  }
  const v = new DataView(gdef.buffer, gdef.byteOffset, gdef.byteLength);
  const minor = v.getUint16(2);
  if (minor >= 3 && v.getUint32(14)) throw new Error('The default master already has a variation store.');
  const oldHead = minor >= 3 ? 18 : minor >= 2 ? 14 : 12;
  const shift = 18 - oldHead;
  const body = gdef.subarray(oldHead);
  const w = new Writer(18 + body.length + store.length + 4);
  w.u16(1).u16(3);
  for (let at = 4; at < 14; at += 2) { const off = at < oldHead ? v.getUint16(at) : 0; w.u16(off ? off + shift : 0); }
  w.u32(0);
  w.bytes(body); w.pad(4);
  w.setU32(14, w.pos); w.bytes(store);
  return w.toBytes();
};

/**
 * A GSUB, GPOS or GDEF table without what changes along the axes of a variable font: every value as in its default style.
 * @param {Uint8Array} bytes
 * @param {'GSUB'|'GPOS'|'GDEF'} tag
 */
export const plainTable = (bytes, tag) => {
  if (!bytes || bytes.length < 10) return bytes;
  const out = bytes.slice(); const v = new DataView(out.buffer); const u16 = (q) => v.getUint16(q); const minor = u16(2);
  if (tag === 'GDEF') { if (minor >= 3 && out.length >= 18) v.setUint32(14, 0); return out; }
  if (minor >= 1 && out.length >= 14) v.setUint32(10, 0);
  if (tag !== 'GPOS') return out;
  // offsets to device tables that point into the font's variation store
  const drop = (at, from) => { const off = u16(at); if (off && from + off + 6 <= out.length && u16(from + off + 4) === 0x8000) v.setUint16(at, 0); };
  const value = (q, vf, from) => { let at = q; for (let b = 0; b < 8; b++) if (vf & (1 << b)) { if (b >= 4) drop(at, from); at += 2; } return at; };
  const anchor = (from, at) => { const off = u16(at); if (off && u16(from + off) === 3) { drop(from + off + 6, from + off); drop(from + off + 8, from + off); } };
  readLayout(out, 'GPOS').lookups.forEach(({ type, subtables }) => subtables.forEach((s) => {
    if (type === 1) { const n = u16(s) === 2 ? u16(s + 6) : 1; let q = s + (u16(s) === 2 ? 8 : 6); for (let i = 0; i < n; i++) q = value(q, u16(s + 4), s); return; }
    if (type === 2) {
      const [f1, f2] = [u16(s + 4), u16(s + 6)]; if (!((f1 | f2) & 0xF0)) return;
      if (u16(s) === 2) { let q = s + 16; for (let i = u16(s + 12) * u16(s + 14); i > 0; i--) q = value(value(q, f1, s), f2, s); return; }
      for (let i = 0; i < u16(s + 8); i++) { const set = s + u16(s + 10 + i * 2); let q = set + 2; for (let k = u16(set); k > 0; k--) q = value(value(q + 2, f1, set), f2, set); }
      return;
    }
    if (type === 3) { for (let i = 0; i < u16(s + 4) * 2; i++) anchor(s, s + 6 + i * 2); return; }
    if (type < 4 || type > 6) return;
    const cc = u16(s + 6); const ma = s + u16(s + 8); const ba = s + u16(s + 10); for (let i = 0; i < u16(ma); i++) anchor(ma, ma + 4 + i * 4);
    if (type !== 5) { for (let i = 0; i < u16(ba) * cc; i++) anchor(ba, ba + 2 + i * 2); return; }
    for (let i = 0; i < u16(ba); i++) { const lig = ba + u16(ba + 2 + i * 2); for (let k = 0; k < u16(lig) * cc; k++) anchor(lig, lig + 2 + k * 2); }
  }));
  return out;
};

/**
 * The default master's GPOS and GDEF with kerning and mark positions that vary.
 * @param {object[]} projects  masters; `kerning`: a master's pairs as readKerning gives them, when they are known; `places`: anchor groups by glyph name that replace places of its table, `hot` ({ marks, bases }: sets of names) telling which of theirs are new
 * `marks`: the sets of marks its lookups name, when it has no GDEF (marksSeen)
 * @param {number} defaultIndex
 * @param {object} model  VariationModel over the masters
 * @param {string[]} axisTags
 * @param {Set<string>} [still]  glyphs whose drawing does not vary: marks stay where they are on them
 * @param {boolean} [o.pairless]  leaves the kerning of pairs out, to ask for the report alone
 * @returns {{ GPOS: Uint8Array|null, GDEF: Uint8Array|null, report: { kerning: number, anchors: number, adjustments: number, skipped: string[] } }}
 */
export const buildVariableLayout = (masters, defaultIndex, model, axisTags, still = new Set(), { pairless = false } = {}) => {
  const { projects, skipped } = withRoomLayers(masters, defaultIndex); const base = projects[defaultIndex];
  const report = { kerning: 0, anchors: 0, adjustments: 0, skipped };
  const store = new StoreBuilder(axisTags.length);
  const regions = model.supports.map(s => axisTags.map(t => s[t] || [0, 0, 0]));
  /** master values → a store row, or null when they are all the same */
  const rowFor = (values) => {
    if (values.every(x => x === values[0])) return null;
    const deltas = model.getDeltas(values); const row = new Map();
    deltas.forEach((d, k) => { if (k > 0 && Math.round(d)) row.set(store.region(regions[k]), d); });
    return row.size ? store.add(row) : null;
  };
  const gidOf = new Map(); base.glyphs.forEach((g, i) => { if (!gidOf.has(g.name)) gidOf.set(g.name, i); });

  // --- kerning: deltas from the default's values, in a lookup of their own -----------------
  // (an old 'kern' table still kerns the scripts that GPOS does not)
  const have = projects.map(p => new Set(p.glyphs.map(g => g.name)));
  const kerns = projects.map(p => (pairless ? new Map() : kerningByLane(p.raw.kern && p.raw.GPOS ? { ...p, raw: kernAsGpos(p.raw, rightToLeftPairs(p.glyphs)) } : p, base))); const given = projects.map(p => (!pairless && p.kerning) || null);
  if (kerns.some(k => [...k.values()].some(x => x.pairs.truncated)) || given.some(k => k?.truncated)) report.skipped.push('some of the kerning, which has too many pairs');
  const keys = new Set([...kerns.flatMap(k => [...k.values()].map(x => x.pairs)), ...given.filter(Boolean)].flatMap(k => [...k.keys()]));
  // a pair with a mark between its letters changes too where the font's own kerning looks past marks (as in rules.js)
  const marked = markGlyphs(base); const over = !base.glyphs.some((g, i) => !g.removed && g.advance > 0 && marked.has(i)); const main = [defaultIndex, ...projects.map((_, m) => m).filter(m => m !== defaultIndex)];
  const lanes = new Map([{ flag: 8, markSet: null }, { flag: 0, markSet: null }, ...kerns.flatMap(k => [...k.values()])].map(({ flag, markSet, use = null }) => [keyFor({ flag, markSet }, use), { flag, markSet, use, byLeft: new Map() }]));
  /** Where a pair goes that the project gave a master: with that pair of the fonts themselves. */
  const laneFor = (key, l, r) => { for (const m of main) { const own = [...kerns[m]].filter(([, x]) => x.pairs.get(key)); if (own.length) return own.length > 1 ? laneKey({ flag: 0 }) : own[0][0]; } return laneKey({ flag: over && !marked.has(l) && !marked.has(r) ? 8 : 0 }); };
  let brought = false; // (pairs the project gave a master, which act in every script)
  keys.forEach(key => {
    const [l, r] = key.split(' ');
    if (!gidOf.has(l) || !gidOf.has(r)) return;
    const lg = gidOf.get(l); const rg = gidOf.get(r); const read = kerns.map(k => new Map([...k].map(([lane, x]) => [lane, x.pairs.get(key) || 0]).filter(([, v]) => v)));
    given.forEach((k, m) => { if (!k) return; const v = k.get(key) || 0; if ([...read[m].values()].reduce((s, x) => s + x, 0) !== v) { read[m] = new Map([[laneFor(key, lg, rg), v]]); brought = true; } });
    let varies = false;
    lanes.forEach(({ byLeft }, lane) => {
      if (!read.some(k => k.has(lane))) return; const base0 = read[defaultIndex].get(lane) || 0;
      // the lookup adds to the default's own kerning, so it holds the difference
      // (a master without one of the two glyphs says nothing of the pair)
      const inner = rowFor(read.map((k, m) => (have[m].has(l) && have[m].has(r) ? k.get(lane) || 0 : base0) - base0)); if (inner === null) return;
      (byLeft.get(lg) || byLeft.set(lg, []).get(lg)).push([rg, inner]); varies = true;
    });
    if (varies) report.kerning++;
  });

  // --- marks: places that vary in each mark lookup that changes -------------------------------
  const found = projects.map(p => [...readFontAnchors(p.raw.GPOS), ...readLigAnchors(p.raw.GPOS)]);
  const idIn = projects.map(p => { const m = new Map(); p.glyphs.forEach((g, i) => { if (!m.has(g.name)) m.set(g.name, i); }); return m; });
  const L0 = base.raw.GPOS ? readLayout(base.raw.GPOS, 'GPOS') : null; const listed = new Set(L0?.features.flatMap(f => f.lookups));
  // marks that a master puts on letters and the default does not: there is nothing here that could vary
  found.forEach((list, m) => { if (m === defaultIndex) return; const nameIn = (g) => { const n = projects[m].glyphs[g]?.name; return gidOf.has(n) ? n : null; }; const placed = (kind) => new Set(found[defaultIndex].filter(x => x.kind === kind).flatMap(x => [...x.marks.keys()].map(g => base.glyphs[g]?.name)));
    if (list.some((s) => { const own = [...s.marks.keys()].map(nameIn).filter(Boolean); if (!own.length || ![...s.bases.keys()].some(nameIn)) return false; const has = placed(s.kind); return !own.some(n => has.has(n)); })) report.skipped.push(`marks that only ${projects[m].style || styleName(projects[m])} places`); });
  const varied = new Map(); // "lookup subtable" of the default's table → the ones it becomes (two lookups can share one subtable in the file)
  found[defaultIndex].forEach(s => {
    // the same subtable in every master: of the same kind, for the same marks (at least half of them); of several the one with the same number
    const names = [...s.marks].map(([g, { cls }]) => [base.glyphs[g]?.name, cls]);
    const shared = (x, m) => names.filter(([n, cls]) => x.marks.get(idIn[m].get(n))?.cls === cls).length;
    const twins = found.map((list, m) => {
      if (m === defaultIndex) return s;
      const fit = list.filter(x => x.kind === s.kind && x.classCount === s.classCount).map(x => ({ x, n: shared(x, m), near: x.lookup === s.lookup && x.sub === s.sub ? 1 : 0 })).filter(({ n }) => n && n * 2 >= names.length);
      return fit.sort((a, b) => b.n - a.n || b.near - a.near)[0]?.x || null;
    });
    // the groups that replace places of a master's own table, the last ones first, each for the class of this subtable that has most of its marks
    // (a lookup that only a contextual one calls has places of its own)
    const later = projects.map(p => (listed.has(s.lookup) ? [...(p.places || [])] : []).reverse().filter(c => (c.kind === 'mark') === (s.kind === 'mark')).flatMap((c) => {
      const count = new Map(); names.forEach(([n, cls]) => { if (c.marks[n]) count.set(cls, (count.get(cls) || 0) + 1); });
      return count.size ? [{ c, cls: [...count].sort((a, b) => b[1] - a[1])[0][0] }] : [];
    }));
    const missing = twins.map((t, m) => (t || later[m].length ? -1 : m)).filter(m => m >= 0);
    if (missing.length) { report.skipped.push(`mark lookup ${s.lookup + 1}`); }
    let varies = false;
    const anchorIn = (role, g, cls, slot = cls) => twins.map((t, m) => {
      if (still.has(base.glyphs[g]?.name)) return null;
      const { name } = base.glyphs[g] || {}; const id = idIn[m].get(name);
      const has = later[m].filter(x => x.cls === cls && x.c[role][name]); const at = (x) => (x && role === 'bases' && s.kind === 'lig' && ligPlaces(x.c, name)?.[Math.floor(slot / s.classCount)]) || x?.c[role][name] || null;
      const set = has.find(x => x.c.hot[role].has(name)); if (set) return at(set);
      const e = role === 'marks' ? t?.marks.get(id) : null; const own = role === 'marks' ? (e?.cls === cls ? e.at : null) : t?.bases.get(id)?.[slot];
      return own || at(has[0]);
    });
    const resolve = (values, def) => {
      const full = values.map(v => v || def);
      const ix = rowFor(full.map(v => v[0])); const iy = rowFor(full.map(v => v[1]));
      if (ix !== null || iy !== null) { varies = true; return { x: ix, y: iy }; }
      return null;
    };
    const marks = new Map(); const bases = new Map();
    s.marks.forEach(({ cls, at }, g) => marks.set(g, { cls, at, inner: resolve(anchorIn('marks', g, cls), at) }));
    s.bases.forEach((list, g) => bases.set(g, list.map((at, k) => (at ? { at, inner: resolve(anchorIn('bases', g, k % s.classCount, k), at) } : null))));
    if (!varies) return;
    const subtables = variableMarkSubtables(marks, bases, s.classCount, s.kind === 'lig');
    if (!subtables) { report.skipped.push(`mark lookup ${s.lookup + 1}, which is too large`); return; }
    varied.set(`${s.lookup} ${s.sub}`, subtables); report.anchors++;
  });
  // --- adjustments of single glyphs, pairs in context, joins ----------------------------------
  const moves = varyingAdjustments(projects, defaultIndex, rowFor, still); report.adjustments = moves.varying; report.skipped.push(...moves.skipped);
  moves.replaced.forEach((subtables, li) => L0.lookups[li].subtables.forEach((_, k) => varied.set(`${li} ${k}`, k ? [] : subtables)));
  const beside = varyingRest(projects, defaultIndex, rowFor, rightToLeftPairs(base.glyphs), usersOf); report.skipped.push(...beside.skipped);
  if (!report.kerning && !varied.size && !moves.added.length && !beside.lookups.length) return { GPOS: null, GDEF: null, report };

  let GPOS = base.raw.GPOS || null;
  if (moves.calls.size) { GPOS = GPOS.slice(); const v = new DataView(GPOS.buffer); moves.calls.forEach((to, at) => v.setUint16(at, to)); }
  if (varied.size || moves.added.length) GPOS = mergeLayout('GPOS', null, GPOS, { glyphOffset: 0, expand: (_, __, li, k) => varied.get(`${li} ${k}`), more: moves.added });
  // --- the kerning that varies, after the default's own ------------------------------------
  if (report.kerning || beside.lookups.length) {
    const rtl = rightToLeftPairs(base.glyphs);
    const lookups = [...lanes.values()].map(({ flag, markSet, use, byLeft }) => {
      const sides = [new Map(), new Map()]; byLeft.forEach((list, l) => list.forEach((pair) => { const to = sides[rtl(l, pair[0]) ? 1 : 0]; (to.get(l) || to.set(l, []).get(l)).push(pair); }));
      return { type: 2, flag, markSet, use, subtables: sides.flatMap((m, k) => (m.size ? variablePairSubtables(m, !!k) : [])) };
    }).filter(l => l.subtables.length).concat(beside.lookups);
    const scripts = L0 && L0.scripts.length ? L0.scripts.map(s => s.tag) : ['DFLT', 'latn'];
    const features = [...new Map(lookups.map(l => [JSON.stringify(l.use || null), l.use || null])).values()].map(use => ({ tag: 'kern', lookups: lookups.flatMap((l, i) => (JSON.stringify(l.use || null) === JSON.stringify(use) ? [i] : [])), ...(use && { use }) }));
    // (a script that is there without kerning in every master stays without)
    const tables = brought ? [] : projects.map(p => (p.raw.GPOS ? readLayout(p.raw.GPOS, 'GPOS') : null)).filter(L => L?.features.some(f => f.tag === 'kern')); const kernedIn = (L, t) => { const s = L.scripts.find(x => x.tag === t); return !s || [s.dflt, ...s.langs.values()].some(ls => ls?.features.some(i => L.features[i]?.tag === 'kern')); };
    const without = tables.length === projects.length ? scripts.filter(t => !tables.some(L => kernedIn(L, t))).map(t => t.trim()) : []; if (without.length) features.forEach((x) => { if (!x.use) x.use = { not: without }; });
    const added = withLanguages(writeLayout('GPOS', scripts, features, lookups), scripts, features);
    // an old 'kern' table stops working once the font has GPOS kerning: turn it into GPOS first
    if (base.raw.kern) GPOS = kernAsGpos({ kern: base.raw.kern, ...(GPOS && { GPOS }) }, rtl, scripts).GPOS || null;
    GPOS = mergeLayout('GPOS', GPOS, added, { glyphOffset: 0 });
  }
  const GDEF = gdefWithStore(base.raw.GDEF || null, store.write());
  return { GPOS, GDEF, report };
};
