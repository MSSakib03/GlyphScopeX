// Names of stylistic sets (FontLab "Stylistic set names", feature code `featureNames`): apps
// show "Single-storey a" instead of "Stylistic Set 1". The names go into the name table and each
// ssXX feature points at its name through FeatureParams.

import { setName, getName } from './tables/name';

/** The project with a name record for each named set: { project, ids: { ss01: nameID } }. */
export const withFeatureNameRecords = (p) => {
  const want = Object.entries(p.design?.featureNames || {}).filter(([tag, v]) => /^ss(0[1-9]|1\d|20)$/.test(tag) && String(v || '').trim());
  if (!want.length) return { project: p, ids: {} };
  let names = p.names;
  let id = Math.max(255, ...names.map(r => r.nameID).filter(x => x < 32768)) + 1;
  const ids = {};
  want.forEach(([tag, text]) => {
    const existing = names.find(r => r.nameID >= 256 && getName(names, r.nameID) === text.trim());
    if (existing) { ids[tag] = existing.nameID; return; }
    names = setName(names, id, text.trim()); ids[tag] = id++;
  });
  return { project: { ...p, names }, ids };
};

/** GSUB with FeatureParams added to the named ssXX features (ones that already have params keep them). */
export const gsubWithFeatureNames = (gsub, ids) => {
  if (!gsub || !Object.keys(ids).length) return gsub;
  const v = new DataView(gsub.buffer, gsub.byteOffset, gsub.byteLength);
  const fl = v.getUint16(6);
  const n = v.getUint16(fl);
  const patches = []; // [featureTableOffset, nameID]
  const seen = new Set();
  for (let i = 0; i < n; i++) {
    const rec = fl + 2 + i * 6;
    const tag = String.fromCharCode(v.getUint8(rec), v.getUint8(rec + 1), v.getUint8(rec + 2), v.getUint8(rec + 3));
    const ft = fl + v.getUint16(rec + 4);
    if (!ids[tag] || seen.has(ft) || v.getUint16(ft) !== 0) continue;
    seen.add(ft); patches.push([ft, ids[tag]]);
  }
  if (!patches.length) return gsub;
  const start = gsub.length + (gsub.length % 2);
  const out = new Uint8Array(start + patches.length * 4);
  out.set(gsub);
  const w = new DataView(out.buffer);
  for (let k = 0; k < patches.length; k++) {
    const [ft, nameID] = patches[k];
    const at = start + k * 4;
    if (at - ft > 0xFFFF) return gsub;
    w.setUint16(at, 0); w.setUint16(at + 2, nameID);
    w.setUint16(ft, at - ft);
  }
  return out;
};

/** The names a font gives its stylistic sets: { ss01: 'text' }. */
export const readFeatureNames = (gsub, names) => {
  const out = {};
  if (!gsub || gsub.length < 10) return out;
  const v = new DataView(gsub.buffer, gsub.byteOffset, gsub.byteLength);
  const fl = v.getUint16(6); const n = v.getUint16(fl);
  for (let i = 0; i < n; i++) {
    const rec = fl + 2 + i * 6;
    const tag = String.fromCharCode(v.getUint8(rec), v.getUint8(rec + 1), v.getUint8(rec + 2), v.getUint8(rec + 3));
    if (!/^ss\d\d$/.test(tag)) continue;
    const ft = fl + v.getUint16(rec + 4); const po = v.getUint16(ft);
    if (po) { const text = getName(names, v.getUint16(ft + po + 2)); if (text) out[tag] = text; }
  }
  return out;
};
