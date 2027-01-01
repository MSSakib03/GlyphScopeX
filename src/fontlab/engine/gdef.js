// The glyph classes and ligature carets the designer sets (FontLab's Glyph classes and caret
// anchors, FontForge's Glyph Info › Ligatures): glyph.meta.gdef is 'base'|'ligature'|'mark'|'component'
// (a class of the designer's own, over the one the font or the characters give) and
// glyph.meta.carets is a list of x positions where a text cursor may stop inside a ligature.

import { Writer } from './binary';
import { readClassDef } from './layout';
import { readGdef } from './layoutMerge';

export const GDEF_CLASSES = [
  { id: 'base', label: 'Letter (base)', value: 1 },
  { id: 'ligature', label: 'Ligature', value: 2 },
  { id: 'mark', label: 'Mark', value: 3 },
  { id: 'component', label: 'Part of a glyph', value: 4 },
];
const VALUE = Object.fromEntries(GDEF_CLASSES.map(c => [c.id, c.value]));

/** Glyph classes worked out from the characters, as shapers do for a font that lists none: accents and signs are marks, the rest bases. */
export const charClasses = (p) => new Map(p.glyphs.flatMap((g, i) => (g.unicodes.length ? [[i, g.unicodes.some(cp => /[\p{Mn}\p{Me}]/u.test(String.fromCodePoint(cp))) ? 3 : 1]] : [])));

/** Whether any glyph has a class or carets of the designer's own. */
export const hasGdefEdits = (p) => p.glyphs.some(g => !g.removed && (g.meta?.gdef || g.meta?.carets?.length));

/** The glyph's class as the font will have it: the designer's, the font's, or none. */
export const glyphClassOf = (p, gid, fontClasses) => {
  const own = p.glyphs[gid]?.meta?.gdef;
  if (own) return own;
  const v = fontClasses?.get(gid);
  return GDEF_CLASSES.find(c => c.value === v)?.id || null;
};

const listedIn = (p) => { const gdef = p.raw?.GDEF; if (!gdef || gdef.length < 12) return null; try { const at = new DataView(gdef.buffer, gdef.byteOffset, gdef.byteLength).getUint16(4); return at ? readClassDef(gdef, at) : null; } catch { return null; } }; // (a damaged table has none)
/** The classes other apps can't work out from the characters: { glyph name: class } of every glyph that has one, or null when neither the font nor its designer says any. */
export const categoriesOf = (p) => {
  const listed = listedIn(p); if (!listed && !p.glyphs.some(g => !g.removed && g.meta?.gdef)) return null; const classes = listed || charClasses(p); const out = {};
  (p.anchors || []).forEach(c => Object.keys(c.marks || {}).forEach((n) => { out[n] = 'mark'; }));
  const here = {}; p.glyphs.forEach((g, i) => { if (g.removed) return; const id = g.meta?.gdef || out[g.name] || glyphClassOf(p, i, classes); if (id) here[g.name] = id; }); return here;
};
/** The project with the classes another app gives its glyphs, where they are not what the font's own list or the characters say. A letter called a letter needs no word. */
export const withCategories = (p, given) => {
  if (!given || typeof given !== 'object') return p; const classes = listedIn(p) || charClasses(p); let changed = false;
  const glyphs = p.glyphs.map((g, i) => {
    const id = Object.hasOwn(given, g.name) ? given[g.name] : null; if (g.removed || !VALUE[id]) return g; const now = glyphClassOf(p, i, classes);
    if (id === now || (id === 'base' && !now)) return g; changed = true; return { ...g, meta: { ...(g.meta || {}), gdef: id } };
  });
  return changed ? { ...p, glyphs } : p;
};

/** A class list (ClassDef format 2) from a Map of glyph → class. */
export const classDefBytes = (map) => {
  const gids = [...map.keys()].filter(g => map.get(g)).sort((x, y) => x - y);
  const ranges = [];
  gids.forEach(g => { const c = map.get(g); const r = ranges[ranges.length - 1]; if (r && r.end === g - 1 && r.c === c) r.end = g; else ranges.push({ start: g, end: g, c }); });
  const w = new Writer(8 + ranges.length * 6);
  w.u16(2).u16(ranges.length); ranges.forEach(r => w.u16(r.start).u16(r.end).u16(r.c));
  return w.toBytes();
};

/** LigCaretList: coverage of the ligatures, then each one's carets as plain x coordinates (or as a point of the outline, where the font had it so). */
const caretListBytes = (entries) => {
  const n = entries.length;
  const head = 4 + n * 2;
  const ligs = entries.map(e => 2 + e.carets.length * 2 + e.carets.length * 4);
  const covAt = head + ligs.reduce((a, b) => a + b, 0);
  const w = new Writer(covAt + 4 + n * 2);
  w.u16(covAt).u16(n);
  let at = head;
  ligs.forEach(len => { w.u16(at); at += len; });
  entries.forEach(e => {
    const k = e.carets.length;
    w.u16(k);
    for (let i = 0; i < k; i++) w.u16(2 + k * 2 + i * 4);
    e.carets.forEach(c => (c.point === undefined ? w.u16(1).i16(c.at ?? c) : w.u16(2).u16(c.point)));
  });
  w.u16(1).u16(n); entries.forEach(e => w.u16(e.gid));
  return w.toBytes();
};

/**
 * A GDEF with other lists in it: { header offset of the list → its bytes }. They stand right after the header, where a
 * 16-bit offset reaches them however long the table is (a variable font keeps its variation data here too); the rest
 * moves along behind them.
 * @returns {Uint8Array|null} null when there is no room for them
 */
