// The kerning pairs an opened font came with, as rows for the Kerning tab: read once, as a font can have hundreds of thousands.

import { readKerning, ALL_PAIRS } from '../fontlab/engine/varLayout';

const LIST_MOST = 1e6; // of the font's own pairs: more would fill the memory
export const NO_OWN = { own: [], ownCount: 0 };
const ownPairs = new WeakMap(); // a font's tables → the pairs it came with, read once
export const ownIsSmall = (raw) => (raw?.GPOS?.byteLength || 0) + (raw?.kern?.byteLength || 0) < 40000;
const nameThere = (g) => (g.removed ? null : g.name);
/** The pairs read before, while the glyphs still have the names they had then: a glyph renamed, deleted or brought back, and they are read again. */
export const ownRead = (glyphs, raw) => { const got = ownPairs.get(raw); if (!got || got.glyphs === glyphs) return got; if (got.names.length > glyphs.length || !got.names.every((n, i) => n === nameThere(glyphs[i]))) return undefined; got.glyphs = glyphs; return got; };
/** The same, read now if they were not. @returns {{ own: { key, left, right, value, own: true }[], ownCount: number }}  ownCount: how many there are, listed or not */
export const readOwn = (glyphs, raw) => {
  const had = ownRead(glyphs, raw); if (had) return had;
  const names = glyphs.map(nameThere); const live = new Set(names); let got = { ...NO_OWN, glyphs, names };
  try {
    const own = []; let ownCount = 0;
    readKerning({ glyphs, raw }, { limit: ALL_PAIRS }).forEach((value, key) => { const [left, right] = key.split(' '); if (!live.has(left) || !live.has(right) || ++ownCount > LIST_MOST) return; own.push({ key: `${left}|${right}`, left, right, value, own: true }); });
    got = { glyphs, names, own, ownCount };
  } catch { /* none to list */ }
  if (raw) ownPairs.set(raw, got);
  return got;
};
