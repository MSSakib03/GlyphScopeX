// The rest of a variable font besides its outlines: an ItemVariationStore, and the tables built
// on it. HVAR (advance widths, read from the outlines' phantom points), MVAR (line spacing and
// other font-wide metrics per master), avar (how the axes' values map to the design), and
// GDEF's store for kerning and mark positions that change between masters.

import { Writer } from './binary';
import { expandGlyphVariations } from './gvar';

// ---------------------------------------------------------------------------
// Regions and the store
// ---------------------------------------------------------------------------

/** A region as gvar gives it (peak, maybe start and end) → full [start, peak, end] per axis. */
export const regionOf = (t) => t.peak.map((p, i) => [t.start ? t.start[i] : Math.min(p, 0), p, t.end ? t.end[i] : Math.max(p, 0)]);
const regionKey = (r) => r.map(a => a.map(v => Math.round(v * 16384)).join(':')).join('|');

/** Collects regions and rows of deltas, then writes them as one ItemVariationStore. */
export class StoreBuilder {
  constructor(axisCount) { this.axisCount = axisCount; this.regions = []; this.regionAt = new Map(); this.rows = []; this.rowAt = new Map(); }
  region(r) {
    const k = regionKey(r);
    if (!this.regionAt.has(k)) { this.regionAt.set(k, this.regions.length); this.regions.push(r); }
    return this.regionAt.get(k);
  }
  /** A row: Map(region index → delta). Equal rows are stored once. @returns {number} its inner index */
  add(deltas, { dedupe = true } = {}) {
    const clean = new Map([...deltas].map(([k, v]) => [k, Math.round(v)]).filter(([, v]) => v !== 0));
    const key = [...clean].sort((a, b) => a[0] - b[0]).map(([k, v]) => `${k}=${v}`).join(',');
    if (dedupe && this.rowAt.has(key)) return this.rowAt.get(key);
    this.rows.push(clean);
    if (dedupe) this.rowAt.set(key, this.rows.length - 1);
    return this.rows.length - 1;
  }
  get size() { return this.rows.length; }
  /** The store's bytes: every region that a row uses, one ItemVariationData with every row. */
  write() {
    if (this.rows.length > 0xFFFF) throw new Error('Too many varying values for one variation store.');
    const used = [...new Set(this.rows.flatMap(r => [...r.keys()]))].sort((a, b) => a - b);

    const long = this.rows.some(r => [...r.values()].some(v => v < -32768 || v > 32767));
    const w = new Writer(64 + this.regions.length * this.axisCount * 6 + this.rows.length * used.length * (long ? 4 : 2));
    w.u16(1).u32(0).u16(1).u32(0);
    // region list
    w.setU32(2, w.pos);
    w.u16(this.axisCount).u16(this.regions.length);
    this.regions.forEach(r => r.forEach(([s, p, e]) => w.f2dot14(s).f2dot14(p).f2dot14(e)));
    // one ItemVariationData: every used region as a word (or long) column
    w.setU32(8, w.pos);
    w.u16(this.rows.length).u16(used.length | (long ? 0x8000 : 0)).u16(used.length);
    used.forEach(g => w.u16(g));
    this.rows.forEach(r => used.forEach(g => { const v = r.get(g) || 0; if (long) w.i32(v); else w.i16(v); }));
    return w.toBytes();
  }
}

/** An ItemVariationStore at `at`, to read deltas from: (outer, inner, place) → what is added there. `place` is the normalized value of every axis. */
export const readStore = (bytes, at = 0) => {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const list = at + v.getUint32(at + 2); const axes = v.getUint16(list); const f = (q) => v.getInt16(q) / 16384;
  const regions = Array.from({ length: v.getUint16(list + 2) }, (_, r) => Array.from({ length: axes }, (__, a) => { const q = list + 4 + (r * axes + a) * 6; return [f(q), f(q + 2), f(q + 4)]; }));
  const scalar = (region, place) => region.reduce((s, [start, peak, end], a) => {
    const x = place[a] || 0;
    if (!peak || start > peak || peak > end || (start < 0 && end > 0) || x === peak) return s;
    if (x <= start || x >= end) return 0;
    return s * (x < peak ? (x - start) / (peak - start) : (end - x) / (end - peak));
  }, 1);
  const sets = Array.from({ length: v.getUint16(at + 6) }, (_, i) => at + v.getUint32(at + 8 + i * 4));
  return (outer, inner, place) => {
    const set = sets[outer]; if (set === undefined || inner >= v.getUint16(set)) return 0;
    const long = v.getUint16(set + 2) & 0x8000; const wide = v.getUint16(set + 2) & 0x7FFF; const n = v.getUint16(set + 4);
    let q = set + 6 + n * 2 + inner * (long ? 2 : 1) * (n + wide); let sum = 0;
    for (let i = 0; i < n; i++) {
      const size = (i < wide ? 2 : 1) * (long ? 2 : 1); const d = size === 4 ? v.getInt32(q) : size === 2 ? v.getInt16(q) : v.getInt8(q); q += size;
      if (d) sum += d * scalar(regions[v.getUint16(set + 6 + i * 2)] || [], place);
    }
    return sum;
  };
};

