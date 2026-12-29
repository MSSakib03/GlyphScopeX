// A part shared by letters of one font (C8): some contours of a letter become a part with a name, and stand in this letter and in
// others as that part. When the part is redrawn every letter that has it follows; one letter can be let go of it at any time.
// It is a live piece (live.js 'part'), so beside it a letter keeps contours of its own, and a part that is made wider or taller
// keeps the thickness of its strokes. The part itself is a glyph that is left out of the finished font.

import { addGlyph, setOutline } from './edits';
import { metaOf, setMeta } from './source';
import { exactBounds } from './outline';
import { addPiece, drawPiece, livePieces, partPiece, placedPiece } from './live';

export const PART_TAG = 'part';
const partItems = (g) => (metaOf(g).live || []).filter(it => it.kind === 'part');
/** The parts of the font: [{ gid, name, label, used: gid[] }]: glyphs made here as parts, and any other glyph used as one. */
export const sharedParts = (p) => {
  const used = new Map(); p.glyphs.forEach((g, i) => { if (!g.removed) new Set(partItems(g).map(it => it.part)).forEach(n => used.set(n, [...(used.get(n) || []), i])); });
  return p.glyphs.flatMap((g, gid) => (!g.removed && g.contours?.length && (used.has(g.name) || (metaOf(g).tags || []).includes(PART_TAG)) ? [{ gid, name: g.name, label: g.name.replace(/^part\./, ''), used: used.get(g.name) || [] }] : []));
};
const freeName = (p, name) => { const clean = (name || 'part').trim().replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 24) || 'part'; const used = new Set(p.glyphs.filter(g => !g.removed).map(g => g.name)); let n = `part.${clean}`; for (let k = 2; used.has(n); k++) n = `part.${clean}${k}`; return n; };
/**
 * Make a part of some contours of a letter; the letter has them as the part from now on.
 * @returns {{ project, name: string|null }}
 */
export const makePart = (p, gid, idx, name) => {
  const g = p.glyphs[gid]; const set = new Set(idx); const mine = g.contours.filter((_, i) => set.has(i)); const b = mine.length ? exactBounds(mine) : null; if (!b) return { project: p, name: null };
  const part = freeName(p, name); let q = addGlyph(p, { name: part, advance: Math.max(1, Math.round(b.xMax + Math.max(0, b.xMin))), contours: mine.map(c => c.map(pt => ({ ...pt }))) }); q = setMeta(q, [q.glyphs.length - 1], { tags: [PART_TAG], noExport: true });
  const kept = livePieces(g).filter(x => x.idx.every(i => !set.has(i))).map(x => x.item); // (strokes that went into the part are its outline now)
  // (the shapes stay where they are among the others: in their layer, and in the order the other masters have them)
  const it = partPiece(q, part, { x: b.xMin, y: b.yMin }); const made = drawPiece(q, it); const at = g.contours.flatMap((_, i) => (set.has(i) ? [i] : []));
  q = setMeta(setOutline(q, gid, { contours: g.contours.map((c, i) => (set.has(i) ? made[at.indexOf(i)] : c)) }), [gid], { live: [...kept, placedPiece(it, made)] }); return { project: q, name: part };
};
/** Put a part into letters, where it stands in `like` (a letter that has it) or where it was drawn. Letters that have it, or are built of components, are left. */
export const usePartIn = (p, name, gids, like = null) => {
  const src = p.glyphs.find(g => !g.removed && g.name === name); const b = src && exactBounds(src.contours); if (!b) return { project: p, changed: [] }; const model = like !== null ? partItems(p.glyphs[like]).find(it => it.part === name) : null; let q = p; const changed = [];
  gids.forEach((gid) => { const g = q.glyphs[gid]; if (!g || g.removed || g.name === name || g.components?.length || partItems(g).some(it => it.part === name)) return; const it = partPiece(q, name, model || { x: b.xMin, y: b.yMin }); const empty = !g.contours?.length; const next = addPiece(q, gid, it); if (next === q) return; q = next; if (empty && like !== null) q = { ...q, glyphs: q.glyphs.map((x, i) => (i === gid ? { ...x, advance: p.glyphs[like].advance } : x)) }; changed.push(gid); });
  return { project: q, changed };
};
/** A letter lets go of a part: its outline stays as it is and follows no more. */
export const letGoPart = (p, gid, name) => setMeta(p, [gid], { live: (metaOf(p.glyphs[gid]).live || []).filter(it => !(it.kind === 'part' && it.part === name)) });
