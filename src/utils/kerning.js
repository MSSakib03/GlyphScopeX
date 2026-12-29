// Kerning pairs, read straight from the binary GPOS table (pair adjustment, lookup type 2,
// including class kerning and extension lookups, which opentype.js does not parse),
// with the legacy 'kern' table for the scripts that GPOS doesn't kern, as in browsers.

// Enough for the largest Latin families (Inter has about 450,000 pairs); a safety limit only
export const MAX_PAIRS = 1000000;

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

import { kernAsGposFile, readKernPairs, readLayout } from '../fontlab/engine/layoutMerge';
import { readSfnt } from '../fontlab/engine/sfnt';
import { scriptOf } from './scriptRuns';
import { SCRIPT_BY_ID, scriptOf as scriptIdOf } from '../fontlab/engine/scripts';
import { mainCode } from './codepoints';
import { inOneGo } from '../fontlab/engine/pieces';

// OpenType script tags tried for each script, newest first (as HarfBuzz does), where they are not in the table of scripts
const OT_SCRIPT_TAGS = {
  Latin: ['latn'], Greek: ['grek'], Cyrillic: ['cyrl'], Armenian: ['armn'], Hebrew: ['hebr'],
  Arabic: ['arab'], Syriac: ['syrc'], Thaana: ['thaa'], Nko: ['nko '],
  Devanagari: ['dev2', 'deva'], Bengali: ['bng2', 'beng'], Gurmukhi: ['gur2', 'guru'],
  Gujarati: ['gjr2', 'gujr'], Oriya: ['ory2', 'orya'], Tamil: ['tml2', 'taml'], Telugu: ['tel2', 'telu'],
  Kannada: ['knd2', 'knda'], Malayalam: ['mlm2', 'mlym'], Sinhala: ['sinh'], Thai: ['thai'], Lao: ['lao '],
  Tibetan: ['tibt'], Myanmar: ['mym2', 'mymr'], Georgian: ['geor'], Hangul: ['hang'], Ethiopic: ['ethi'],
  Khmer: ['khmr'], Mongolian: ['mong'], CJK: ['hani', 'kana'],
};

/** The tags for the script (`name`) of a letter: bng3 before bng2 before beng. */
const scriptTags = (name, letter) => (OT_SCRIPT_TAGS[name] || SCRIPT_BY_ID[scriptIdOf(letter.codePointAt(0))]?.ot || [])
  .flatMap(t => (/^(?!mym)...2$/.test(t) ? [`${t.slice(0, 3)}3`, t] : [t]));

const tag4 = (v, o) => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));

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

