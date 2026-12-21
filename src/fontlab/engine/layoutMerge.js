// Joining the OpenType layout of two fonts (GSUB, GPOS, GDEF, old 'kern').
//
// The second font's glyphs are appended after the first font's, so every glyph id in its layout
// tables moves by one fixed amount. Those ids are changed in place in a copy of its tables (with
// its kerning and anchors scaled when its glyphs are), so no subtable has to be rebuilt. The
// joined table then has new script, feature and lookup lists; every lookup becomes an Extension
// lookup that points, with a 32-bit offset, into the untouched bytes of either original table.

import { Writer } from './binary';
import { readClassDef, readCoverage } from './layout';

const EXT = { GSUB: 7, GPOS: 9 };
const clampI16 = (v) => Math.max(-32768, Math.min(32767, v));
const valueSize = (vf) => { let n = 0; for (let b = 0; b < 8; b++) if (vf & (1 << b)) n++; return n * 2; };

/** Changes glyph ids, lookup indices and (GPOS) positions in a table's bytes. */
class Patcher {
  constructor(bytes, { glyphOffset = 0, lookupOffset = 0, scale = 1 }) {
    this.b = bytes;
    this.v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    this.go = glyphOffset; this.lo = lookupOffset; this.k = scale;
    this.done = new Set(); this.seen = new Set();
  }
  u16(p) { return this.v.getUint16(p); }
  u32(p) { return this.v.getUint32(p); }
  once(kind, p) { const key = `${kind}${p}`; if (this.seen.has(key)) return false; this.seen.add(key); return true; }
  gid(p) {
    if (!this.go || this.done.has(p)) return;
    this.done.add(p);
    const v = this.u16(p) + this.go;
    if (v > 0xFFFF) throw new Error('The joined font would have more than 65,535 glyphs.');
    this.v.setUint16(p, v);
  }
  lookup(p) { if (!this.lo || this.done.has(p)) return; this.done.add(p); this.v.setUint16(p, this.u16(p) + this.lo); }
  coord(p) { if (this.k === 1 || this.done.has(p)) return; this.done.add(p); this.v.setInt16(p, clampI16(Math.round(this.v.getInt16(p) * this.k))); }
  coverage(p) {
    if (!this.once('c', p)) return;
    const f = this.u16(p); const n = this.u16(p + 2);
    if (f === 1) for (let i = 0; i < n; i++) this.gid(p + 4 + i * 2);
    else if (f === 2) for (let i = 0; i < n; i++) { this.gid(p + 4 + i * 6); this.gid(p + 6 + i * 6); }
  }
  classDef(base, off) {
    if (!off) return;
    const p = base + off;
    if (!this.once('d', p)) return;
    const f = this.u16(p);
    if (f === 1) this.gid(p + 2);
    else if (f === 2) { const n = this.u16(p + 2); for (let i = 0; i < n; i++) { this.gid(p + 4 + i * 6); this.gid(p + 6 + i * 6); } }
  }
  records(p, n) { for (let i = 0; i < n; i++) this.lookup(p + i * 4 + 2); }
  anchor(p) { if (!this.once('a', p)) return; this.coord(p + 2); this.coord(p + 4); }
  value(p, vf) { let at = p; for (let b = 0; b < 4; b++) if (vf & (1 << b)) { this.coord(at); at += 2; } }

