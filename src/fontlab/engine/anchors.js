// Mark positioning (GPOS mark-to-base and mark-to-mark): where vowel signs, chandrabindu,
// hasanta and other marks sit on each letter.
//
// A project keeps its anchors as plain data, by glyph name, in groups ("classes"):
//   { id, name, kind: 'base' | 'mark', marks: { [glyph]: [x, y] }, bases: { [glyph]: [x, y] } }
// kind 'base' attaches marks to letters (mark-to-base); kind 'mark' attaches marks to other
// marks (mark-to-mark), so `bases` then holds marks. A mark is drawn where its own anchor meets
// the anchor of the glyph before it. Each group becomes one lookup that comes after the font's
// own, so it wins for the pairs it covers and leaves every other pair as the font has it.

import { Writer } from './binary';
import { readLayout, readGdef } from './layoutMerge';
import { readCoverage, readClassDef } from './layout';

/** Features the lookups go in: Indic shapers ask for abvm/blwm, others for mark/mkmk. */
export const ANCHOR_FEATURES = { base: ['abvm', 'blwm', 'mark'], mark: ['abvm', 'blwm', 'mkmk'] };

let nextClass = 1;
export const newAnchorClass = (name, kind = 'base') => ({ id: `a${Date.now().toString(36)}${(nextClass++).toString(36)}`, name, kind, marks: {}, bases: {} });

/** Bangla marks that sit above or below a letter, for the quick starts. */
export const BANGLA_MARKS = {
  above: ['\u0981'], // chandrabindu
  below: ['\u09C1', '\u09C2', '\u09C3', '\u09C4', '\u09CD', '\u09BC'], // u, uu, ri, rri, hasanta, nukta
};
/** Bangla letters (independent vowels, consonants, khanda ta, ড় ঢ় য়) as bases for the quick starts. */
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
export const BANGLA_BASES = [...range(0x985, 0x98C), 0x98F, 0x990, ...range(0x993, 0x9A8), ...range(0x9AA, 0x9B0), 0x9B2, ...range(0x9B6, 0x9B9), 0x9CE, 0x9DC, 0x9DD, 0x9DF]
  .map(cp => String.fromCodePoint(cp)).join('');

const round = (v) => Math.round(Number(v) || 0);

// ---------------------------------------------------------------------------
// Reading the anchors already in a font
// ---------------------------------------------------------------------------

const anchorAt = (v, p) => [v.getInt16(p + 2), v.getInt16(p + 4)];

/**
 * Every mark-to-base and mark-to-mark attachment in a GPOS table.
 * @returns {{ kind: 'base'|'mark', lookup: number, marks: Map<number, { cls: number, at: number[] }>, bases: Map<number, (number[]|null)[]> }[]}
 */
export const readFontAnchors = (gpos) => {
  const out = [];
  if (!gpos) return out;
  const L = readLayout(gpos, 'GPOS');
  const v = new DataView(gpos.buffer, gpos.byteOffset, gpos.byteLength);
  const u16 = (p) => v.getUint16(p);
  L.lookups.forEach((look, li) => {
    if (look.type !== 4 && look.type !== 6) return;
    look.subtables.forEach((p, si) => {
      if (u16(p) !== 1) return;
      const markCov = readCoverage(gpos, p + u16(p + 2));
      const baseCov = readCoverage(gpos, p + u16(p + 4));
      const cc = u16(p + 6);
      const ma = p + u16(p + 8); const ba = p + u16(p + 10);
      const marks = new Map();
      markCov.forEach((g, i) => { if (i >= u16(ma)) return; const off = u16(ma + 4 + i * 4); if (off) marks.set(g, { cls: u16(ma + 2 + i * 4), at: anchorAt(v, ma + off) }); });
      const bases = new Map();
      baseCov.forEach((g, i) => {
        if (i >= u16(ba)) return;
        const list = [];
        for (let c = 0; c < cc; c++) { const off = u16(ba + 2 + (i * cc + c) * 2); list.push(off ? anchorAt(v, ba + off) : null); }
        bases.set(g, list);
      });
      out.push({ kind: look.type === 4 ? 'base' : 'mark', lookup: li, sub: si, classCount: cc, flag: look.flag, marks, bases });
    });
  });
  return out;
};

/**
 * Where the font itself puts `mark` on `base` (the last lookup that has both wins, as in a shaper).
 * @returns {{ base: number[], mark: number[], kind: 'base'|'mark' }|null}
 */
export const fontPlacement = (found, baseGid, markGid) => {
  let hit = null;
  found.forEach(s => {
    const m = s.marks.get(markGid); const b = s.bases.get(baseGid);
    if (m && b && b[m.cls]) hit = { base: b[m.cls], mark: m.at, kind: s.kind };
  });
  return hit;
};

