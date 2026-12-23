// COLR version 1: layers filled with gradients. The version 0 records stay in the table, so an app
// that knows only version 0 shows the same layers in plain colours.

import { Writer } from './binary';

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
  // BaseGlyphList: one PaintColrLayers for each glyph
  const base = w.pos; w.setU32(baseAt, base); w.u32(list.length);
  const rec = list.map((g) => { w.u16(g.gid); const at = w.pos; w.u32(0); return at; }); let first = 0;
  list.forEach((g, i) => { w.setU32(rec[i], w.pos - base); w.u8(1).u8(g.layers.length).u32(first); first += g.layers.length; });
  // LayerList: PaintGlyph over a solid colour or a gradient
  const top = w.pos; w.setU32(layersAt, top); const all = list.flatMap(g => g.layers); w.u32(all.length);
  const offs = all.map(() => { const at = w.pos; w.u32(0); return at; });
  all.forEach((l, i) => {
    w.setU32(offs[i], w.pos - top); w.u8(10).u24(6).u16(l.gid);
    if (!l.paint) { w.u8(2).u16(l.color).f2dot14(1); return; }
    const q = l.paint.line;
    if (l.paint.type === 'radial') w.u8(6).u24(16).i16(q.cx).i16(q.cy).u16(0).i16(q.cx).i16(q.cy).u16(Math.round(q.r));
    else w.u8(4).u24(16).i16(q.x0).i16(q.y0).i16(q.x1).i16(q.y1).i16(q.x0 - (q.y1 - q.y0)).i16(q.y0 + (q.x1 - q.x0));
    w.u8(0).u16(2).f2dot14(0).u16(l.color).f2dot14(1).f2dot14(1).u16(l.paint.to).f2dot14(1);
  });
  return w.toBytes();
};
