// The names inside a font file, read without the rest of it.
const fs = require('fs');

const SFNT = new Set([0x00010000, 0x4F54544F, 0x74727565]); // TrueType, OTTO, 'true'
const TTC = 0x74746366;

const utf16 = (b) => { let s = ''; for (let i = 0; i + 1 < b.length; i += 2) s += String.fromCharCode(b.readUInt16BE(i)); return s; };
const MOST_NAMES = 4 * 1024 * 1024; // bytes of names in one file: records may all point at the same long text
/** The records of a `name` table: [{ id, platform, language, value }]; none when they are too long to be meant. */
const readRecords = (t) => {
  if (t.length < 6) return [];
  const count = t.readUInt16BE(2); const from = t.readUInt16BE(4); const out = [];
  let sum = 0;
  for (let i = 0; i < count && 18 + i * 12 <= t.length; i++) {
    const r = 6 + i * 12; const [platform, , language, id, size, at] = [0, 2, 4, 6, 8, 10].map(o => t.readUInt16BE(r + o));
    const b = t.subarray(from + at, from + at + size); if (b.length < size) continue; sum += size; if (sum > MOST_NAMES) return [];
    out.push({ id, platform, language, value: (platform === 1 ? b.toString('latin1') : utf16(b)).replace(/\0/g, '') });
  }
  return out;
};
/** The best text for a name: Windows English, then any of Windows, then any. */
const pick = (records, id) => { const l = records.filter(r => r.id === id && r.value.trim()); return (l.find(r => r.platform === 3 && r.language === 0x409) || l.find(r => r.platform === 3) || l.find(r => r.platform === 0) || l[0])?.value.trim() || ''; };
const about = (records) => ({ family: pick(records, 16) || pick(records, 1), style: pick(records, 17) || pick(records, 2) || 'Regular', full: pick(records, 4), postscript: pick(records, 6), records });

/** Every font of a file (a collection has more than one): [{ family, style, full, postscript, records }]. `read(at, size)` gives bytes. Null when it is no font. */
const namesBy = async (read) => {
  const head = await read(0, 12); if (head.length < 12) return null;
  let starts = [0];
  if (head.readUInt32BE(0) === TTC) { const n = Math.min(head.readUInt32BE(8), 256); const list = await read(12, n * 4); starts = Array.from({ length: Math.floor(list.length / 4) }, (_, i) => list.readUInt32BE(i * 4)); }
  else if (!SFNT.has(head.readUInt32BE(0))) return null;
  const out = [];
  for (const start of starts) {
    const top = await read(start, 12); if (top.length < 12 || !SFNT.has(top.readUInt32BE(0))) return null;
    const dir = await read(start + 12, top.readUInt16BE(4) * 16); let names = [];
    for (let i = 0; i + 16 <= dir.length; i += 16) if (dir.toString('latin1', i, i + 4) === 'name') names = readRecords(await read(dir.readUInt32BE(i + 8), Math.min(dir.readUInt32BE(i + 12), 1 << 20)));
    out.push(about(names));
  }
  return out;
};
const namesInBytes = (bytes) => { const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength); return namesBy(async (at, size) => b.subarray(at, at + size)); };
const namesInFile = async (file) => {
  const h = await fs.promises.open(file, 'r');
  try { return await namesBy(async (at, size) => { const b = Buffer.alloc(size); let got = 0; while (got < size) { const { bytesRead } = await h.read(b, got, size - got, at + got); if (!bytesRead) break; got += bytesRead; } return b.subarray(0, got); }); }
  finally { await h.close(); }
};

module.exports = { namesInBytes, namesInFile };