/** A DeltaSetIndexMap at `at` as index → [outer, inner]; past its end the last entry goes on. Without a map (`at` 0) the number is both halves. */
export const readIndexMap = (bytes, at) => {
  if (!at) return (i) => [i >>> 16, i & 0xFFFF];
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); const big = v.getUint8(at) === 1; const form = v.getUint8(at + 1);
  const count = big ? v.getUint32(at + 2) : v.getUint16(at + 2); const from = at + (big ? 6 : 4); const size = ((form >> 4) & 3) + 1; const bits = (form & 15) + 1;
  return (i) => {
    if (!count) return [i >>> 16, i & 0xFFFF];
    let x = 0; for (let k = 0, q = from + Math.min(i, count - 1) * size; k < size; k++) x = x * 256 + v.getUint8(q + k);
    return [Math.floor(x / 2 ** bits), x % 2 ** bits];
  };
};

/** The normalized place of a location ({ wght: 700 }; an axis it leaves out stands at its default), as a font's variation data counts it (avar included). */
export const normalPlace = (axes, avar, location) => {
  const v = avar && new DataView(avar.buffer, avar.byteOffset, avar.byteLength); let q = 8;
  return axes.map((a, i) => {
    const at = Math.max(a.min, Math.min(a.max, location[a.tag] ?? a.default));
    const x = at === a.default ? 0 : at < a.default ? (at - a.default) / (a.default - a.min) : (at - a.default) / (a.max - a.default);
    if (!v || i >= v.getUint16(6)) return x;
    const map = Array.from({ length: v.getUint16(q) }, (_, k) => [v.getInt16(q + 2 + k * 4) / 16384, v.getInt16(q + 4 + k * 4) / 16384]); q += 2 + map.length * 4;
    const k = map.findIndex(([from]) => from >= x);
    if (k < 0) return x;
    const [f1, t1] = map[k]; if (f1 === x || !k) return t1;
    const [f0, t0] = map[k - 1]; return t0 + ((t1 - t0) * (x - f0)) / (f1 - f0);
  });
};

// ---------------------------------------------------------------------------
// HVAR from the outlines
// ---------------------------------------------------------------------------

const frameOf = (g) => {
  if (g.components?.length) return { coords: g.components.map(c => ({ x: c.dx || 0, y: c.dy || 0 })), ends: [], n: g.components.length };
  const coords = g.contours.flat().map(p => ({ x: p.x, y: p.y }));
  let e = -1;
  return { coords, ends: g.contours.map(c => (e += c.length)), n: coords.length };
};

/**
 * HVAR: each glyph's advance width per region, read from its gvar data (the second phantom
 * point minus the first), with the glyph id as the row (no mapping table).
 * @returns {Uint8Array|null}
 */
export const buildHvar = (p) => {
  if (!p.gvarInfo) return null;
  const { axisCount, shared } = p.gvarInfo;
  const store = new StoreBuilder(axisCount);
  p.glyphs.forEach(g => {
    const row = new Map();
    if (g.vars) {
      const { coords, ends, n } = frameOf(g);
      let tuples = [];
      try { tuples = expandGlyphVariations(g.vars, axisCount, shared, n + 4, coords, ends); } catch { tuples = []; }
      tuples.forEach(t => {
        const d = (t.x[n + 1] || 0) - (t.x[n] || 0);
        if (!d) return;
        const ri = store.region(regionOf(t));
        row.set(ri, (row.get(ri) || 0) + d);
      });
    }
    store.add(row, { dedupe: false });
  });
  const vs = store.write();
  const w = new Writer(20 + vs.length);
  w.u16(1).u16(0).u32(20).u32(0).u32(0).u32(0).bytes(vs);
  return w.toBytes();
};

// ---------------------------------------------------------------------------
// MVAR from the masters
// ---------------------------------------------------------------------------

