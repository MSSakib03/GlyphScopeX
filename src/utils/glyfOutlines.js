// TrueType outlines as browsers and HarfBuzz place them, read straight from the font file:
// the shift by left side bearing − xMin, and the outlines of a variable font at any axis position.
// (opentype.js leaves the shift out and gets the interpolation wrong for many glyphs.)

import { Reader } from '../fontlab/engine/binary';
import { readLoca, parseGlyph } from '../fontlab/engine/tables/glyf';
import { readGvar, expandGlyphVariations } from '../fontlab/engine/gvar';
import { readAvar } from '../fontlab/engine/varStore';

const USE_MY_METRICS = 0x0200; const SCALED_OFFSET = 0x0800; const UNSCALED_OFFSET = 0x1000;
const MAX_DEPTH = 16;

/** The tables needed, or null for a font without glyf outlines. */
export const readGlyfTables = (buffer) => {
  const v = new DataView(buffer);
  const table = new Map();
  for (let i = 0; i < v.getUint16(4); i++) {
    const r = 12 + i * 16;
    table.set(String.fromCharCode(...new Uint8Array(buffer, r, 4)), new Uint8Array(buffer, v.getUint32(r + 8), Math.min(v.getUint32(r + 12), buffer.byteLength - v.getUint32(r + 8))));
  }
  if (!['glyf', 'loca', 'head', 'maxp', 'hhea', 'hmtx'].every(t => table.has(t))) return null;
  const at = (tag, o) => new Reader(table.get(tag)).u16At(o);
  const count = at('maxp', 4);
  return { glyf: table.get('glyf'), loca: readLoca(table.get('loca'), count, at('head', 50) === 1), hmtx: new Reader(table.get('hmtx')), hMetrics: at('hhea', 34), count, gvarBytes: table.get('gvar'), avarBytes: table.get('avar') };
};

const recordOf = (t, gid) => t.glyf.subarray(t.loca[gid], t.loca[gid + 1]);
const metricsOf = ({ hmtx, hMetrics }, gid) => {
  const last = Math.min(gid, hMetrics - 1);
  const lsbAt = gid < hMetrics ? gid * 4 + 2 : hMetrics * 4 + (gid - hMetrics) * 2;
  return { advance: hmtx.u16At(last * 4), lsb: lsbAt + 2 <= hmtx.length ? hmtx.i16At(lsbAt) : null };
};
const xMinOf = (rec) => (rec.length >= 10 ? new Reader(rec).i16At(2) : 0);

/** How far right a glyph of the default style is drawn from where its points stand. */
export const glyfShift = (t, gid, depth = 0) => {
  const rec = recordOf(t, gid);
  if (rec.length < 10) return 0;
  // a part that lends the glyph its metrics lends it its bearing too
  if (new Reader(rec).i16At(0) < 0 && depth < MAX_DEPTH) {
    const lender = parseGlyph(rec).components.filter(c => c.flags & USE_MY_METRICS).pop();
    if (lender && lender.glyph < t.count) return glyfShift(t, lender.glyph, depth + 1);
  }
  const { lsb } = metricsOf(t, gid);
  return lsb === null ? 0 : lsb - xMinOf(rec);
};

const to2dot14 = (v) => Math.round(v * 16384) / 16384;
/** Axis values → the normalised position per axis, through avar. */
const normalise = (axes, coords, avar) => axes.map(({ tag, minValue: min, defaultValue: def, maxValue: max }, i) => {
  const v = Math.min(max, Math.max(min, coords[tag] ?? def));
  const n = to2dot14(v < def ? (v - def) / (def - min) : v > def ? (v - def) / (max - def) : 0);
  const map = avar?.[i];
  if (!map || map.length < 2) return n;
  const k = map.findIndex(([from]) => from >= n);
  if (k <= 0) return k < 0 ? map[map.length - 1][1] : map[0][1];
  const [a, A] = map[k - 1]; const [b, B] = map[k];
  return b === a ? B : to2dot14(A + ((n - a) / (b - a)) * (B - A));
});

/** How much of a tuple's deltas applies at a position. */
const share = ({ peak, start, end }, at) => {
  let s = 1;
  for (let i = 0; i < peak.length; i++) {
    const p = peak[i]; const v = at[i] ?? 0;
    if (!p || v === p) continue;
    const lo = start ? start[i] : Math.min(p, 0); const hi = end ? end[i] : Math.max(p, 0);
    if (start && (lo > p || p > hi || (lo < 0 && hi > 0))) continue; // not a valid region: the axis is left out
    if (v <= lo || v >= hi) return 0;
    s *= v < p ? (v - lo) / (p - lo) : (hi - v) / (hi - p);
  }
  return s;
};

