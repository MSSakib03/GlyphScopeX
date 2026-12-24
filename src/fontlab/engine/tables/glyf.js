// glyf/loca: TrueType outlines as plain data.
//
// Simple glyph:    { contours: [[{ x, y, on }]], components: [], instructions, overlap }
// Composite glyph: { contours: [], components: [{ glyph, dx, dy, a, b, c, d, flags, match }], instructions }
// A component maps x' = a·x + c·y + dx, y' = b·x + d·y + dy. `match` holds point numbers when the
// component is placed by matching points instead of an offset (rare; kept as is).

import { Reader, Writer } from '../binary';

const ON = 0x01; const XS = 0x02; const YS = 0x04; const REP = 0x08; const XP = 0x10; const YP = 0x20; const OVERLAP = 0x40;
// composite flags
const C_WORDS = 0x0001; const C_XY = 0x0002; const C_ROUND = 0x0004; const C_SCALE = 0x0008; const C_MORE = 0x0020;
const C_XYSCALE = 0x0040; const C_2X2 = 0x0080; const C_INSTR = 0x0100; const C_KEEP = 0x0200 | 0x0400 | 0x0800 | 0x1000 | C_ROUND;

export const emptyGlyph = () => ({ contours: [], components: [], instructions: null });

export const readLoca = (bytes, numGlyphs, longFormat) => {
  const r = new Reader(bytes);
  const out = [];
  for (let i = 0; i <= numGlyphs; i++) {
    if (longFormat) out.push(r.pos + 4 <= bytes.length ? r.u32() : out[out.length - 1] || 0);
    else out.push(r.pos + 2 <= bytes.length ? r.u16() * 2 : out[out.length - 1] || 0);
  }
  return out;
};

export const parseGlyph = (data) => {
  if (!data || data.length < 10) return emptyGlyph();
  const r = new Reader(data);
  const n = r.i16();
  const headerXMin = r.i16();
  r.skip(4);
  const headerYMax = r.i16();
  if (n >= 0) {
    const ends = [];
    for (let i = 0; i < n; i++) ends.push(r.u16());
    const il = r.u16();
    const instructions = il ? data.slice(r.pos, r.pos + il) : null;
    r.skip(il);
    const count = n ? ends[n - 1] + 1 : 0;
    const flags = new Uint8Array(count);
    for (let i = 0; i < count;) {
      const f = r.u8(); flags[i++] = f;
      if (f & REP) { let k = r.u8(); while (k-- > 0 && i < count) flags[i++] = f; }
    }
    const xs = new Array(count); const ys = new Array(count);
    let v = 0;
    for (let i = 0; i < count; i++) {
      const f = flags[i];
      if (f & XS) v += (f & XP) ? r.u8() : -r.u8(); else if (!(f & XP)) v += r.i16();
      xs[i] = v;
    }
    v = 0;
    for (let i = 0; i < count; i++) {
      const f = flags[i];
      if (f & YS) v += (f & YP) ? r.u8() : -r.u8(); else if (!(f & YP)) v += r.i16();
      ys[i] = v;
    }
    const contours = [];
    let start = 0;
    ends.forEach(end => {
      const c = [];
      for (let i = start; i <= end && i < count; i++) c.push({ x: xs[i], y: ys[i], on: !!(flags[i] & ON) });
      contours.push(c);
      start = end + 1;
    });
    return { contours, components: [], instructions, overlap: count > 0 && !!(flags[0] & OVERLAP), headerXMin, headerYMax };
  }
  const components = [];
  let flags; let hasInstr = false;
  do {
    flags = r.u16();
    const glyph = r.u16();
    let a1; let a2;
    if (flags & C_WORDS) { if (flags & C_XY) { a1 = r.i16(); a2 = r.i16(); } else { a1 = r.u16(); a2 = r.u16(); } }
    else if (flags & C_XY) { a1 = r.i8(); a2 = r.i8(); } else { a1 = r.u8(); a2 = r.u8(); }
    let a = 1; let b = 0; let c = 0; let d = 1;
    if (flags & C_SCALE) { a = d = r.f2dot14(); }
    else if (flags & C_XYSCALE) { a = r.f2dot14(); d = r.f2dot14(); }
    else if (flags & C_2X2) { a = r.f2dot14(); b = r.f2dot14(); c = r.f2dot14(); d = r.f2dot14(); }
    const comp = { glyph, dx: 0, dy: 0, a, b, c, d, flags: flags & C_KEEP };
    if (flags & C_XY) { comp.dx = a1; comp.dy = a2; } else comp.match = [a1, a2];
    if (flags & C_INSTR) hasInstr = true;
    components.push(comp);
  } while (flags & C_MORE);
  let instructions = null;
  if (hasInstr && r.pos + 2 <= data.length) {
    const il = r.u16();
    instructions = il ? data.slice(r.pos, r.pos + il) : null;
  }
  return { contours: [], components, instructions, headerXMin, headerYMax };
};

