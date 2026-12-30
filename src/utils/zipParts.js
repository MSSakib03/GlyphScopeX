// ZIP files made and read a file at a time: what is done already is handed to the browser as a Blob, which it may keep on
// the disk, so a ZIP of many large projects never stands in memory as a whole. (For small ZIPs the app uses JSZip.)

import { breath } from '../fontlab/engine/pieces';
import { fileNameWithEnd } from './utils';

/** A file name no other file has yet (as Windows and macOS see it: large and small letters are the same, and so are the two ways to write é). */
export const freeName = (name, taken, end = '.gsx') => {
  const key = (s) => s.normalize('NFC').toLowerCase(); let out = fileNameWithEnd(name || 'project', end);
  for (let k = 2; taken.has(key(out)); k++) out = fileNameWithEnd(name || 'project', ` (${k})${end}`);
  taken.add(key(out)); return out;
};

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
/** The checksum of bytes, going on from that of the bytes before them. */
export const crc32 = (bytes, before = 0) => { let c = ~before; for (let i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8); return ~c >>> 0; };

const MOST = 0xFFFFFFFF; // bytes a ZIP of the plain kind can hold
const PIECE = 262144;
const through = (blob, stream) => new Response(blob.stream().pipeThrough(stream)).blob();
const canPack = () => { try { return !!new CompressionStream('deflate-raw'); } catch { return false; } };
const canUnpack = () => { try { return !!new DecompressionStream('deflate-raw'); } catch { return false; } };

/** A ZIP being made: `add` one file after another, then `end` gives the Blob. */
export const zipWriter = (when = new Date()) => {
  const parts = []; const list = []; let at = 0;
  const time = (when.getHours() << 11) | (when.getMinutes() << 5) | (when.getSeconds() >> 1);
  const date = (Math.max(0, when.getFullYear() - 1980) << 9) | ((when.getMonth() + 1) << 5) | when.getDate();
  const head = (f, central) => {
    const b = new DataView(new ArrayBuffer(central ? 46 : 30)); let i = 0; const u16 = (v) => { b.setUint16(i, v, true); i += 2; }; const u32 = (v) => { b.setUint32(i, v, true); i += 4; };
    u32(central ? 0x02014B50 : 0x04034B50); if (central) u16(20); u16(20); u16(0x0800); u16(f.method); u16(time); u16(date); u32(f.crc); u32(f.packed); u32(f.size); u16(f.name.length); u16(0);
    if (central) { u16(0); u16(0); u16(0); u32(0); u32(f.at); }
    return b.buffer;
  };
  return {
    /** @param pieces  the bytes of the file, in pieces (an async or a plain iterable of Uint8Array) */
    add: async (name, pieces) => {
      const blobs = []; let crc = 0; let size = 0;
      for await (const bytes of pieces) { crc = crc32(bytes, crc); size += bytes.length; blobs.push(new Blob([bytes])); }
      let data = new Blob(blobs); let method = 0;
      if (canPack()) { data = await through(data, new CompressionStream('deflate-raw')); method = 8; }
      const f = { name: new TextEncoder().encode(name), method, crc, size, packed: data.size, at };
      if (size > MOST || at + data.size + 65536 * (list.length + 2) > MOST) throw new Error('the ZIP would be too large');
      const top = head(f, false); parts.push(top, f.name, data); at += top.byteLength + f.name.length + data.size; list.push(f);
    },
    end: () => {
      const central = list.flatMap(f => [head(f, true), f.name]); const size = central.reduce((n, x) => n + x.byteLength, 0);
      const b = new DataView(new ArrayBuffer(22)); b.setUint32(0, 0x06054B50, true); b.setUint16(8, list.length, true); b.setUint16(10, list.length, true); b.setUint32(12, size, true); b.setUint32(16, at, true);
      return new Blob([...parts, ...central, b.buffer], { type: 'application/zip' });
    },
  };
};

