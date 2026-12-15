// Kerning pairs, read straight from the binary GPOS table (pair adjustment, lookup type 2,
// including class kerning and extension lookups, which opentype.js does not parse),
// with the legacy 'kern' table as a fallback.

const MAX_PAIRS = 60000;

const findTable = (buffer, tag) => {
  const v = new DataView(buffer);
  const n = v.getUint16(4);
  for (let i = 0; i < n; i++) {
    const r = 12 + i * 16;
    if (String.fromCharCode(v.getUint8(r), v.getUint8(r + 1), v.getUint8(r + 2), v.getUint8(r + 3)) === tag) {
      return { offset: v.getUint32(r + 8), length: v.getUint32(r + 12) };
    }
  }
  return null;
};

const popcount = (x) => { let c = 0; while (x) { c += x & 1; x >>= 1; } return c; };

const readCoverage = (v, off) => {
  const format = v.getUint16(off);
  const out = [];
  if (format === 1) {
    const n = v.getUint16(off + 2);
    for (let i = 0; i < n; i++) out.push(v.getUint16(off + 4 + i * 2));
  } else if (format === 2) {
    const n = v.getUint16(off + 2);
    for (let i = 0; i < n; i++) {
      const r = off + 4 + i * 6;
      const start = v.getUint16(r), end = v.getUint16(r + 2);
      for (let g = start; g <= end; g++) out.push(g);
    }
  }
  return out; // index in this array = coverage index
};

/** glyph → class map for a ClassDef table */
const readClassDef = (v, off) => {
  const format = v.getUint16(off);
  const map = new Map();
  if (format === 1) {
    const start = v.getUint16(off + 2);
    const n = v.getUint16(off + 4);
    for (let i = 0; i < n; i++) map.set(start + i, v.getUint16(off + 6 + i * 2));
  } else if (format === 2) {
    const n = v.getUint16(off + 2);
    for (let i = 0; i < n; i++) {
      const r = off + 4 + i * 6;
      const start = v.getUint16(r), end = v.getUint16(r + 2), cls = v.getUint16(r + 4);
      for (let g = start; g <= end; g++) map.set(g, cls);
    }
  }
  return map;
};

/** Byte offset of xAdvance inside a ValueRecord (or -1 when the format has none). */
const xAdvanceAt = (fmt) => (fmt & 0x0004 ? popcount(fmt & 0x0003) * 2 : -1);

