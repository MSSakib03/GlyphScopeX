// A new stroke that looks like one already in the font (C9): the bowl of ব drawn once more for র. The lines of the hand are
// compared, not the outlines, so a stroke is known again whatever brush drew it. What comes back can stand in its place, which
// keeps the shapes of a font the same from letter to letter.

import { changePieces, livePieces, pieceNow, strokesOf } from './live';
import { hasInk } from './project';

const N = 24; const lines = new WeakMap(); // a stroke's line → its shape
const shapeOf = (line) => {
  if (lines.has(line)) return lines.get(line); const d = [0]; for (let i = 1; i < line.length; i++) d.push(d[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1])); const len = d[d.length - 1]; let out = null;
  if (len > 0) { const pts = []; let k = 0; for (let i = 0; i < N; i++) { const at = (len * i) / (N - 1); while (k < d.length - 2 && d[k + 1] < at) k++; const f = d[k + 1] > d[k] ? (at - d[k]) / (d[k + 1] - d[k]) : 0; pts.push([line[k][0] + (line[k + 1][0] - line[k][0]) * f, line[k][1] + (line[k + 1][1] - line[k][1]) * f]); }
    const cx = pts.reduce((s, q) => s + q[0], 0) / N; const cy = pts.reduce((s, q) => s + q[1], 0) / N; out = { len, cx, cy, bend: len / Math.max(1, Math.hypot(pts[N - 1][0] - pts[0][0], pts[N - 1][1] - pts[0][1])), pts: pts.map(q => [q[0] - cx, q[1] - cy]) }; }
  lines.set(line, out); return out;
};
const apart = (a, b) => { const way = (l) => a.pts.reduce((s, q, i) => s + Math.hypot(q[0] - l[i][0], q[1] - l[i][1]), 0) / N; return Math.min(way(b.pts), way(b.pts.slice().reverse())) / a.len; };
const ALIKE = 0.045; // the mean distance of two lines, as a share of their length
/**
 * The stroke of another letter that a stroke looks like, or null. Nearly straight and short strokes are never said to look
 * like anything: every stem is like every other. One that is the same already is no news either.
 * @returns {{ gid, id, off: number }|null}
 */
export const lookAlike = (p, gid, id) => {
  const mine = strokesOf(p.glyphs[gid]).find(x => x.item.id === id && !x.join)?.item; const a = mine && shapeOf(mine.line); if (!a || a.bend < 1.12 || a.len < p.upm * 0.3) return null; let best = null;
  p.glyphs.forEach((g, i) => { if (i === gid || g.removed || !g.meta?.live?.length || !hasInk(p, g)) return; strokesOf(g).forEach(({ item }) => { const b = shapeOf(item.line); if (!b || b.len / a.len > 1.2 || a.len / b.len > 1.2) return; const off = apart(a, b); if (off < ALIKE && (!best || off < best.off)) best = { gid: i, id: item.id, off }; }); });
  return best && best.off > 0.002 ? best : null;
};
/**
 * The stroke to look at after a change of a letter: the one that came in, or the one still waited with (`was.wait`) while only what hangs on
 * the letter was made anew (its conjuncts, its marks: they come a moment after the stroke). Null: none, or several (an Undo, a paste).
 * @param was  { ids: Set, wait: string|null }: the strokes before  @param ids  those now
 */
export const strokeToTell = (was, ids) => { const fresh = [...ids].filter(id => !was.ids.has(id)); return fresh.length ? (fresh.length === 1 ? fresh[0] : null) : ids.size === was.ids.size && ids.has(was.wait) ? was.wait : null; };
const moved = (l, dx, dy) => l.map(([x, y, ...more]) => [Math.round(x + dx), Math.round(y + dy), ...more]);
/** The stroke of the other letter in the place of this one: the same line, brush and size, where this one stands. */
export const useStrokeOf = (p, gid, id, like) => {
  const src = strokesOf(p.glyphs[like.gid]).find(x => x.item.id === like.id)?.item; const mine = livePieces(p.glyphs[gid]).map(pieceNow).find(it => it.id === id); if (!src || !mine) return p; const a = shapeOf(mine.line); const b = shapeOf(src.line); const dx = a.cx - b.cx; const dy = a.cy - b.cy;
  return changePieces(p, [gid], it => (it.id === id ? { ...src, id, at: undefined, line: moved(src.line, dx, dy), ...(src.raw ? { raw: moved(src.raw, dx, dy) } : {}) } : it));
};
