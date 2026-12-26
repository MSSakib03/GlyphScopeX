// Few, well-placed points for shapes that come from a hand: brush strokes and traced pictures.
// A dense line is cut at its corners and at its leftmost, rightmost, highest and lowest places
// (where type designers put points), and one cubic is fitted to each piece, split only where it
// would stray further than the tolerance (Schneider's algorithm).

import { signedArea } from './outline';

const r = Math.round;
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
const dot = (a, b) => a.x * b.x + a.y * b.y;
const dist = (a, b) => { const x = a.x - b.x; const y = a.y - b.y; return Math.sqrt(x * x + y * y); }; // (Math.hypot is many times slower)
const unit = (v) => { const l = Math.sqrt(v.x * v.x + v.y * v.y); return l < 1e-9 ? { x: 0, y: 0 } : { x: v.x / l, y: v.y / l }; };
const bez = (P, t) => {
  const u = 1 - t; const a = u * u * u; const b = 3 * u * u * t; const c = 3 * u * t * t; const d = t * t * t;
  return { x: a * P[0].x + b * P[1].x + c * P[2].x + d * P[3].x, y: a * P[0].y + b * P[1].y + c * P[2].y + d * P[3].y };
};

/** Distance of p from the stretch a–b. */
const fromChord = (p, a, b) => {
  const d = sub(b, a); const L = dot(d, d);
  const t = L ? Math.max(0, Math.min(1, dot(sub(p, a), d) / L)) : 0;
  const x = p.x - a.x - t * d.x; const y = p.y - a.y - t * d.y; return Math.sqrt(x * x + y * y);
};
const isStraight = (pts, tol) => lineOn(pts, 0, pts.length - 1, tol);
/** Whether the loop runs straight for `span` steps from `from` on. */
const lineOn = (pts, from, span, tol) => { const n = pts.length; const a = pts[from % n]; const b = pts[(from + span) % n]; for (let i = 0; i <= span; i++) if (!(fromChord(pts[(from + i) % n], a, b) <= tol)) return false; return true; };

/** The cubic from the first to the last point, leaving along t1 and arriving along t2 (least squares). */
const oneCubic = (pts, u, t1, t2) => {
  const p0 = pts[0]; const p3 = pts[pts.length - 1];
  let c00 = 0; let c01 = 0; let c11 = 0; let x0 = 0; let x1 = 0;
  // (plain numbers: this is where the time goes)
  const { x: px, y: py } = p0; const { x: sx, y: sy } = p3; const { x: ax, y: ay } = t1; const { x: bx, y: by } = t2;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]; const t = u[i]; const v = 1 - t;
    const b0 = v * v * v; const b1 = 3 * v * v * t; const b2 = 3 * v * t * t; const b3 = t * t * t;
    const ux = ax * b1; const uy = ay * b1; const wx = bx * b2; const wy = by * b2;
    c00 += ux * ux + uy * uy; c01 += ux * wx + uy * wy; c11 += wx * wx + wy * wy;
    const qx = p.x - px * (b0 + b1) - sx * (b2 + b3); const qy = p.y - py * (b0 + b1) - sy * (b2 + b3);
    x0 += ux * qx + uy * qy; x1 += wx * qx + wy * qy;
  }
  const det = c00 * c11 - c01 * c01; const L = dist(p0, p3);
  let a = Math.abs(det) > 1e-9 ? (x0 * c11 - x1 * c01) / det : 0;
  let b = Math.abs(det) > 1e-9 ? (c00 * x1 - c01 * x0) / det : 0;
  // handles that turn back or run far past the other end make loops
  if (a < L * 1e-3 || b < L * 1e-3 || a > L * 3 || b > L * 3) { a = L / 3; b = L / 3; }
  return [p0, { x: p0.x + t1.x * a, y: p0.y + t1.y * a }, { x: p3.x + t2.x * b, y: p3.y + t2.y * b }, p3];
};

const lengths = (pts) => { const s = new Float64Array(pts.length); for (let i = 1; i < pts.length; i++) s[i] = s[i - 1] + dist(pts[i], pts[i - 1]); return s; };