const readGposPairs = (buffer, encodedSet, add) => {
  const t = findTable(buffer, 'GPOS');
  if (!t) return false;
  const v = new DataView(buffer, t.offset, t.length);
  const featureList = v.getUint16(6);
  const lookupList = v.getUint16(8);

  // Lookups referenced by any 'kern' feature
  const kernLookups = new Set();
  const nFeat = v.getUint16(featureList);
  for (let i = 0; i < nFeat; i++) {
    const r = featureList + 2 + i * 6;
    const tag = String.fromCharCode(v.getUint8(r), v.getUint8(r + 1), v.getUint8(r + 2), v.getUint8(r + 3));
    if (tag !== 'kern') continue;
    const fo = featureList + v.getUint16(r + 4);
    const n = v.getUint16(fo + 2);
    for (let k = 0; k < n; k++) kernLookups.add(v.getUint16(fo + 4 + k * 2));
  }
  if (!kernLookups.size) return false;

  let found = false;
  [...kernLookups].sort((a, b) => a - b).forEach(li => {
    // Within one lookup only the first subtable that covers a pair applies;
    // separate lookups add up (as when the text is shaped).
    const done = new Set();
    const addOnce = (l, r, val) => {
      const key = l * 65536 + r;
      if (done.has(key)) return;
      done.add(key);
      add(l, r, val);
    };
    const lo = lookupList + v.getUint16(lookupList + 2 + li * 2);
    const type = v.getUint16(lo);
    const nSub = v.getUint16(lo + 4);
    for (let s = 0; s < nSub; s++) {
      let so = lo + v.getUint16(lo + 6 + s * 2);
      if (type === 9) { // extension: real type + 32-bit offset
        const extType = v.getUint16(so + 2);
        so += v.getUint32(so + 4);
        if (extType !== 2) continue;
      } else if (type !== 2) {
        continue;
      }
      const format = v.getUint16(so);
      const firsts = readCoverage(v, so + v.getUint16(so + 2));
      const vf1 = v.getUint16(so + 4), vf2 = v.getUint16(so + 6);
      const size1 = popcount(vf1 & 0xFF) * 2, size2 = popcount(vf2 & 0xFF) * 2;
      const xa = xAdvanceAt(vf1);
      if (xa < 0) continue; // no advance change on the first glyph: not kerning as such
      if (format === 1) {
        firsts.forEach((left, ci) => {
          if (!encodedSet.has(left)) return;
          const ps = so + v.getUint16(so + 10 + ci * 2);
          const n = v.getUint16(ps);
          const rec = 2 + size1 + size2;
          for (let k = 0; k < n; k++) {
            const r = ps + 2 + k * rec;
            const right = v.getUint16(r);
            if (encodedSet.has(right)) { addOnce(left, right, v.getInt16(r + 2 + xa)); found = true; }
          }
        });
      } else if (format === 2) {
        const cd1 = readClassDef(v, so + v.getUint16(so + 8));
        const cd2 = readClassDef(v, so + v.getUint16(so + 10));
        const c1n = v.getUint16(so + 12), c2n = v.getUint16(so + 14);
        const rec = size1 + size2;
        const byClass2 = new Map();
        encodedSet.forEach(g => {
          const c = cd2.get(g) || 0; // class 0 = "all other glyphs"
          if (!byClass2.has(c)) byClass2.set(c, []);
          byClass2.get(c).push(g);
        });
        firsts.forEach(left => {
          if (!encodedSet.has(left)) return;
          const c1 = cd1.get(left) || 0;
          if (c1 >= c1n) return;
          for (let c2 = 0; c2 < c2n; c2++) {
            const val = v.getInt16(so + 16 + (c1 * c2n + c2) * rec + xa);
            // Class 0 holds every other glyph: only worth listing when it really kerns
            // A zero still "uses up" the pair for this lookup, as in HarfBuzz: mark it done
            // so that a later subtable of the same lookup cannot kern it.
            if (c2 === 0 && !val) {
              (byClass2.get(0) || []).forEach(right => done.add(left * 65536 + right));
              continue;
            }
            (byClass2.get(c2) || []).forEach(right => { addOnce(left, right, val); found = true; });
          }
        });
      }
    }
  });
  return found;
};

/**
 * @returns {{ pairs: {left:number, right:number, value:number}[], source: string, truncated: boolean }}
 * Only glyphs that have a Unicode value are listed (those are the ones you can type).
 */
export const extractKerningPairs = (font, buffer) => {
  const encodedSet = new Set();
  for (let i = 0; i < font.glyphs.length; i++) {
    if (font.glyphs.get(i).unicode !== undefined) encodedSet.add(i);
  }
  const seen = new Map(); // key → summed value
  let truncated = false;
  const add = (l, r, val) => {
    const key = l * 65536 + r;
    if (seen.has(key)) { seen.set(key, seen.get(key) + val); return; }
    if (!val) return;
    if (seen.size >= MAX_PAIRS) { truncated = true; return; }
    seen.set(key, val);
  };

  let source = '';
  try {
    if (buffer && readGposPairs(buffer, encodedSet, add)) source = 'GPOS';
  } catch (e) {
    console.warn('GPOS kerning read failed', e);
  }
  if (!seen.size && font.kerningPairs && Object.keys(font.kerningPairs).length) {
    Object.entries(font.kerningPairs).forEach(([key, val]) => {
      const [l, r] = key.split(',').map(Number);
      if (encodedSet.has(l) && encodedSet.has(r)) add(l, r, val);
    });
    source = "legacy 'kern' table";
  }

  const pairs = [];
  seen.forEach((value, key) => value && pairs.push({ left: Math.floor(key / 65536), right: key % 65536, value }));
  return { pairs, source, truncated };
};