  context(p) {
    const f = this.u16(p);
    if (f === 1) {
      this.coverage(p + this.u16(p + 2));
      const n = this.u16(p + 4);
      for (let i = 0; i < n; i++) {
        const off = this.u16(p + 6 + i * 2); if (!off) continue;
        const rs = p + off; const rc = this.u16(rs);
        for (let j = 0; j < rc; j++) {
          const r = rs + this.u16(rs + 2 + j * 2); const gc = this.u16(r); const sc = this.u16(r + 2);
          for (let k = 0; k < gc - 1; k++) this.gid(r + 4 + k * 2);
          this.records(r + 4 + (gc - 1) * 2, sc);
        }
      }
    } else if (f === 2) {
      this.coverage(p + this.u16(p + 2)); this.classDef(p, this.u16(p + 4));
      const n = this.u16(p + 6);
      for (let i = 0; i < n; i++) {
        const off = this.u16(p + 8 + i * 2); if (!off) continue;
        const cs = p + off; const rc = this.u16(cs);
        for (let j = 0; j < rc; j++) { const r = cs + this.u16(cs + 2 + j * 2); const gc = this.u16(r); this.records(r + 4 + (gc - 1) * 2, this.u16(r + 2)); }
      }
    } else if (f === 3) {
      const gc = this.u16(p + 2); const sc = this.u16(p + 4);
      for (let i = 0; i < gc; i++) this.coverage(p + this.u16(p + 6 + i * 2));
      this.records(p + 6 + gc * 2, sc);
    }
  }
  chain(p) {
    const f = this.u16(p);
    if (f === 1) {
      this.coverage(p + this.u16(p + 2));
      const n = this.u16(p + 4);
      for (let i = 0; i < n; i++) {
        const off = this.u16(p + 6 + i * 2); if (!off) continue;
        const rs = p + off; const rc = this.u16(rs);
        for (let j = 0; j < rc; j++) {
          let q = rs + this.u16(rs + 2 + j * 2);
          const bc = this.u16(q); for (let k = 0; k < bc; k++) this.gid(q + 2 + k * 2); q += 2 + bc * 2;
          const ic = this.u16(q); for (let k = 0; k < ic - 1; k++) this.gid(q + 2 + k * 2); q += 2 + (ic - 1) * 2;
          const lc = this.u16(q); for (let k = 0; k < lc; k++) this.gid(q + 2 + k * 2); q += 2 + lc * 2;
          this.records(q + 2, this.u16(q));
        }
      }
    } else if (f === 2) {
      this.coverage(p + this.u16(p + 2));
      this.classDef(p, this.u16(p + 4)); this.classDef(p, this.u16(p + 6)); this.classDef(p, this.u16(p + 8));
      const n = this.u16(p + 10);
      for (let i = 0; i < n; i++) {
        const off = this.u16(p + 12 + i * 2); if (!off) continue;
        const cs = p + off; const rc = this.u16(cs);
        for (let j = 0; j < rc; j++) {
          let q = cs + this.u16(cs + 2 + j * 2);
          q += 2 + this.u16(q) * 2; q += 2 + (this.u16(q) - 1) * 2; q += 2 + this.u16(q) * 2;
          this.records(q + 2, this.u16(q));
        }
      }
    } else if (f === 3) {
      let q = p + 2;
      for (let part = 0; part < 3; part++) { const c = this.u16(q); for (let k = 0; k < c; k++) this.coverage(p + this.u16(q + 2 + k * 2)); q += 2 + c * 2; }
      this.records(q + 2, this.u16(q));
    }
  }
  gsub(type, p) {
    if (!this.once(`s${type}`, p)) return;
    switch (type) {
      case 1: { this.coverage(p + this.u16(p + 2)); if (this.u16(p) === 2) { const n = this.u16(p + 4); for (let i = 0; i < n; i++) this.gid(p + 6 + i * 2); } break; }
      case 2: case 3: {
        this.coverage(p + this.u16(p + 2));
        const n = this.u16(p + 4);
        for (let i = 0; i < n; i++) { const s = p + this.u16(p + 6 + i * 2); const m = this.u16(s); for (let j = 0; j < m; j++) this.gid(s + 2 + j * 2); }
        break;
      }
      case 4: {
        this.coverage(p + this.u16(p + 2));
        const n = this.u16(p + 4);
        for (let i = 0; i < n; i++) {
          const ls = p + this.u16(p + 6 + i * 2); const ln = this.u16(ls);
          for (let j = 0; j < ln; j++) { const l = ls + this.u16(ls + 2 + j * 2); this.gid(l); const c = this.u16(l + 2); for (let k = 0; k < c - 1; k++) this.gid(l + 4 + k * 2); }
        }
        break;
      }
      case 5: this.context(p); break;
      case 6: this.chain(p); break;
      case 7: this.gsub(this.u16(p + 2), p + this.u32(p + 4)); break;
      case 8: {
        this.coverage(p + this.u16(p + 2));
        let q = p + 4;
        for (let part = 0; part < 2; part++) { const c = this.u16(q); for (let k = 0; k < c; k++) this.coverage(p + this.u16(q + 2 + k * 2)); q += 2 + c * 2; }
        const gc = this.u16(q); for (let k = 0; k < gc; k++) this.gid(q + 2 + k * 2);
        break;
      }
      default: break;
    }
  }
  gpos(type, p) {
    if (!this.once(`p${type}`, p)) return;
    switch (type) {
      case 1: {
        this.coverage(p + this.u16(p + 2));
        const vf = this.u16(p + 4);
        if (this.u16(p) === 1) this.value(p + 6, vf);
        else { const n = this.u16(p + 6); const s = valueSize(vf); for (let i = 0; i < n; i++) this.value(p + 8 + i * s, vf); }
        break;
      }
      case 2: {
        this.coverage(p + this.u16(p + 2));
        const vf1 = this.u16(p + 4); const vf2 = this.u16(p + 6); const s1 = valueSize(vf1); const s2 = valueSize(vf2);
        if (this.u16(p) === 1) {
          const n = this.u16(p + 8);
          for (let i = 0; i < n; i++) {
            const ps = p + this.u16(p + 10 + i * 2);
            if (!this.once('ps', ps)) continue;
            const pc = this.u16(ps);
            for (let j = 0; j < pc; j++) { const rec = ps + 2 + j * (2 + s1 + s2); this.gid(rec); this.value(rec + 2, vf1); this.value(rec + 2 + s1, vf2); }
          }
        } else {
          this.classDef(p, this.u16(p + 8)); this.classDef(p, this.u16(p + 10));
          const c1 = this.u16(p + 12); const c2 = this.u16(p + 14);
          let rec = p + 16;
          for (let i = 0; i < c1 * c2; i++) { this.value(rec, vf1); this.value(rec + s1, vf2); rec += s1 + s2; }
        }
        break;
      }
      case 3: {
        this.coverage(p + this.u16(p + 2));
        const n = this.u16(p + 4);
        for (let i = 0; i < n; i++) { const e = this.u16(p + 6 + i * 4); const x = this.u16(p + 8 + i * 4); if (e) this.anchor(p + e); if (x) this.anchor(p + x); }
        break;
      }
      case 4: case 5: case 6: {
        this.coverage(p + this.u16(p + 2)); this.coverage(p + this.u16(p + 4));
        const cc = this.u16(p + 6);
        const ma = p + this.u16(p + 8);
        if (this.once('ma', ma)) { const n = this.u16(ma); for (let i = 0; i < n; i++) { const off = this.u16(ma + 4 + i * 4); if (off) this.anchor(ma + off); } }
        const ba = p + this.u16(p + 10);
        if (!this.once('ba', ba)) break;
        const n = this.u16(ba);
        if (type === 5) {
          for (let i = 0; i < n; i++) {
            const lat = ba + this.u16(ba + 2 + i * 2); const comps = this.u16(lat);
            for (let c = 0; c < comps * cc; c++) { const off = this.u16(lat + 2 + c * 2); if (off) this.anchor(lat + off); }
          }
        } else for (let i = 0; i < n * cc; i++) { const off = this.u16(ba + 2 + i * 2); if (off) this.anchor(ba + off); }
        break;
      }
      case 7: this.context(p); break;
      case 8: this.chain(p); break;
      case 9: this.gpos(this.u16(p + 2), p + this.u32(p + 4)); break;
      default: break;
    }
  }
}