/** One Newton step: the place on the curve nearest to each point. */
const reparam = (P, pts, u) => {
  const [{ x: ax, y: ay }, { x: bx, y: by }, { x: cx, y: cy }, { x: dx, y: dy }] = P; const out = new Float64Array(pts.length);
  for (let i = 0; i < pts.length; i++) {
    const t = u[i]; const v = 1 - t; const a = v * v * v; const b = 3 * v * v * t; const c = 3 * v * t * t; const d = t * t * t;
    const qx = a * ax + b * bx + c * cx + d * dx - pts[i].x; const qy = a * ay + b * by + c * cy + d * dy - pts[i].y;
    const x1 = 3 * (v * v * (bx - ax) + 2 * v * t * (cx - bx) + t * t * (dx - cx)); const y1 = 3 * (v * v * (by - ay) + 2 * v * t * (cy - by) + t * t * (dy - cy));
    const x2 = 6 * (v * (cx - 2 * bx + ax) + t * (dx - 2 * cx + bx)); const y2 = 6 * (v * (cy - 2 * by + ay) + t * (dy - 2 * cy + by));
    const den = x1 * x1 + y1 * y1 + (qx * x2 + qy * y2);
    out[i] = Math.abs(den) < 1e-9 ? t : Math.max(0, Math.min(1, t - (qx * x1 + qy * y1) / den));
  }
  return out;
};

const worst = (P, pts, u) => {
  const [{ x: ax, y: ay }, { x: bx, y: by }, { x: cx, y: cy }, { x: dx, y: dy }] = P; let e = 0; let at = 1;
  for (let i = 1; i < pts.length - 1; i++) {
    const t = u[i]; const v = 1 - t; const a = v * v * v; const b = 3 * v * v * t; const c = 3 * v * t * t; const d = t * t * t;
    const x = a * ax + b * bx + c * cx + d * dx - pts[i].x; const y = a * ay + b * by + c * cy + d * dy - pts[i].y; const far = Math.sqrt(x * x + y * y); if (far > e) { e = far; at = i; }
  }
  return [e, at];
};

/** Cubics (4 points each) through a run of points, within `tol`, with the given end directions. */
const fitRun = (pts, t1, t2, tol, depth = 0) => {
  if (pts.length < 3 || isStraight(pts, tol * 0.25)) {
    const L = dist(pts[0], pts[pts.length - 1]) / 3; const p0 = pts[0]; const p3 = pts[pts.length - 1];
    const way = unit(sub(p3, p0));
    if (dot(way, t1) > 0.9995 && dot(way, t2) < -0.9995) return [[p0, p3]];
    // a handle that leaves the line at an angle is short, or a long straight stretch would bulge
    const len = (t) => Math.min(L, (tol * 0.5) / Math.max(1e-6, Math.abs(way.x * t.y - way.y * t.x))); const a = len(t1); const b = len(t2);
    return [[p0, { x: p0.x + t1.x * a, y: p0.y + t1.y * a }, { x: p3.x + t2.x * b, y: p3.y + t2.y * b }, p3]];
  }
  const s = lengths(pts); const total = s[s.length - 1] || 1;
  let u = s.map(v => v / total);
  let P = oneCubic(pts, u, t1, t2); let [e, at] = worst(P, pts, u);
  for (let k = 0; k < 6 && e > tol && e < tol * 12; k++) { u = reparam(P, pts, u); P = oneCubic(pts, u, t1, t2); [e, at] = worst(P, pts, u); }
  if (e <= tol || depth > 12) return [P];
  const w = Math.max(1, Math.min(at, pts.length - 1 - at, 3));
  const mid = unit(sub(pts[at + w], pts[at - w]));
  const back = { x: -mid.x, y: -mid.y };
  return [...fitRun(pts.slice(0, at + 1), t1, back, tol, depth + 1), ...fitRun(pts.slice(at), mid, t2, tol, depth + 1)];
};

