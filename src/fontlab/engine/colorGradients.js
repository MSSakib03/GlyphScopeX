// COLR version 1: layers filled with gradients. The version 0 records stay in the table, so an app
// that knows only version 0 shows the same layers in plain colours.
// Also here: a colour table of either version for a font cut down to some of its glyphs.

import { Writer } from './binary';
import { readIndexMap } from './varStore';

/**
 * @param {Uint8Array} v0  the COLR version 0 table of the same font
 * @param {{ gid, layers: { gid, color, paint?: { type, to, line } }[] }[]} glyphs
 */
export const gradientColr = (v0, glyphs) => {
  const list = glyphs.slice().sort((a, b) => a.gid - b.gid); const d = new DataView(v0.buffer, v0.byteOffset, v0.byteLength); const add = 34 - 14;
  const w = new Writer(1024 + v0.length);
  // the header of version 1 is 34 bytes: the records of version 0 move by the difference
  w.u16(1).u16(d.getUint16(2)).u32(d.getUint32(4) + add).u32(d.getUint32(8) + add).u16(d.getUint16(12));
  const baseAt = w.pos; w.u32(0); const layersAt = w.pos; w.u32(0); w.u32(0).u32(0).u32(0);
  w.bytes(v0.subarray(14));
  // BaseGlyphList: one PaintColrLayers for each glyph. It counts its layers in one byte: more of them go in runs of 255, and the glyph shows the runs
  const base = w.pos; w.setU32(baseAt, base); w.u32(list.length);
  const rec = list.map((g) => { w.u16(g.gid); const at = w.pos; w.u32(0); return at; }); let first = 0;
  const runs = []; let more = list.reduce((n, g) => n + g.layers.length, 0); const run = (n, from) => { w.u8(1).u8(n).u32(from); };
  list.forEach((g, i) => {
    const n = g.layers.length; w.setU32(rec[i], w.pos - base); if (n <= 255) run(n, first); else { const parts = Math.ceil(n / 255); run(parts, more); more += parts; for (let k = 0; k < n; k += 255) runs.push([Math.min(255, n - k), first + k]); }
    first += n;
  });
  // LayerList: PaintGlyph over a solid colour or a gradient
  const top = w.pos; w.setU32(layersAt, top); const all = list.flatMap(g => g.layers); w.u32(all.length + runs.length);
  const offs = [...all, ...runs].map(() => { const at = w.pos; w.u32(0); return at; });
  all.forEach((l, i) => {
    w.setU32(offs[i], w.pos - top); w.u8(10).u24(6).u16(l.gid);
    if (!l.paint) { w.u8(2).u16(l.color).f2dot14(1); return; }
    const q = l.paint.line;
    if (l.paint.type === 'radial') w.u8(6).u24(16).i16(q.cx).i16(q.cy).u16(0).i16(q.cx).i16(q.cy).u16(Math.round(q.r));
    else w.u8(4).u24(16).i16(q.x0).i16(q.y0).i16(q.x1).i16(q.y1).i16(q.x0 - (q.y1 - q.y0)).i16(q.y0 + (q.x1 - q.x0));
    w.u8(0).u16(2).f2dot14(0).u16(l.color).f2dot14(1).f2dot14(1).u16(l.paint.to).f2dot14(1);
  });
  runs.forEach(([n, from], i) => { w.setU32(offs[all.length + i], w.pos - top); run(n, from); });
  return w.toBytes();
};

// --- a colour table for fewer glyphs -----------------------------------------------------------
// what each paint holds: its size in bytes, and where the offsets to the paints under it are
const PAINT_SIZE = [0, 6, 5, 9, 16, 20, 16, 20, 12, 16, 6, 3, 7, 7, 8, 12, 8, 12, 12, 16, 6, 10, 10, 14, 6, 10, 10, 14, 8, 12, 12, 16, 8];
const childrenAt = (f) => (f === 32 ? [1, 5] : f === 10 || (f >= 12 && f < 32) ? [1] : []);
const viewOf = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const u24 = (v, p) => (v.getUint8(p) << 16) | v.getUint16(p + 1);

/** The parts of a COLR table: version 0 glyphs, version 1 glyphs and where the lists are. */
const colrParts = (colr) => {
  const v = viewOf(colr); const v1 = v.getUint16(0) >= 1;
  const flat = new Map(); const baseOff = v.getUint32(4); const layerOff = v.getUint32(8);
  for (let i = 0; i < v.getUint16(2); i++) {
    const at = baseOff + i * 6; const first = v.getUint16(at + 2);
    flat.set(v.getUint16(at), Array.from({ length: v.getUint16(at + 4) }, (_, j) => { const la = layerOff + (first + j) * 4; return [v.getUint16(la), v.getUint16(la + 2)]; }));
  }
  const rich = new Map(); const base = v1 ? v.getUint32(14) : 0;
  if (base) for (let i = 0, n = v.getUint32(base); i < n; i++) rich.set(v.getUint16(base + 4 + i * 6), base + v.getUint32(base + 6 + i * 6));
  const layers = v1 ? v.getUint32(18) : 0;
  return { v, v1, flat, rich, layerPaint: (i) => layers + v.getUint32(layers + 4 + i * 4), clips: v1 ? v.getUint32(22) : 0, varMap: v1 ? v.getUint32(26) : 0, varStore: v1 ? v.getUint32(30) : 0 };
};

