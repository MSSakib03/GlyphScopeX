// The sfnt container: the table directory around TrueType/OpenType tables.

import { Reader, Writer, tagOf } from './binary';

/**
 * Read the table directory of an sfnt font.
 * @param {ArrayBuffer|Uint8Array} data
 * @returns {{ flavor: number, tables: Map<string, Uint8Array> }}
 */
export const readSfnt = (data) => {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  if (bytes.byteLength < 12) throw new Error('This is not a font file.');
  const r = new Reader(bytes);
  const flavor = r.u32();
  if (![0x00010000, 0x4F54544F, 0x74727565].includes(flavor)) throw new Error('This is not a TrueType or OpenType font.');
  const count = r.u16();
  r.skip(6);
  const tables = new Map();
  for (let i = 0; i < count; i++) {
    const at = 12 + i * 16;
    if (at + 16 > bytes.byteLength) break;
    const tag = tagOf(bytes, at);
    const offset = r.u32At(at + 8);
    const length = r.u32At(at + 12);
    if (offset + length > bytes.byteLength) throw new Error(`The font's ${tag.trim()} table is cut off.`);
    tables.set(tag, bytes.subarray(offset, offset + length));
  }
  return { flavor, tables };
};

export const tableChecksum = (bytes) => {
  let sum = 0;
  const n = bytes.length;
  const full = n & ~3;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let i = 0; i < full; i += 4) sum = (sum + view.getUint32(i)) >>> 0;
  if (n > full) {
    let last = 0;
    for (let i = full; i < n; i++) last |= bytes[i] << (24 - (i - full) * 8);
    sum = (sum + (last >>> 0)) >>> 0;
  }
  return sum >>> 0;
};

// Order recommended by the OpenType spec for TrueType fonts (faster loading); others follow.
const ORDER = ['head', 'hhea', 'maxp', 'OS/2', 'hmtx', 'LTSH', 'VDMX', 'hdmx', 'cmap', 'fpgm', 'prep', 'cvt ', 'loca', 'glyf', 'kern', 'name', 'post', 'gasp', 'PCLT', 'DSIG'];

/**
 * Write an sfnt from tables. Fixes head.checkSumAdjustment.
 * @param {Map<string, Uint8Array>} tables
 * @param {number} [flavor]
 * @returns {ArrayBuffer}
 */
export const writeSfnt = (tables, flavor = 0x00010000) => {
  const tags = [...tables.keys()].sort();
  const n = tags.length;
  let pow = 1; let log = 0;
  while (pow * 2 <= n) { pow *= 2; log++; }
  const w = new Writer(12 + n * 16 + [...tables.values()].reduce((s, t) => s + t.length + 3, 0));
  w.u32(flavor).u16(n).u16(pow * 16).u16(log).u16(n * 16 - pow * 16);
  const dirAt = w.pos;
  for (let i = 0; i < n; i++) w.u32(0).u32(0).u32(0).u32(0);
  const order = [...ORDER.filter(t => tables.has(t)), ...tags.filter(t => !ORDER.includes(t))];
  const placed = new Map();
  let headAt = -1;
  for (const tag of order) {
    let data = tables.get(tag);
    if (tag === 'head') {
      data = data.slice();
      new DataView(data.buffer).setUint32(8, 0); // checkSumAdjustment is computed below
      headAt = w.pos;
    }
    placed.set(tag, { offset: w.pos, length: data.length, checksum: tableChecksum(data) });
    w.bytes(data).pad(4);
  }
  tags.forEach((tag, i) => {
    const p = placed.get(tag);
    const at = dirAt + i * 16;
    for (let k = 0; k < 4; k++) w.buf[at + k] = tag.charCodeAt(k);
    w.setU32(at + 4, p.checksum);
    w.setU32(at + 8, p.offset);
    w.setU32(at + 12, p.length);
  });
  const out = w.toBytes();
  if (headAt >= 0) {
    const adjust = (0xB1B0AFBA - tableChecksum(out)) >>> 0;
    new DataView(out.buffer).setUint32(headAt + 8, adjust);
  }
  return out.buffer;
};