/** Points added so that none are further apart than `step`. */
const densify = (pts, step, closed) => {
  const out = [];
  const n = pts.length;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = pts[i]; const b = pts[(i + 1) % n]; const k = Math.max(1, Math.ceil(dist(a, b) / step));
    for (let j = 0; j < k; j++) out.push(j ? { x: a.x + (b.x - a.x) * j / k, y: a.y + (b.y - a.y) * j / k } : a);
  }
  if (!closed) out.push(pts[n - 1]);
  return out;
};

/** Where a series on a loop turns round by more than `least`: the tops and bottoms that matter. */
const turnsOf = (v, least) => {
  const n = v.length; let start = 0;
  for (let i = 1; i < n; i++) if (v[i] < v[start]) start = i;
  const found = []; let up = true; let best = start;
  for (let k = 1; k <= n; k++) {
    const i = (start + k) % n;
    if (up ? v[i] >= v[best] : v[i] <= v[best]) { best = i; continue; }
    if (Math.abs(v[i] - v[best]) > least) { found.push(best); up = !up; best = i; }
  }
  if (found.length) found.push(start);
  // the middle of a flat top, not its end
  return found.map((i) => {
    let a = 0; let b = 0;
    while (a < n / 4 && Math.abs(v[(i - a - 1 + n) % n] - v[i]) < 0.05) a++;
    while (b < n / 4 && Math.abs(v[(i + b + 1) % n] - v[i]) < 0.05) b++;
    return (i + Math.round((b - a) / 2) + n) % n;
  });
};

/** The long straight stretches of a loop, as [from, count of steps]: a stem's sides, a headline. */
const straightsOf = (pts, step, tolerance) => {
  const n = pts.length; const least = Math.ceil((tolerance * 45) / step); const w = 4;
  if (n < least * 2) return [];
  const dir = pts.map((p, i) => unit(sub(pts[(i + w) % n], p)));
  // start where the line bends, so no stretch is cut in two by the start of the loop
  let start = 0; let bend = 2;
  dir.forEach((d, i) => { const c = dot(d, dir[(i + w) % n]); if (c < bend) { bend = c; start = i; } });
  const found = []; const cos = Math.cos(0.8 * Math.PI / 180);
  for (let k = 0; k < n;) {
    const from = start + k; let m = 0;
    while (k + m + 1 < n && dot(dir[(from + m + 1) % n], dir[from % n]) > cos) m++;
    const span = m + w;
    if (span >= least && lineOn(pts, from, span, tolerance * 0.3)) { found.push([from % n, span]); k += span; } else k += Math.max(1, m >= least ? w : 1);
  }
  return found;
};

/**
 * A closed dense line as a contour with few points.
 * @param {{x:number,y:number,corner?:boolean}[]} line  the loop, without a repeated end; points marked `corner` are kept as corners
 * @param {{ tolerance?: number, corner?: number, span?: number }} opts  how far the curve may stray, in units; the turn, in degrees, that makes a corner; `span` units of line on each side to judge a corner by (more for a rough line)
 */