/**
 * What a ZIP holds: [{ name, size, read }], where `read()` gives the bytes of that one file as a Blob.
 * Throws when the file is not a ZIP, was not copied to its end, or has a damaged list of its files. With `rescue` the files that
 * can still be found in it are given instead, and the list has `torn`: there may have been more.
 */
export const zipEntries = async (blob, { rescue = false } = {}) => {
  const tailAt = Math.max(0, blob.size - 65557); const tail = new DataView(await blob.slice(tailAt).arrayBuffer());
  let e = tail.byteLength - 22; while (e >= 0 && tail.getUint32(e, true) !== 0x06054B50) e--;
  const [count, size, from] = e < 0 ? [0, 0, 0] : [tail.getUint16(e + 10, true), tail.getUint32(e + 12, true), tail.getUint32(e + 16, true)];
  const whole = e >= 0 && from + size <= blob.size; if (!whole && !rescue) throw broken();
  const dir = new DataView(await blob.slice(from, whole ? from + size : from).arrayBuffer()); const out = []; let seen = 0;
  for (let i = 0; i + 46 <= dir.byteLength && dir.getUint32(i, true) === 0x02014B50; seen++) {
    const [method, crc, packed, full, n, x, c, at] = [dir.getUint16(i + 10, true), dir.getUint32(i + 16, true), dir.getUint32(i + 20, true), dir.getUint32(i + 24, true), dir.getUint16(i + 28, true), dir.getUint16(i + 30, true), dir.getUint16(i + 32, true), dir.getUint32(i + 42, true)];
    if (i + 46 + n > dir.byteLength) break;
    const name = new TextDecoder().decode(new Uint8Array(dir.buffer, i + 46, n)); i += 46 + n + x + c;
    if (!name.endsWith('/')) out.push({ name, size: full, read: reader(blob, { name, method, crc, packed, at }) });
  }
  if (whole && seen === count) return out;
  if (!rescue) throw broken();
  const found = await strewn(blob); const names = new Set(found.map(f => f.name));
  return Object.assign([...found, ...out.filter(f => !names.has(f.name))], { torn: true });
};

const broken = () => new Error('the ZIP is damaged or was not copied to its end');
/** The files of a ZIP one after another by the head each has of its own, as far as they can be followed. */
const strewn = async (blob) => {
  const out = [];
  for (let at = 0; ;) {
    const top = new DataView(await blob.slice(at, at + 30).arrayBuffer()); if (top.byteLength < 30 || top.getUint32(0, true) !== 0x04034B50 || top.getUint16(6, true) & 8) return out; // (bit 3: how long the file is stands behind it)
    const [method, crc, packed, size, n, x] = [top.getUint16(8, true), top.getUint32(14, true), top.getUint32(18, true), top.getUint32(22, true), top.getUint16(26, true), top.getUint16(28, true)];
    const name = new TextDecoder().decode(await blob.slice(at + 30, at + 30 + n).arrayBuffer()); if (!name.endsWith('/')) out.push({ name, size, read: reader(blob, { name, method, crc, packed, at }) });
    at += 30 + n + x + packed;
  }
};
const reader = (blob, { name, method, crc, packed, at }) => async () => {
  const top = new DataView(await blob.slice(at, at + 30).arrayBuffer()); if (top.byteLength < 30 || top.getUint32(0, true) !== 0x04034B50) throw broken();
  const start = at + 30 + top.getUint16(26, true) + top.getUint16(28, true); let data = blob.slice(start, start + packed);
  if (method === 8) {
    if (canUnpack()) { try { data = await through(data, new DecompressionStream('deflate-raw')); } catch { throw broken(); } }
    else { const { default: JSZip } = await import('jszip'); const f = (await JSZip.loadAsync(await blob.arrayBuffer())).file(name); if (!f) throw broken(); data = await f.async('blob'); }
  } else if (method) throw new Error('the ZIP is packed in a way that can’t be read here');
  let sum = 0; for (let k = 0; k < data.size; k += PIECE) { sum = crc32(new Uint8Array(await data.slice(k, k + PIECE).arrayBuffer()), sum); await breath(); }
  if (sum !== crc) throw broken();
  return data;
};