export const gdefWithLists = (gdef, lists) => {
  const v = new DataView(gdef.buffer, gdef.byteOffset, gdef.byteLength); const minor = v.getUint16(2); const had = minor >= 3 ? 18 : minor >= 2 ? 14 : 12; const head = lists[12] && had < 14 ? 14 : had;
  const w = new Writer(gdef.length + 1024); w.bytes(gdef.subarray(0, had)); if (head > had) { w.u16(0); w.setU16(2, 2); } const at = {};
  Object.entries(lists).forEach(([k, bytes]) => { w.pad(2); at[k] = w.pos; w.bytes(bytes); });
  w.pad(4); const by = w.pos - had; w.bytes(gdef.subarray(had));
  const offsets = (head >= 14 ? [4, 6, 8, 10, 12] : [4, 6, 8, 10]).map(k => [k, at[k] ?? (k < had && v.getUint16(k) && v.getUint16(k) + by)]);
  if (offsets.some(([, o]) => o > 0xFFFF)) return null;
  offsets.forEach(([k, o]) => w.setU16(k, o)); if (head === 18 && v.getUint32(14)) w.setU32(14, v.getUint32(14) + by);
  return w.toBytes();
};

/**
 * GDEF with the designer's glyph classes and ligature carets. Everything else in the table is
 * kept (see gdefWithLists). A font without a class list gets one from its characters first: with a
 * list, shapers no longer work the marks out for themselves.
 * @returns {Uint8Array|null} the new table, or null to keep the old one
 */
export const gdefWithDesign = (p, gdef) => {
  if (!hasGdefEdits(p)) return null;
  let base = gdef;
  if (!base || base.length < 12) { const w = new Writer(12); w.u16(1).u16(0).u16(0).u16(0).u16(0).u16(0); base = w.toBytes(); }
  const v = new DataView(base.buffer, base.byteOffset, base.byteLength);
  const listed = v.getUint16(4) > 0; const classes = listed ? readClassDef(base, v.getUint16(4)) : charClasses(p);
  p.glyphs.forEach((g, i) => { if (!g.removed && g.meta?.gdef && VALUE[g.meta.gdef]) classes.set(i, VALUE[g.meta.gdef]); });
  const carets = p.glyphs.map((g, gid) => ({ gid, carets: (g.removed ? [] : g.meta?.carets || []).filter(Number.isFinite).map(Math.round).sort((a, b) => a - b) })).filter(e => e.carets.length);
  carets.forEach(e => { if (!classes.has(e.gid) || (!listed && !p.glyphs[e.gid].meta?.gdef)) classes.set(e.gid, 2); });
  // the font's own carets stay in the ligatures that got none here
  const all = carets.length ? [...carets, ...[...readGdef(gdef).carets].filter(([gid]) => p.glyphs[gid] && !p.glyphs[gid].removed && !p.glyphs[gid].meta?.carets).map(([gid, list]) => ({ gid, carets: list }))].sort((a, b) => a.gid - b.gid) : [];
  return gdefWithLists(base, { 4: classDefBytes(classes), ...(all.length && { 8: caretListBytes(all) }) });
};

/** GDEF with more sets of marks behind its own, for lookups that look past every mark but those (codeLookups.js). Without a GDEF the classes come from the characters. */
export const gdefWithSets = (p, gdef, sets) => {
  let base = gdef; const lists = {};
  if (!base || base.length < 12) { const w = new Writer(12); w.u16(1).u16(0).u16(0).u16(0).u16(0).u16(0); base = w.toBytes(); lists[4] = classDefBytes(charClasses(p)); }
  const all = [...readGdef(gdef).markSets, ...sets]; const w = new Writer(256); w.u16(1).u16(all.length); const rec = all.map(() => { const at = w.pos; w.u32(0); return at; });
  all.forEach((set, i) => { w.setU32(rec[i], w.pos); const s = [...set].sort((a, b) => a - b); w.u16(1).u16(s.length); s.forEach(g => w.u16(g)); });
  return gdefWithLists(base, { ...lists, 12: w.toBytes() }) || gdef;
};

/** Read a GDEF's ligature carets: gid → x positions (format 1 values only; others are skipped). */
export const readCarets = (gdef) => {
  const out = new Map();
  if (!gdef || gdef.length < 12) return out;
  const v = new DataView(gdef.buffer, gdef.byteOffset, gdef.byteLength);
  const at = v.getUint16(8);
  if (!at) return out;
  const cov = at + v.getUint16(at);
  const n = v.getUint16(at + 2);
  const fmt = v.getUint16(cov);
  const gids = [];
  if (fmt === 1) { const k = v.getUint16(cov + 2); for (let i = 0; i < k; i++) gids.push(v.getUint16(cov + 4 + i * 2)); }
  else { const k = v.getUint16(cov + 2); for (let i = 0; i < k; i++) { const s = v.getUint16(cov + 4 + i * 6); const e = v.getUint16(cov + 6 + i * 6); for (let g = s; g <= e; g++) gids.push(g); } }
  for (let i = 0; i < n && i < gids.length; i++) {
    const lg = at + v.getUint16(at + 4 + i * 2);
    const k = v.getUint16(lg);
    const xs = [];
    for (let j = 0; j < k; j++) { const cv = lg + v.getUint16(lg + 2 + j * 2); if (v.getUint16(cv) === 1) xs.push(v.getInt16(cv + 2)); }
    out.set(gids[i], xs);
  }
  return out;
};