// --- reading the lists ---------------------------------------------------------------------
/** Scripts, features and lookups of a GSUB/GPOS table, with each subtable's absolute position. */
export const readLayout = (bytes, tag) => {
  const empty = { scripts: [], features: [], lookups: [] };
  if (!bytes || bytes.length < 10) return empty;
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = (p) => v.getUint16(p); const u32 = (p) => v.getUint32(p);
  const tagAt = (p) => String.fromCharCode(bytes[p], bytes[p + 1], bytes[p + 2], bytes[p + 3]);
  const sl = u16(4); const fl = u16(6); const ll = u16(8);
  const langSys = (p) => { const n = u16(p + 4); const idx = []; for (let i = 0; i < n; i++) idx.push(u16(p + 6 + i * 2)); return { required: u16(p + 2), features: idx }; };
  const scripts = [];
  if (sl) for (let i = 0, n = u16(sl); i < n; i++) {
    const st = tagAt(sl + 2 + i * 6); const s = sl + u16(sl + 6 + i * 6);
    const dOff = u16(s); const langs = new Map();
    for (let j = 0, m = u16(s + 2); j < m; j++) langs.set(tagAt(s + 4 + j * 6), langSys(s + u16(s + 8 + j * 6)));
    scripts.push({ tag: st, dflt: dOff ? langSys(s + dOff) : null, langs });
  }
  const features = [];
  if (fl) for (let i = 0, n = u16(fl); i < n; i++) {
    const ft = tagAt(fl + 2 + i * 6); const f = fl + u16(fl + 6 + i * 6);
    const pOff = u16(f); const lookups = [];
    for (let j = 0, m = u16(f + 2); j < m; j++) lookups.push(u16(f + 4 + j * 2));
    let params = null;
    if (pOff) {
      const pp = f + pOff;
      const size = ft === 'size' ? 10 : /^ss\d\d$/.test(ft) ? 4 : /^cv\d\d$/.test(ft) ? 14 + 3 * u16(pp + 12) : 0;
      if (size && pp + size <= bytes.length) params = bytes.slice(pp, pp + size);
    }
    features.push({ tag: ft, lookups, params });
  }
  const lookups = [];
  if (ll) for (let i = 0, n = u16(ll); i < n; i++) {
    const L = ll + u16(ll + 2 + i * 2);
    let type = u16(L); const flag = u16(L + 2); const sc = u16(L + 4);
    const subs = [];
    for (let j = 0; j < sc; j++) subs.push(L + u16(L + 6 + j * 2));
    const markSet = flag & 0x10 ? u16(L + 6 + sc * 2) : null;
    let real = subs;
    if (type === EXT[tag] && subs.length) { const t = u16(subs[0] + 2); real = subs.map(s => s + u32(s + 4)); type = t; }
    lookups.push({ type, flag, markSet, subtables: real });
  }
  return { scripts, features, lookups };
};