export const fitLoop = (line, { tolerance = 1.5, corner = 42, span: seen = 0 } = {}) => {
  const clean = line.filter((p, i) => dist(p, line[(i - 1 + line.length) % line.length]) > 1e-6);
  if (clean.length < 3) return null;
  const step = Math.max(0.5, tolerance * 1.2);
  const pts = densify(clean, step, true); const n = pts.length;
  if (n < 8) return clean.map(p => ({ x: r(p.x), y: r(p.y), on: true }));
  const at = (i) => pts[((i % n) + n) % n];
  const reach = Math.max(2, Math.min(Math.floor(n / 8), Math.max(4, Math.round(seen / step))));
  const cos = Math.cos(corner * Math.PI / 180);
  const turn = pts.map((p, i) => dot(unit(sub(p, pts[(i - reach + n) % n])), unit(sub(pts[(i + reach) % n], p))));
  const marks = new Map(); // index → 'corner' or the direction the curve passes in
  const known = new Set(pts.flatMap((p, i) => (p.corner ? [i] : [])));
  const byKnown = (i) => { for (let k = -reach; k <= reach; k++) if (known.has((i + k + n) % n)) return true; return false; };
  turn.forEach((c, i) => {
    if (c > cos || (known.size && byKnown(i))) return;
    for (let k = 1; k <= reach; k++) if (turn[(i - k + n) % n] <= c || turn[(i + k) % n] < c) return;
    marks.set(i, 'corner');
  });
  // steadying rounds a corner off: put it back where its two sides meet
  if (seen) {
    [...marks.keys()].forEach((i) => {
      const a = at(i - reach); const b = at(i + reach); const da = sub(a, at(i - 2 * reach)); const db = sub(b, at(i + 2 * reach));
      const den = da.x * db.y - da.y * db.x; if (Math.abs(den) < 1e-6) return;
      const t = ((b.x - a.x) * db.y - (b.y - a.y) * db.x) / den;
      const X = { x: a.x + da.x * t, y: a.y + da.y * t };
      if (t <= 0 || dist(X, pts[i]) > reach * step * 0.9) return;
      for (let k = 0; k <= reach; k++) { pts[(i - k + n) % n] = { x: X.x + (a.x - X.x) * k / reach, y: X.y + (a.y - X.y) * k / reach }; pts[(i + k) % n] = { x: X.x + (b.x - X.x) * k / reach, y: X.y + (b.y - X.y) * k / reach }; }
    });
  }
  known.forEach(i => marks.set(i, 'corner'));
  // a straight side between two corners has no top or bottom of its own
  const corners = [...marks.keys()].sort((a, b) => a - b);
  const sides = corners.length < 2 ? [] : corners.map((from, k) => {
    const span = ((corners[(k + 1) % corners.length] - from + n) % n) || n;
    return { from, span, flat: lineOn(pts, from, span, tolerance * 0.8) };
  });
  const nearMark = (i) => { for (let k = -reach * 2; k <= reach * 2; k++) if (marks.has(((i + k) % n + n) % n)) return true; return false; };
  // a long straight side keeps its own two ends, and the curves beside it leave along it
  straightsOf(pts, step, tolerance).forEach(([from, span]) => {
    if (sides.some(s => s.flat && (from - s.from + n) % n + span <= s.span + reach)) return; // part of a side that is one line anyway
    const way = unit(sub(at(from + span), at(from)));
    [from, (from + span) % n].forEach((i) => {
      if (!nearMark(i)) { marks.set(i, way); return; }
      // two straight sides meeting at a wide angle: a corner, though a gentle one
      for (let k = -reach * 2; k <= reach * 2; k++) {
        const j = ((i + k) % n + n) % n; const other = marks.get(j);
        if (!other || other === 'corner' || dot(other, way) > 0.995) continue;
        let v = i; for (let m = Math.min(0, k) - 2; m <= Math.max(0, k) + 2; m++) { const q = ((i + m) % n + n) % n; if (turn[q] < turn[v]) v = q; }
        marks.delete(j); marks.set(v, 'corner'); return;
      }
    });
    sides.push({ from, span, flat: true });
  });
  const onFlat = (i) => sides.some(s => s.flat && (i - s.from + n) % n <= s.span);
  [['x', { x: 0, y: 1 }], ['y', { x: 1, y: 0 }]].forEach(([axis, dir]) => {
    turnsOf(pts.map(p => p[axis]), tolerance * 2.5).forEach((i) => {
      if (nearMark(i) || onFlat(i)) return;
      const s = Math.sign(dot(sub(at(i + reach), at(i - reach)), dir)) || 1;
      marks.set(i, { x: dir.x * s, y: dir.y * s });
    });
  });
  if (!marks.size) marks.set(0, unit(sub(at(reach), at(-reach))));
  const order = [...marks.keys()].sort((a, b) => a - b);
  const out = [];
  order.forEach((from, k) => {
    const to = order[(k + 1) % order.length]; const span = ((to - from + n) % n) || n;
    const run = Array.from({ length: span + 1 }, (_, i) => at(from + i));
    const a = marks.get(from); const b = marks.get(to);
    const w = Math.min(reach, span);
    const add = (p, smooth) => out.push({ x: r(p.x), y: r(p.y), on: true, ...(smooth && { smooth: true }) });
    add(run[0], a !== 'corner');
    const way = unit(sub(run[span], run[0])); const along = (m) => m === 'corner' || dot(m, way) > 0.9998;
    // a long side that begins at a corner and runs on into a round is one line up to there
    if (((a === 'corner' && b === 'corner') || (span * step > tolerance * 45 && along(a) && along(b))) && isStraight(run, tolerance * 0.8)) return;
    const t1 = a === 'corner' ? unit(sub(run[w], run[0])) : a;
    const t2 = b === 'corner' ? unit(sub(run[span - w], run[span])) : { x: -b.x, y: -b.y };
    fitRun(run, t1, t2, tolerance).forEach((P, i) => {
      if (i) add(P[0], true);
      if (P.length === 4) out.push({ x: r(P[1].x), y: r(P[1].y), on: false, cubic: true }, { x: r(P[2].x), y: r(P[2].y), on: false, cubic: true });
    });
  });
  return tidy(out);
};

