// cmap: read every Unicode mapping into one Map (code point → glyph id), write formats 4 and 12.

import { Reader, Writer } from '../binary';
import { MAC_ROMAN } from './name';

const readSubtable = (bytes, at, map) => {
  const r = new Reader(bytes, at);
  const format = r.u16();
  if (format === 4) {
    r.u16(); r.u16();
    const segX2 = r.u16(); r.skip(6);
    const segs = segX2 / 2;
    const ends = []; for (let i = 0; i < segs; i++) ends.push(r.u16());
    r.u16();
    const starts = []; for (let i = 0; i < segs; i++) starts.push(r.u16());
    const deltas = []; for (let i = 0; i < segs; i++) deltas.push(r.i16());
    const rangeAt = r.pos;
    const ranges = []; for (let i = 0; i < segs; i++) ranges.push(r.u16());
    for (let i = 0; i < segs; i++) {
      for (let c = starts[i]; c <= ends[i] && c !== 0xFFFF; c++) {
        let gid;
        if (ranges[i] === 0) gid = (c + deltas[i]) & 0xFFFF;
        else {
          const o = rangeAt + i * 2 + ranges[i] + (c - starts[i]) * 2;
          if (o + 2 > bytes.length) continue;
          gid = r.u16At(o);
          if (gid) gid = (gid + deltas[i]) & 0xFFFF;
        }
        if (gid && !map.has(c)) map.set(c, gid);
      }
    }
  } else if (format === 12 || format === 13) {
    r.u16(); r.u32(); r.u32();
    const n = r.u32();
    for (let i = 0; i < n; i++) {
      const s = r.u32(); const e = r.u32(); const g = r.u32();
      for (let c = s; c <= e && c - s < 0x110000; c++) { const gid = format === 12 ? g + (c - s) : g; if (gid && !map.has(c)) map.set(c, gid); }
    }
  } else if (format === 6) {
    r.u16(); r.u16();
    const first = r.u16(); const n = r.u16();
    for (let i = 0; i < n; i++) { const g = r.u16(); if (g && !map.has(first + i)) map.set(first + i, g); }
  } else if (format === 0) {
    r.u16(); r.u16();
    for (let c = 0; c < 256; c++) { const g = r.u8(); if (g && !map.has(c)) map.set(c, g); }
  }
  return format;
};

/**
 * @returns {{ map: Map<number, number>, symbol: boolean, uvs: Uint8Array|null }}
 * symbol: the font only has a (3,0) "symbol" subtable (old Bijoy-style fonts); written back as such.
 */
export const readCmap = (bytes) => {
  const r = new Reader(bytes);
  r.u16();
  const n = r.u16();
  const recs = [];
  for (let i = 0; i < n; i++) recs.push({ p: r.u16(), e: r.u16(), off: r.u32() });
  const map = new Map();
  let uvs = null;
  const rank = (x) => (x.p === 3 && x.e === 10 ? 0 : x.p === 0 && (x.e === 4 || x.e === 6) ? 1 : x.p === 3 && x.e === 1 ? 2 : x.p === 0 ? 3 : x.p === 3 && x.e === 0 ? 5 : 9);
  const unicode = recs.filter(x => rank(x) < 9 && x.e !== 5).sort((a, b) => rank(a) - rank(b));
  const symbol = unicode.length > 0 && unicode.every(x => x.p === 3 && x.e === 0);
  const done = new Set();
  unicode.forEach(x => { if (!done.has(x.off) && x.off < bytes.length) { done.add(x.off); readSubtable(bytes, x.off, map); } });
  const v = recs.find(x => x.p === 0 && x.e === 5);
  if (v && v.off + 10 <= bytes.length) {
    const len = r.u32At(v.off + 2);
    uvs = bytes.slice(v.off, v.off + len);
  }
  // Old Mac-only fonts
  if (!map.size) {
    const mac = recs.find(x => x.p === 1 && x.e === 0); const codes = new Map();
    if (mac) readSubtable(bytes, mac.off, codes);
    codes.forEach((gid, c) => { const cp = c < 256 ? MAC_ROMAN[c].codePointAt(0) : c; if (!map.has(cp)) map.set(cp, gid); });
  }
  return { map, symbol, uvs };
};