// --- writing -------------------------------------------------------------------------------
const tagCmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** Indic scripts have an old and a new OpenType tag; a shaper uses the new one when a font has it. */
export const INDIC_TAGS = [['beng', 'bng2', 'Bengali'], ['deva', 'dev2', 'Devanagari'], ['gujr', 'gjr2', 'Gujarati'], ['guru', 'gur2', 'Gurmukhi'], ['knda', 'knd2', 'Kannada'], ['mlym', 'mlm2', 'Malayalam'], ['orya', 'ory2', 'Oriya'], ['taml', 'tml2', 'Tamil'], ['telu', 'tel2', 'Telugu'], ['mymr', 'mym2', 'Myanmar']];
const pairOf = (tag) => INDIC_TAGS.find(p => p[0] === tag || p[1] === tag);
/** The script a shaper would use in a font for text tagged `tag`: the tag, its old/new twin, then the defaults. */
const pickScript = (scripts, tag) => {
  const pair = pairOf(tag);
  const order = [tag, ...(pair ? pair.slice(0, 2).filter(t => t !== tag) : []), 'DFLT', 'dflt', 'latn'];
  for (const t of order) { const s = scripts.find(x => x.tag === t); if (s) return s; }
  return null;
};

/**
 * Join two GSUB or GPOS tables. `b` is the second font's table as it is in its own font.
 * @param {'GSUB'|'GPOS'} tag
 * @param {{ glyphOffset: number, scale?: number, markClassOffset?: number, markSetOffset?: number }} opts
 */