/** Glyphs a COLR table gives colours. */
export const colorGlyphs = (colr) => { const { flat, rich } = colrParts(colr); return new Set([...flat.keys(), ...rich.keys()]); };

/** Every glyph the colours of these glyphs are drawn with. */
export const colorParts = (colr, gids) => {
  const { v, flat, rich, layerPaint } = colrParts(colr); const out = new Set(); const seen = new Set();
  const walk = (p) => {
    if (seen.has(p)) return;
    seen.add(p); const f = v.getUint8(p);
    if (f === 1) for (let i = 0; i < v.getUint8(p + 1); i++) walk(layerPaint(v.getUint32(p + 2) + i));
    if (f === 10) out.add(v.getUint16(p + 4));
    if (f === 11) { const g = v.getUint16(p + 1); out.add(g); if (rich.has(g)) walk(rich.get(g)); }
    childrenAt(f).forEach(at => walk(p + u24(v, p + at)));
  };
  for (const g of gids) { flat.get(g)?.forEach(([lg]) => out.add(lg)); if (rich.has(g)) walk(rich.get(g)); }
  return out;
};

const FIXED = -1; // of a paint that does not vary: no index
/** Where a COLR table keeps its variation data (0: none). */
export const colrStore = (colr) => colrParts(colr).varStore;
/**
 * A COLR table for a font that keeps only some glyphs.
 * @param {Uint8Array} colr
 * @param {Map<number, number>} ids  old glyph id → new one; it holds every glyph the kept colours need (see colorParts)
 * @param {{ delta: (outer: number, inner: number) => number, index?: (outer: number, inner: number) => number[]|null, store?: Uint8Array }|null} [vary]
 *   for a font whose axes were fixed or narrowed: what the new default adds to a value, and where in
 *   the new `store` it goes on varying from there. Without a store the colours vary no more.
 * @returns {Uint8Array|null} null when no kept glyph has colours
 */