/**
 * The font's own anchors as project groups (one per mark class of each lookup), for editing.
 * Glyph names come from the project.
 */
export const anchorsFromFont = (p) => {
  const found = readFontAnchors(p.raw.GPOS);
  const name = (g) => p.glyphs[g]?.name;
  const groups = new Map();
  found.forEach(s => {
    s.marks.forEach(({ cls, at }, g) => {
      const key = `${s.kind}:${s.lookup}:${cls}`;
      if (!groups.has(key)) groups.set(key, { kind: s.kind, lookup: s.lookup, cls, marks: {}, bases: {} });
      if (name(g)) groups.get(key).marks[name(g)] = at;
    });
    s.bases.forEach((list, g) => list.forEach((at, cls) => {
      const key = `${s.kind}:${s.lookup}:${cls}`;
      if (at && groups.has(key) && name(g)) groups.get(key).bases[name(g)] = at;
    }));
  });
  const classes = [...groups.values()].filter(c => Object.keys(c.marks).length && Object.keys(c.bases).length);
  return classes.map((c, i) => ({ ...newAnchorClass(`${c.kind === 'base' ? 'Font' : 'Font mark-on-mark'} ${i + 1}`, c.kind), marks: c.marks, bases: c.bases }));
};

// ---------------------------------------------------------------------------
// Editing
// ---------------------------------------------------------------------------

const withClass = (p, id, fn) => ({ ...p, anchors: (p.anchors || []).map(c => (c.id === id ? fn(c) : c)) });
export const addAnchorClass = (p, cls) => ({ ...p, anchors: [...(p.anchors || []), cls] });
export const removeAnchorClass = (p, id) => ({ ...p, anchors: (p.anchors || []).filter(c => c.id !== id) });
export const renameAnchorClass = (p, id, name) => withClass(p, id, c => ({ ...c, name }));
/** Set (or with `at` null, remove) the anchor of glyphs in a group, as 'marks' or 'bases'. */
export const setAnchors = (p, id, role, entries) => withClass(p, id, c => {
  const next = { ...c[role] };
  entries.forEach(([name, at]) => { if (at) next[name] = [round(at[0]), round(at[1])]; else delete next[name]; });
  return { ...c, [role]: next };
});

/**
 * The same place on many bases: `ref` is a base whose anchor is set; each other base gets its
 * anchor at the same distance from its ink (centre for x; top for marks above the x-height, the
 * bottom otherwise), so a mark sits the same way on narrow and wide letters.
 */
export const spreadAnchor = (p, id, refName, names, inkOf) => {
  const c = (p.anchors || []).find(x => x.id === id);
  const at = c?.bases[refName];
  const ref = inkOf(refName);
  if (!at || !ref) return p;
  const above = at[1] > (ref.yMin + ref.yMax) / 2;
  const dx = at[0] - (ref.xMin + ref.xMax) / 2;
  const dy = above ? at[1] - ref.yMax : at[1] - ref.yMin;
  const entries = names.filter(n => n !== refName).map(n => {
    const b = inkOf(n);
    if (!b) return null;
    return [n, [(b.xMin + b.xMax) / 2 + dx, (above ? b.yMax : b.yMin) + dy]];
  }).filter(Boolean);
  return setAnchors(p, id, 'bases', entries);
};

// ---------------------------------------------------------------------------
// Building the lookups
// ---------------------------------------------------------------------------

const writeCoverage = (w, gids) => { w.u16(1).u16(gids.length); gids.forEach(g => w.u16(g)); };

/**
 * MarkBasePos (type 4) or MarkMarkPos (type 6) format 1 with one mark class.
 * @param {Map<number, number[]>} marks  mark gid → anchor
 * @param {Map<number, number[]>} bases  base gid → anchor
 */
export const markAttachSubtable = (marks, bases) => {
  const m = [...marks.keys()].sort((a, b) => a - b);
  const b = [...bases.keys()].sort((x, y) => x - y);
  const w = new Writer(256 + (m.length + b.length) * 12);
  w.u16(1).u16(0).u16(0).u16(1).u16(0).u16(0);
  w.setU16(2, w.pos); writeCoverage(w, m);
  w.setU16(4, w.pos); writeCoverage(w, b);
  // MarkArray: records, then the anchors
  const ma = w.pos; w.setU16(8, ma);
  w.u16(m.length);
  const mRec = m.map(() => { w.u16(0); const at = w.pos; w.u16(0); return at; });
  m.forEach((g, i) => { w.setU16(mRec[i], w.pos - ma); const [x, y] = marks.get(g); w.u16(1).i16(x).i16(y); });
  const ba = w.pos; w.setU16(10, ba);
  w.u16(b.length);
  const bRec = b.map(() => { const at = w.pos; w.u16(0); return at; });
  b.forEach((g, i) => { w.setU16(bRec[i], w.pos - ba); const [x, y] = bases.get(g); w.u16(1).i16(x).i16(y); });
  if (w.pos > 0xFFFF) throw new Error('Too many anchors in one group (the lookup is over 64 KB).');
  return w.toBytes();
};