export const mergeLayout = (tag, a, b, { glyphOffset, scale = 1, markClassOffset = 0, markSetOffset = 0, owners = {} }) => {
  if (!b) return a || null;
  const A = readLayout(a, tag);
  const bCopy = b.slice();
  const B0 = readLayout(bCopy, tag);
  const patcher = new Patcher(bCopy, { glyphOffset, lookupOffset: A.lookups.length, scale: tag === 'GPOS' ? scale : 1 });
  B0.lookups.forEach(l => l.subtables.forEach(p => (tag === 'GSUB' ? patcher.gsub(l.type, p) : patcher.gpos(l.type, p))));

  // lookups: the first font's, then the second's
  const lookups = [
    ...A.lookups.map(l => ({ ...l, blob: 0 })),
    ...B0.lookups.map(l => ({
      ...l, blob: 1,
      flag: (l.flag & 0xFF00) && markClassOffset ? ((((l.flag >> 8) + markClassOffset) & 0xFF) << 8) | (l.flag & 0xFF) : l.flag,
      markSet: l.markSet === null ? null : l.markSet + markSetOffset,
    })),
  ];

  // scripts and languages: the union; a feature tag found in both becomes one feature
  const featureKey = new Map(); const features = [];
  const featureFor = (ftag, lks, params) => {
    const sorted = [...new Set(lks)].sort((x, y) => x - y);
    const key = `${ftag}:${sorted.join(',')}`;
    if (!featureKey.has(key)) { featureKey.set(key, features.length); features.push({ tag: ftag, lookups: sorted, params }); }
    return featureKey.get(key);
  };
  const featuresOf = (L, ls, offset) => (ls ? ls.features.map(i => L.features[i]).filter(Boolean).map(f => ({ ...f, lookups: f.lookups.map(x => x + offset) })) : []);
  const joinLangSys = (la, lb) => {
    if (!la && !lb) return null;
    const fa = featuresOf(A, la, 0); const fb = featuresOf(B0, lb, A.lookups.length);
    const tags = [...new Set([...fa, ...fb].map(f => f.tag))];
    const idx = tags.map(t => featureFor(t, [...fa, ...fb].filter(f => f.tag === t).flatMap(f => f.lookups), fa.find(f => f.tag === t)?.params || null));
    let required = 0xFFFF;
    const req = (L, ls, offset) => { const f = L.features[ls.required]; return f ? featureFor(f.tag, f.lookups.map(x => x + offset), null) : 0xFFFF; };
    if (la && la.required !== 0xFFFF) required = req(A, la, 0);
    else if (lb && lb.required !== 0xFFFF) required = req(B0, lb, A.lookups.length);
    return { required, features: idx };
  };
  // For an Indic script, the font that draws its letters decides whether the old or new tags
  // stay: a font made for the old shaping must not be read with the new one.
  let scriptTags = [...new Set([...A.scripts, ...B0.scripts].map(s => s.tag))];
  INDIC_TAGS.forEach(([v1, v2, name]) => {
    const owner = owners[name] === 'b' ? B0 : A;
    const own = owner.scripts.map(s => s.tag).filter(t => t === v1 || t === v2);
    if (own.length) scriptTags = scriptTags.filter(t => (t !== v1 && t !== v2) || own.includes(t));
  });
  scriptTags.sort(tagCmp);
  const scripts = scriptTags.map(st => {
    const sa = pickScript(A.scripts, st); const sb = pickScript(B0.scripts, st);
    const langTags = [...new Set([...(sa ? sa.langs.keys() : []), ...(sb ? sb.langs.keys() : [])])].sort(tagCmp);
    return {
      tag: st,
      dflt: joinLangSys(sa?.dflt || null, sb?.dflt || null),
      langs: langTags.map(lt => ({ tag: lt, ls: joinLangSys(sa ? (sa.langs.get(lt) || sa.dflt) : null, sb ? (sb.langs.get(lt) || sb.dflt) : null) })),
    };
  });

  // features in tag order; language systems point at the new order
  const order = features.map((f, i) => i).sort((x, y) => tagCmp(features[x].tag, features[y].tag) || x - y);
  const newIndex = new Map(order.map((old, i) => [old, i]));
  const remap = (ls) => ls && ({ required: ls.required === 0xFFFF ? 0xFFFF : newIndex.get(ls.required), features: ls.features.map(i => newIndex.get(i)).sort((x, y) => x - y) });

  const w = new Writer(1024 + (a?.length || 0) + b.length);
  w.u16(1).u16(0).u16(10).u16(0).u16(0); // header; feature and lookup list offsets set below
  // ScriptList at 10
  const slAt = w.pos;
  w.u16(scripts.length);
  const scriptRec = scripts.map(s => { w.tag(s.tag); const at = w.pos; w.u16(0); return at; });
  const writeLangSys = (ls) => { const at = w.pos; const r = remap(ls); w.u16(0).u16(r.required).u16(r.features.length); r.features.forEach(i => w.u16(i)); return at; };
  scripts.forEach((s, si) => {
    const sAt = w.pos; w.setU16(scriptRec[si], sAt - slAt);
    w.u16(0).u16(s.langs.length);
    const langRec = s.langs.map(l => { w.tag(l.tag); const at = w.pos; w.u16(0); return at; });
    if (s.dflt) { const at = writeLangSys(s.dflt); w.setU16(sAt, at - sAt); }
    s.langs.forEach((l, li) => { const at = writeLangSys(l.ls || { required: 0xFFFF, features: [] }); w.setU16(langRec[li], at - sAt); });
  });
  // FeatureList
  const flAt = w.pos; w.setU16(6, flAt);
  w.u16(features.length);
  const featRec = order.map(i => { w.tag(features[i].tag); const at = w.pos; w.u16(0); return at; });
  order.forEach((fi, k) => {
    const f = features[fi]; const fAt = w.pos; w.setU16(featRec[k], fAt - flAt);
    w.u16(0).u16(f.lookups.length); f.lookups.forEach(x => w.u16(x));
    if (f.params) { w.setU16(fAt, w.pos - fAt); w.bytes(f.params); }
  });
  // LookupList: every lookup an Extension lookup, its subtables right after it
  const llAt = w.pos; w.setU16(8, llAt);
  w.u16(lookups.length);
  const lookRec = lookups.map(() => { const at = w.pos; w.u16(0); return at; });
  const extFixups = [];
  lookups.forEach((l, i) => {
    const L = w.pos; w.setU16(lookRec[i], L - llAt);
    const flag = l.markSet === null ? l.flag & ~0x10 : l.flag | 0x10;
    w.u16(EXT[tag]).u16(flag).u16(l.subtables.length);
    const subRec = l.subtables.map(() => { const at = w.pos; w.u16(0); return at; });
    if (l.markSet !== null) w.u16(l.markSet);
    l.subtables.forEach((pos, j) => {
      const e = w.pos; w.setU16(subRec[j], e - L);
      w.u16(1).u16(l.type);
      extFixups.push({ at: w.pos, ext: e, blob: l.blob, pos });
      w.u32(0);
    });
  });
  if (w.pos > 0xFFFF) throw new Error(`The joined ${tag} table is too large.`);
  w.pad(4);
  const blobAt = [w.pos, 0];
  if (a) w.bytes(a);
  w.pad(4);
  blobAt[1] = w.pos;
  w.bytes(bCopy);
  extFixups.forEach(f => w.setU32(f.at, blobAt[f.blob] + f.pos - f.ext));
  return w.toBytes();
};

