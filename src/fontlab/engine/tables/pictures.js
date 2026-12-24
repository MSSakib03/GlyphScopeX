// Pictures of glyphs in a font cut down to some of its glyphs: sbix (Apple), CBDT with CBLC
// (Google) and SVG. Each goes by glyph number, so it is written again for the new numbers.
// `ids` everywhere: old glyph id → new one, for the kept glyphs.

import { Writer } from '../binary';

const viewOf = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);

/** @param {number} count  how many glyphs the new font has  @returns {Uint8Array|null} null when no kept glyph has a picture */
export const subsetSbix = (bytes, ids, count) => {
  const v = viewOf(bytes); const back = new Map([...ids].map(([a, b]) => [b, a]));
  const starts = Array.from({ length: v.getUint32(4) }, (_, i) => v.getUint32(8 + i * 4));
  const w = new Writer(4096); let any = false;
  w.bytes(bytes.subarray(0, 8)); starts.forEach(() => w.u32(0));
  starts.forEach((s, i) => {
    const have = v.getUint32(s + 4) / 4 - 2; // every strike lists an offset for each glyph of the old font
    const picture = (g, depth = 0) => {
      if (g === undefined || g >= have) return null;
      const a = v.getUint32(s + 4 + g * 4); const b = v.getUint32(s + 8 + g * 4);
      if (b <= a + 8 || s + b > bytes.length) return null;
      const d = bytes.subarray(s + a, s + b);
      // "the same picture as glyph N": the picture itself, since N may be gone
      return String.fromCharCode(...d.subarray(4, 8)) === 'dupe' ? (depth < 4 ? picture((d[8] << 8) | d[9], depth + 1) : null) : d;
    };
    w.pad(4); const at = w.pos; w.setU32(8 + i * 4, at); w.bytes(bytes.subarray(s, s + 4));
    const list = w.pos; for (let g = 0; g <= count; g++) w.u32(0);
    for (let g = 0; g < count; g++) { w.setU32(list + g * 4, w.pos - at); const d = picture(back.get(g)); if (d) { w.bytes(d); any = true; } }
    w.setU32(list + count * 4, w.pos - at);
  });
  return any ? w.toBytes() : null;
};

/** The pictures one size of a CBLC table lists: { gid, format, metrics (when they stand in the index), data }. */
const picturesOf = (v, cblc, cbdt, strike) => {
  const out = []; const arr = v.getUint32(strike);
  for (let k = 0, n = v.getUint32(strike + 8); k < n; k++) {
    const first = v.getUint16(arr + k * 8); const last = v.getUint16(arr + k * 8 + 2); const st = arr + v.getUint32(arr + k * 8 + 4);
    const index = v.getUint16(st); const format = v.getUint16(st + 2); const base = v.getUint32(st + 4);
    const put = (gid, a, b, metrics = null) => { if (b > a && base + b <= cbdt.length) out.push({ gid, format, metrics, data: cbdt.subarray(base + a, base + b) }); };
    if (index === 1) for (let g = first; g <= last; g++) put(g, v.getUint32(st + 8 + (g - first) * 4), v.getUint32(st + 12 + (g - first) * 4));
    else if (index === 3) for (let g = first; g <= last; g++) put(g, v.getUint16(st + 8 + (g - first) * 2), v.getUint16(st + 10 + (g - first) * 2));
    else if (index === 4) for (let i = 0, m = v.getUint32(st + 8); i < m; i++) put(v.getUint16(st + 12 + i * 4), v.getUint16(st + 14 + i * 4), v.getUint16(st + 18 + i * 4));
    else if (index === 2 || index === 5) {
      const size = v.getUint32(st + 8); const metrics = cblc.subarray(st + 12, st + 20);
      if (index === 2) for (let g = first; g <= last; g++) put(g, (g - first) * size, (g - first + 1) * size, metrics);
      else for (let i = 0, m = v.getUint32(st + 20); i < m; i++) put(v.getUint16(st + 24 + i * 2), i * size, (i + 1) * size, metrics);
    }
  }
  return out;
};