/** Reads the pairs; returns the numbers of the lookups that gave some, or null when GPOS has no 'kern' feature. */
const readGposPairs = function* (buffer, encodedSet, textOf, addPair) {
  const t = findTable(buffer, 'GPOS');
  if (!t) return null;
  const used = new Set();
  const v = new DataView(buffer, t.offset, t.length);
  const featureList = v.getUint16(6);
  const lookupList = v.getUint16(8);

  // Lookups of the 'kern' feature, for each script the font lists (default language).
  // Text is kerned only by the lookups of its own script, so each pair gets those.
  const scriptListOff = v.getUint16(4);
  const kernLookupsOfFeature = (fi) => {
    const r = featureList + 2 + fi * 6;
    if (fi >= v.getUint16(featureList) || tag4(v, r) !== 'kern') return [];
    const fo = featureList + v.getUint16(r + 4);
    const n = v.getUint16(fo + 2);
    const out = [];
    for (let k = 0; k < n; k++) out.push(v.getUint16(fo + 4 + k * 2));
    return out;
  };
  const byScriptTag = new Map(); // OT script tag → Set of lookup indices
  const nScripts = v.getUint16(scriptListOff);
  for (let i = 0; i < nScripts; i++) {
    const r = scriptListOff + 2 + i * 6;
    const so = scriptListOff + v.getUint16(r + 4);
    const dls = v.getUint16(so);
    const set = new Set();
    if (dls) {
      const lo = so + dls;
      const required = v.getUint16(lo + 2);
      if (required !== 0xFFFF) kernLookupsOfFeature(required).forEach(x => set.add(x));
      const n = v.getUint16(lo + 4);
      for (let k = 0; k < n; k++) kernLookupsOfFeature(v.getUint16(lo + 6 + k * 2)).forEach(x => set.add(x));
    }
    byScriptTag.set(tag4(v, r), set);
  }
  // Digits, punctuation and other common characters take the script of the text around
  // them, most often Latin; a default script with no kerning of its own does not hide them
  const commonFallback = ['DFLT', 'dflt', 'latn'].map(t => byScriptTag.get(t)).find(set => set?.size) || new Set();
  // Letters of a script the font doesn't list are shaped with the first default script it has
  const fallback = ['DFLT', 'dflt', 'latn'].map(t => byScriptTag.get(t)).find(Boolean) || new Set();
  const lookupsFor = new Map(); // script name (null = only common characters) → Set
  const tagsFor = new Map(); // script name → its tags
  const lookupsOfScript = (name) => {
    if (!lookupsFor.has(name)) {
      const tag = tagsFor.get(name)?.find(t => byScriptTag.has(t));
      lookupsFor.set(name, tag ? byScriptTag.get(tag) : name ? fallback : commonFallback);
    }
    return lookupsFor.get(name);
  };
  const kernLookups = new Set();
  byScriptTag.forEach(set => set.forEach(x => kernLookups.add(x)));
  // The script a pair is shaped in: its letters' script; letters of two scripts are never kerned together.
  // A glyph no character leads to may belong to any script (undefined).
  const scriptOfGlyph = new Map();
  encodedSet.forEach((g) => {
    const text = textOf(g); const name = text ? scriptOf(text)?.name ?? null : undefined;
    scriptOfGlyph.set(g, name); if (name && !tagsFor.has(name)) tagsFor.set(name, scriptTags(name, text));
  });
  const pairLookups = (l, r) => {
    const a = scriptOfGlyph.get(l), b = scriptOfGlyph.get(r);
    if (a && b && a !== b) return null;
    return !a && !b && (a === undefined || b === undefined) ? kernLookups : lookupsOfScript(a || b || null);
  };

  if (!kernLookups.size) return null;

  for (const li of [...kernLookups].sort((a, b) => a - b)) {
    const add = (l, r, val) => { if (pairLookups(l, r)?.has(li)) { if (val) used.add(li); addPair(l, r, val); } };
    // Within one lookup only the first subtable that applies to a pair counts; separate
    // lookups add up (as when the text is shaped). A class subtable (format 2) applies to
    // every pair whose first glyph it covers, so that first glyph is then finished for this
    // lookup; a pair list (format 1) applies only to the pairs it lists.
    const leftDone = new Set();
    const pairDone = new Set();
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
      // No advance change on the first glyph is not kerning as such, but such a subtable still
      // ends the lookup for its pairs: they count as 0
      const xa = xAdvanceAt(vf1);
      if (format === 1) {
        for (const [ci, left] of firsts.entries()) {
          yield;
          if (!encodedSet.has(left) || leftDone.has(left)) continue;
          const ps = so + v.getUint16(so + 10 + ci * 2);
          const n = v.getUint16(ps);
          const rec = 2 + size1 + size2;
          for (let k = 0; k < n; k++) {
            const r = ps + 2 + k * rec;
            const right = v.getUint16(r);
            if (!encodedSet.has(right)) continue;
            const key = left * 65536 + right;
            if (pairDone.has(key)) continue;
            pairDone.add(key);
            if (xa >= 0) add(left, right, v.getInt16(r + 2 + xa));
          }
        }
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
        for (const left of firsts) {
          yield;
          if (!encodedSet.has(left) || leftDone.has(left)) continue;
          leftDone.add(left);
          if (xa < 0) continue;
          const c1 = cd1.get(left) || 0;
          if (c1 >= c1n) continue;
          for (let c2 = 0; c2 < c2n; c2++) {
            const val = v.getInt16(so + 16 + (c1 * c2n + c2) * rec + xa);
            // A zero adds nothing (class 0 holds every other glyph, usually with zero)
            if (!val) continue;
            (byClass2.get(c2) || []).forEach(right => {
              if (pairDone.size && pairDone.has(left * 65536 + right)) return;
              add(left, right, val);
            });
          }
        }
      }
    }
  }
  return used;
};

