// Joining the OpenType layout of two fonts (GSUB, GPOS, GDEF, old 'kern').
//
// The second font's glyphs are appended after the first font's, so every glyph id in its layout
// tables moves by one fixed amount. Those ids are changed in place in a copy of its tables (with
// its kerning and anchors scaled when its glyphs are), so no subtable has to be rebuilt. The
// joined table then has new script, feature and lookup lists; every lookup becomes an Extension
// lookup that points, with a 32-bit offset, into the untouched bytes of either original table.

import { Writer } from './binary';
import { readSfnt, writeSfnt } from './sfnt';
import { readClassDef, readCoverage } from './layout';
import { readCmap } from './tables/cmap';
import { readMaxp, readPost } from './tables/basic';
import { SCRIPT_BY_ID, scriptOf, scriptOfName } from './scripts';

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

/** Takes the varying part off anchors whose data is not in the font's variation store. */
class Unlinker extends Patcher {
  constructor(bytes, counts) { super(bytes, {}); this.counts = counts; this.found = 0; }
  anchor(p) {
    if (!this.once('a', p) || this.u16(p) !== 3) return;
    [p + 6, p + 8].forEach((at) => {
      const d = this.u16(at) && p + this.u16(at);
      if (!d || this.u16(d + 4) !== 0x8000 || this.u16(d + 2) < (this.counts[this.u16(d)] || 0)) return;
      this.v.setUint16(at, 0); this.found++;
    });
  }
}
/**
 * A variable font's GPOS without links to variation data that GDEF does not have: OpenType reads
 * such a link as "does not vary". Null when every link leads somewhere.
 */
export const dropLostVariations = (gpos, gdef) => {
  const counts = []; // rows in each part of the store
  if (gdef?.length >= 18) {
    const v = new DataView(gdef.buffer, gdef.byteOffset, gdef.byteLength);
    const at = v.getUint32(0) >= 0x00010003 ? v.getUint32(14) : 0;
    if (at) for (let i = 0, n = v.getUint16(at + 6); i < n; i++) { const d = v.getUint32(at + 8 + i * 4); counts.push(d ? v.getUint16(at + d) : 0); }
  }
  const out = gpos.slice(); const fix = new Unlinker(out, counts);
  readLayout(out, 'GPOS').lookups.forEach(l => l.subtables.forEach(p => fix.gpos(l.type, p)));
  return fix.found ? out : null;
};

// --- reading the lists ---------------------------------------------------------------------
/** Scripts, features and lookups of a GSUB/GPOS table, with each subtable's absolute position. */
export const readLayout = (bytes, tag) => {
  const empty = { scripts: [], features: [], lookups: [], variations: [] };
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
  // feature variations: under conditions on the axes, some features use other lookups
  const variations = []; const fv = u16(2) >= 1 && bytes.length >= 14 ? u32(10) : 0;
  if (fv) for (let i = 0, n = u32(fv + 4); i < n; i++) {
    const cs = u32(fv + 8 + i * 8); const ts = u32(fv + 12 + i * 8); const conditions = []; const subs = [];
    if (cs) for (let j = 0, m = u16(fv + cs); j < m; j++) { const at = fv + cs + u32(fv + cs + 2 + j * 4); conditions.push(bytes.slice(at, at + 8)); }
    if (ts) for (let j = 0, m = u16(fv + ts + 4); j < m; j++) {
      const rec = fv + ts + 6 + j * 6; const alt = fv + ts + u32(rec + 2);
      subs.push({ feature: u16(rec), lookups: Array.from({ length: u16(alt + 2) }, (_, k) => u16(alt + 4 + k * 2)) });
    }
    variations.push({ conditions, subs });
  }
  return { scripts, features, lookups, variations };
};

/** The most glyphs a rule of the table looks at: what it changes and what has to follow (OS/2 usMaxContext). */
export const maxContext = (bytes, tag) => { try { return longestRule(bytes, tag); } catch { return 0; } }; // of a damaged table: only a hint
/** Whether the rules of a GSUB or GPOS table can be read. */
export const layoutReads = (bytes, tag) => { try { longestRule(bytes, tag); return true; } catch { return false; } };
const longestRule = (bytes, tag) => {
  if (!bytes) return 0;
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); const u16 = (p) => v.getUint16(p);
  let most = 0; const see = (n) => { if (n > most) most = n; };
  // the rules of every set of a context subtable; `at`: where its number of sets stands
  const sets = (p, at, read) => { for (let i = 0, n = u16(p + at); i < n; i++) { const off = u16(p + at + 2 + i * 2); if (off) for (let j = 0, m = u16(p + off); j < m; j++) read(p + off + u16(p + off + 2 + j * 2)); } };
  const chained = (q) => { let at = q + 2 + u16(q) * 2; const input = u16(at); at += 2 + Math.max(0, input - 1) * 2; see(input + u16(at)); };
  const [context, chain] = tag === 'GSUB' ? [5, 6] : [7, 8];
  readLayout(bytes, tag).lookups.forEach(({ type, subtables }) => subtables.forEach((p) => {
    const f = u16(p);
    if (type === context) { if (f === 3) see(u16(p + 2)); else sets(p, f === 1 ? 4 : 6, q => see(u16(q))); }
    else if (type === chain) {
      if (f !== 3) sets(p, f === 1 ? 4 : 10, chained);
      else { let q = p + 2; q += 2 + u16(q) * 2; const input = u16(q); q += 2 + input * 2; see(input + u16(q)); }
    } else if (tag === 'GSUB' && type === 4) sets(p, 4, q => see(u16(q + 2)));
    else if (tag === 'GSUB' && type === 8) see(1 + u16(p + 6 + u16(p + 4) * 2));
    else if (tag === 'GPOS' && type === 2) see(2);
    else if (type === 1 || (tag === 'GSUB' && type < 4)) see(1);
  }));
  return most;
};

