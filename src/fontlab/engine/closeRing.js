// A line that comes back to where it began is closed: the o, the zero, the ring over a letter. A hand never lands on the
// very place it started from. It stops a little short, runs a little past, or comes in beside, and the two ends of the
// stroke then lie on each other with a step between them. Here the ends are brought to one place, what ran past goes,
// and the rest of the line gives way a little on both sides, so that no place of it is pushed.

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const ease = (t) => t * t * (3 - 2 * t);
/** The way the line runs at place i, over a stretch of `far` units on the side `side` of it. */
const wayAt = (pts, i, far, side) => { let j = i; let l = 0; while (pts[j + side] && l < far) { l += dist(pts[j], pts[j + side]); j += side; } const d = dist(pts[i], pts[j]); return d > 1e-6 ? { x: (side * (pts[j].x - pts[i].x)) / d, y: (side * (pts[j].y - pts[i].y)) / d } : null; };

/**
 * The line closed, or the very same line when it is no ring. A closed one has its first and last place on one spot.
 * @param pts   [{ x, y, … }]
 * @param size  how wide the stroke is
 * @param reach how far apart the ends may be (units)
 */
export const closeRing = (pts, size, reach = size * 0.45) => {
  const n = pts.length; if (n < 12 || !(size > 0)) return pts;
  const s = [0]; for (let i = 1; i < n; i++) s.push(s[i - 1] + dist(pts[i], pts[i - 1])); const total = s[n - 1]; if (total < size * 3.2) return pts;
  const spare = Math.min(size * 1.1, total * 0.16); const far = Math.min(size * 0.6, total * 0.08); let best = null;
  for (let i = 0; i < n && s[i] <= spare; i++) for (let j = n - 1; j > i && total - s[j] <= spare; j--) {
    const d = dist(pts[i], pts[j]); if (d > reach) continue; const cost = d + (s[i] + total - s[j]) * 0.2; if (best && cost >= best.cost) continue;
    const a = wayAt(pts, i, far, 1); const b = wayAt(pts, j, far, -1); if (!a || !b || a.x * b.x + a.y * b.y < 0.6) continue;
    best = { i, j, d, cost };
  }
  if (!best) return pts; const { i, j } = best; const line = pts.slice(i, j + 1); const m = line.length; if (m < 8) return pts;
  // a ring goes round something: a line that ran there and back on itself is none
  let area = 0; line.forEach((p, k) => { const q = line[(k + 1) % m]; area += p.x * q.y - q.x * p.y; }); const long = s[j] - s[i]; if (Math.abs(area) / 2 < long * long * 0.02) return pts;
  // what lies between the ends along the way is gone on with; what lies across it is given way to, half on each side
  const A = line[0]; const Z = line[m - 1]; const a = wayAt(line, 0, far, 1); const z = wayAt(line, m - 1, far, -1); const w = Math.hypot(a.x + z.x, a.y + z.y); const T = { x: (a.x + z.x) / w, y: (a.y + z.y) / w };
  const gap = Math.max(0, (A.x - Z.x) * T.x + (A.y - Z.y) * T.y); const off = { x: (A.x - Z.x - T.x * gap) / 2, y: (A.y - Z.y - T.y * gap) / 2 }; const give = Math.min(long * 0.25, Math.max(size, Math.hypot(off.x, off.y) * 12));
  const out = line.map((p, k) => {
    const from = s[i + k] - s[i]; const to = long - from; const u = (to < give ? ease(1 - to / give) : 0) - (from < give ? ease(1 - from / give) : 0); const { corner: _c, ...q } = p;
    return u ? { ...(k && k < m - 1 ? p : q), x: p.x + off.x * u, y: p.y + off.y * u } : p;
  });
  const p0 = out[m - 1]; const p3 = out[0]; const steps = Math.max(1, Math.ceil(gap / Math.max(1, size * 0.06)));
  for (let k = 1; k < steps; k++) { const t = k / steps; const v = 1 - t; const x1 = v * v * v; const x2 = 3 * v * v * t; const x3 = 3 * v * t * t; const x4 = t * t * t; const h = gap / 3; out.push({ x: x1 * p0.x + x2 * (p0.x + z.x * h) + x3 * (p3.x - a.x * h) + x4 * p3.x, y: x1 * p0.y + x2 * (p0.y + z.y * h) + x3 * (p3.y - a.y * h) + x4 * p3.y }); }
  if (gap > 0.01) out.push({ x: p3.x, y: p3.y }); else out[m - 1] = { ...out[m - 1], x: p3.x, y: p3.y };
  return out;
};
/** Whether a line is closed: it ends on the very place where it began, running on the way it set out. */
export const isRing = (pts) => { const n = pts.length; if (n < 8 || dist(pts[0], pts[n - 1]) > 0.02) return false; const a = wayAt(pts, 0, 4, 1); const b = wayAt(pts, n - 1, 4, -1); return !!a && !!b && a.x * b.x + a.y * b.y > 0.3; };