/** Path commands (y up, font units) of contours made of on- and off-curve points. */
const commandsOf = (contours) => contours.flatMap((c) => {
  if (!c.length) return [];
  const mid = (p, q) => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, on: true });
  const first = c.findIndex(p => p.on);
  const pts = first >= 0 ? [...c.slice(first), ...c.slice(0, first)] : [mid(c[c.length - 1], c[0]), ...c];
  const out = [{ type: 'M', x: pts[0].x, y: pts[0].y }];
  for (let i = 1; i <= pts.length; i++) {
    const p = pts[i % pts.length];
    if (p.on) { if (i < pts.length) out.push({ type: 'L', x: p.x, y: p.y }); continue; }
    const next = pts[(i + 1) % pts.length];
    const to = next.on ? next : mid(p, next);
    out.push({ type: 'Q', x1: p.x, y1: p.y, x: to.x, y: to.y });
    if (next.on) i++;
  }
  out.push({ type: 'Z' });
  return out;
});

/**
 * Draws the glyphs of a variable font (glyf + gvar) at any axis position.
 * @returns {null | (gid: number, coords: object) => { commands: object[], advanceWidth: number, leftSideBearing: number }}
 */
export const glyfVariator = (t, axes) => {
  if (!t?.gvarBytes) return null;
  const gvar = readGvar(t.gvarBytes);
  if (gvar.axisCount !== axes.length) return null;
  const avar = t.avarBytes ? readAvar(t.avarBytes, axes.length) : null;

  const build = (gid, at, depth) => {
    const rec = gid < t.count ? recordOf(t, gid) : new Uint8Array(0);
    const { contours, components } = parseGlyph(rec);
    const { advance, lsb } = metricsOf(t, gid);
    const left = xMinOf(rec) - (lsb ?? xMinOf(rec));
    const own = components.length ? components.map(c => ({ x: c.dx, y: c.dy })) : contours.flat().map(p => ({ ...p }));
    // the four phantom points: left and right edge, top and bottom
    const pts = [...own, { x: left, y: 0 }, { x: left + advance, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }];
    const data = gvar.glyphs[gid];
    if (data) {
      let end = -1; const ends = components.length ? [] : contours.map(c => (end += c.length));
      const moves = expandGlyphVariations(data, gvar.axisCount, gvar.shared, pts.length, own.map(({ x, y }) => ({ x, y })), ends);
      moves.forEach((m) => { const s = share(m, at); if (s) pts.forEach((p, i) => { p.x += m.x[i] * s; p.y += m.y[i] * s; }); });
    }
    let edges = [pts[own.length].x, pts[own.length + 1].x];
    if (!components.length) { let i = 0; return { contours: contours.map(c => c.map(() => pts[i++])), edges }; }
    const all = [];
    if (depth < MAX_DEPTH) components.forEach((c, i) => {
      const part = build(c.glyph, at, depth + 1);
      if (c.flags & USE_MY_METRICS) ({ edges } = part);
      const turn = (p) => ({ x: c.a * p.x + c.c * p.y, y: c.b * p.x + c.d * p.y });
      let move = { x: pts[i].x, y: pts[i].y };
      if (c.match) { // placed by laying one of its points on one already there
        const to = all.flat()[c.match[0]]; const from = part.contours.flat()[c.match[1]];
        const f = from && turn(from);
        move = to && f ? { x: to.x - f.x, y: to.y - f.y } : { x: 0, y: 0 };
      } else if ((c.flags & SCALED_OFFSET) && !(c.flags & UNSCALED_OFFSET)) move = turn(move);
      part.contours.forEach(ct => all.push(ct.map((p) => { const q = turn(p); return { x: q.x + move.x, y: q.y + move.y, on: p.on }; })));
    });
    return { contours: all, edges };
  };

  let last = null; // the position asked for last, normalised
  return (gid, coords) => {
    if (last?.coords !== coords) last = { coords, at: normalise(axes, coords, avar) };
    const { contours, edges } = build(gid, last.at, 0);
    const moved = contours.map(c => c.map(p => ({ x: p.x - edges[0], y: p.y, on: p.on })));
    let xMin = Infinity; moved.forEach(c => c.forEach((p) => { if (p.x < xMin) xMin = p.x; }));
    return { commands: commandsOf(moved), advanceWidth: Math.round(edges[1] - edges[0]), leftSideBearing: Number.isFinite(xMin) ? Math.round(xMin) : 0 };
  };
};
