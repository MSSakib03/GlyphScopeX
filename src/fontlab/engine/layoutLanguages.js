// Which languages get a feature, in a GSUB or GPOS table made here.

import { Writer } from './binary';
import { actsIn, languagesOf } from './codeLookups';

// (text marked only as Malayalam looks for MAL, then for MLR: without a MAL of its own it would get the reformed letters)
const BESIDE = { 'MLR ': 'MAL ' };
/** Put languages into a table from writeLayout: a feature with `lang` acts only in that language, one with `not` in every other, one with `use` where that says (`features` in the table's order). */
export const withLanguages = (table, scriptTags, features) => {
  if (!features.some(f => f.lang || f.not || f.use)) return table;
  const v = new DataView(table.buffer, table.byteOffset, table.byteLength);
  const w = new Writer(1024); const tags = [...new Set(scriptTags)].sort();
  const langSys = (lang, script) => { const at = w.pos; const idx = features.flatMap((f, i) => ((!f.lang || f.lang === lang) && !(lang && f.not === lang) && (!f.use || actsIn(f.use, script, lang)) ? [i] : [])); w.u16(0).u16(0xFFFF).u16(idx.length); idx.forEach(i => w.u16(i)); return at; };
  w.u16(tags.length); const rec = tags.map((t) => { w.tag(t); const at = w.pos; w.u16(0); return at; });
  tags.forEach((t, i) => {
    const s = w.pos; w.setU16(rec[i], s);
    const named = features.flatMap(f => (f.use ? languagesOf(f.use).flatMap(([s, l]) => (s === t.trim() ? [l.padEnd(4)] : [])) : []));
    const langs = [...new Set([...named, ...(t === 'DFLT' ? [] : features.filter(f => (f.lang || f.not) && f.scripts.has(t)).flatMap(f => (f.lang ? [f.lang] : BESIDE[f.not] ? [f.not, BESIDE[f.not]] : [f.not])))])].sort();
    w.u16(0).u16(langs.length); const at = langs.map((l) => { w.tag(l); const q = w.pos; w.u16(0); return q; });
    w.setU16(s, langSys(null, t) - s); langs.forEach((l, k) => w.setU16(at[k], langSys(l, t) - s));
  });
  w.pad(4);
  // the list stands right after the header: the feature and lookup lists move along behind it
  const list = w.toBytes(); const from = v.getUint16(6); const by = 10 + list.length - from;
  if (v.getUint16(8) + by > 0xFFFF) throw new Error('Too many rules for one font.');
  const out = new Uint8Array(table.length + by); out.set(table.subarray(0, 10)); out.set(list, 10); out.set(table.subarray(from), 10 + list.length);
  const o = new DataView(out.buffer); o.setUint16(6, from + by); o.setUint16(8, v.getUint16(8) + by);
  return out;
};
