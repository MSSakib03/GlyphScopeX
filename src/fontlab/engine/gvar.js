// gvar: per-glyph variation data. Read into raw per-glyph blobs (kept as they are unless the
// glyph changes), decode to full delta lists, encode again, and write the table.

import { Reader, Writer } from './binary';

const EMBEDDED_PEAK = 0x8000; const INTERMEDIATE = 0x4000; const PRIVATE_POINTS = 0x2000; const SHARED_POINTS = 0x8000;

export const readGvar = (bytes) => {
  const r = new Reader(bytes);
  r.u16(); r.u16();
  const axisCount = r.u16(); const sharedCount = r.u16(); const sharedOffset = r.u32();
  const glyphCount = r.u16(); const flags = r.u16(); const dataOffset = r.u32();
  const offsets = [];
  for (let i = 0; i <= glyphCount; i++) offsets.push(flags & 1 ? r.u32() : r.u16() * 2);
  const shared = [];
  for (let i = 0; i < sharedCount; i++) {
    const t = []; for (let a = 0; a < axisCount; a++) t.push(r.i16At(sharedOffset + (i * axisCount + a) * 2) / 16384);
    shared.push(t);
  }
  const glyphs = [];
  for (let i = 0; i < glyphCount; i++) {
    const s = dataOffset + offsets[i]; const e = dataOffset + offsets[i + 1];
    glyphs.push(e > s && e <= bytes.length ? bytes.slice(s, e) : null);
  }
  return { axisCount, shared, glyphs };
};

export const writeGvar = ({ axisCount, shared, glyphs }) => {
  const sharedSize = shared.length * axisCount * 2;
  const total = glyphs.reduce((s, g) => s + (g ? g.length + (g.length & 1) : 0), 0);
  const long = total > 0x1FFFE;
  const headerSize = 20 + (glyphs.length + 1) * (long ? 4 : 2);
  const w = new Writer(headerSize + sharedSize + total + 4);
  w.u16(1).u16(0).u16(axisCount).u16(shared.length).u32(headerSize).u16(glyphs.length).u16(long ? 1 : 0).u32(headerSize + sharedSize);
  let at = 0;
  glyphs.forEach(g => { if (long) w.u32(at); else w.u16(at / 2); at += g ? g.length + (g.length & 1) : 0; });
  if (long) w.u32(at); else w.u16(at / 2);
  shared.forEach(t => t.forEach(v => w.f2dot14(v)));
  glyphs.forEach(g => { if (g) { w.bytes(g); if (g.length & 1) w.u8(0); } });
  return w.toBytes();
};

const readPoints = (r) => {
  let n = r.u8();
  if (n & 0x80) n = ((n & 0x7F) << 8) | r.u8();
  if (n === 0) return null; // all points
  const pts = []; let last = 0;
  while (pts.length < n) {
    const ctl = r.u8(); const count = (ctl & 0x7F) + 1; const words = ctl & 0x80;
    for (let i = 0; i < count && pts.length < n; i++) { last += words ? r.u16() : r.u8(); pts.push(last); }
  }
  return pts;
};

const readDeltas = (r, n) => {
  const out = [];
  while (out.length < n) {
    const ctl = r.u8(); const count = (ctl & 0x3F) + 1;
    for (let i = 0; i < count && out.length < n; i++) out.push(ctl & 0x80 ? 0 : ctl & 0x40 ? r.i16() : r.i8());
  }
  return out;
};

/**
 * Decode one glyph's variation data.
 * @returns {{ peak: number[], start?: number[], end?: number[], points: number[]|null, x: number[], y: number[] }[]}
 */
export const decodeGlyphVariations = (data, axisCount, shared) => {
  if (!data || data.length < 4) return [];
  const r = new Reader(data);
  const head = r.u16(); const count = head & 0x0FFF; const dataOffset = r.u16();
  const tuples = [];
  for (let i = 0; i < count; i++) {
    const size = r.u16(); const idx = r.u16();
    const t = { size, idx };
    if (idx & EMBEDDED_PEAK) { t.peak = []; for (let a = 0; a < axisCount; a++) t.peak.push(r.f2dot14()); }
    else t.peak = shared[idx & 0x0FFF] || new Array(axisCount).fill(0);
    if (idx & INTERMEDIATE) {
      t.start = []; t.end = [];
      for (let a = 0; a < axisCount; a++) t.start.push(r.f2dot14());
      for (let a = 0; a < axisCount; a++) t.end.push(r.f2dot14());
    }
    tuples.push(t);
  }
  const d = new Reader(data, dataOffset);
  const sharedPoints = head & SHARED_POINTS ? readPoints(d) : null;
  let at = d.pos;
  return tuples.map(t => {
    const tr = new Reader(data, at);
    const points = t.idx & PRIVATE_POINTS ? readPoints(tr) : sharedPoints;
    at += t.size;
    return { peak: t.peak, start: t.start, end: t.end, points, rest: tr };
  }).map(t => {
    const n = t.points ? t.points.length : -1;
    return { peak: t.peak, start: t.start, end: t.end, points: t.points, n, reader: t.rest };
  }).map(t => {
    // all points: the count is only known from the glyph, so read lazily with the caller's count
    return t;
  });
};