// --- GDEF ----------------------------------------------------------------------------------
export const readGdef = (bytes) => {
  const out = { glyphClasses: new Map(), markAttach: new Map(), markSets: [] };
  if (!bytes || bytes.length < 12) return out;
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const minor = v.getUint16(2);
  out.glyphClasses = readClassDef(bytes, v.getUint16(4));
  out.markAttach = readClassDef(bytes, v.getUint16(10));
  if (minor >= 2 && bytes.length >= 14) {
    const ms = v.getUint16(12);
    if (ms) { const n = v.getUint16(ms + 2); for (let i = 0; i < n; i++) out.markSets.push(readCoverage(bytes, ms + v.getUint32(ms + 4 + i * 4))); }
  }
  return out;
};

const writeClassDef = (w, map) => {
  const gids = [...map.keys()].filter(g => map.get(g)).sort((x, y) => x - y);
  const ranges = [];
  gids.forEach(g => { const c = map.get(g); const r = ranges[ranges.length - 1]; if (r && r.end === g - 1 && r.c === c) r.end = g; else ranges.push({ start: g, end: g, c }); });
  w.u16(2).u16(ranges.length); ranges.forEach(r => w.u16(r.start).u16(r.end).u16(r.c));
};
const writeCoverage = (w, gids) => { const s = [...new Set(gids)].sort((x, y) => x - y); w.u16(1).u16(s.length); s.forEach(g => w.u16(g)); };

export const writeGdef = ({ glyphClasses, markAttach, markSets }) => {
  const w = new Writer(256);
  const sets = markSets.length > 0;
  w.u16(1).u16(sets ? 2 : 0).u16(0).u16(0).u16(0).u16(0);
  if (sets) w.u16(0);
  if (glyphClasses.size) { w.setU16(4, w.pos); writeClassDef(w, glyphClasses); }
  if (markAttach.size) { w.setU16(10, w.pos); writeClassDef(w, markAttach); }
  if (sets) {
    const ms = w.pos; w.setU16(12, ms);
    w.u16(1).u16(markSets.length);
    const rec = markSets.map(() => { const at = w.pos; w.u32(0); return at; });
    markSets.forEach((set, i) => { w.setU32(rec[i], w.pos - ms); writeCoverage(w, set); });
  }
  return w.toBytes();
};

/** Join two GDEF tables; the second font's glyphs move by glyphOffset and its mark classes and sets come after the first's. */
export const mergeGdef = (a, b, glyphOffset) => {
  const A = readGdef(a); const B = readGdef(b);
  const markClassOffset = Math.max(0, ...A.markAttach.values());
  const shift = (m, add = 0) => new Map([...m].map(([g, c]) => [g + glyphOffset, c + add]));
  const merged = {
    glyphClasses: new Map([...A.glyphClasses, ...shift(B.glyphClasses)]),
    markAttach: new Map([...A.markAttach, ...shift(B.markAttach, markClassOffset)]),
    markSets: [...A.markSets, ...B.markSets.map(s => s.map(g => g + glyphOffset))],
  };
  const any = merged.glyphClasses.size || merged.markAttach.size || merged.markSets.length;
  return { bytes: any ? writeGdef(merged) : null, markClassOffset, markSetOffset: A.markSets.length };
};

