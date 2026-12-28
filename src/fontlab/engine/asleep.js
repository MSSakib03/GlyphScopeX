// A stroke whose outline was changed by hand is an outline from then on (live.js lets it go). What it was made from is
// not thrown away (D119): it sleeps beside the drawing, in `glyph.meta.asleep`, and knows the outline that took its
// place, so "Make strokes again" can put the stroke back at any time, also after the font was saved and opened.
//
//   meta.asleep: live items (strokes and joined strokes) whose `at` is the form of the outline that is there now

import { drawPiece, livePieces, pieceNow, placedPiece } from './live';
import { setOutline } from './edits';
import { metaOf, setMeta } from './source';
import { restingLive } from './layerEffects';

const MOST = 60; // sleeping strokes kept in one letter
const KINDS = ['stroke', 'join'];
/** The sleeping strokes of a glyph whose outline is still there: [{ item, idx, dx, dy }]. */
export const asleepIn = (g) => { const list = metaOf(g).asleep; return Array.isArray(list) && list.length && g.contours?.length ? livePieces({ contours: g.contours, meta: { live: list.filter(x => x && KINDS.includes(x.kind) && Array.isArray(x.at)) } }) : []; };
export const asleepCount = (g) => asleepIn(g).reduce((n, x) => n + (x.item.kind === 'join' ? x.item.items.length : 1), 0);

/**
 * After a change: the strokes that were let go because their outline was changed go to sleep, and those asleep learn
 * the outline as it is now. Goes with every change to the project, before anything else follows it.
 */
export const keepAsleep = (prev, next) => {
  if (!prev || !next || prev.glyphs === next.glyphs) return next;
  let q = next;
  next.glyphs.forEach((g, gid) => {
    const was = prev.glyphs[gid]; if (!was || g === was || g.removed || g.name !== was.name || g.contours === was.contours || !(was.meta?.live?.length || was.meta?.asleep?.length)) return;
    if (!g.contours?.length) { if (g.meta?.asleep) q = setMeta(q, [gid], { asleep: undefined }); return; } // (emptied: nothing is left to put a stroke in the place of)
    const now = livePieces(g); const covered = new Set(now.flatMap(x => x.idx)); const awake = new Set((metaOf(g).live || []).filter(it => now.some(x => x.item === it)).flatMap(it => [it.id, ...(it.items || []).map(o => o.id)])); restingLive(g).forEach(id => awake.add(id));
    const kept = asleepIn(g); const ids = new Set(kept.map(x => x.item.id)); const taken = new Set(kept.flatMap(x => x.idx)); const more = [];
    // the same number of contours: the changed one stands where the stroke's was
    if (g.contours.length === was.contours.length) [...livePieces(was), ...asleepIn(was)].forEach((x) => {
      if (!KINDS.includes(x.item.kind) || ids.has(x.item.id) || awake.has(x.item.id) || x.idx.some(i => covered.has(i) || taken.has(i) || !g.contours[i]?.length)) return;
      if (x.item.kind === 'join' && x.item.items.some(o => awake.has(o.id))) return;
      ids.add(x.item.id); x.idx.forEach(i => taken.add(i)); more.push(placedPiece(pieceNow(x), x.idx.map(i => g.contours[i])));
    });
    const had = metaOf(g).asleep || []; if (!more.length && had.length === kept.length) return;
    const list = [...kept.map(x => x.item), ...more].slice(-MOST); q = setMeta(q, [gid], { asleep: list.length ? list : undefined });
  });
  return q;
};

/** The sleeping strokes of a glyph are strokes again: each is painted anew in the place of the outline that was made of it. `has`: (contour number) → whether it may be touched (the layer in hand). PathKit must have loaded. */
export const wakeStrokes = (p, gid, has = () => true) => {
  const g = p.glyphs[gid]; const those = asleepIn(g).filter(x => x.idx.every(has)); if (!those.length) return p;
  const put = new Map(); const gone = new Set(); const live = [];
  those.forEach((x) => { const { at: _at, ...item } = pieceNow(x); const made = drawPiece(p, item, null); if (!made.length) return; live.push(placedPiece(item, made)); put.set(x.idx[0], made); x.idx.slice(1).forEach(i => gone.add(i)); });
  if (!live.length) return p;
  const woken = new Set(live.map(it => it.id)); const rest = metaOf(g).asleep.filter(it => !woken.has(it.id)); const kept = livePieces(g).map(x => x.item);
  const q = setOutline(p, gid, { contours: g.contours.flatMap((c, i) => put.get(i) || (gone.has(i) ? [] : [c])) });
  return setMeta(q, [gid], { live: [...kept, ...live], asleep: rest.length ? rest : undefined });
};
