// Reading OpenType layout tables (GDEF, GSUB, GPOS): enough to list features and classes.

import { Reader } from './binary';

/** ClassDef table → Map(glyph id → class). */
export const readClassDef = (bytes, at) => {
  const out = new Map();
  if (!at || at >= bytes.length) return out;
  const r = new Reader(bytes, at);
  const format = r.u16();
  if (format === 1) {
    const start = r.u16(); const n = r.u16();
    for (let i = 0; i < n; i++) { const c = r.u16(); if (c) out.set(start + i, c); }
  } else if (format === 2) {
    const n = r.u16();
    for (let i = 0; i < n; i++) { const s = r.u16(); const e = r.u16(); const c = r.u16(); for (let g = s; g <= e; g++) if (c) out.set(g, c); }
  }
  return out;
};

/** Coverage table → glyph ids in coverage order. */
export const readCoverage = (bytes, at) => {
  const out = [];
  if (!at || at >= bytes.length) return out;
  const r = new Reader(bytes, at);
  const format = r.u16();
  if (format === 1) { const n = r.u16(); for (let i = 0; i < n; i++) out.push(r.u16()); }
  else if (format === 2) { const n = r.u16(); for (let i = 0; i < n; i++) { const s = r.u16(); const e = r.u16(); r.u16(); for (let g = s; g <= e; g++) out.push(g); } }
  return out;
};

export const GLYPH_CLASS = { BASE: 1, LIGATURE: 2, MARK: 3, COMPONENT: 4 };

/** GDEF glyph classes (1 base, 2 ligature, 3 mark, 4 component). */
export const readGlyphClasses = (gdef) => {
  if (!gdef || gdef.length < 12) return new Map();
  const r = new Reader(gdef);
  r.u32();
  const classOff = r.u16();
  return readClassDef(gdef, classOff);
};

/**
 * Scripts, languages and features of a GSUB or GPOS table.
 * @returns {{ scripts: { tag, langs: { tag, features: number[] }[] }[], features: { tag, lookups: number[] }[], lookupCount: number, lookupTypes: number[] }}
 */
export const readLayoutSummary = (bytes) => {
  if (!bytes || bytes.length < 10) return { scripts: [], features: [], lookupCount: 0, lookupTypes: [] };
  const r = new Reader(bytes);
  r.u32();
  const sOff = r.u16(); const fOff = r.u16(); const lOff = r.u16();
  const langSys = (at) => {
    const q = new Reader(bytes, at); q.u16(); const req = q.u16(); const n = q.u16();
    const f = []; for (let i = 0; i < n; i++) f.push(q.u16());
    if (req !== 0xFFFF) f.unshift(req);
    return f;
  };
  const scripts = [];
  if (sOff) {
    const q = new Reader(bytes, sOff); const n = q.u16();
    for (let i = 0; i < n; i++) {
      const tag = q.tag(); const off = q.u16(); const at = sOff + off;
      const s = new Reader(bytes, at); const def = s.u16(); const ln = s.u16();
      const langs = [];
      if (def) langs.push({ tag: 'dflt', features: langSys(at + def) });
      for (let k = 0; k < ln; k++) { const lt = s.tag(); const lo = s.u16(); langs.push({ tag: lt, features: langSys(at + lo) }); }
      scripts.push({ tag, langs });
    }
  }
  const features = [];
  if (fOff) {
    const q = new Reader(bytes, fOff); const n = q.u16();
    for (let i = 0; i < n; i++) {
      const tag = q.tag(); const off = q.u16();
      const f = new Reader(bytes, fOff + off); f.u16(); const ln = f.u16();
      const lookups = []; for (let k = 0; k < ln; k++) lookups.push(f.u16());
      features.push({ tag, lookups });
    }
  }
  const lookupTypes = [];
  let lookupCount = 0;
  if (lOff) {
    const q = new Reader(bytes, lOff); lookupCount = q.u16();
    for (let i = 0; i < lookupCount; i++) { const off = q.u16(); lookupTypes.push(new Reader(bytes, lOff + off).u16()); }
  }
  return { scripts, features, lookupCount, lookupTypes };
};