// --- the old 'kern' table --------------------------------------------------------------------
/** Horizontal pairs of a Windows 'kern' table (format 0 subtables). */
export const readKernPairs = (bytes) => {
  const pairs = new Map();
  if (!bytes || bytes.length < 4) return pairs;
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (v.getUint16(0) !== 0) return pairs; // Apple's kern tables are left alone
  let p = 4;
  for (let t = 0, n = v.getUint16(2); t < n && p + 6 <= bytes.length; t++) {
    const len = v.getUint16(p + 2); const cov = v.getUint16(p + 4);
    const horizontal = cov & 1; const minimum = cov & 2; const cross = cov & 4; const format = cov >> 8;
    if (format === 0 && horizontal && !minimum && !cross) {
      const np = v.getUint16(p + 6);
      for (let i = 0; i < np; i++) {
        const q = p + 14 + i * 6;
        if (q + 6 > bytes.length) break;
        const key = (v.getUint16(q) << 16) | v.getUint16(q + 2);
        pairs.set(key, (cov & 8 ? 0 : pairs.get(key) || 0) + v.getInt16(q + 4));
      }
    }
    p += len || 6;
  }
  return pairs;
};

/** PairPos format 1 subtables (XAdvance on the first glyph), split to stay under 64 KB. */
export const pairPosSubtables = (byLeft) => {
  const lefts = [...byLeft.keys()].sort((x, y) => x - y);
  const chunks = []; let cur = []; let size = 0;
  lefts.forEach(l => { const s = 2 + 2 + byLeft.get(l).length * 4 + 4; if (size + s > 60000 && cur.length) { chunks.push(cur); cur = []; size = 0; } cur.push(l); size += s; });
  if (cur.length) chunks.push(cur);
  return chunks.map(ls => {
    const w = new Writer(1024);
    w.u16(1).u16(0).u16(4).u16(0).u16(ls.length);
    const setRec = ls.map(() => { const at = w.pos; w.u16(0); return at; });
    w.setU16(2, w.pos); w.u16(1).u16(ls.length); ls.forEach(l => w.u16(l));
    ls.forEach((l, i) => {
      w.setU16(setRec[i], w.pos);
      const recs = byLeft.get(l).slice().sort((x, y) => x[0] - y[0]);
      w.u16(recs.length); recs.forEach(([r, val]) => w.u16(r).i16(val));
    });
    return w.toBytes();
  });
};

/** LigatureSubst format 1 from [{ input: gids, out: gid }]; longer ligatures are tried first. */
export const ligatureSubtable = (ligs) => {
  const byFirst = new Map();
  ligs.forEach(l => (byFirst.get(l.input[0]) || byFirst.set(l.input[0], []).get(l.input[0])).push(l));
  const firsts = [...byFirst.keys()].sort((x, y) => x - y);
  const w = new Writer(512);
  w.u16(1).u16(0).u16(firsts.length);
  const setRec = firsts.map(() => { const at = w.pos; w.u16(0); return at; });
  w.setU16(2, w.pos); w.u16(1).u16(firsts.length); firsts.forEach(g => w.u16(g));
  firsts.forEach((f, i) => {
    const set = w.pos; w.setU16(setRec[i], set - 0);
    const list = byFirst.get(f).slice().sort((x, y) => y.input.length - x.input.length);
    w.u16(list.length);
    const ligRec = list.map(() => { const at = w.pos; w.u16(0); return at; });
    list.forEach((l, j) => { w.setU16(ligRec[j], w.pos - set); w.u16(l.out).u16(l.input.length); l.input.slice(1).forEach(g => w.u16(g)); });
  });
  return w.toBytes();
};

/** SingleSubst format 2 from a Map(from gid → to gid). */
export const singleSubtable = (map) => {
  const from = [...map.keys()].sort((x, y) => x - y);
  const w = new Writer(256);
  w.u16(2).u16(0).u16(from.length); from.forEach(g => w.u16(map.get(g)));
  w.setU16(2, w.pos); w.u16(1).u16(from.length); from.forEach(g => w.u16(g));
  return w.toBytes();
};