/**
 * Full per-point deltas (including the 4 phantom points) for each tuple.
 * @param {Uint8Array} data
 * @param {number} axisCount
 * @param {number[][]} shared
 * @param {number} pointCount   outline points (or components) + 4 phantom points
 * @param {{x:number,y:number}[]} coords  default coordinates of the outline points, for IUP
 * @param {number[]} contourEnds  last point index of each contour (empty for composites)
 */
export const expandGlyphVariations = (data, axisCount, shared, pointCount, coords, contourEnds) => {
  const tuples = decodeGlyphVariations(data, axisCount, shared);
  return tuples.map(t => {
    const n = t.points ? t.points.length : pointCount;
    const xs = readDeltas(t.reader, n); const ys = readDeltas(t.reader, n);
    let x = new Array(pointCount).fill(0); let y = new Array(pointCount).fill(0);
    if (!t.points) { for (let i = 0; i < pointCount; i++) { x[i] = xs[i] || 0; y[i] = ys[i] || 0; } }
    else {
      const touched = new Array(pointCount).fill(false);
      t.points.forEach((p, i) => { if (p < pointCount) { x[p] += xs[i]; y[p] += ys[i]; touched[p] = true; } });
      if (contourEnds.length) ({ x, y } = iup(x, y, touched, coords, contourEnds));
    }
    return { peak: t.peak, start: t.start, end: t.end, x, y };
  });
};

/**
 * The data of a glyph whose points were moved one by one, from contours `was` to `now`: a point that the data leaves out goes
 * by where it lies between others, so it would move otherwise in the other styles. Every point gets the move it had.
 */
export const settledVariations = (data, { axisCount, shared }, was, now) => {
  const a = was.flat(); const b = now.flat(); const [dx, dy] = a.length && a.length === b.length ? [b[0].x - a[0].x, b[0].y - a[0].y] : [0, 0];
  if (a.length !== b.length || b.every((p, i) => p.x - a[i].x === dx && p.y - a[i].y === dy)) return data;
  try {
    if (decodeGlyphVariations(data, axisCount, shared).every(t => !t.points)) return data;
    let e = -1; return encodeGlyphVariations(expandGlyphVariations(data, axisCount, shared, a.length + 4, a, was.map(c => (e += c.length)))) || data;
  } catch { return data; } // damaged: as it is
};

// Interpolate untouched points (OpenType "IUP")
const iup = (x, y, touched, coords, ends) => {
  const nx = x.slice(); const ny = y.slice();
  let start = 0;
  ends.forEach(end => {
    const idx = []; for (let i = start; i <= end; i++) if (touched[i]) idx.push(i);
    if (idx.length === 0) { start = end + 1; return; }
    if (idx.length === 1) {
      for (let i = start; i <= end; i++) if (!touched[i]) { nx[i] = x[idx[0]]; ny[i] = y[idx[0]]; }
      start = end + 1; return;
    }
    for (let k = 0; k < idx.length; k++) {
      const a = idx[k]; const b = idx[(k + 1) % idx.length];
      let i = a + 1;
      const len = end - start + 1;
      const wrap = (v) => (v > end ? v - len : v);
      for (i = wrap(a + 1); i !== b; i = wrap(i + 1)) {
        [['x', nx, x], ['y', ny, y]].forEach(([axis, out, d]) => {
          const c1 = coords[a][axis]; const c2 = coords[b][axis]; const ci = coords[i][axis];
          const d1 = d[a]; const d2 = d[b];
          if (c1 === c2) out[i] = d1 === d2 ? d1 : 0;
          else {
            const lo = Math.min(c1, c2); const hi = Math.max(c1, c2);
            const dl = c1 < c2 ? d1 : d2; const dh = c1 < c2 ? d2 : d1;
            if (ci <= lo) out[i] = dl; else if (ci >= hi) out[i] = dh;
            else out[i] = dl + ((ci - lo) / (hi - lo)) * (dh - dl);
          }
        });
      }
    }
    start = end + 1;
  });
  return { x: nx, y: ny };
};

/**
 * How each point of a glyph moves, its parts drawn out as plain contours.
 * @returns {{ n: number, tuples: Map<string, { peak, start, end, x, y }> }} n outline points; the 4 phantom points come last
 */