const OLD_TABLE = "legacy 'kern' table";
/** The font with the pairs of its old table put into GPOS for the scripts that go by them, and the number of the lookup they are in. */
const withOldTable = (buffer) => {
  try {
    const kerned = kernAsGposFile(buffer); const gpos = kerned !== buffer && readSfnt(buffer).tables.get('GPOS');
    if (gpos) return { kerned, old: readLayout(gpos, 'GPOS').lookups.length };
  } catch { /* a table it can't read: the font as it is */ }
  return { kerned: buffer, old: -1 };
};

/**
 * @returns {{ pairs: {left:number, right:number, value:number}[], source: string, truncated: boolean, partial: boolean }}
 * `partial`: the GPOS table is damaged and only some of its pairs could be read.
 * Only glyphs that have a Unicode value are listed (those are the ones you can type), unless `textOf` is
 * given: then every glyph is, and textOf(glyph) says which characters make one without a value of its own
 * (undefined when that isn't known).
 */
export const extractKerningPairs = (font, buffer, textOf = null) => inOneGo(findingKerningPairs(font, buffer, textOf));
/** The same as a generator (`inPieces`): a font can have hundreds of thousands of pairs. */
export const findingKerningPairs = function* (font, buffer, textOf = null) {
  const encodedSet = new Set();
  for (let i = 1; i < font.glyphs.length; i++) {
    if (textOf || font.glyphs.get(i).unicode !== undefined) encodedSet.add(i);
  }
  const charOf = (g) => { const u = mainCode(font.glyphs.get(g), font); return u === undefined ? undefined : String.fromCodePoint(u); };
  const letterOf = (g) => charOf(g) ?? Array.from(textOf?.(g) || '')[0];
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
  let partial = false;
  try {
    const { kerned, old } = buffer ? withOldTable(buffer) : {}; yield;
    const used = buffer && (yield* readGposPairs(kerned, encodedSet, letterOf, add));
    if (used) source = !used.has(old) ? 'GPOS' : used.size > 1 ? `GPOS and the ${OLD_TABLE}` : OLD_TABLE;
  } catch (e) {
    console.warn('GPOS kerning read failed', e);
    if (seen.size) { source = 'GPOS'; partial = true; }
  }
  if (!source) {
    // the pairs opentype.js found are those of the first subtable only, whatever kind it is
    let old = null; try { const kern = buffer && readSfnt(buffer).tables.get('kern'); if (kern) old = readKernPairs(kern); } catch { /* none that can be read */ }
    old ||= new Map(Object.entries(font.kerningPairs || {}).map(([key, val]) => { const [l, r] = key.split(',').map(Number); return [(l << 16) | r, val]; }));
    old.forEach((val, key) => { const l = key >>> 16; const r = key & 0xFFFF; if (encodedSet.has(l) && encodedSet.has(r)) add(l, r, val); });
    if (old.size) source = OLD_TABLE;
  }

  const pairs = []; let n = 0;
  for (const [key, value] of seen) { if (value) pairs.push({ left: Math.floor(key / 65536), right: key % 65536, value }); if (++n % 1024 === 0) yield; }
  return { pairs, source, truncated, partial };
};
