// What a place of a drawing is: ink, a hole or white; a hole filled, a shape made a hole. And a stroke that goes past another
// taken back to where they cross. Nobody has to know which way round a contour runs.

import { asLines, pointInPolygon, reverseContour, signedArea } from './outline';
import { nibLine, partsOf } from './strokeEdit';

const area = (c) => Math.abs(signedArea(c));
const windingAt = (c, x, y) => { const l = asLines(c); return pointInPolygon(x, y, l) ? Math.sign(signedArea(l)) : 0; };
/** The smallest contour round (x, y) and what lies there: { ci, ink, within }, or null outside every contour. `within`: how many others lie round it. */
export const regionAt = (contours, x, y, only = null) => {
  const w = contours.map((c, i) => (c.length > 2 && (!only || only.has(i)) ? windingAt(c, x, y) : 0)); const round = w.flatMap((v, i) => (v ? [i] : [])); if (!round.length) return null;
  const ci = round.reduce((a, b) => (area(contours[b]) < area(contours[a]) ? b : a));
  return { ci, ink: w.reduce((a, b) => a + b, 0) !== 0, within: round.length - 1 };
};
/** A hole filled: its contour goes. The same list when no hole lies there. */
export const fillHole = (contours, x, y, only = null) => { const r = regionAt(contours, x, y, only); return r && !r.ink && r.within ? contours.filter((_, i) => i !== r.ci) : contours; };
/** A shape that lies in the ink of another made a hole in it. The same list when it lies in none, or would not become one. */
export const cutHole = (contours, x, y, only = null) => {
  const r = regionAt(contours, x, y, only); if (!r?.ink || !r.within) return contours;
  const next = contours.map((c, i) => (i === r.ci ? reverseContour(c) : c)); return regionAt(next, x, y, only)?.ink ? contours : next;
};

const cross = (a, b, c, d) => { const rx = b.x - a.x; const ry = b.y - a.y; const wx = d.x - c.x; const wy = d.y - c.y; const den = rx * wy - ry * wx; if (Math.abs(den) < 1e-9) return null; const t = ((c.x - a.x) * wy - (c.y - a.y) * wx) / den; const u = ((c.x - a.x) * ry - (c.y - a.y) * rx) / den; return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : null; };
/**
 * The end of a stroke that goes past another one taken back to where their lines cross. `end`: 'start' | 'end'. Null when it
 * crosses none, or when more than half of it would go. @returns {object|null} the stroke, cut
 */
export const trimEnd = (item, end, others) => {
  if (item.kind !== 'stroke' || item.brush?.stamp != null || item.brush?.motif) return null; const line = nibLine(item); let s = 0; const at = [];
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i]; const b = line[i + 1]; const d = Math.hypot(b.x - a.x, b.y - a.y);
    others.forEach((o) => { if (o.id === item.id || o.kind !== 'stroke') return; const l = nibLine(o); for (let k = 0; k + 1 < l.length; k++) { const t = cross(a, b, l[k], l[k + 1]); if (t !== null) at.push(s + t * d); } }); s += d;
  }
  const least = Math.max(1, item.size * 0.05); const good = at.filter(v => v > least && v < s - least); if (!good.length) return null;
  const v = end === 'start' ? Math.min(...good) : Math.max(...good); if ((end === 'start' ? v : s - v) > s / 2) return null;
  const [got] = partsOf(item, [end === 'start' ? [v, s] : [0, v]], { line }); return got ? { ...got, id: item.id } : null;
};
