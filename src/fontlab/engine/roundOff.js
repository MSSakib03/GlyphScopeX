// Every corner of an outline rounded, also where a curve meets a line or another curve (`roundCorners` of effects.js
// knows straight sides only). The edges are cut a little before the corner and joined by an arc; what is left of each
// edge keeps its curve exactly, and corners that are not touched keep their points.

import { fromSegments, splitAny, toSegments } from './contourOps';

const hyp = Math.hypot; const DEG = Math.PI / 180;
const unit = (a, b) => { const d = hyp(b.x - a.x, b.y - a.y); return d > 1e-6 ? { x: (b.x - a.x) / d, y: (b.y - a.y) / d } : null; };
const wayOut = (s) => { for (let i = 1; i < s.P.length; i++) { const u = unit(s.P[0], s.P[i]); if (u) return u; } return null; };
const wayIn = (s) => { const n = s.P.length - 1; for (let i = n - 1; i >= 0; i--) { const u = unit(s.P[i], s.P[n]); if (u) return u; } return null; };
const at = (s, t) => { let P = s.P; while (P.length > 1) P = P.slice(1).map((b, i) => ({ x: P[i].x + (b.x - P[i].x) * t, y: P[i].y + (b.y - P[i].y) * t })); return P[0]; };
const STEPS = 24;
/** How far along the segment is: lengths up to each of 24 steps. */
const table = (s) => { const L = [0]; let p = s.P[0]; for (let i = 1; i <= STEPS; i++) { const q = at(s, i / STEPS); L.push(L[i - 1] + hyp(q.x - p.x, q.y - p.y)); p = q; } return L; };
const timeAt = (L, d) => { let i = 1; while (i < STEPS && L[i] < d) i++; const w = L[i] - L[i - 1]; return (i - 1 + (w ? (d - L[i - 1]) / w : 0)) / STEPS; };

/**
 * The contours with their corners rounded. `radius` in font units (as far as the edges beside a corner are long enough);
 * `least`: the smallest turn that is a corner, in degrees; `which(turn)`: which corners, by their turn (all when not given).
 */
export const roundOff = (contours, radius, { least = 25, which = null } = {}) => (!(radius > 0) ? contours : contours.map((c) => {
  if (c.length < 3) return c;
  const segs = toSegments(c).filter(s => s.P.some(p => hyp(p.x - s.P[0].x, p.y - s.P[0].y) > 1e-6)); const n = segs.length; if (n < 2) return c;
  const L = segs.map(table);
  const cuts = segs.map((s, i) => { // the corner where segment i begins
    const a = wayIn(segs[(i - 1 + n) % n]); const b = wayOut(s); if (!a || !b) return null;
    const turn = Math.atan2(a.x * b.y - a.y * b.x, a.x * b.x + a.y * b.y); const size = Math.abs(turn); if (size < least * DEG || size > 176 * DEG || (which && !which(turn))) return null;
    const room = Math.min(L[(i - 1 + n) % n][STEPS], L[i][STEPS]) * 0.48; const d = Math.min(radius * Math.min(2, Math.tan(size / 2)), room); return d < 1 ? null : { d, size };
  });
  if (cuts.every(x => !x)) return c;
  const kept = segs.map((s, i) => {
    const from = cuts[i]?.d || 0; const to = cuts[(i + 1) % n]?.d || 0; if (!from && !to) return s; const all = L[i][STEPS];
    const ts = [...(from ? [timeAt(L[i], from)] : []), ...(to ? [timeAt(L[i], all - to)] : [])]; const parts = splitAny(s, ts); return parts[from ? 1 : 0] || s;
  });
  const out = [];
  kept.forEach((s, i) => {
    if (cuts[i]) {
      const before = kept[(i - 1 + n) % n]; const A = before.P[before.P.length - 1]; const B = s.P[0]; const a = wayIn(before); const b = wayOut(s); const turn = Math.acos(Math.max(-1, Math.min(1, a.x * b.x + a.y * b.y)));
      const gap = hyp(B.x - A.x, B.y - A.y); const h = turn > 0.02 ? (gap / (2 * Math.sin(turn / 2))) * (4 / 3) * Math.tan(turn / 4) : gap / 3; // (the arc through both ends that leaves them along the edges)
      out.push({ kind: 'cubic', P: [{ ...A, smooth: true }, { x: A.x + a.x * h, y: A.y + a.y * h }, { x: B.x - b.x * h, y: B.y - b.y * h }, B] });
      out.push({ ...s, P: [{ ...s.P[0], smooth: true }, ...s.P.slice(1)] });
    } else out.push(s);
  });
  return fromSegments(out);
}));