/** Handles on their own point and points on top of each other (rounding makes them) go. */
const tidy = (c) => {
  let pts = c;
  const same = (a, b) => a.x === b.x && a.y === b.y;
  // a segment that has shrunk to nothing
  for (let i = 0; i < pts.length && pts.length > 6;) {
    const n = pts.length; const p = pts[i];
    if (!p.on) { i++; continue; }
    const next = pts[(i + 1) % n]; const end = next.on ? next : pts[(i + 3) % n];
    if (end !== p && same(p, end)) { const drop = new Set(next.on ? [(i + 1) % n] : [(i + 1) % n, (i + 2) % n, (i + 3) % n]); pts = pts.filter((_, k) => !drop.has(k)); continue; }
    i++;
  }
  // a curve whose handles both sit on its ends is a line
  const n = pts.length; const drop = new Set();
  pts.forEach((p, i) => { if (p.on && !pts[(i + 1) % n].on && same(p, pts[(i + 1) % n]) && same(pts[(i + 2) % n], pts[(i + 3) % n])) { drop.add((i + 1) % n); drop.add((i + 2) % n); } });
  pts = drop.size ? pts.filter((_, i) => !drop.has(i)) : pts;
  return pts.filter(p => p.on).length >= 2 && pts.length >= 3 ? pts : null;
};

/** A contour as a dense line. */
const flatten = (given, step) => {
  // one of handles only passes midway between its last and first
  const z = given[given.length - 1]; const c = !z || given.some(p => p.on) ? given : [{ x: (given[0].x + z.x) / 2, y: (given[0].y + z.y) / 2, on: true }, ...given];
  const n = c.length; const first = c.findIndex(p => p.on);
  if (first < 0) return [];
  const out = []; let prev = c[first];
  for (let k = 1; k <= n;) {
    const p = c[(first + k) % n];
    out.push({ x: prev.x, y: prev.y });
    if (p.on) { prev = p; k++; continue; }
    let P; let used;
    if (p.cubic) { const h2 = c[(first + k + 1) % n]; const e = c[(first + k + 2) % n]; P = [prev, p, h2, e]; used = 3; }
    else {
      const q = c[(first + k + 1) % n]; const e = q.on ? q : { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, on: true };
      P = [prev, { x: prev.x + (p.x - prev.x) * 2 / 3, y: prev.y + (p.y - prev.y) * 2 / 3 }, { x: e.x + (p.x - e.x) * 2 / 3, y: e.y + (p.y - e.y) * 2 / 3 }, e]; used = q.on ? 2 : 1;
    }
    const m = Math.max(2, Math.min(60, Math.ceil((dist(P[0], P[1]) + dist(P[1], P[2]) + dist(P[2], P[3])) / step)));
    for (let j = 1; j < m; j++) out.push(bez(P, j / m));
    prev = P[3]; k += used;
  }
  return out;
};