/** MultipleSubst (one glyph → several) or AlternateSubst (one glyph → a choice), format 1, from Map(from gid → [gids]). */
const sequenceSubtable = (map) => {
  const from = [...map.keys()].sort((x, y) => x - y);
  const w = new Writer(256);
  w.u16(1).u16(0).u16(from.length);
  const rec = from.map(() => { const at = w.pos; w.u16(0); return at; });
  from.forEach((g, i) => { w.setU16(rec[i], w.pos); const list = map.get(g); w.u16(list.length); list.forEach(x => w.u16(x)); });
  w.setU16(2, w.pos); w.u16(1).u16(from.length); from.forEach(g => w.u16(g));
  return w.toBytes();
};
export const multipleSubtable = sequenceSubtable;

/**
 * ChainContextSubst format 3: glyph sets before, at and after the place, and the lookups to run
 * at positions of the input. `backtrack` is in text order (written nearest first).
 */
export const chainSubtable = ({ backtrack = [], input, lookahead = [], records }) => {
  const w = new Writer(256);
  const sets = [...backtrack.slice().reverse(), ...input, ...lookahead];
  w.u16(3);
  const offs = [];
  const list = (arr) => { w.u16(arr.length); arr.forEach(() => { offs.push(w.pos); w.u16(0); }); };
  list(backtrack); list(input); list(lookahead);
  w.u16(records.length); records.forEach(r => w.u16(r.seq).u16(r.lookup));
  sets.forEach((gids, i) => {
    w.setU16(offs[i], w.pos);
    const sorted = [...new Set(gids)].sort((x, y) => x - y);
    w.u16(1).u16(sorted.length); sorted.forEach(g => w.u16(g));
  });
  return w.toBytes();
};
export const alternateSubtable = sequenceSubtable;

/**
 * A whole GSUB or GPOS table: every script's default language system lists every feature;
 * every lookup is an Extension lookup.
 * @param {{ tag: string, lookups: number[] }[]} features
 * @param {{ type: number, flag?: number, subtables: Uint8Array[] }[]} lookups
 */
export const writeLayout = (tag, scriptTags, features, lookups) => {
  const feats = features.slice().sort((a, b) => tagCmp(a.tag, b.tag));
  const tags = [...new Set(scriptTags)].sort(tagCmp);
  const w = new Writer(2048);
  w.u16(1).u16(0).u16(10).u16(0).u16(0);
  const sl = w.pos; w.u16(tags.length);
  const rec = tags.map(t => { w.tag(t); const at = w.pos; w.u16(0); return at; });
  tags.forEach((t, i) => {
    const s = w.pos; w.setU16(rec[i], s - sl);
    w.u16(4).u16(0).u16(0).u16(0xFFFF).u16(feats.length);
    feats.forEach((_, k) => w.u16(k));
  });
  const fl = w.pos; w.setU16(6, fl);
  w.u16(feats.length);
  const fRec = feats.map(f => { w.tag(f.tag); const at = w.pos; w.u16(0); return at; });
  feats.forEach((f, i) => { w.setU16(fRec[i], w.pos - fl); w.u16(0).u16(f.lookups.length); f.lookups.forEach(x => w.u16(x)); });
  const ll = w.pos; w.setU16(8, ll);
  w.u16(lookups.length);
  const lRec = lookups.map(() => { const at = w.pos; w.u16(0); return at; });
  const ext = [];
  lookups.forEach((l, i) => {
    const L = w.pos; w.setU16(lRec[i], L - ll);
    w.u16(EXT[tag]).u16(l.flag || 0).u16(l.subtables.length);
    const subRec = l.subtables.map(() => { const at = w.pos; w.u16(0); return at; });
    l.subtables.forEach((sub, j) => { const e = w.pos; w.setU16(subRec[j], e - L); w.u16(1).u16(l.type); ext.push({ e, at: w.pos, sub }); w.u32(0); });
  });
  ext.forEach(x => { w.pad(2); w.setU32(x.at, w.pos - x.e); w.bytes(x.sub); });
  return w.toBytes();
};

/** A GPOS table with one 'kern' feature holding the pairs of an old 'kern' table. */
export const kernToGpos = (kernBytes, scriptTags = ['DFLT', 'latn']) => {
  const pairs = readKernPairs(kernBytes);
  if (!pairs.size) return null;
  const byLeft = new Map();
  pairs.forEach((val, key) => { if (!val) return; const l = key >>> 16; const r = key & 0xFFFF; (byLeft.get(l) || byLeft.set(l, []).get(l)).push([r, val]); });
  if (!byLeft.size) return null;
  return writeLayout('GPOS', scriptTags, [{ tag: 'kern', lookups: [0] }], [{ type: 2, subtables: pairPosSubtables(byLeft) }]);
};