/** Font-wide metrics MVAR can vary, and where each master keeps them. */
export const MVAR_TAGS = [
  ['hasc', (p) => p.os2.sTypoAscender], ['hdsc', (p) => p.os2.sTypoDescender], ['hlgp', (p) => p.os2.sTypoLineGap],
  ['hcla', (p) => p.os2.usWinAscent], ['hcld', (p) => p.os2.usWinDescent],
  ['xhgt', (p) => p.os2.sxHeight], ['cpht', (p) => p.os2.sCapHeight],
  ['sbxs', (p) => p.os2.ySubscriptXSize], ['sbys', (p) => p.os2.ySubscriptYSize], ['sbxo', (p) => p.os2.ySubscriptXOffset], ['sbyo', (p) => p.os2.ySubscriptYOffset],
  ['spxs', (p) => p.os2.ySuperscriptXSize], ['spys', (p) => p.os2.ySuperscriptYSize], ['spxo', (p) => p.os2.ySuperscriptXOffset], ['spyo', (p) => p.os2.ySuperscriptYOffset],
  ['strs', (p) => p.os2.yStrikeoutSize], ['stro', (p) => p.os2.yStrikeoutPosition],
  ['unds', (p) => p.post.underlineThickness], ['undo', (p) => p.post.underlinePosition],
];

/**
 * MVAR for metrics that differ between masters.
 * @param {object[]} projects  the masters, in their original order
 * @param {object} model  a VariationModel over the masters' normalized locations
 * @param {string[]} axisTags
 * @returns {Uint8Array|null} null when every master has the same metrics
 */
export const buildMvar = (projects, model, axisTags) => {
  const store = new StoreBuilder(axisTags.length);
  const regions = model.supports.map(s => axisTags.map(t => s[t] || [0, 0, 0]));
  const records = [];
  MVAR_TAGS.forEach(([tag, get]) => {
    const values = projects.map(p => Number(get(p)) || 0);
    if (values.every(v => v === values[0])) return;
    const deltas = model.getDeltas(values);
    const row = new Map();
    deltas.forEach((d, k) => { if (k > 0 && Math.round(d)) row.set(store.region(regions[k]), d); });
    if (!row.size) return;
    records.push({ tag, inner: store.add(row) });
  });
  if (!records.length) return null;
  records.sort((a, b) => (a.tag < b.tag ? -1 : 1));
  const vs = store.write();
  const at = 12 + records.length * 8;
  const w = new Writer(at + vs.length);
  w.u16(1).u16(0).u16(0).u16(8).u16(records.length).u16(at);
  records.forEach(r => w.tag(r.tag).u16(0).u16(r.inner));
  w.bytes(vs);
  return w.toBytes();
};

// ---------------------------------------------------------------------------
// avar
// ---------------------------------------------------------------------------

/**
 * avar from mappings in user values: for each axis, [[style value, design value], …]. The
 * axis's minimum, default and maximum always map to themselves.
 * @param {{tag, min, default, max}[]} axes
 * @param {Object<string, number[][]>} maps
 * @param {(v: number, a: object) => number} normalize
 * @returns {Uint8Array|null} null when every axis maps straight through
 */
export const buildAvar = (axes, maps, normalize) => {
  const segs = axes.map(a => {
    const pts = (maps[a.tag] || []).filter(([u, d]) => Number.isFinite(u) && Number.isFinite(d) && u > a.min && u < a.max && u !== a.default && d >= a.min && d <= a.max)
      .map(([u, d]) => [normalize(u, a), normalize(d, a)]);
    const all = [[-1, -1], [0, 0], [1, 1], ...pts].sort((x, y) => x[0] - y[0]);
    // one point per input, outputs never going backwards
    const out = [];
    all.forEach(([f, t]) => { if (out.length && out[out.length - 1][0] === f) return; out.push([f, t]); });
    for (let i = 1; i < out.length; i++) if (out[i][1] < out[i - 1][1]) throw new Error(`The ${a.name || a.tag} values must go up in order.`);
    return out;
  });
  if (segs.every(s => s.length === 3)) return null;
  const w = new Writer(8 + segs.reduce((n, s) => n + 2 + s.length * 4, 0));
  w.u16(1).u16(0).u16(0).u16(axes.length);
  segs.forEach(s => { w.u16(s.length); s.forEach(([f, t]) => w.f2dot14(f).f2dot14(t)); });
  return w.toBytes();
};

/** Read avar back as normalized pairs per axis. */
export const readAvar = (bytes, axisCount) => {
  if (!bytes || bytes.length < 8) return null;
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let p = 8; const out = [];
  for (let a = 0; a < Math.min(axisCount, v.getUint16(6)); a++) {
    const n = v.getUint16(p); p += 2; const pts = [];
    for (let i = 0; i < n; i++) { pts.push([v.getInt16(p) / 16384, v.getInt16(p + 2) / 16384]); p += 4; }
    out.push(pts);
  }
  return out;
};