/** Contours drawn again with fewer points, within `tolerance` units of where they were. `always` redraws them even when that saves none (to put points back at the extremes); a speck too small for that goes, and anything else gets whole units. */
export const refit = (contours, tolerance = 1.5, { always = false } = {}) => {
  const specks = new Set();
  const out = contours.map(c => {
    const next = fitLoop(flatten(c, Math.max(1, tolerance)), { tolerance });
    if (!always) return next && next.length < c.length ? next : c;
    const whole = next || c.map(p => ({ ...p, x: r(p.x), y: r(p.y) })); if (Math.abs(signedArea(whole)) < 16) specks.add(whole);
    return whole;
  });
  return specks.size < out.length ? out.filter(c => !specks.has(c)) : out;
};

/**
 * A hand's shake taken out of an open line: each point moves to the average of those within `reach` units along the line. The ends stay.
 * A place marked `corner: true` (where the hand rested: pauseCorners.js) stays as well, with its mark: the line is steadied on each side of it.
 */
export const steady = (points, reach) => {
  const pts = points.filter((p, i) => i === 0 || dist(p, points[i - 1]) > 1e-6);
  if (pts.length < 3 || reach <= 0) return pts;
  const marks = []; for (let i = 1; i < pts.length - 1; i++) if (pts[i].corner === true) marks.push(i);
  if (marks.length) { const stops = [0, ...marks, pts.length - 1]; return stops.slice(1).flatMap((to, k) => { const part = steady(pts.slice(stops[k], to + 1), reach); return k ? part.slice(1) : part; }); }
  const line = densify(pts, Math.max(0.5, reach / 4), false); const s = lengths(line); const total = s[s.length - 1];
  return line.map((p, i) => {
    const w = Math.min(reach, s[i], total - s[i]); // nearer an end, a smaller window
    if (w < 1e-6) return p;
    let x = 0; let y = 0; let sum = 0;
    const take = (j) => { const k = 1 - Math.abs(s[j] - s[i]) / (w * 1.001); x += line[j].x * k; y += line[j].y * k; sum += k; };
    take(i);
    for (let j = i - 1; j >= 0 && s[i] - s[j] <= w; j--) take(j);
    for (let j = i + 1; j < line.length && s[j] - s[i] <= w; j++) take(j);
    return { x: x / sum, y: y / sum };
  });
};

/** The same for a closed line, whose ends meet. */
export const steadyLoop = (points, reach) => {
  if (points.length < 4 || reach <= 0) return points;
  const n = points.length; const s = [0];
  for (let i = 1; i <= n; i++) s.push(s[i - 1] + dist(points[i % n], points[i - 1]));
  const total = s[n]; const w = Math.min(reach, total / 6);
  return points.map((p, i) => {
    let x = p.x; let y = p.y; let sum = 1;
    [-1, 1].forEach((d) => {
      for (let j = 1; j < n / 2; j++) {
        const k = ((i + d * j) % n + n) % n; const gap = Math.abs(s[k] - s[i]); const far = Math.min(gap, total - gap);
        if (far >= w) break;
        const m = 1 - far / w; x += points[k].x * m; y += points[k].y * m; sum += m;
      }
    });
    return { x: x / sum, y: y / sum };
  });
};

/** Where an open line turns sharply (indices): its direction `reach` units before and after differ by over 42°. */
const sharpTurns = (pts, reach) => {
  const s = lengths(pts); const cos = Math.cos(42 * Math.PI / 180);
  const near = (i, d) => { let j = i; while (j + d >= 0 && j + d < pts.length && Math.abs(s[j] - s[i]) < reach) j += d; return j; };
  const turn = pts.map((p, i) => (i && i < pts.length - 1 ? dot(unit(sub(p, pts[near(i, -1)])), unit(sub(pts[near(i, 1)], p))) : 1));
  return turn.flatMap((c, i) => {
    if (c > cos) return [];
    for (let j = i - 1; j >= 0 && s[i] - s[j] <= reach; j--) if (turn[j] <= c) return [];
    for (let j = i + 1; j < pts.length && s[j] - s[i] <= reach; j++) if (turn[j] < c) return [];
    return [i];
  });
};

/**
 * Where an open line is cut into pieces for fitting (indices): its sharp turns, and the places marked `corner: true`
 * (where the hand rested to plant a corner: pauseCorners.js). A sharp turn right beside a marked place is that place.
 * With no place marked this is `sharpTurns`.
 */
