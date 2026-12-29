// The names of stylistic sets in a font file: "Single-storey a" for ss01, in the feature list of GSUB and the name table.

import { Writer } from './binary';
import { readLayout } from './layoutMerge';

export const SET_TAGS = Array.from({ length: 20 }, (_, i) => `ss${String(i + 1).padStart(2, '0')}`);
export const isSetTag = (tag) => SET_TAGS.includes(tag);

/**
 * The names of sets written into a font: the feature list of GSUB with a name for each set, and the name records.
 * @param {Uint8Array} gsub  @param {object[]} records  the font's name records  @param {Record<string, string>} names  tag → name
 * @returns {{ GSUB: Uint8Array, names: object[] }|null}  null when there is nothing to name
 */
export const withSetNames = (gsub, records, names) => {
  const want = Object.entries(names || {}).filter(([t, n]) => isSetTag(t) && String(n || '').trim()); if (!gsub || !want.length) return null;
  const v = new DataView(gsub.buffer, gsub.byteOffset, gsub.byteLength); const feats = readLayout(gsub, 'GSUB').features; const fl = v.getUint16(6);
  if (!feats.some(f => names[f.tag] && isSetTag(f.tag))) return null;
  if (feats.some((f, i) => !f.params && v.getUint16(fl + v.getUint16(fl + 6 + i * 6)))) return null; // (settings of a kind that is not known here would be lost)
  let next = Math.max(255, ...records.map(r => r.nameID)) + 1; const ids = new Map(); const more = [];
  want.forEach(([t, name]) => { if (!feats.some(f => f.tag === t)) return; ids.set(t, next); more.push({ platformID: 3, encodingID: 1, languageID: 0x409, nameID: next, value: String(name).trim() }); next++; });
  const w = new Writer(256); w.u16(feats.length); const rec = feats.map((f) => { w.tag(f.tag); const at = w.pos; w.u16(0); return at; });
  feats.forEach((f, i) => { const id = ids.get(f.tag); w.setU16(rec[i], w.pos); w.u16(id || f.params ? 4 + f.lookups.length * 2 : 0).u16(f.lookups.length); f.lookups.forEach(x => w.u16(x)); if (id) w.u16(0).u16(id); else if (f.params) w.bytes(f.params); });
  // the new list stands right after the header, where its place can be written however long the table is; the rest moves along behind it
  w.pad(4); const list = w.toBytes(); const head = v.getUint16(2) >= 1 ? 14 : 10; const lookups = v.getUint16(8);
  if (w.pos > 0xFFFF || Math.max(v.getUint16(4), lookups) + list.length > 0xFFFF) return null;
  const out = new Uint8Array(gsub.length + list.length); out.set(gsub.subarray(0, head)); out.set(list, head); out.set(gsub.subarray(head), head + list.length);
  const o = new DataView(out.buffer); o.setUint16(6, head); [4, 8].forEach((at) => { if (v.getUint16(at)) o.setUint16(at, v.getUint16(at) + list.length); }); if (head === 14 && v.getUint32(10)) o.setUint32(10, v.getUint32(10) + list.length);
  return { GSUB: out, names: [...records, ...more] };
};
