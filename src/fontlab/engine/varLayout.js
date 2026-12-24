// Kerning and mark positions that change from master to master, for a variable font built from
// static masters. Each master's pairs and anchors are read by glyph name; where any master
// differs from the default one, the font gets:
//   - kerning: one more pair lookup in 'kern' whose values are 0 at the default and vary (a
//     device table pointing into GDEF's variation store), added to the default master's own;
//   - marks: a copy of the default master's mark lookup with varying anchors, placed after it,
//     so it wins for the same marks and letters.
// GSUB can't vary, so the default master's substitutions are kept for every style.

import { Writer } from './binary';
import { readLayout, writeLayout, readKernPairs, kernToGpos, mergeLayout, rightToLeftPairs } from './layoutMerge';
import { readCoverage, readClassDef } from './layout';
import { readFontAnchors, readLigAnchors } from './anchors';
import { StoreBuilder } from './varStore';

const valueSize = (vf) => { let n = 0; for (let b = 0; b < 8; b++) if (vf & (1 << b)) n++; return n * 2; };
const xAdvanceAt = (v, p, vf) => {
  if (!(vf & 4)) return 0;
  let at = p; if (vf & 1) at += 2; if (vf & 2) at += 2;
  return v.getInt16(at);
};

/**
 * Horizontal kerning (x advance of the first glyph) of every pair the 'kern' feature holds,
 * by glyph name, plus an old 'kern' table's pairs when the font has no GPOS kerning.
 * `limit` keeps a font that kerns whole classes from filling the memory; what is written to a file asks for ALL_PAIRS.
 * @returns {Map<string, number>} "left right" → value; its `truncated` is true when the limit left some out
 */
export const ALL_PAIRS = 4e6;
export const readKerning = (p, { limit = 300000 } = {}) => {
  const out = new Map();
  const name = (g) => p.glyphs[g]?.name;
  const gpos = p.raw.GPOS;
  const L = gpos ? readLayout(gpos, 'GPOS') : null;
  const kernLookups = L ? [...new Set(L.features.filter(f => f.tag === 'kern').flatMap(f => f.lookups))].sort((a, b) => a - b) : [];
  if (L && kernLookups.length) {
    const v = new DataView(gpos.buffer, gpos.byteOffset, gpos.byteLength);
    const u16 = (q) => v.getUint16(q);
    kernLookups.forEach(li => {
      const look = L.lookups[li];
      if (!look || look.type !== 2) return;
      const done = new Set(); // pairs this lookup already decided (first subtable wins)
      const closed = new Set(); // first glyphs a class subtable covers: it decides all their pairs, 0 for the rest
      look.subtables.forEach(st => {
        const fmt = u16(st); const cov = readCoverage(gpos, st + u16(st + 2));
        const vf1 = u16(st + 4); const vf2 = u16(st + 6); const s1 = valueSize(vf1); const s2 = valueSize(vf2);
        if (fmt === 1) {
          cov.forEach((first, i) => {
            if (closed.has(first)) return;
            const ps = st + u16(st + 10 + i * 2); const n = u16(ps);
            for (let j = 0; j < n; j++) {
              const rec = ps + 2 + j * (2 + s1 + s2);
              const key = `${name(first)} ${name(u16(rec))}`;
              if (done.has(key)) continue;
              done.add(key);
              const val = xAdvanceAt(v, rec + 2, vf1);
              if (val) out.set(key, (out.get(key) || 0) + val);
            }
          });
        } else if (fmt === 2) {
          const cd1 = readClassDef(gpos, st + u16(st + 8)); const cd2 = readClassDef(gpos, st + u16(st + 10));
          const c1n = u16(st + 12); const c2n = u16(st + 14);
          const byClass2 = new Map(); cd2.forEach((c, g) => (byClass2.get(c) || byClass2.set(c, []).get(c)).push(g));
          cov.forEach(first => {
            if (closed.has(first)) return;
            closed.add(first);
            const c1 = cd1.get(first) || 0;
            if (c1 >= c1n) return;
            for (let c2 = 1; c2 < c2n; c2++) {
              const val = xAdvanceAt(v, st + 16 + (c1 * c2n + c2) * (s1 + s2), vf1);
              (byClass2.get(c2) || []).forEach(second => {
                const key = `${name(first)} ${name(second)}`;
                if (done.has(key)) return;
                done.add(key);
                if (!val) return;
                if (out.size < limit || out.has(key)) out.set(key, (out.get(key) || 0) + val); else out.truncated = true;
              });
            }
          });
        }
      });
    });
  } else if (p.raw.kern) {
    readKernPairs(p.raw.kern).forEach((val, key) => { if (val) out.set(`${name(key >>> 16)} ${name(key & 0xFFFF)}`, val); });
  }
  return out;
};