export const cornersIn = (pts, reach) => {
  const turns = sharpTurns(pts, reach); const marked = []; for (let i = 1; i < pts.length - 1; i++) if (pts[i].corner === true) marked.push(i);
  if (!marked.length) return turns;
  const s = lengths(pts);
  return [...turns.filter(i => !marked.some(m => Math.abs(s[m] - s[i]) < reach)), ...marked].sort((a, b) => a - b);
};

/** An open line as cubics [[p0, h1, h2, p3] or [p0, p3], …], within `tolerance` units; its corners stay corners. */
export const fitLine = (points, tolerance = 1.5) => {
  const given = points.filter((p, i) => i === 0 || dist(p, points[i - 1]) > 1e-6);
  if (given.length < 2) return [];
  // long gaps are filled in, or the curve could swing out between two points unseen
  const line = densify(given, Math.max(4, tolerance * 4), false);
  const cuts = [0, ...cornersIn(line, Math.max(6, tolerance * 5)), line.length - 1];
  return cuts.slice(1).flatMap((to, k) => fitPiece(line.slice(cuts[k], to + 1), tolerance));
};

const fitPiece = (pts, tolerance) => {
  if (pts.length < 2) return [];
  if (isStraight(pts, tolerance)) return [[pts[0], pts[pts.length - 1]]];
  const w = Math.min(3, pts.length - 1);
  return fitRun(pts, unit(sub(pts[w], pts[0])), unit(sub(pts[pts.length - 1 - w], pts[pts.length - 1])), tolerance);
};

/** Whether a hand meant a straight line: long, and never far from its chord. */
export const meantStraight = (points, width) => {
  if (points.length < 2) return false;
  const L = dist(points[0], points[points.length - 1]);
  return L > width * 2.5 && isStraight(points, L * 0.035);
};

/**
 * The end of a straight brush stroke from `a` towards `b`: level, upright or at 45° when `b` is
 * near one of those. Level strokes near one of the font's lines (`ys`) put their upper or lower
 * edge on it, so a headline is as straight as the line it hangs from.
 */
export const straightStroke = (a, b, width, { ys = [], reach = 0, within = 0.2 } = {}) => {
  const len = dist(a, b); const step = Math.PI / 4;
  const ang = Math.atan2(b.y - a.y, b.x - a.x); const near = Math.round(ang / step) * step;
  const on = Math.abs(ang - near) < within;
  const end = on ? { x: a.x + Math.cos(near) * len * Math.cos(ang - near), y: a.y + Math.sin(near) * len * Math.cos(ang - near) } : b;
  if (!on || Math.abs(Math.sin(near)) > 1e-6) return [a, end];
  let best = null;
  ys.forEach((y) => [-1, 1].forEach((side) => { const d = y - (a.y + side * width / 2); if (Math.abs(d) <= reach && (!best || Math.abs(d) < Math.abs(best))) best = d; }));
  return [{ x: a.x, y: a.y + (best || 0) }, { x: end.x, y: a.y + (best || 0) }];
};

// --- for the brush engine (strokeOutline.js): the fitter's own pieces, as they are ----------------------

/**
 * One cubic through a run of points with the given end directions, never split: [[p0, h1, h2, p3]] or
 * [[p0, p3]] for a straight run, and how far the worst point is from it.
 */
export const fitOne = (pts, t1, t2, tol = 1.5) => {
  if (pts.length < 3 || isStraight(pts, tol * 0.25)) return { piece: fitRun(pts.length < 3 ? pts : [pts[0], pts[pts.length - 1]], t1, t2, tol)[0], far: 0 };
  const s = lengths(pts); const total = s[s.length - 1] || 1; let u = s.map(v => v / total);
  let P = oneCubic(pts, u, t1, t2); let [e] = worst(P, pts, u);
  for (let k = 0; k < 5 && e > tol * 0.5; k++) { const v = reparam(P, pts, u); const Q = oneCubic(pts, v, t1, t2); const [f] = worst(Q, pts, v); if (f >= e) break; u = v; P = Q; e = f; }
  return { piece: P, far: e };
};
export { fitRun, sharpTurns, densify };