/** @returns {{ CBLC: Uint8Array, CBDT: Uint8Array }|null} null when no kept glyph has a picture */
export const subsetCbdt = (cblc, cbdt, ids) => {
  const v = viewOf(cblc); const strikes = [];
  for (let i = 0, n = v.getUint32(4); i < n; i++) {
    const at = 8 + i * 48;
    const list = picturesOf(v, cblc, cbdt, at).filter(x => ids.has(x.gid)).map(x => ({ ...x, gid: ids.get(x.gid) })).sort((a, b) => a.gid - b.gid);
    if (list.length) strikes.push({ at, list });
  }
  if (!strikes.length) return null;
  const data = new Writer(4096); data.bytes(cbdt.subarray(0, 4));
  const w = new Writer(4096); w.bytes(cblc.subarray(0, 4)).u32(strikes.length);
  const heads = strikes.map(({ at }) => { const p = w.pos; w.bytes(cblc.subarray(at, at + 48)); return p; });
  strikes.forEach(({ list }, i) => {
    // glyphs in a row whose pictures are of one kind share a list
    const runs = []; const kin = (a, b) => b.gid === a.gid + 1 && a.format === b.format && !a.metrics === !b.metrics && (!a.metrics || (a.data.length === b.data.length && a.metrics.every((x, k) => x === b.metrics[k])));
    list.forEach((x) => { const run = runs[runs.length - 1]; if (run && kin(run[run.length - 1], x)) run.push(x); else runs.push([x]); });
    const arr = w.pos; const rec = runs.map((run) => { w.u16(run[0].gid).u16(run[run.length - 1].gid); const p = w.pos; w.u32(0); return p; });
    runs.forEach((run, k) => {
      w.pad(4); w.setU32(rec[k], w.pos - arr);
      w.u16(run[0].metrics ? 2 : 1).u16(run[0].format).u32(data.pos);
      if (run[0].metrics) w.u32(run[0].data.length).bytes(run[0].metrics);
      else { let end = 0; w.u32(0); run.forEach((x) => { end += x.data.length; w.u32(end); }); }
      run.forEach(x => data.bytes(x.data));
    });
    w.setU32(heads[i], arr); w.setU32(heads[i] + 4, w.pos - arr); w.setU32(heads[i] + 8, runs.length);
    w.setU16(heads[i] + 40, list[0].gid); w.setU16(heads[i] + 42, list[list.length - 1].gid);
  });
  return { CBLC: w.toBytes(), CBDT: data.toBytes() };
};

const through = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());

/** @returns {Promise<Uint8Array|null>} null when no kept glyph has a drawing */
export const subsetSvg = async (bytes, ids) => {
  const v = viewOf(bytes); const list = v.getUint32(2); const docs = new Map(); const recs = [];
  for (let i = 0, n = v.getUint16(list); i < n; i++) {
    const at = list + 2 + i * 12; const start = list + v.getUint32(at + 4); const key = `${start}:${v.getUint32(at + 8)}`;
    const kept = []; for (let g = v.getUint16(at); g <= v.getUint16(at + 2); g++) if (ids.has(g)) kept.push(ids.get(g));
    if (!kept.length) continue;
    docs.set(key, bytes.subarray(start, start + v.getUint32(at + 8)));
    kept.sort((a, b) => a - b).forEach((g) => { const last = recs[recs.length - 1]; if (last?.key === key && last.end === g - 1) last.end = g; else recs.push({ start: g, end: g, key }); });
  }
  if (!recs.length) return null;
  for (const [key, doc] of docs) {
    const zipped = doc[0] === 0x1F && doc[1] === 0x8B;
    const text = new TextDecoder().decode(zipped ? await through(doc, new DecompressionStream('gzip')) : doc);
    // a drawing is found by its id; those of glyphs that are gone make way for the new numbers
    const named = new TextEncoder().encode(text.replace(/(\bid\s*=\s*["']|#)glyph(\d+)(?!\w)/g, (_, before, g) => `${before}${ids.has(+g) ? `glyph${ids.get(+g)}` : `gone${g}`}`));
    docs.set(key, zipped ? await through(named, new CompressionStream('gzip')) : named);
  }
  recs.sort((a, b) => a.start - b.start);
  const w = new Writer(4096); w.u16(0).u32(10).u32(0).u16(recs.length);
  let at = 2 + recs.length * 12; const placed = new Map(); docs.forEach((d, key) => { placed.set(key, at); at += d.length; });
  recs.forEach(r => w.u16(r.start).u16(r.end).u32(placed.get(r.key)).u32(docs.get(r.key).length));
  docs.forEach(d => w.bytes(d));
  return w.toBytes();
};