// --- writing -------------------------------------------------------------------------------
const tagCmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** Indic scripts have an old and a new OpenType tag (and a third, for the Universal Shaping Engine: see tagsOf); a shaper uses the newest one a font has. */
export const INDIC_TAGS = [['beng', 'bng2', 'Bengali'], ['deva', 'dev2', 'Devanagari'], ['gujr', 'gjr2', 'Gujarati'], ['guru', 'gur2', 'Gurmukhi'], ['knda', 'knd2', 'Kannada'], ['mlym', 'mlm2', 'Malayalam'], ['orya', 'ory2', 'Oriya'], ['taml', 'tml2', 'Tamil'], ['telu', 'tel2', 'Telugu'], ['mymr', 'mym2', 'Myanmar']];
/** All tags of such a script, the one a shaper looks for first in front: bng3, bng2, beng. */
const tagsOf = ([v1, v2]) => [...(v2 === 'mym2' ? [] : [`${v2.slice(0, 3)}3`]), v2, v1];
const pairOf = (tag) => INDIC_TAGS.find(p => tagsOf(p).includes(tag));
/** The script a shaper would use in a font for text tagged `tag`: the tag, its old/new twin, then the defaults. */
export const pickScript = (scripts, tag) => {
  const pair = pairOf(tag);
  const order = [tag, ...(pair ? tagsOf(pair).filter(t => t !== tag) : []), 'DFLT', 'dflt', 'latn'];
  for (const t of order) { const s = scripts.find(x => x.tag === t); if (s) return s; }
  return null;
};

/** Of some script tags those a font takes: with a tag of an Indic script in its table already, only the tags it has (see mergeLayout). */
export const tagsTaken = (scripts, tags) => { const has = (t) => scripts.some(s => s.tag === t); return tags.filter((t) => { const pair = pairOf(t); return !pair || has(t) || !tagsOf(pair).some(has); }); };

/** The same for the positions of one font: Hebrew text takes them only from a table that names its script. */
const ownScript = (scripts, tag) => (tag === 'hebr' && !scripts.some(s => s.tag === tag) ? null : pickScript(scripts, tag));
const lacksFeature = (L, ls, tag) => !ls?.features.some(i => L.features[i]?.tag === tag);

/**
 * Join two GSUB or GPOS tables. `b` is the second font's table as it is in its own font.
 * @param {'GSUB'|'GPOS'} tag
 * @param {{ glyphOffset: number, scale?: number, markClassOffset?: number, markSetOffset?: number, fill?: string }} opts
 *        `more`: lookups that come last, for rules to call: { type, flag, markSet, subtables: their bytes }
 *        `look`: a lookup of `b` → what it says otherwise ({ flag, markSet }); `keep`: which lookups of `b` its features go on naming
 *        `fill`: a feature tag; `b` then goes only to the languages in which `a` lacks that feature (see kernAsGpos)
 */
