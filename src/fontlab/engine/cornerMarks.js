// The corners that were cut, rounded or given an ink trap, one by one (P43): where each was, which way it is pulled, and
// how large it is, so that one of them can be made larger or smaller on the letter itself and the others stay.

import { changePieces, livePieces, pieceNow, setEnds } from './live';

export const LEAST = 8; export const MOST = 400; // sizes in percent; below the least the corner is as sharp as it was
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * [{ id, i, end, size, unit, corner: { x, y }, dir: { x, y }, far, points }]: `corner`, the point as it was; `dir`, the way
 * the edges beside it go, which is the way to pull; `far`, how large it can become (percent) before the edges are used up;
 * `points`, the "contour:point" names of what stands there now.
 */
export const cornerMarks = (g) => livePieces(g).filter(x => x.item.kind === 'ends' && x.item.ends.some(e => e.corner)).flatMap((x) => {
  const { id, base, ends } = pieceNow(x); const n = base.length; const now = g.contours[x.idx[0]] || [];
  return ends.filter(e => e.corner && base[e.i]).map((e) => {
    const q = base[e.i]; const a = base[(e.i - 1 + n) % n]; const b = base[(e.i + 1) % n]; const A = dist(a, q); const B = dist(q, b); if (!A || !B) return null;
    const v = { x: (a.x - q.x) / A + (b.x - q.x) / B, y: (a.y - q.y) / A + (b.y - q.y) / B }; const d = Math.hypot(v.x, v.y); const dir = d > 0.05 ? { x: v.x / d, y: v.y / d } : { x: -(b.y - q.y) / B, y: (b.x - q.x) / B };
    const unit = e.unit || 40; const reach = (unit * e.size) / 100 + 4; const near = new Set(base.filter((p, k) => k !== e.i).map(p => `${p.x},${p.y}`));
    return { id, i: e.i, end: e.end, size: e.size, unit, corner: { x: q.x, y: q.y }, dir, far: Math.max(LEAST, Math.min(MOST, (Math.min(A, B) * 0.48 * 100) / unit)), points: now.flatMap((p, k) => (p.on && dist(p, q) <= reach * 1.3 && !near.has(`${p.x},${p.y}`) ? [`${x.idx[0]}:${k}`] : [])) };
  }).filter(Boolean);
});

/** One corner made `size` percent large; below the least it is taken off. The project itself when there is no such corner. */
export const resizeCorner = (p, gid, id, i, size) => {
  const x = livePieces(p.glyphs[gid]).find(q => q.item.id === id); const e = x?.item.ends?.find(q => q.i === i && q.corner); if (!e) return p; const v = Math.min(MOST, Math.round(size)); if (v === e.size) return p;
  return v < LEAST ? setEnds(p, gid, [[x.idx[0], i, true]], { end: null }) : changePieces(p, [gid], it => (it.id === id ? { ...it, ends: it.ends.map(q => (q.i === i && q.corner ? { ...q, size: v } : q)) } : it));
};
