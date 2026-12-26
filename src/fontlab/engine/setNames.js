// The names of stylistic sets in a font file: "Single-storey a" for ss01, in the feature list of GSUB and the name table.

import { Writer } from './binary';

export const SET_TAGS = Array.from({ length: 20 }, (_, i) => `ss${String(i + 1).padStart(2, '0')}`);
export const isSetTag = (tag) => SET_TAGS.includes(tag);

/**
 * The names of sets written into a font: the feature list of GSUB with a name for each set, and the name records.
 * @param {Uint8Array} gsub  @param {object[]} records  the font's name records  @param {Record<string, string>} names  tag → name
 * @returns {{ GSUB: Uint8Array, names: object[] }|null}  null when there is nothing to name
 */
export const withSetNames = (gsub, records, names) => {
  const want = Object.entries(names || {}).filter(([t, n]) => isSetTag(t) && String(n || '').trim()); if (!gsub || !want.length) return null;
  const v = new DataView(gsub.buffer, gsub.byteOffset, gsub.byteLength); const fl = v.getUint16(6); const n = v.getUint16(fl); const tagAt = (i) => String.fromCharCode(...gsub.subarray(fl + 2 + i * 6, fl + 6 + i * 6));
  const feats = Array.from({ length: n }, (_, i) => { const at = fl + v.getUint16(fl + 6 + i * 6); const c = v.getUint16(at + 2); return { tag: tagAt(i), params: v.getUint16(at) ? at + v.getUint16(at) : 0, looks: Array.from({ length: c }, (_, k) => v.getUint16(at + 4 + k * 2)) }; });
  const start = gsub.length + (gsub.length % 2); if (start > 0xFFFF || feats.some(f => f.params && !isSetTag(f.tag))) return null; // (a table too long to point into, or with settings of its own that would be lost: it stays as it is)
  if (!feats.some(f => names[f.tag] && isSetTag(f.tag))) return null;
  let next = Math.max(255, ...records.map(r => r.nameID)) + 1; const ids = new Map(); const more = [];
  want.forEach(([t, name]) => { if (!feats.some(f => f.tag === t)) return; ids.set(t, next); more.push({ platformID: 3, encodingID: 1, languageID: 0x409, nameID: next, value: String(name).trim() }); next++; });
  const old = (f) => (f.params ? v.getUint16(f.params + 2) : 0); const w = new Writer(256); w.u16(n); const rec = feats.map((f) => { w.tag(f.tag); const at = w.pos; w.u16(0); return at; });
  feats.forEach((f, i) => { const id = ids.get(f.tag) || (isSetTag(f.tag) ? old(f) : 0); w.setU16(rec[i], w.pos); w.u16(id ? 4 + f.looks.length * 2 : 0).u16(f.looks.length); f.looks.forEach(x => w.u16(x)); if (id) w.u16(0).u16(id); });
  const list = w.toBytes(); const out = new Uint8Array(start + list.length); out.set(gsub); out.set(list, start); new DataView(out.buffer).setUint16(6, start); return { GSUB: out, names: [...records, ...more] };
};