export const mergeLayout = (tag, a, b, { glyphOffset, scale = 1, markClassOffset = 0, markSetOffset = 0, owners = {}, expand = null, more = [], fill = '', look = null, keep = null }) => {
  if (!b) return a || null;
  const A = readLayout(a, tag);
  const bCopy = b.slice();
  const B0 = readLayout(bCopy, tag);
  if (keep) B0.features.forEach((f) => { f.lookups = f.lookups.filter(keep); });
  const patcher = new Patcher(bCopy, { glyphOffset, lookupOffset: A.lookups.length, scale: tag === 'GPOS' ? scale : 1 });
  B0.lookups.forEach(l => l.subtables.forEach(p => (tag === 'GSUB' ? patcher.gsub(l.type, p) : patcher.gpos(l.type, p))));

  // lookups: the first font's, then the second's
  const lookups = [
    ...A.lookups.map(l => ({ ...l, blob: 0 })),
    ...B0.lookups.map((l, li) => ({
      ...l, blob: 1,
      ...(expand && { subtables: l.subtables.flatMap((p, k) => expand(l.type, p, li, k) || [p]) }), // new ones come as their bytes
      flag: (l.flag & 0xFF00) && markClassOffset ? ((((l.flag >> 8) + markClassOffset) & 0xFF) << 8) | (l.flag & 0xFF) : l.flag,
      markSet: l.markSet === null ? null : l.markSet + markSetOffset, ...look?.(l),
    })),
    ...more.map(l => ({ ...l, blob: 1 })),
  ];

  // scripts and languages: the union; a feature tag found in both becomes one feature
  const featureKey = new Map(); const features = [];
  // the feature variations kept are the first font's, or the second's when only that has them
  const varied = A.variations.length ? A : B0;
  const featureFor = (parts, required = false) => {
    const ftag = parts[0].tag;
    const sorted = [...new Set(parts.flatMap(f => f.lookups))].sort((x, y) => x - y);
    const was = parts.filter(f => f.L === varied).map(f => f.index);
    // two features with the same lookups are one, unless they vary apart
    const key = `${ftag}:${sorted.join(',')}${varied.variations.length ? `:${was.join(',')}` : ''}`;
    if (!featureKey.has(key)) { featureKey.set(key, features.length); features.push({ tag: ftag, lookups: sorted, params: required ? null : parts.find(f => f.L === (a ? A : B0))?.params || null, parts }); }
    return featureKey.get(key);
  };
  const featureAt = (L, i, offset) => (L.features[i] && !(keep && L === B0 && !L.features[i].lookups.length) ? [{ ...L.features[i], L, index: i, lookups: L.features[i].lookups.map(x => x + offset) }] : []);
  const featuresOf = (L, ls, offset) => (ls ? ls.features.flatMap(i => featureAt(L, i, offset)) : []);
  const joinLangSys = (la, other) => {
    const lb = fill && !lacksFeature(A, la, fill) ? null : other;
    if (!la && !lb) return null;
    const fa = featuresOf(A, la, 0); const fb = featuresOf(B0, lb, A.lookups.length);
    const ra = la && la.required !== 0xFFFF ? featureAt(A, la.required, 0) : []; const rb = lb && lb.required !== 0xFFFF ? featureAt(B0, lb.required, A.lookups.length) : [];
    if (ra.length) fb.push(...rb); // only one can be required: the second font's is an ordinary feature then
    const all = [...fa, ...fb];
    const tags = [...new Set(all.map(f => f.tag))];
    const idx = tags.map(t => featureFor(all.filter(f => f.tag === t)));
    const req = ra.length ? ra : rb;
    return { required: req.length ? featureFor(req, true) : 0xFFFF, features: idx };
  };
  // For an Indic script, the font that draws its letters decides whether the old or new tags
  // stay: a font made for the old shaping must not be read with the new one.
  let scriptTags = [...new Set([...A.scripts, ...B0.scripts].map(s => s.tag))];
  INDIC_TAGS.forEach((pair) => {
    const owner = owners[pair[2]] === 'b' ? B0 : A; const tags = tagsOf(pair);
    const own = owner.scripts.map(s => s.tag).filter(t => tags.includes(t));
    if (own.length) scriptTags = scriptTags.filter(t => !tags.includes(t) || own.includes(t));
  });
  scriptTags.sort(tagCmp);
  const scripts = scriptTags.map(st => {
    const sa = fill ? ownScript(A.scripts, st) : pickScript(A.scripts, st); const sb = pickScript(B0.scripts, st);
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
  const nVar = varied.variations.length;
  w.u16(1).u16(nVar ? 1 : 0).u16(nVar ? 14 : 10).u16(0).u16(0); // header; feature and lookup list offsets set below
  if (nVar) w.u32(0);
  // ScriptList after the header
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
  if (extFixups.some(f => f.blob && typeof f.pos === 'number')) w.bytes(bCopy); // (not when all of it was written anew)
  extFixups.forEach((f) => {
    if (typeof f.pos === 'number') { w.setU32(f.at, blobAt[f.blob] + f.pos - f.ext); return; }
    w.pad(2); w.setU32(f.at, w.pos - f.ext); w.bytes(f.pos);
  });
  if (nVar) {
    w.pad(4);
    const at = w.pos; const offset = varied === A ? 0 : A.lookups.length; w.setU32(10, at);
    w.u16(1).u16(0).u32(nVar);
    const recs = varied.variations.map(() => { const p = w.pos; w.u32(0).u32(0); return p; });
    varied.variations.forEach(({ conditions, subs }, i) => {
      if (conditions.length) {
        const cs = w.pos; w.setU32(recs[i], cs - at); w.u16(conditions.length);
        conditions.forEach((_, k) => w.u32(2 + conditions.length * 4 + k * 8)); conditions.forEach(c => w.bytes(c));
      }
      // every joined feature a varied one went into: its other lookups, and those of the features joined to it
      const list = order.map((fi, k) => ({ k, parts: features[fi].parts })).filter(({ parts }) => parts.some(f => f.L === varied && subs.some(s => s.feature === f.index)))
        .map(({ k, parts }) => ({ k, lookups: [...new Set(parts.flatMap(f => { const s = f.L === varied && subs.find(x => x.feature === f.index); return s ? s.lookups.map(x => x + offset) : f.lookups; }))].sort((x, y) => x - y) }));
      const ts = w.pos; w.setU32(recs[i] + 4, ts - at); w.u16(1).u16(0).u16(list.length);
      const alt = list.map(({ k }) => { w.u16(k); const p = w.pos; w.u32(0); return p; });
      list.forEach(({ lookups: ls }, j) => { w.setU32(alt[j], w.pos - ts); w.u16(0).u16(ls.length); ls.forEach(x => w.u16(x)); });
    });
  }
  return w.toBytes();
};

// --- glyphs that stand in for others ---------------------------------------------------------
/**
 * A GPOS table in which forms of letters are kerned and carry marks as the letters do (pair
 * lookups and mark-to-base ones; what a form has of its own stays). What changes along the axes of a variable font
 * changes for the forms too.
 * @param {Uint8Array} gpos
 * @param {Map<number, number>} like  a form → the glyph it stands in for
 */
export const placedAlike = (gpos, like, places = new Map()) => {
  const v = new DataView(gpos.buffer, gpos.byteOffset, gpos.byteLength); const u16 = (p) => v.getUint16(p); const MOST = 60000;
  const forms = new Map(); like.forEach((of, g) => (forms.get(of) || forms.set(of, []).get(of)).push(g));
  const formsOf = (g, has) => (forms.get(g) || []).filter(f => !has(f));
  const twins = new Map(); places.forEach((m, g) => { if (!like.has(g)) (twins.get(m.of) || twins.set(m.of, []).get(m.of)).push([g, m]); });
  // the forms of a letter that take its place for marks, each with that place as it is there
  const placed = (g, has, a) => [...formsOf(g, has).map(f => [f, a(null)]), ...(twins.get(g) || []).filter(([f]) => !has(f)).map(([f, m]) => [f, a(m)])];
  const moved = (a, m) => (!a || !m?.x ? a : { at: [m.x, m.y].map(([k, d], i) => Math.round(a.at[i] * k + d)), vary: a.vary && [m.x, m.y].map(([k], i) => (k > 0.5 ? a.vary[i] : null)) });
  // where a number varies: its row in the variation store as [outer, inner], from the offset at `q` that counts from `from`
  const rowAt = (q, from) => { const off = u16(q); return off && u16(from + off + 4) === 0x8000 ? [u16(from + off), u16(from + off + 2)] : null; };
  /** Such rows written after what names them: `fix`, [place of the offset, row] pairs. */
  const writeRows = (w, from, fix) => { const had = new Map(); fix.forEach(([q, row]) => { const key = row.join(); if (!had.has(key)) { had.set(key, w.pos - from); w.u16(row[0]).u16(row[1]).u16(0x8000); } w.setU16(q, had.get(key)); }); };
  /** A value record as its numbers, and for each that can vary its row or null. */
  const numbersAt = (q, vf, from) => { const out = []; for (let b = 0; b < 8; b++) if (vf & (1 << b)) { out.push(b < 4 ? v.getInt16(q) : rowAt(q, from)); q += 2; } return out; };
  const writeNumbers = (w, value, fix) => value.forEach((x) => { if (typeof x === 'number') w.i16(x); else { if (x) fix.push([w.pos, x]); w.u16(0); } });
  // pairs named one by one, in as many subtables as they need: rows of { firsts, recs: [second, value][] }
  const pairSets = (rows, g1, g2) => {
    const chunks = []; let size = Infinity; const one = 2 + valueSize(g1) + valueSize(g2) + (valueSize(g1 & 0xF0) + valueSize(g2 & 0xF0)) * 3; const most = Math.floor(MOST / 2 / one);
    rows.flatMap(({ firsts, recs }) => Array.from({ length: Math.ceil(recs.length / most) }, (_, i) => ({ firsts, recs: recs.slice(i * most, (i + 1) * most) }))).forEach((row) => { const bytes = 2 + row.recs.length * one + row.firsts.length * 4; if (size + bytes > MOST || chunks[chunks.length - 1].some(x => x.firsts === row.firsts)) { chunks.push([]); size = 0; } chunks[chunks.length - 1].push(row); size += bytes; });
    return chunks.map((list) => {
      const w = new Writer(4096); const firsts = list.flatMap((row, k) => row.firsts.map(g => [g, k])).sort((a, b) => a[0] - b[0]);
      w.u16(1).u16(0).u16(g1).u16(g2).u16(firsts.length); const rec = firsts.map(() => { const at = w.pos; w.u16(0); return at; });
      w.setU16(2, w.pos); writeCoverage(w, firsts.map(x => x[0]));
      const at = list.map(({ recs }) => { const p = w.pos; const fix = []; w.u16(recs.length); recs.sort((a, b) => a[0] - b[0]).forEach(([r, value]) => { w.u16(r); writeNumbers(w, value, fix); }); writeRows(w, p, fix); return p; });
      firsts.forEach(([, k], i) => w.setU16(rec[i], at[k]));
      return w.toBytes();
    });
  };
  const pairs = (s) => {
    const [f1, f2] = [u16(s + 4), u16(s + 6)]; const [n1, n2] = [valueSize(f1), valueSize(f2)]; const cov = readCoverage(gpos, s + u16(s + 2)); const covered = new Set(cov);
    const varies = !!((f1 | f2) & 0xF0); // values that vary have offsets from their own place: those stay as they are, and the forms get theirs beside them
    const value = (q, from) => [...numbersAt(q, f1, from), ...numbersAt(q + n1, f2, from)];
    if (u16(s) === 1) {
      const rows = []; let any = false; // { firsts, recs }
      cov.forEach((g, i) => {
        const set = s + u16(s + 10 + i * 2); const own = Array.from({ length: u16(set) }, (_, k) => set + 2 + k * (2 + n1 + n2)); const has = new Set(own.map(u16));
        const more = own.flatMap(q => formsOf(u16(q), x => has.has(x)).map(f => [f, value(q + 2, set)])); const firsts = formsOf(g, x => covered.has(x));
        if (more.length || firsts.length) any = true;
        const all = own.map(q => [u16(q), value(q + 2, set)]);
        if (!varies) rows.push({ firsts: [g, ...firsts], recs: [...all, ...more] });
        else { if (more.length) rows.push({ firsts: [g], recs: more }); if (firsts.length) rows.push({ firsts, recs: [...all, ...more] }); }
      });
      if (!any) return null;
      return [...pairSets(rows, f1, f2), ...(varies ? [s] : [])];
    }
    const [c1, c2] = [readClassDef(gpos, s + u16(s + 8)), readClassDef(gpos, s + u16(s + 10))]; const firsts = cov.flatMap(g => formsOf(g, x => covered.has(x)).map(f => [f, c1.get(g) || 0]));
    const seconds = [...c2].flatMap(([g, c]) => formsOf(g, x => c2.has(x)).map(f => [f, c]));
    if (!firsts.length && !seconds.length) return null;
    // the table itself stays (it can be as large as a table may be); beside it go small ones for the forms
    const cols = u16(s + 14); const one = n1 + n2; const cell = (r, c) => value(s + 16 + (r * cols + c) * one, s); const wide = one + (valueSize(f1 & 0xF0) + valueSize(f2 & 0xF0)) * 3;
    // on the right: pair by pair, as a table of classes would end the search for every other letter there
    const same = (a, b) => a.every((x, i) => x === b[i] || (x && b[i] && x.join() === b[i].join())); const byRow = new Map(); if (seconds.length) cov.forEach((g) => { const r = c1.get(g) || 0; (byRow.get(r) || byRow.set(r, []).get(r)).push(g); });
    const right = [...byRow].map(([r, gs]) => { const none = cell(r, 0); return { firsts: gs, recs: seconds.map(([f, c]) => [f, cell(r, c)]).filter(([, value]) => !same(value, none)) }; }).filter(x => x.recs.length);
    // on the left: a table of classes with the rows of their letters only
    const used = [...new Set(firsts.map(x => x[1]))]; const step = Math.max(1, Math.floor((MOST - firsts.length * 8) / (cols * wide || 1))); const left = [];
    for (let i = 0; i < used.length; i += step) {
      const rows = used.slice(i, i + step); const own = firsts.filter(x => rows.includes(x[1])); const w = new Writer(4096); const fix = [];
      w.u16(2).u16(0).u16(f1).u16(f2).u16(0).u16(0).u16(rows.length).u16(cols); rows.forEach((r) => { for (let c = 0; c < cols; c++) writeNumbers(w, cell(r, c), fix); }); writeRows(w, 0, fix);
      w.setU16(2, w.pos); writeCoverage(w, own.map(x => x[0])); w.setU16(8, w.pos); writeClassDef(w, new Map(own.map(([f, r]) => [f, rows.indexOf(r)])));
      w.setU16(10, w.pos); writeClassDef(w, new Map([...c2, ...seconds])); left.push(w.toBytes());
    }
    return left.length || right.length ? [...left, ...pairSets(right, f1, f2), s] : null;
  };
  const markPlaces = (s) => {
    if (u16(s) !== 1) return null;
    const mc = readCoverage(gpos, s + u16(s + 2)); const bc = readCoverage(gpos, s + u16(s + 4)); const n = u16(s + 6); const ma = s + u16(s + 8); const ba = s + u16(s + 10); const at = (q) => ({ at: [v.getInt16(q + 2), v.getInt16(q + 4)], vary: u16(q) === 3 ? [rowAt(q + 6, q), rowAt(q + 8, q)] : null });
    const marks = mc.map((g, i) => [g, u16(ma + 2 + i * 4), at(ma + u16(ma + 4 + i * 4))]); const bases = bc.map((g, i) => [g, Array.from({ length: n }, (_, k) => { const off = u16(ba + 2 + (i * n + k) * 2); return off ? at(ba + off) : null; })]);
    const [ms, bs] = [new Set(mc), new Set(bc)]; const newMarks = marks.flatMap(([g, c, a]) => placed(g, x => ms.has(x), m => moved(a, m)).map(([f, to]) => [f, c, to])); const newBases = bases.flatMap(([g, list]) => placed(g, x => bs.has(x), m => list.map(a => moved(a, m))));
    const write = (m, all) => {
      const varies = (a) => a?.vary?.some(Boolean); const wide = m.some(x => varies(x[2])) || all.some(x => x[1].some(varies)) ? 16 : 0; const size = m.length * (12 + wide);
      if (!m.length || !all.length || size > MOST / 2) return [];
      const step = Math.max(1, Math.floor((MOST - size) / (4 + n * (8 + wide)))); const out = []; m.sort((a, b) => a[0] - b[0]); all.sort((a, b) => a[0] - b[0]);
      for (let i = 0; i < all.length; i += step) {
        const b = all.slice(i, i + step); const w = new Writer(4096); const anchor = (from, rec, a) => { const p = w.pos; w.setU16(rec, p - from); w.u16(varies(a) ? 3 : 1).i16(a.at[0]).i16(a.at[1]); if (varies(a)) { w.u16(0).u16(0); writeRows(w, p, a.vary.flatMap((row, i) => (row ? [[p + 6 + i * 2, row]] : []))); } };
        w.u16(1).u16(0).u16(0).u16(n).u16(0).u16(0); w.setU16(2, w.pos); writeCoverage(w, m.map(x => x[0])); w.setU16(4, w.pos); writeCoverage(w, b.map(x => x[0]));
        const m0 = w.pos; w.setU16(8, m0); w.u16(m.length); const mr = m.map(([, c]) => { w.u16(c); const p = w.pos; w.u16(0); return p; }); m.forEach(([, , a], k) => anchor(m0, mr[k], a));
        const b0 = w.pos; w.setU16(10, b0); w.u16(b.length); const br = b.map(() => { const p = w.pos; for (let k = 0; k < n; k++) w.u16(0); return p; }); b.forEach(([, list], k) => list.forEach((a, c) => { if (a) anchor(b0, br[k] + c * 2, a); }));
        out.push(w.toBytes());
      }
      return out;
    };
    const more = [...write([...marks], newBases), ...write(newMarks, [...bases, ...newBases])];
    return more.length ? [s, ...more] : null;
  };
  return mergeLayout('GPOS', null, gpos, { glyphOffset: 0, expand: (type, s) => (type === 2 ? pairs(s) : type === 4 ? markPlaces(s) : null) });
};

// --- GDEF ----------------------------------------------------------------------------------
export const readGdef = (bytes) => {
  const out = { glyphClasses: new Map(), markAttach: new Map(), markSets: [], carets: new Map(), attach: new Map() };
  if (!bytes || bytes.length < 12) return out;
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const minor = v.getUint16(2);
  out.glyphClasses = readClassDef(bytes, v.getUint16(4));
  out.markAttach = readClassDef(bytes, v.getUint16(10));
  // where the cursor can stop inside ligatures, and attachment points: { point } or { at }, and point numbers
  const listed = (at, read) => { if (at) readCoverage(bytes, at + v.getUint16(at)).forEach((g, i) => { const t = at + v.getUint16(at + 4 + i * 2); read(g, t, v.getUint16(t)); }); };
  listed(v.getUint16(8), (g, t, n) => out.carets.set(g, Array.from({ length: n }, (_, i) => { const c = t + v.getUint16(t + 2 + i * 2); return v.getUint16(c) === 2 ? { point: v.getUint16(c + 2) } : { at: v.getInt16(c + 2) }; })));
  listed(v.getUint16(6), (g, t, n) => out.attach.set(g, Array.from({ length: n }, (_, i) => v.getUint16(t + 2 + i * 2))));
  if (minor >= 2 && bytes.length >= 14) {
    const ms = v.getUint16(12);
    if (ms) { const n = v.getUint16(ms + 2); for (let i = 0; i < n; i++) out.markSets.push(readCoverage(bytes, ms + v.getUint32(ms + 4 + i * 4))); }
  }
  return out;
};

export const writeClassDef = (w, map) => {
  const gids = [...map.keys()].filter(g => map.get(g)).sort((x, y) => x - y);
  const ranges = [];
  gids.forEach(g => { const c = map.get(g); const r = ranges[ranges.length - 1]; if (r && r.end === g - 1 && r.c === c) r.end = g; else ranges.push({ start: g, end: g, c }); });
  w.u16(2).u16(ranges.length); ranges.forEach(r => w.u16(r.start).u16(r.end).u16(r.c));
};
/** A set of glyphs, as a list or as runs, whichever is shorter. */
export const writeCoverage = (w, gids) => {
  const s = [...new Set(gids)].sort((x, y) => x - y); const runs = [];
  s.forEach((g, i) => { const r = runs[runs.length - 1]; if (r && r.end === g - 1) r.end = g; else runs.push({ start: g, end: g, i }); });
  if (runs.length * 3 < s.length) { w.u16(2).u16(runs.length); runs.forEach(r => w.u16(r.start).u16(r.end).u16(r.i)); } else { w.u16(1).u16(s.length); s.forEach(g => w.u16(g)); }
};

export const writeGdef = ({ glyphClasses, markAttach, markSets, carets = new Map(), attach = new Map() }) => {
  const w = new Writer(256);
  const sets = markSets.length > 0;
  w.u16(1).u16(sets ? 2 : 0).u16(0).u16(0).u16(0).u16(0);
  if (sets) w.u16(0);
  if (markAttach.size) { w.setU16(10, w.pos); writeClassDef(w, markAttach); }
  const list = (header, map, write) => {
    if (!map.size) return;
    const at = w.pos; const gids = [...map.keys()].sort((x, y) => x - y); w.setU16(header, at);
    w.u16(0).u16(gids.length); const rec = gids.map(() => { const p = w.pos; w.u16(0); return p; });
    w.setU16(at, w.pos - at); writeCoverage(w, gids);
    gids.forEach((g, i) => { const t = w.pos; w.setU16(rec[i], t - at); write(map.get(g)); });
  };
  list(6, attach, (points) => { w.u16(points.length); points.forEach(x => w.u16(x)); });
  list(8, carets, (cs) => { w.u16(cs.length); cs.forEach((_, i) => w.u16(2 + cs.length * 2 + i * 4)); cs.forEach(c => (c.point === undefined ? w.u16(1).i16(c.at) : w.u16(2).u16(c.point))); });
  if (sets) {
    const ms = w.pos; w.setU16(12, ms);
    w.u16(1).u16(markSets.length);
    const rec = markSets.map(() => { const at = w.pos; w.u32(0); return at; });
    markSets.forEach((set, i) => { w.setU32(rec[i], w.pos - ms); writeCoverage(w, set); });
  }
  if (glyphClasses.size) { w.setU16(4, w.pos); writeClassDef(w, glyphClasses); } // (last: of two large fonts it can be longer than an offset to what follows reaches)
  return w.toBytes();
};

/** The glyphs a GPOS table places as marks. */
export const placedMarks = (gpos) => {
  const out = new Set(); if (!gpos) return out;
  const v = new DataView(gpos.buffer, gpos.byteOffset, gpos.byteLength);
  readLayout(gpos, 'GPOS').lookups.forEach(l => l.type >= 4 && l.type <= 6 && l.subtables.forEach(p => readCoverage(gpos, p + v.getUint16(p + 2)).forEach(g => out.add(g))));
  return out;
};

/**
 * Join two GDEF tables; the second font's glyphs move by glyphOffset (its caret places are scaled) and its mark classes and sets come after the first's.
 * `guessed`: the glyph classes of each font for when it lists none and the other does: with a list, shapers no longer work the marks out for themselves.
 */
export const mergeGdef = (a, b, glyphOffset, scale = 1, guessed = []) => {
  const A = readGdef(a); const B = readGdef(b);
  if (!A.glyphClasses.size !== !B.glyphClasses.size) [A, B].forEach((x, i) => { if (!x.glyphClasses.size && guessed[i]) x.glyphClasses = guessed[i](); });
  const markClassOffset = Math.max(0, ...A.markAttach.values());
  const shift = (m, add = 0) => new Map([...m].map(([g, c]) => [g + glyphOffset, c + add]));
  const merged = {
    glyphClasses: new Map([...A.glyphClasses, ...shift(B.glyphClasses)]),
    markAttach: new Map([...A.markAttach, ...shift(B.markAttach, markClassOffset)]),
    markSets: [...A.markSets, ...B.markSets.map(s => s.map(g => g + glyphOffset))],
    carets: new Map([...A.carets, ...[...B.carets].map(([g, cs]) => [g + glyphOffset, cs.map(c => (c.point === undefined ? { at: Math.round(c.at * scale) } : c))])]),
    attach: new Map([...A.attach, ...[...B.attach].map(([g, points]) => [g + glyphOffset, points])]),
  };
  const any = merged.glyphClasses.size || merged.markAttach.size || merged.markSets.length || merged.carets.size || merged.attach.size;
  return { bytes: any ? writeGdef(merged) : null, markClassOffset, markSetOffset: A.markSets.length };
};

// --- the old 'kern' table --------------------------------------------------------------------
/**
 * Horizontal pairs of an old 'kern' table, of Windows or of Apple: lists of pairs (format 0) and values by class (format 2).
 * The two differ in their headers alone.
 */
export const readKernPairs = (bytes) => {
  const pairs = new Map();
  if (!bytes || bytes.length < 4) return pairs;
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const apple = v.getUint16(0) === 1; if ((v.getUint16(0) !== 0 && !apple) || (apple && bytes.length < 8)) return pairs;
  const head = apple ? 8 : 6; let p = apple ? 8 : 4;
  for (let t = 0, n = apple ? v.getUint32(4) : v.getUint16(2); t < n && p + head + 2 <= bytes.length; t++) {
    const len = apple ? v.getUint32(p) : v.getUint16(p + 2); const cov = v.getUint16(p + 4); const body = p + head;
    // (Apple: vertical, cross-stream or varying; Windows: horizontal, no minimum, not cross-stream)
    const plain = apple ? !(cov & 0xE000) : (cov & 7) === 1; const format = apple ? cov & 0xFF : cov >> 8; const over = !apple && cov & 8;
    if (format === 0 && plain) {
      const np = v.getUint16(body);
      for (let i = 0; i < np; i++) {
        const q = body + 8 + i * 6;
        if (q + 6 > bytes.length) break;
        const key = (v.getUint16(q) << 16) | v.getUint16(q + 2);
        pairs.set(key, (over ? 0 : pairs.get(key) || 0) + v.getInt16(q + 4));
      }
    } else if (format === 2 && plain && body + 8 <= bytes.length) {
      // each glyph has the place of its class: a row's start for the left one, a step along it for the right one
      const values = v.getUint16(body + 6);
      const classes = (at) => {
        const out = new Map(); if (at + 4 > bytes.length) return out;
        const first = v.getUint16(at); const count = v.getUint16(at + 2);
        for (let i = 0; i < count && at + 6 + i * 2 <= bytes.length; i++) { const place = v.getUint16(at + 4 + i * 2); (out.get(place) || out.set(place, []).get(place)).push(first + i); }
        return out;
      };
      const rights = classes(p + v.getUint16(body + 4));
      classes(p + v.getUint16(body + 2)).forEach((ls, row) => rights.forEach((rs, step) => {
        const at = p + row + step; const val = row + step >= values && at + 2 <= bytes.length ? v.getInt16(at) : 0;
        if (val || over) ls.forEach(l => rs.forEach((r) => { const key = (l << 16) | r; pairs.set(key, (over ? 0 : pairs.get(key) || 0) + val); }));
      }));
    }
    p += len || head;
  }
  return pairs;
};

// digits read left to right in every script but N'Ko and Adlam
const LTR_DIGIT = /(?![\u07C0-\u07C9\u{1E950}-\u{1E959}])\p{Nd}/u;
/**
 * Tells the pairs that stand in right-to-left text, by glyph id: their second glyph is on the left
 * of the first, so closing them up moves the first one as well as shortening its advance.
 * @param {{ name: string, unicodes: number[] }[]} glyphs
 * @returns {(left: number, right: number) => boolean}
 */
export const rightToLeftPairs = (glyphs) => {
  const known = new Map(); let byName = null;
  const read = (g) => {
    if (!g) return '';
    let from = g;
    if (!g.unicodes?.length) { // a form (reh.fina) reads as the letter it is of
      byName ||= new Map(glyphs.filter(x => x?.unicodes?.length).map(x => [x.name, x]));
      const root = byName.get((g.name || '').split('.')[0]);
      if (!root) return SCRIPT_BY_ID[scriptOfName(g.name || '')]?.dir === 'rtl' ? 'rtl' : '';
      from = root;
    }
    if (from.unicodes.some(cp => LTR_DIGIT.test(String.fromCodePoint(cp)))) return 'digit';
    return from.unicodes.some(cp => SCRIPT_BY_ID[scriptOf(cp)]?.dir === 'rtl') ? 'rtl' : '';
  };
  const dir = (gid) => { if (!known.has(gid)) known.set(gid, read(glyphs[gid])); return known.get(gid); };
  return (l, r) => { const a = dir(l); const b = dir(r); return a !== 'digit' && b !== 'digit' && (a === 'rtl' || b === 'rtl'); };
};

/**
 * PairPos format 1 subtables, split to stay under 64 KB: the value is on the first glyph's advance,
 * and in a pair that `rtl` tells (see rightToLeftPairs) on its place too.
 */
export const pairPosSubtables = (byLeft, rtl = null) => {
  if (rtl) {
    const parts = [new Map(), new Map()];
    byLeft.forEach((list, l) => list.forEach((pair) => { const to = parts[rtl(l, pair[0]) ? 1 : 0]; (to.get(l) || to.set(l, []).get(l)).push(pair); }));
    return parts.flatMap((m, k) => (m.size ? pairSets(m, !!k) : []));
  }
  return pairSets(byLeft, false);
};
const pairSets = (byLeft, moved) => {
  const lefts = [...byLeft.keys()].sort((x, y) => x - y);
  const chunks = []; let cur = []; let size = 0;
  lefts.forEach(l => { const s = 2 + 2 + byLeft.get(l).length * (moved ? 6 : 4) + 4; if (size + s > 60000 && cur.length) { chunks.push(cur); cur = []; size = 0; } cur.push(l); size += s; });
  if (cur.length) chunks.push(cur);
  return chunks.map(ls => {
    const w = new Writer(1024);
    w.u16(1).u16(0).u16(moved ? 5 : 4).u16(0).u16(ls.length);
    const setRec = ls.map(() => { const at = w.pos; w.u16(0); return at; });
    w.setU16(2, w.pos); w.u16(1).u16(ls.length); ls.forEach(l => w.u16(l));
    ls.forEach((l, i) => {
      w.setU16(setRec[i], w.pos);
      const recs = byLeft.get(l).slice().sort((x, y) => x[0] - y[0]);
      w.u16(recs.length); recs.forEach(([r, val]) => { w.u16(r); if (moved) w.i16(val); w.i16(val); });
    });
    return w.toBytes();
  });
};

/**
 * LigatureSubst format 1 from [{ input: gids, out: gid }]; longer ligatures are tried first.
 * @returns {Uint8Array|Uint8Array[]} several subtables when one could not hold them (writeLayout takes both)
 */
export const ligatureSubtable = (ligs) => {
  const byFirst = new Map();
  ligs.forEach(l => (byFirst.get(l.input[0]) || byFirst.set(l.input[0], []).get(l.input[0])).push(l));
  const chunks = [new Map()]; let size = 0;
  [...byFirst.keys()].sort((x, y) => x - y).forEach(f => byFirst.get(f).slice().sort((x, y) => y.input.length - x.input.length).forEach(l => {
    let cur = chunks[chunks.length - 1];
    const s = 4 + l.input.length * 2 + (cur.has(f) ? 0 : 6);
    if (size + s > 60000) { cur = new Map(); chunks.push(cur); size = 0; }
    (cur.get(f) || cur.set(f, []).get(f)).push(l); size += s;
  }));
  const out = chunks.map(ligatureSet);
  return out.length === 1 ? out[0] : out;
};
const ligatureSet = (byFirst) => {
  const firsts = [...byFirst.keys()];
  const w = new Writer(512);
  w.u16(1).u16(0).u16(firsts.length);
  const setRec = firsts.map(() => { const at = w.pos; w.u16(0); return at; });
  w.setU16(2, w.pos); w.u16(1).u16(firsts.length); firsts.forEach(g => w.u16(g));
  firsts.forEach((f, i) => {
    const set = w.pos; w.setU16(setRec[i], set);
    const list = byFirst.get(f);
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

/**
 * MultipleSubst (one glyph → several) or AlternateSubst (one glyph → a choice), format 1, from Map(from gid → [gids]).
 * @returns {Uint8Array[]} several subtables when one could not hold them
 */
const sequenceSubtable = (map) => {
  const chunks = []; let size = Infinity;
  [...map.keys()].sort((x, y) => x - y).forEach((g) => { const s = 6 + map.get(g).length * 2; if (size + s > 60000) { chunks.push([]); size = 0; } chunks[chunks.length - 1].push(g); size += s; });
  return chunks.map(from => sequenceSet(from, map));
};
const sequenceSet = (from, map) => {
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
  const at = new Map(); // (a set that stands in several places is written once)
  sets.forEach((gids, i) => {
    const key = gids.join();
    if (!at.has(key)) { if (w.pos > 0xFFFF) throw new Error('A rule in context names too many glyphs.'); at.set(key, w.pos); writeCoverage(w, gids); }
    w.setU16(offs[i], at.get(key));
  });
  return w.toBytes();
};
export const alternateSubtable = sequenceSubtable;

/**
 * A whole GSUB or GPOS table: every script's default language system lists every feature;
 * every lookup is an Extension lookup.
 * @param {{ tag: string, lookups: number[] }[]} features
 * @param {{ type: number, flag?: number, markSet?: number|null, subtables: (Uint8Array|Uint8Array[])[] }[]} list
 */
export const writeLayout = (tag, scriptTags, features, list) => {
  const lookups = list.map(l => ({ ...l, subtables: l.subtables.flat() }));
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
    const sets = (l.markSet ?? null) !== null; w.u16(EXT[tag]).u16(sets ? l.flag | 0x10 : (l.flag || 0) & ~0x10).u16(l.subtables.length);
    const subRec = l.subtables.map(() => { const at = w.pos; w.u16(0); return at; }); if (sets) w.u16(l.markSet);
    l.subtables.forEach((sub, j) => { const e = w.pos; w.setU16(subRec[j], e - L); w.u16(1).u16(l.type); ext.push({ e, at: w.pos, sub }); w.u32(0); });
  });
  ext.forEach(x => { w.pad(2); w.setU32(x.at, w.pos - x.e); w.bytes(x.sub); });
  return w.toBytes();
};

/** A GPOS table with one 'kern' feature holding the pairs of an old 'kern' table (`rtl`: see pairPosSubtables). */
export const kernToGpos = (kernBytes, scriptTags = ['DFLT', 'latn'], rtl = null) => {
  const pairs = readKernPairs(kernBytes);
  if (!pairs.size) return null;
  const byLeft = new Map();
  pairs.forEach((val, key) => { if (!val) return; const l = key >>> 16; const r = key & 0xFFFF; (byLeft.get(l) || byLeft.set(l, []).get(l)).push([r, val]); });
  if (!byLeft.size) return null;
  return writeLayout('GPOS', scriptTags, [{ tag: 'kern', lookups: [0] }], [{ type: 2, flag: 8 /* with the old table shapers look past marks */, subtables: pairPosSubtables(byLeft, rtl) }]);
};

// The scripts whose kerning matters beside the font's old 'kern' table: the defaults, `tags` and those its tables name
const kernScripts = (raw, tags) => [...new Set(['DFLT', 'latn', ...tags, ...['GSUB', 'GPOS'].flatMap(t => readLayout(raw[t], t).scripts.map(s => s.tag))])];
/** Whether some text goes by the font's old 'kern' table: that of every script or language which GPOS doesn't kern. */
export const kernTableUsed = (raw, tags = []) => {
  if (!raw?.kern || !raw.GPOS) return !!raw?.kern;
  const own = readLayout(raw.GPOS, 'GPOS'); const lacks = (ls) => lacksFeature(own, ls, 'kern');
  return kernScripts(raw, tags).some((t) => { const s = ownScript(own.scripts, t); return !s || lacks(s.dflt) || [...s.langs.values()].some(lacks); });
};
/**
 * Tables with an old 'kern' table get its pairs as a GPOS 'kern' feature, which every shaper reads
 * (next to the marks and the rest a GPOS may already hold). As in browsers, each script and language
 * goes by itself: one that GPOS kerns keeps just that, the others get the pairs of the old table.
 */
export const kernAsGpos = (raw, rtl = null, tags = []) => {
  if (!kernTableUsed(raw, tags)) return raw;
  const gpos = kernToGpos(raw.kern, kernScripts(raw, tags), rtl);
  if (!gpos) return raw;
  const { kern, ...rest } = raw; // eslint-disable-line no-unused-vars
  return { ...rest, GPOS: raw.GPOS ? mergeLayout('GPOS', raw.GPOS, gpos, { glyphOffset: 0, fill: 'kern' }) : gpos };
};

/** The glyphs of a font file as far as their direction goes: names and characters. */
const namedGlyphs = (tables) => {
  const n = readMaxp(tables.get('maxp')).numGlyphs; let names = [];
  if (tables.has('post')) try { ({ names } = readPost(tables.get('post'), n)); } catch { /* without names the characters tell */ }
  const glyphs = Array.from({ length: n }, (_, i) => ({ name: names[i] || '', unicodes: [] }));
  if (tables.has('cmap')) readCmap(tables.get('cmap')).map.forEach((g, cp) => glyphs[g]?.unicodes.push(cp));
  return glyphs;
};

/** Whether an old 'kern' table has pairs of Hebrew letters (`chars`: character → glyph id): these need a script of their own in GPOS (see ownScript). */
export const kernsHebrew = (kern, chars) => {
  const letters = new Set([...chars].filter(([cp]) => (cp >= 0x05D0 && cp <= 0x05F4) || (cp >= 0xFB1D && cp <= 0xFB4F)).map(([, g]) => g));
  return letters.size > 0 && [...readKernPairs(kern).keys()].some(k => letters.has(k >>> 16) || letters.has(k & 0xFFFF));
};

/** The same for a font file (before it is subset, so the pairs travel with the glyphs). */
export const kernAsGposFile = (buffer) => {
  const { tables, flavor } = readSfnt(buffer);
  if (!tables.has('kern')) return buffer;
  let glyphs = null; // read only when there are pairs to place
  const chars = tables.has('cmap') ? readCmap(tables.get('cmap')).map : new Map();
  const raw = kernAsGpos(Object.fromEntries(tables), (l, r) => { glyphs ||= rightToLeftPairs(namedGlyphs(tables)); return glyphs(l, r); }, kernsHebrew(tables.get('kern'), chars) ? ['hebr'] : []);
  if (raw.kern) return buffer;
  tables.delete('kern'); tables.set('GPOS', raw.GPOS);
  return writeSfnt(tables, flavor);
};