export const flatDeltas = (p, gid) => {
  const { axisCount, shared } = p.gvarInfo;
  const flat = (id, depth) => {
    const g = p.glyphs[id]; const parts = depth < 16 ? g?.components || [] : [];
    if (!g) return { n: 0, tuples: new Map() };
    const own = (coords, ends) => (g.vars ? expandGlyphVariations(g.vars, axisCount, shared, coords.length + 4, coords, ends) : []);
    const tuples = new Map();
    const at = (t, n) => { const k = JSON.stringify([t.peak, t.start, t.end]); if (!tuples.has(k)) tuples.set(k, { peak: t.peak, start: t.start, end: t.end, x: new Array(n + 4).fill(0), y: new Array(n + 4).fill(0) }); return tuples.get(k); };
    if (!parts.length) {
      const coords = g.contours.flat(); let e = -1;
      own(coords, g.contours.map(c => (e += c.length))).forEach(t => { const o = at(t, coords.length); t.x.forEach((v, i) => { o.x[i] += v; o.y[i] += t.y[i]; }); });
      return { n: coords.length, tuples };
    }
    const subs = parts.map(c => flat(c.glyph, depth + 1));
    const n = subs.reduce((s, b) => s + b.n, 0); const starts = []; let from = 0;
    subs.forEach((b, i) => {
      const { a, b: bb, c, d } = parts[i]; starts.push(from);
      b.tuples.forEach(t => { const o = at(t, n); for (let k = 0; k < b.n; k++) { o.x[from + k] += a * t.x[k] + c * t.y[k]; o.y[from + k] += bb * t.x[k] + d * t.y[k]; } });
      from += b.n;
    });
    own(parts.map(c => ({ x: c.dx, y: c.dy })), []).forEach(t => {
      const o = at(t, n);
      parts.forEach((c, i) => { for (let k = 0; k < subs[i].n; k++) { o.x[starts[i] + k] += t.x[i]; o.y[starts[i] + k] += t.y[i]; } });
      for (let k = 0; k < 4; k++) { o.x[n + k] += t.x[parts.length + k]; o.y[n + k] += t.y[parts.length + k]; }
    });
    return { n, tuples };
  };
  return flat(gid, 0);
};
/** The variation data of a glyph built from parts, once it is drawn out as plain contours. `turned`: which of them run the other way round then (their first point stays first). */
export const flattenVariations = (p, gid, turned = []) => {
  if (!p.gvarInfo) return null;
  const tuples = [...flatDeltas(p, gid).tuples.values()];
  if (turned.some(Boolean)) {
    const order = []; let k = 0;
    const count = (id, depth = 0) => { const g = p.glyphs[id]; if (g?.components?.length && depth < 16) g.components.forEach(c => count(c.glyph, depth + 1)); else (g?.contours || []).forEach((c) => { const own = c.map((_, i) => order.length + i); order.push(...(turned[k++] && own.length > 1 ? [own[0], ...own.slice(1).reverse()] : own)); }); };
    count(gid);
    tuples.forEach((t) => { ['x', 'y'].forEach((ax) => { t[ax] = [...order.map(i => t[ax][i]), ...t[ax].slice(order.length)]; }); });
  }
  return encodeGlyphVariations(tuples);
};

const packDeltas = (w, values) => {
  const v = values.map(n => Math.round(n));
  for (let i = 0; i < v.length;) {
    if (v[i] === 0) {
      let n = 0; while (i + n < v.length && v[i + n] === 0 && n < 64) n++;
      w.u8(0x80 | (n - 1)); i += n; continue;
    }
    const small = (x) => x >= -128 && x <= 127;
    if (small(v[i])) {
      let n = 0; while (i + n < v.length && v[i + n] !== 0 && small(v[i + n]) && n < 64) n++;
      w.u8(n - 1); for (let k = 0; k < n; k++) w.i8(v[i + k]); i += n; continue;
    }
    let n = 0; while (i + n < v.length && v[i + n] !== 0 && !small(v[i + n]) && n < 64) n++;
    w.u8(0x40 | (n - 1)); for (let k = 0; k < n; k++) w.i16(v[i + k]); i += n;
  }
};

/** Encode tuples (full delta lists, every point explicit). */
export const encodeGlyphVariations = (tuples) => {
  const live = tuples.filter(t => t.x.some(v => Math.round(v) !== 0) || t.y.some(v => Math.round(v) !== 0));
  if (!live.length) return null;
  const headers = new Writer(64); const body = new Writer(256);
  live.forEach(t => {
    const data = new Writer(t.x.length * 2 + 8);
    data.u8(0); // point numbers: all points
    packDeltas(data, t.x); packDeltas(data, t.y);
    const bytes = data.toBytes();
    let idx = EMBEDDED_PEAK | PRIVATE_POINTS;
    if (t.start) idx |= INTERMEDIATE;
    headers.u16(bytes.length).u16(idx);
    t.peak.forEach(v => headers.f2dot14(v));
    if (t.start) { t.start.forEach(v => headers.f2dot14(v)); t.end.forEach(v => headers.f2dot14(v)); }
    body.bytes(bytes);
  });
  const w = new Writer(4 + headers.length + body.length);
  w.u16(live.length).u16(4 + headers.length).bytes(headers.toBytes()).bytes(body.toBytes());
  return w.toBytes();
};