export const subsetColr = (colr, ids, vary = null) => {
  const { v, v1, flat, rich, layerPaint, clips, varMap, varStore } = colrParts(colr);
  const kept = (map) => [...map].filter(([g]) => ids.has(g)).map(([g, x]) => [ids.get(g), x]).sort((a, b) => a[0] - b[0]);
  const plain = kept(flat); const paints = kept(rich);
  if (!plain.length && !paints.length) return null;
  let w = new Writer(1024); const to = (g) => ids.get(g) ?? 0;
  const layers = plain.flatMap(([, ls]) => ls); const start = v1 ? 34 : 14;
  w.u16(v1 ? 1 : 0).u16(plain.length).u32(start).u32(start + plain.length * 6).u16(layers.length);
  if (v1) w.u32(0).u32(0).u32(0).u32(0).u32(0);
  let first = 0;
  plain.forEach(([g, ls]) => { w.u16(g).u16(first).u16(ls.length); first += ls.length; });
  layers.forEach(([lg, ci]) => w.u16(to(lg)).u16(ci));
  if (!v1) return w.toBytes();
  const place = readIndexMap(colr, varMap); const entries = []; // the new index map
  // the `n` values from `field` on (`size` bytes each) with the index of their variations after them, as they are at the new default
  const settle = (from, field, n, size, indexAt, first0 = 0) => {
    const base = v.getUint32(indexAt); if (base === 0xFFFFFFFF) return FIXED;
    const spots = Array.from({ length: n }, (_, i) => place(base + first0 + i));
    spots.forEach(([outer, inner], i) => {
      const q = from + i * size; const add = Math.round(vary.delta(outer, inner)); if (!add) return;
      if (size === 4) w.view.setInt32(field + i * size, v.getInt32(q) + add); else w.view.setInt16(field + i * size, Math.max(-32768, Math.min(32767, v.getInt16(q) + add)));
    });
    return spots;
  };
  const goOn = (at, spots) => { // the index of what varies from here on
    const next = spots === FIXED ? [] : spots.map(([outer, inner]) => vary.index(outer, inner));
    if (!next.some(Boolean)) { w.setU32(at, 0xFFFFFFFF); return; }
    w.setU32(at, entries.length); entries.push(...next);
  };
  const wanted = []; // the layer list: old paint offsets, runs shared by several glyphs once
  const runs = new Map();
  const layerRun = (at, n) => { const key = `${at}:${n}`; if (!runs.has(key)) { runs.set(key, wanted.length); for (let i = 0; i < n; i++) wanted.push(layerPaint(at + i)); } return runs.get(key); };
  const copy = (p) => {
    const f = v.getUint8(p); const at = w.pos; const varies = !!vary && f % 2 === 1 && f !== 1 && f !== 11; const still = varies && !vary.store;
    const size = PAINT_SIZE[f] - (still && f !== 13 ? 4 : 0); w.bytes(colr.subarray(p, p + size));
    if (still) w.setU8(at, f - 1); // the kind without variations
    if (varies && f !== 13) { const from = f === 3 ? 3 : 4; const end = PAINT_SIZE[f] - 4; const spots = settle(p + from, at + from, (end - from) / 2, 2, p + end); if (!still) goOn(at + end, spots); }
    const sub = (field, from) => { const d = w.pos - at; w.setU16(at + field + 1, d & 0xFFFF); w.setU8(at + field, d >> 16); return from; };
    if (f === 1) w.setU32(at + 2, layerRun(v.getUint32(p + 2), v.getUint8(p + 1)));
    if (f === 10) w.setU16(at + 4, to(v.getUint16(p + 4)));
    if (f === 11) w.setU16(at + 1, to(v.getUint16(p + 1)));
    if (f >= 4 && f <= 9) {
      const line = sub(1, p + u24(v, p + 1)); const n = v.getUint16(line + 1);
      if (!varies) w.bytes(colr.subarray(line, line + 3 + n * (f % 2 ? 10 : 6)));
      else {
        w.bytes(colr.subarray(line, line + 3));
        for (let i = 0; i < n; i++) { // a stop: its place, its colour, its opacity; the first and the last vary
          const s = line + 3 + i * 10; const to2 = w.pos; w.bytes(colr.subarray(s, s + (still ? 6 : 10)));
          const a = settle(s, to2, 1, 2, s + 6); const b = settle(s + 4, to2 + 4, 1, 2, s + 6, 1);
          if (!still) goOn(to2 + 6, a === FIXED ? FIXED : [...a, ...b]);
        }
      }
    }
    if (f === 12 || f === 13) { const m = sub(4, p + u24(v, p + 4)); const to2 = w.pos; w.bytes(colr.subarray(m, m + (f === 13 && !still ? 28 : 24))); if (varies) { const spots = settle(m, to2, 6, 4, m + 24); if (!still) goOn(to2 + 24, spots); } }
    childrenAt(f).forEach(field => copy(sub(field, p + u24(v, p + field))));
  };
  if (paints.length) {
    const base = w.pos; w.setU32(14, base); w.u32(paints.length);
    const rec = paints.map(([g]) => { w.u16(g); const at = w.pos; w.u32(0); return at; });
    paints.forEach(([, p], i) => { w.setU32(rec[i], w.pos - base); copy(p); });
  }
  if (wanted.length) {
    // a layer can itself be a run of layers, so the paints are written before the list that counts them
    const at = []; for (let i = 0; i < wanted.length; i++) { at.push(w.pos); copy(wanted[i]); }
    const size = 4 + at.length * 4; const body = w.toBytes(); const from = at[0];
    const shifted = new Writer(body.length + size); shifted.bytes(body.subarray(0, from)); shifted.u32(at.length); at.forEach(p => shifted.u32(p - from + size)); shifted.bytes(body.subarray(from));
    shifted.setU32(18, from);
    w = shifted;
    return finish(shifted);
  }
  return finish(w);

  function finish(out) {
    if (clips) {
      const list = []; // glyph ids keep their order, so the kept part of a run is still one run
      const kin = [...ids].sort((a, b) => a[0] - b[0]);
      for (let i = 0, n = v.getUint32(clips + 1); i < n; i++) {
        const at = clips + 5 + i * 7; const s = v.getUint16(at); const e = v.getUint16(at + 2);
        const inside = kin.filter(([g]) => g >= s && g <= e);
        if (inside.length) list.push({ s: inside[0][1], e: inside[inside.length - 1][1], box: clips + u24(v, at + 4) });
      }
      if (list.length) {
        const base = out.pos; out.setU32(22, base); out.u8(1).u32(list.length);
        const rec = list.map(c => { out.u16(c.s).u16(c.e); const at = out.pos; out.u24(0); return at; });
        list.forEach((c, i) => { const d = out.pos - base; out.setU8(rec[i], d >> 16); out.setU16(rec[i] + 1, d & 0xFFFF); 
          const varies = v.getUint8(c.box) === 2; const at = out.pos; out.bytes(colr.subarray(c.box, c.box + (varies && (!vary || vary.store) ? 13 : 9)));
          if (!vary || !varies) return;
          const spots = settle(c.box + 1, at + 1, 4, 2, c.box + 9); if (vary.store) goOn(at + 9, spots); else out.setU8(at, 1);
        });
      }
    }
    if (vary) {
      if (!vary.store || !entries.length) return out.toBytes();
      // entries of four bytes: which set, which row in it (none: 0xFFFF twice)
      out.pad(4); out.setU32(26, out.pos); out.u8(1).u8(0x3F).u32(entries.length); entries.forEach((e) => { const [outer, inner] = e || [0xFFFF, 0xFFFF]; out.u16(outer).u16(inner); });
      out.pad(4); out.setU32(30, out.pos); out.bytes(vary.store);
      return out.toBytes();
    }
    [[varMap, 26], [varStore, 30]].forEach(([from, field]) => { if (from) { out.pad(4); out.setU32(field, out.pos); out.bytes(colr.subarray(from)); } });
    return out.toBytes();
  }
};
