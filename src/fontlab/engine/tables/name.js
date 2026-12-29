// name table: records as { platformID, encodingID, languageID, nameID, value } (value: string,
// or raw bytes for encodings that can't be decoded).

import { Reader, Writer } from '../binary';

// The 256 characters of Mac Roman, the encoding of old Macintosh records and character maps
export const MAC_ROMAN = Array.from(new TextDecoder('macintosh').decode(Uint8Array.from({ length: 256 }, (_, i) => i)));
let macBytes = null;
const encodeMac = (s) => { macBytes ||= new Map(MAC_ROMAN.map((c, i) => [c, i])); return Uint8Array.from(Array.from(s), c => macBytes.get(c) ?? 0x3F); };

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
    else if (platformID === 1 && encodingID === 0) value = Array.from(raw, b => MAC_ROMAN[b]).join('');
    else value = raw;
    records.push({ platformID, encodingID, languageID, nameID, value });
  }
  return records;
};

/** The longest text a name record can hold: its length is written in 16 bits, two bytes a letter. */
export const MAX_NAME = 32767;
export const writeName = (records) => {
  // (languages told by a tag of their own, 0x8000 and up, need a list that this format of the table has not)
  const sorted = records.filter(r => r.languageID < 0x8000).sort((a, b) => a.platformID - b.platformID || a.encodingID - b.encodingID || a.languageID - b.languageID || a.nameID - b.nameID);
  const blobs = sorted.map(rec => {
    if (rec.value instanceof Uint8Array) return rec.value.subarray(0, 0xFFFF);
    if (isUtf16(rec.platformID, rec.encodingID)) return encodeUtf16(rec.value.slice(0, MAX_NAME));
    return encodeMac(rec.value).subarray(0, 0xFFFF);
  });
  const w = new Writer(6 + sorted.length * 12 + blobs.reduce((s, b) => s + b.length, 0));
  w.u16(0).u16(sorted.length).u16(6 + sorted.length * 12);
  const pool = []; const seen = new Map(); let size = 0;
  const offsets = new Array(blobs.length);
  // the longest texts last: where a text starts is written in 16 bits too
  const total = blobs.reduce((s, b) => s + b.length, 0);
  const inOrder = blobs.map((_, i) => i); if (total > 0xFFFF) inOrder.sort((a, b) => blobs[a].length - blobs[b].length);
  inOrder.forEach(i => {
    let key = blobs[i].join(',');
    if (!seen.has(key) && size > 0xFFFF) { blobs[i] = new Uint8Array(0); key = ''; }
    if (!seen.has(key)) { seen.set(key, blobs[i].length ? size : 0); pool.push(blobs[i]); size += blobs[i].length; }
    offsets[i] = seen.get(key);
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
 * they can't disagree. An empty value removes the name, in every language.
 */
export const setName = (records, nameID, value) => {
  if (!value) return records.filter(r => r.nameID !== nameID);
  const rest = records.filter(r => !(r.nameID === nameID && (r.platformID === 1 || (r.platformID === 3 && r.languageID === 0x409))));
  const updated = rest.map(r => (r.nameID === nameID && typeof r.value === 'string' ? { ...r, value } : r));
  const encodingID = records.some(r => r.platformID === 3 && r.encodingID === 0) && !records.some(r => r.platformID === 3 && r.encodingID === 1) ? 0 : 1;
  updated.push({ platformID: 3, encodingID, languageID: 0x409, nameID, value });
  return updated;
};

// letters with accents keep the letter, and those Unicode does not take apart get what they are usually written as
const PLAIN = { ß: 'ss', ẞ: 'SS', ø: 'o', Ø: 'O', ł: 'l', Ł: 'L', đ: 'd', Đ: 'D', ð: 'd', Ð: 'D', þ: 'th', Þ: 'Th', æ: 'ae', Æ: 'AE', œ: 'oe', Œ: 'OE', ı: 'i', ħ: 'h', Ħ: 'H', ŧ: 't', Ŧ: 'T' };
export const plainLetters = (s) => s.normalize('NFD').replace(/(\p{Script=Latin})\p{M}+/gu, '$1').replace(/[ßẞøØłŁđĐðÐþÞæÆœŒıħĦŧŦ]/g, c => PLAIN[c]).normalize('NFC');
export const psSafe = (s) => plainLetters(s).replace(/[^\x21-\x7E]|[[\](){}<>/%\s]/g, '');
const shortHash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0).toString(36).toUpperCase(); };
/**
 * A PostScript name (name ID 6), family and style. It may hold only plain ASCII, so a name with
 * nothing usable left (কলমি) gets one of its own that is always the same: two fonts with the same
 * PostScript name are mixed up in PDFs and on the Mac.
 */
export const psName = (family, style = '') => {
  const part = (s, word) => { const t = psSafe(s).replace(/^-+/, ''); return /[A-Za-z0-9]/.test(t) ? t : `${word}${shortHash(s)}`; };
  const sty = style.trim() ? part(style, 'Style').slice(0, 40) : '';
  return sty ? `${part(family, 'Font').slice(0, 62 - sty.length)}-${sty}` : part(family, 'Font').slice(0, 63);
};

/**
 * The names of a font of this family and style, by name ID, with the four-style family older apps
 * use (Regular, Italic, Bold, Bold Italic), and whether that style is bold or italic.
 */
export const familyNames = (family, style) => {
  const italic = /italic|oblique/i.test(style);
  const bold = /bold/i.test(style) && !/(semi|demi|extra|ultra)[\s-]*bold/i.test(style);
  const rest = style.replace(/italic|oblique/gi, ' ').replace(bold ? /bold/i : '', ' ').replace(/\s+/g, ' ').trim();
  const legacyFamily = !rest || rest === 'Regular' ? family : `${family} ${rest}`;
  const legacyStyle = bold ? (italic ? 'Bold Italic' : 'Bold') : italic ? 'Italic' : 'Regular';
  const plain = legacyFamily === family && legacyStyle === style;
  return { bold, italic, names: { 1: legacyFamily, 2: legacyStyle, 4: style === 'Regular' ? family : `${family} ${style}`, 6: psName(family, style), 16: plain ? '' : family, 17: plain ? '' : style } };
};
/** The unique name (name ID 3): version, vendor and PostScript name. */
export const uniqueName = (p, ps) => `${(p.head.fontRevision || 1).toFixed(3)};${psSafe(p.os2.achVendID || 'NONE')};${ps}`;