/**
 * Lookups and features for a project's anchor groups.
 * @returns {{ lookups: { type: number, subtables: Uint8Array[] }[], features: { tag: string, lookups: number[] }[], problems: { id: string, message: string }[], marks: Set<number>, bases: Set<number> }}
 */
export const buildAnchorLookups = (p, classes = p.anchors || [], lookupStart = 0) => {
  const at = new Map(); p.glyphs.forEach((g, i) => { if (!g.removed && !at.has(g.name)) at.set(g.name, i); });
  const lookups = []; const problems = []; const byFeature = new Map();
  const allMarks = new Set(); const allBases = new Set();
  classes.forEach(c => {
    const marks = new Map(); const bases = new Map(); const missing = [];
    Object.entries(c.marks || {}).forEach(([n, a]) => (at.has(n) ? marks.set(at.get(n), a) : missing.push(n)));
    Object.entries(c.bases || {}).forEach(([n, a]) => (at.has(n) ? bases.set(at.get(n), a) : missing.push(n)));
    if (missing.length) problems.push({ id: c.id, message: `Not in the font: ${missing.slice(0, 8).join(', ')}${missing.length > 8 ? '…' : ''}` });
    // a mark can't be its own base in mark-to-mark
    if (c.kind === 'mark') [...marks.keys()].forEach(g => { if (bases.has(g) && marks.size === 1) bases.delete(g); });
    if (!marks.size || !bases.size) return;
    const index = lookupStart + lookups.length;
    lookups.push({ type: c.kind === 'mark' ? 6 : 4, subtables: [markAttachSubtable(marks, bases)] });
    (ANCHOR_FEATURES[c.kind] || ANCHOR_FEATURES.base).forEach(f => (byFeature.get(f) || byFeature.set(f, []).get(f)).push(index));
    marks.forEach((_, g) => allMarks.add(g));
    if (c.kind === 'base') bases.forEach((_, g) => allBases.add(g));
  });
  const features = [...byFeature].map(([tag, idx]) => ({ tag, lookups: idx }));
  return { lookups, features, problems, marks: allMarks, bases: allBases };
};

// ---------------------------------------------------------------------------
// Glyph classes (GDEF): shapers attach only glyphs they know are marks
// ---------------------------------------------------------------------------

const isMarkChar = (cp) => /[\p{Mn}\p{Me}]/u.test(String.fromCodePoint(cp));

const classDefBytes = (map) => {
  const gids = [...map.keys()].filter(g => map.get(g)).sort((x, y) => x - y);
  const ranges = [];
  gids.forEach(g => { const c = map.get(g); const r = ranges[ranges.length - 1]; if (r && r.end === g - 1 && r.c === c) r.end = g; else ranges.push({ start: g, end: g, c }); });
  const w = new Writer(8 + ranges.length * 6);
  w.u16(2).u16(ranges.length); ranges.forEach(r => w.u16(r.start).u16(r.end).u16(r.c));
  return w.toBytes();
};

/**
 * GDEF with the anchor groups' marks classed as marks and their bases as bases (glyphs the font
 * already classes keep their class, except a glyph used as a mark). Everything else in the table
 * is kept: the new class list goes at its end. With no GDEF, one is made with every glyph classed
 * from its character, as shapers do for a font without one.
 * @returns {Uint8Array|null} the new table, or null to keep the old one
 */
export const gdefWithMarks = (p, gdef, marks, bases) => {
  if (!marks.size) return null;
  if (!gdef) {
    const map = new Map();
    p.glyphs.forEach((g, i) => { if (g.unicodes.length) map.set(i, g.unicodes.some(isMarkChar) ? 3 : 1); });
    marks.forEach(g => map.set(g, 3));
    bases.forEach(g => { if (!map.has(g)) map.set(g, 1); });
    const cd = classDefBytes(map);
    const w = new Writer(12 + cd.length);
    w.u16(1).u16(0).u16(12).u16(0).u16(0).u16(0).bytes(cd);
    return w.toBytes();
  }
  const v = new DataView(gdef.buffer, gdef.byteOffset, gdef.byteLength);
  const classes = readClassDef(gdef, v.getUint16(4));
  let changed = false;
  marks.forEach(g => { if (classes.get(g) !== 3) { classes.set(g, 3); changed = true; } });
  bases.forEach(g => { if (!classes.has(g)) { classes.set(g, 1); changed = true; } });
  if (!changed) return null;
  const cd = classDefBytes(classes);
  const start = gdef.length + (gdef.length % 2);
  if (start > 0xFFFF) return null; // the class list must be within a 16-bit offset
  const out = new Uint8Array(start + cd.length);
  out.set(gdef); out.set(cd, start);
  new DataView(out.buffer).setUint16(4, start);
  return out;
};

