// Drawing on both sides at once: an upright axis at x, a level one at y, or both. What is drawn is made
// again on the other side; where the two meet on the axis they become one line, so an O drawn as
// one half is whole and has no seam.
//
//   axis: { x: number | null, y: number | null }

import { reverseContour, exactBounds } from './outline';
import { pathOpsReady, removeOverlaps } from './pathops';

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const hasMirror = (axis) => !!axis && (Number.isFinite(axis.x) || Number.isFinite(axis.y));
const flipped = (axis, k) => (p) => {
  const q = { ...p, [k]: 2 * axis[k] - p[k] };
  // a flat tip leans the other way there
  if (Number.isFinite(p.turn)) q.turn = ((-p.turn % 180) + 180) % 180;
  return q;
};
const keysOf = (axis) => ['x', 'y'].filter(k => Number.isFinite(axis?.[k]));
/** Where points go on the other sides: one way for one axis, three for two. */
export const mirrorsOf = (axis) => { const [a, b] = keysOf(axis).map(k => flipped(axis, k)); return !a ? [] : b ? [a, b, p => b(a(p))] : [a]; };

/** One line with its other half at one axis: [{ pts, closed }]. */
const joinedAt = (axis, k, { pts, closed }, reach) => {
  const over = flipped(axis, k); const at = axis[k]; const off = (p) => Math.abs(p[k] - at);
  const other = () => ({ pts: pts.map(over), closed });
  if (closed) return pts.every(p => pts.some(q => dist(q, over(p)) < 0.5)) ? [{ pts, closed }] : [{ pts, closed }, other()]; // a round about the axis is its own other half
  // a line on the axis itself is its own other half: a stem drawn there stands exactly on it
  if (pts.every(p => off(p) <= reach)) return [{ pts: pts.map(p => ({ ...p, [k]: at })), closed }];
  const across = k === 'x' ? 'y' : 'x'; const n = pts.length - 1;
  if (n === 1 && Math.abs(pts[0][across] - pts[1][across]) < 1e-6 && (pts[0][k] - at) * (pts[1][k] - at) < 0) {
    // a bar straight across: as long on both sides as on its longer one
    const far = Math.max(off(pts[0]), off(pts[1])); return [{ pts: pts.map(p => ({ ...p, [k]: at + Math.sign(p[k] - at) * far })), closed }];
  }
  const meets = (i) => off(pts[i]) <= reach; const a = meets(0); const b = meets(n); if (!a && !b) return [{ pts, closed }, other()];
  const mine = pts.map((p, i) => ((a && !i) || (b && i === n) ? { ...p, [k]: at } : p));
  // the hand's time runs on through the second half, or it would seem to stand still at the meeting
  const last = mine[n].t; const back = mine.slice(0, -1).reverse().map(over).map(p => (Number.isFinite(p.t) && Number.isFinite(last) ? { ...p, t: 2 * last - p.t } : p));
  if (b) { const whole = [...mine, ...back]; if (a) whole[whole.length - 1] = { ...whole[whole.length - 1], x: whole[0].x, y: whole[0].y }; return [{ pts: whole, closed: a }]; }
  return joinedAt(axis, k, { pts: pts.slice().reverse().map((p, i, all) => (Number.isFinite(p.t) ? { ...p, t: all[0].t - p.t } : p)), closed }, reach);
};
/**
 * The lines to paint for one the hand drew: itself and those on the other sides, joined into one
 * where an end comes within `reach` of an axis. A line that closes that way ends where it began.
 * @param {{x:number,y:number,p?:number,t?:number,turn?:number}[]} pts
 * @returns {{ pts: object[], closed: boolean }[]}
 */
export const mirrorLine = (pts, axis, { reach = 0, closed = false } = {}) => {
  if (!pts.length) return []; let lines = [{ pts, closed }]; keysOf(axis).forEach((k) => { lines = lines.flatMap(l => joinedAt(axis, k, l, reach)); }); return lines;
};

const flipContour = (c, over) => reverseContour(c.map(over)); // turned round, so ink stays ink
/** Contours made again on the other sides of the axes, running the same way round as before; the originals are not among them. */
export const mirrorContours = (contours, axis) => mirrorsOf(axis).map(over => contours.map((c) => {
  // twice over is a half turn: that keeps the way round by itself
  const d = over({ x: 1, y: 0 }); const e = over({ x: 0, y: 1 }); const o = over({ x: 0, y: 0 }); const turns = (d.x - o.x) * (e.y - o.y) > 0; return turns ? c.map(over) : flipContour(c, over);
}));
/**
 * Contours with their other sides: apart where they lie apart, one outline where they meet at an
 * axis. Points within `reach` of an axis are put on it first. Joining needs PathKit; without it both stay whole.
 */
export const withMirror = (contours, axis, { reach = 0 } = {}) => {
  let all = contours;
  keysOf(axis).forEach((k) => {
    const near = all.map(c => c.map(p => (p.on && Math.abs(p[k] - axis[k]) <= reach ? { ...p, [k]: axis[k] } : p))); const [over] = mirrorContours(near, { [k]: axis[k] }); const b = exactBounds(near);
    const meet = b && b[`${k}Min`] <= axis[k] && b[`${k}Max`] >= axis[k]; const both = [...near, ...over]; all = meet && pathOpsReady() ? removeOverlaps(both) : both;
  });
  return all;
};
/** The middle of what is drawn, to put an axis there: { x, y }, or null when nothing is. */
export const middleOfInk = (contours) => { const b = exactBounds(contours); return b ? { x: Math.round((b.xMin + b.xMax) / 2), y: Math.round((b.yMin + b.yMax) / 2) } : null; };