const fits8 = (v) => v >= -128 && v <= 127;

/** @returns {Uint8Array} glyph record (empty for an empty glyph); bbox as given. */
export const writeGlyph = (glyph, bbox) => {
  const { contours = [], components = [] } = glyph;
  if (components.length) {
    const w = new Writer(64);
    w.i16(-1).i16(bbox.xMin).i16(bbox.yMin).i16(bbox.xMax).i16(bbox.yMax);
    components.forEach((comp, i) => {
      let flags = comp.flags & C_KEEP;
      const xy = !comp.match;
      const a1 = xy ? Math.round(comp.dx) : comp.match[0];
      const a2 = xy ? Math.round(comp.dy) : comp.match[1];
      if (xy) flags |= C_XY;
      if (xy ? !(fits8(a1) && fits8(a2)) : (a1 > 255 || a2 > 255)) flags |= C_WORDS;
      const { a, b, c, d } = comp;
      if (b !== 0 || c !== 0) flags |= C_2X2;
      else if (a !== d) flags |= C_XYSCALE;
      else if (a !== 1) flags |= C_SCALE;
      if (i < components.length - 1) flags |= C_MORE;
      if (i === components.length - 1 && glyph.instructions?.length) flags |= C_INSTR;
      w.u16(flags).u16(comp.glyph);
      if (flags & C_WORDS) { if (xy) { w.i16(a1).i16(a2); } else { w.u16(a1).u16(a2); } }
      else if (xy) w.i8(a1).i8(a2); else w.u8(a1).u8(a2);
      if (flags & C_2X2) w.f2dot14(a).f2dot14(b).f2dot14(c).f2dot14(d);
      else if (flags & C_XYSCALE) w.f2dot14(a).f2dot14(d);
      else if (flags & C_SCALE) w.f2dot14(a);
    });
    if (glyph.instructions?.length) w.u16(glyph.instructions.length).bytes(glyph.instructions);
    return w.pad(2).toBytes();
  }
  const pts = contours.flat();
  if (!pts.length) return new Uint8Array(0);
  const w = new Writer(16 + pts.length * 5);
  w.i16(contours.length).i16(bbox.xMin).i16(bbox.yMin).i16(bbox.xMax).i16(bbox.yMax);
  let end = -1;
  contours.forEach(c => { end += c.length; w.u16(end); });
  const instr = glyph.instructions || new Uint8Array(0);
  w.u16(instr.length).bytes(instr);
  const flags = []; const xb = new Writer(pts.length * 2); const yb = new Writer(pts.length * 2);
  let px = 0; let py = 0;
  pts.forEach((p, i) => {
    const x = Math.round(p.x); const y = Math.round(p.y);
    const dx = x - px; const dy = y - py; px = x; py = y;
    let f = p.on ? ON : 0;
    if (i === 0 && glyph.overlap) f |= OVERLAP;
    if (dx === 0) f |= XP; else if (dx >= -255 && dx <= 255) { f |= XS; if (dx > 0) f |= XP; xb.u8(Math.abs(dx)); } else xb.i16(dx);
    if (dy === 0) f |= YP; else if (dy >= -255 && dy <= 255) { f |= YS; if (dy > 0) f |= YP; yb.u8(Math.abs(dy)); } else yb.i16(dy);
    flags.push(f);
  });
  for (let i = 0; i < flags.length;) {
    const f = flags[i]; let n = 0;
    while (i + n + 1 < flags.length && flags[i + n + 1] === f && n < 255) n++;
    if (n > 0) { w.u8(f | REP).u8(n); i += n + 1; } else { w.u8(f); i++; }
  }
  w.bytes(xb.toBytes()).bytes(yb.toBytes());
  return w.pad(2).toBytes();
};

/** Build glyf and loca from glyph records. */
export const writeGlyfLoca = (records) => {
  const total = records.reduce((s, r) => s + r.length, 0);
  const long = total > 0x1FFFE;
  const glyf = new Writer(total + 4);
  const loca = new Writer((records.length + 1) * (long ? 4 : 2));
  records.forEach(rec => { if (long) loca.u32(glyf.pos); else loca.u16(glyf.pos / 2); glyf.bytes(rec); });
  if (long) loca.u32(glyf.pos); else loca.u16(glyf.pos / 2);
  if (!total) glyf.u8(0); // browsers refuse a table of no bytes
  return { glyf: glyf.toBytes(), loca: loca.toBytes(), longFormat: long };
};
