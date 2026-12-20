// name table: records as { platformID, encodingID, languageID, nameID, value } (value: string,
// or raw bytes for encodings that can't be decoded).

import { Reader, Writer } from '../binary';

const isUtf16 = (p, e) => p === 0 || (p === 3 && (e === 0 || e === 1 || e === 10));

const decodeUtf16 = (b) => {
  let s = '';
  for (let i = 0; i + 1 < b.length; i += 2) s += String.fromCharCode((b[i] << 8) | b[i + 1]);
  return s;
};

const encodeUtf16 = (s) => {
  const out = new Uint8Array(s.length * 2);
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); out[i * 2] = c >> 8; out[i * 2 + 1] = c & 0xFF; }
  return out;
};

export const readName = (bytes) => {
  const r = new Reader(bytes);
  r.u16();
  const count = r.u16();
  const storage = r.u16();
  const records = [];
  for (let i = 0; i < count; i++) {
    const platformID = r.u16(); const encodingID = r.u16(); const languageID = r.u16(); const nameID = r.u16();
    const length = r.u16(); const offset = r.u16();
    const start = storage + offset;
    if (start + length > bytes.length) continue;
    const raw = bytes.slice(start, start + length);
    let value;
    if (isUtf16(platformID, encodingID)) value = decodeUtf16(raw);
    else if (platformID === 1 && encodingID === 0) value = String.fromCharCode(...raw);
    else value = raw;
    records.push({ platformID, encodingID, languageID, nameID, value });
  }
  return records;
};

export const writeName = (records) => {
  const sorted = [...records].sort((a, b) => a.platformID - b.platformID || a.encodingID - b.encodingID || a.languageID - b.languageID || a.nameID - b.nameID);
  const blobs = sorted.map(rec => {
    if (rec.value instanceof Uint8Array) return rec.value;
    if (isUtf16(rec.platformID, rec.encodingID)) return encodeUtf16(rec.value);
    return Uint8Array.from(Array.from(rec.value, c => c.charCodeAt(0) & 0xFF));
  });
  const w = new Writer(6 + sorted.length * 12 + blobs.reduce((s, b) => s + b.length, 0));
  w.u16(0).u16(sorted.length).u16(6 + sorted.length * 12);
  const pool = []; const seen = new Map(); let size = 0;
  const offsets = blobs.map(b => {
    const key = b.join(',');
    if (seen.has(key)) return seen.get(key);
    seen.set(key, size); pool.push(b); size += b.length;
    return seen.get(key);
  });
  sorted.forEach((rec, i) => w.u16(rec.platformID).u16(rec.encodingID).u16(rec.languageID).u16(rec.nameID).u16(blobs[i].length).u16(offsets[i]));
  pool.forEach(b => w.bytes(b));
  return w.toBytes();
};

/** The best string for a name ID (Windows English first). */
export const getName = (records, nameID) => {
  const pick = (f) => records.find(r => r.nameID === nameID && typeof r.value === 'string' && f(r));
  return (pick(r => r.platformID === 3 && r.languageID === 0x409) || pick(r => r.platformID === 3) || pick(r => r.platformID === 0) || pick(() => true))?.value ?? '';
};

/**
 * Set a name everywhere it matters: the Windows English record (added when missing); other
 * Windows/Unicode records of that ID get the same text; Mac records of that ID are removed so
 * they can't disagree. An empty value removes the name.
 */
export const setName = (records, nameID, value) => {
  const rest = records.filter(r => !(r.nameID === nameID && (r.platformID === 1 || (r.platformID === 3 && r.languageID === 0x409))));
  if (!value) return rest.filter(r => r.nameID !== nameID || r.platformID === 3);
  const updated = rest.map(r => (r.nameID === nameID && typeof r.value === 'string' ? { ...r, value } : r));
  const encodingID = records.some(r => r.platformID === 3 && r.encodingID === 0) && !records.some(r => r.platformID === 3 && r.encodingID === 1) ? 0 : 1;
  updated.push({ platformID: 3, encodingID, languageID: 0x409, nameID, value });
  return updated;
};