/**
 * GDEF with ligature caret positions (FontLab "Ligature carets", FontForge "Ligature Caret"):
 * where a text cursor can stop inside a ligature. The glyphs become ligatures (class 2) and a
 * new LigCaretList, of x positions, replaces the old one; everything else is kept.
 * @param {Map<number, number[]>} carets  glyph id → caret x positions (font units)
 * @returns {Uint8Array|null}
 */
export const gdefWithCarets = (p, gdef, carets) => {
  const list = [...carets.entries()].map(([g, xs]) => [g, [...xs].filter(Number.isFinite).map(Math.round).sort((a, b) => a - b)]).filter(([, xs]) => xs.length).sort((a, b) => a[0] - b[0]);
  if (!list.length) return null;
  let base = gdef;
  if (!base) {
    const map = new Map();
    p.glyphs.forEach((g, i) => { if (g.unicodes.length) map.set(i, g.unicodes.some(isMarkChar) ? 3 : 1); });
    const cd = classDefBytes(map);
    const w = new Writer(12 + cd.length);
    w.u16(1).u16(0).u16(12).u16(0).u16(0).u16(0).bytes(cd);
    base = w.toBytes();
  }
  const v0 = new DataView(base.buffer, base.byteOffset, base.byteLength);
  const classes = readClassDef(base, v0.getUint16(4));
  list.forEach(([g]) => classes.set(g, 2));
  const cd = classDefBytes(classes);
  // LigCaretList: coverage, then one LigGlyph (caret count and CaretValue format 1 offsets) each
  const n = list.length;
  const head = 4 + 2 * n;
  const cov = 4 + 2 * n;
  const ligs = list.map(([, xs]) => 2 + 2 * xs.length + 4 * xs.length);
  const size = head + cov + ligs.reduce((a, b) => a + b, 0);
  const lw = new Writer(size);
  lw.u16(head); lw.u16(n);
  let at = head + cov;
  ligs.forEach(len => { lw.u16(at); at += len; });
  lw.u16(1).u16(n); list.forEach(([g]) => lw.u16(g));
  list.forEach(([, xs]) => {
    lw.u16(xs.length);
    xs.forEach((_, i) => lw.u16(2 + 2 * xs.length + 4 * i));
    xs.forEach(x => lw.u16(1).i16(x));
  });
  const lcl = lw.toBytes();
  const start = base.length + (base.length % 2);
  const cdAt = start; const lclAt = cdAt + cd.length + (cd.length % 2);
  if (lclAt > 0xFFFF) return null;
  const out = new Uint8Array(lclAt + lcl.length);
  out.set(base); out.set(cd, cdAt); out.set(lcl, lclAt);
  const v = new DataView(out.buffer);
  v.setUint16(4, cdAt); v.setUint16(8, lclAt);
  return out;
};

/** Caret positions a GDEF holds (format 1 values only): glyph id → x positions. */
export const readCarets = (gdef) => {
  const out = new Map();
  if (!gdef || gdef.length < 12) return out;
  const v = new DataView(gdef.buffer, gdef.byteOffset, gdef.byteLength);
  const at = v.getUint16(8);
  if (!at) return out;
  const cov = readCoverage(gdef, at + v.getUint16(at));
  const n = v.getUint16(at + 2);
  for (let i = 0; i < n; i++) {
    const lg = at + v.getUint16(at + 4 + 2 * i);
    const k = v.getUint16(lg); const xs = [];
    for (let j = 0; j < k; j++) { const cv = lg + v.getUint16(lg + 2 + 2 * j); if (v.getUint16(cv) !== 2) xs.push(v.getInt16(cv + 2)); }
    out.set(cov[i], xs);
  }
  return out;
};

/** Glyph ids the font classes as marks (GDEF), or by their characters when it has no GDEF. */
export const markGlyphs = (p) => {
  const out = new Set();
  if (p.raw.GDEF) readGdef(p.raw.GDEF).glyphClasses.forEach((c, g) => { if (c === 3) out.add(g); });
  else p.glyphs.forEach((g, i) => { if (g.unicodes.some(isMarkChar)) out.add(i); });
  return out;
};