/** Runs of characters with glyph ids in a row; with `lists`, short runs side by side share one list of ids. */
const segmentsOf = (bmp, lists) => {
  const segs = [];
  for (const [c, g] of bmp) {
    const last = segs[segs.length - 1];
    if (last && c === last.end + 1 && g === last.gEnd + 1) { last.end = c; last.gEnd = g; }
    else segs.push({ start: c, end: c, g, gEnd: g });
  }
  if (!lists) return segs;
  const out = [];
  const ids = (s) => s.list || Array.from({ length: s.end - s.start + 1 }, (_, i) => s.g + i);
  segs.forEach(s => {
    const last = out[out.length - 1]; const short = s.end - s.start < 4;
    if (last?.short && short && last.end + 1 === s.start) { last.list = ids(last); last.list.push(...ids(s)); last.end = s.end; } else out.push({ ...s, short });
  });
  return out;
};
const format4 = (entries, lists = false) => {
  const segs = segmentsOf(entries.filter(([c]) => c < 0xFFFF), lists);
  segs.push({ start: 0xFFFF, end: 0xFFFF, g: 1, gEnd: 1 });
  const n = segs.length;
  let pow = 1; let log = 0; while (pow * 2 <= n) { pow *= 2; log++; }
  const w = new Writer(16 + n * 8);
  w.u16(4).u16(0).u16(0).u16(n * 2).u16(pow * 2).u16(log).u16(n * 2 - pow * 2);
  segs.forEach(s => w.u16(s.end)); w.u16(0);
  segs.forEach(s => w.u16(s.start));
  segs.forEach(s => w.u16(s.start === 0xFFFF ? 1 : s.list ? 0 : (s.g - s.start) & 0xFFFF));
  let listed = 0; // ids written so far; an offset counts from its own place in this array
  segs.forEach((s, i) => { w.u16(s.list ? (n - i + listed) * 2 : 0); listed += s.list?.length || 0; });
  segs.forEach(s => s.list?.forEach(g => w.u16(g)));
  const out = w.toBytes();
  if (out.length > 65535) return null;
  new DataView(out.buffer).setUint16(2, out.length);
  return out;
};

const format12 = (entries) => {
  const groups = [];
  for (const [c, g] of entries) {
    const last = groups[groups.length - 1];
    if (last && c === last.end + 1 && g === last.g + (c - last.start)) last.end = c;
    else groups.push({ start: c, end: c, g });
  }
  const w = new Writer(16 + groups.length * 12);
  w.u16(12).u16(0).u32(16 + groups.length * 12).u32(0).u32(groups.length);
  groups.forEach(x => w.u32(x.start).u32(x.end).u32(x.g));
  return w.toBytes();
};

/** @param {Map<number, number>} map  @param {{ symbol?: boolean, uvs?: Uint8Array|null }} opts */
export const writeCmap = (map, { symbol = false, uvs = null } = {}) => {
  const entries = [...map.entries()].filter(([c, g]) => g > 0 && c >= 0 && c <= 0x10FFFF).sort((a, b) => a[0] - b[0]);
  let needs12 = entries.some(([c]) => c > 0xFFFF);
  let f4 = format4(entries) || format4(entries, true);
  if (!f4) { // more than this format can hold: as many characters as fit, and all of them in format 12
    needs12 = true;
    let lo = 0; let hi = entries.length;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; const t = format4(entries.slice(0, mid), true); if (t) { lo = mid; f4 = t; } else hi = mid; }
  }
  const subtables = [];
  if (needs12) {
    const f12 = format12(entries);
    subtables.push({ p: 0, e: 4, data: f12 }, { p: 3, e: 10, data: f12 });
  }
  if (symbol) subtables.push({ p: 3, e: 0, data: f4 });
  else subtables.push({ p: 0, e: 3, data: f4 }, { p: 3, e: 1, data: f4 });
  if (uvs) subtables.push({ p: 0, e: 5, data: uvs });
  subtables.sort((a, b) => a.p - b.p || a.e - b.e);
  const w = new Writer(4 + subtables.length * 8);
  w.u16(0).u16(subtables.length);
  const offsets = new Map();
  let at = 4 + subtables.length * 8;
  subtables.forEach(s => { if (!offsets.has(s.data)) { offsets.set(s.data, at); at += s.data.length; } });
  subtables.forEach(s => w.u16(s.p).u16(s.e).u32(offsets.get(s.data)));
  [...offsets.keys()].forEach(d => w.bytes(d));
  return w.toBytes();
};