/** A VariationIndex device table. */
const writeVarIdx = (w, inner) => w.u16(0).u16(inner).u16(0x8000);

/** PairPos format 1 subtables: x advance 0 plus a device table into the variation store; right-to-left pairs (`moved`) move as much. */
const variablePairSubtables = (byLeft, moved = false) => {
  const lefts = [...byLeft.keys()].sort((a, b) => a - b);
  const chunks = []; let cur = []; let size = 0;
  lefts.forEach(l => { const s = 6 + byLeft.get(l).length * (moved ? 16 : 12); if (size + s > 50000 && cur.length) { chunks.push(cur); cur = []; size = 0; } cur.push(l); size += s; });
  if (cur.length) chunks.push(cur);
  return chunks.map(ls => {
    const w = new Writer(1024);
    w.u16(1).u16(0).u16(moved ? 0x0055 : 0x0044).u16(0).u16(ls.length);
    const setRec = ls.map(() => { const at = w.pos; w.u16(0); return at; });
    w.setU16(2, w.pos); w.u16(1).u16(ls.length); ls.forEach(l => w.u16(l));
    // a device table's offset counts from the start of its PairSet (OpenType spec)
    ls.forEach((l, i) => {
      const set = w.pos; w.setU16(setRec[i], set);
      const recs = byLeft.get(l).slice().sort((x, y) => x[0] - y[0]);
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
  if (w.pos > 0xFFFF) throw new Error('A mark lookup that varies is too large.');
  return w.toBytes();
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
 * The default master's GPOS and GDEF with kerning and mark positions that vary.
 * @param {object[]} projects  masters
 * @param {number} defaultIndex
 * @param {object} model  VariationModel over the masters
 * @param {string[]} axisTags
 * @param {Set<string>} [still]  glyphs whose drawing does not vary: marks stay where they are on them
 * @returns {{ GPOS: Uint8Array|null, GDEF: Uint8Array|null, report: { kerning: number, anchors: number, skipped: string[] } }}
 */
export const buildVariableLayout = (projects, defaultIndex, model, axisTags, still = new Set()) => {
  const base = projects[defaultIndex];
  const report = { kerning: 0, anchors: 0, skipped: [] };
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
  const kerns = projects.map(p => readKerning(p, { limit: ALL_PAIRS })); const have = projects.map(p => new Set(p.glyphs.map(g => g.name)));
  if (kerns.some(k => k.truncated)) report.skipped.push('some of the kerning, which has too many pairs');
  const keys = new Set(kerns.flatMap(k => [...k.keys()]));
  const byLeft = new Map();
  keys.forEach(key => {
    const [l, r] = key.split(' ');
    if (!gidOf.has(l) || !gidOf.has(r)) return;
    const base0 = kerns[defaultIndex].get(key) || 0;
    // the lookup adds to the default's own kerning, so it holds the difference
    // (a master without one of the two glyphs says nothing of the pair)
    const inner = rowFor(kerns.map((k, m) => (have[m].has(l) && have[m].has(r) ? k.get(key) || 0 : base0) - base0));
    if (inner === null) return;
    const lg = gidOf.get(l);
    (byLeft.get(lg) || byLeft.set(lg, []).get(lg)).push([gidOf.get(r), inner]);
    report.kerning++;
  });

  // --- marks: a varying copy of each mark lookup that changes --------------------------------
  const found = projects.map(p => [...readFontAnchors(p.raw.GPOS), ...readLigAnchors(p.raw.GPOS)]);
  const idIn = projects.map(p => { const m = new Map(); p.glyphs.forEach((g, i) => { if (!m.has(g.name)) m.set(g.name, i); }); return m; });
  const anchorLookups = []; // { features, subtable }
  const L0 = base.raw.GPOS ? readLayout(base.raw.GPOS, 'GPOS') : null;
  found[defaultIndex].forEach(s => {
    // the same subtable in every master: of the same kind, for the same marks (at least half of them); of several the one with the same number
    const names = [...s.marks].map(([g, { cls }]) => [base.glyphs[g]?.name, cls]);
    const shared = (x, m) => names.filter(([n, cls]) => x.marks.get(idIn[m].get(n))?.cls === cls).length;
    const twins = found.map((list, m) => {
      if (m === defaultIndex) return s;
      const fit = list.filter(x => x.kind === s.kind && x.classCount === s.classCount).map(x => ({ x, n: shared(x, m), near: x.lookup === s.lookup && x.sub === s.sub ? 1 : 0 })).filter(({ n }) => n && n * 2 >= names.length);
      return fit.sort((a, b) => b.n - a.n || b.near - a.near)[0]?.x || null;
    });
    const missing = twins.map((t, m) => (t ? -1 : m)).filter(m => m >= 0);
    if (missing.length) { report.skipped.push(`mark lookup ${s.lookup + 1}`); }
    let varies = false;
    const anchorIn = (role, g, cls) => twins.map((t, m) => {
      if (!t || still.has(base.glyphs[g]?.name)) return null;
      const id = idIn[m].get(base.glyphs[g]?.name);
      if (role === 'marks') { const e = t.marks.get(id); return e && e.cls === cls ? e.at : null; }
      return t.bases.get(id)?.[cls] || null;
    });
    const resolve = (values, def) => {
      const full = values.map(v => v || def);
      const ix = rowFor(full.map(v => v[0])); const iy = rowFor(full.map(v => v[1]));
      if (ix !== null || iy !== null) { varies = true; return { x: ix, y: iy }; }
      return null;
    };
    const marks = new Map(); const bases = new Map();
    s.marks.forEach(({ cls, at }, g) => marks.set(g, { cls, at, inner: resolve(anchorIn('marks', g, cls), at) }));
    s.bases.forEach((list, g) => bases.set(g, list.map((at, cls) => (at ? { at, inner: resolve(anchorIn('bases', g, cls), at) } : null))));
    if (!varies) return;
    const features = L0 ? L0.features.filter(f => f.lookups.includes(s.lookup)).map(f => f.tag) : [];
    anchorLookups.push({ type: { mark: 6, lig: 5 }[s.kind] || 4, flag: s.flag || 0, features: features.length ? [...new Set(features)] : [s.kind === 'mark' ? 'mkmk' : 'mark'], subtable: variableMarkSubtable(marks, bases, s.classCount, s.kind === 'lig') });
    report.anchors++;
  });

  if (!byLeft.size && !anchorLookups.length) return { GPOS: null, GDEF: null, report };

  // --- the new lookups, after the default's own --------------------------------------------
  const lookups = []; const feats = new Map();
  const rtl = rightToLeftPairs(base.glyphs);
  if (byLeft.size) {
    const parts = [new Map(), new Map()];
    byLeft.forEach((list, l) => list.forEach((pair) => { const to = parts[rtl(l, pair[0]) ? 1 : 0]; (to.get(l) || to.set(l, []).get(l)).push(pair); }));
    feats.set('kern', [0]); lookups.push({ type: 2, subtables: parts.flatMap((m, k) => (m.size ? variablePairSubtables(m, !!k) : [])) });
  }
  anchorLookups.forEach(a => { a.features.forEach(t => (feats.get(t) || feats.set(t, []).get(t)).push(lookups.length)); lookups.push({ type: a.type, flag: a.flag & ~0x10, subtables: [a.subtable] }); });
  const scripts = L0 && L0.scripts.length ? L0.scripts.map(s => s.tag) : ['DFLT', 'latn'];
  const added = writeLayout('GPOS', scripts, [...feats].map(([tag, idx]) => ({ tag, lookups: idx })), lookups);
  // an old 'kern' table stops working once the font has GPOS kerning: turn it into GPOS first
  let own = base.raw.GPOS || null;
  if (byLeft.size && base.raw.kern && !(L0 && L0.features.some(f => f.tag === 'kern'))) {
    const fromKern = kernToGpos(base.raw.kern, scripts, rtl);
    if (fromKern) own = mergeLayout('GPOS', own, fromKern, { glyphOffset: 0 });
  }
  const GPOS = mergeLayout('GPOS', own, added, { glyphOffset: 0 });
  const GDEF = gdefWithStore(base.raw.GDEF || null, store.write());
  return { GPOS, GDEF, report };
};
