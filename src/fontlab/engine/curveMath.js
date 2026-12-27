// The arithmetic of cubic curves that the Pen, the Pencil and the curve helpers share.
// A cubic is four points [p0, h1, h2, p3]; a contour is the editor's: { x, y, on, cubic?, smooth? }.
// A contour is closed unless a function is told `closed: false`; an open one begins and ends on the curve.

import { explicitImplied } from '../editorOps';

export const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
export const dist = (a, b) => { const x = a.x - b.x; const y = a.y - b.y; return Math.sqrt(x * x + y * y); }; // (Math.hypot is many times slower)
export const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
export const dot = (a, b) => a.x * b.x + a.y * b.y;
export const cross = (a, b) => a.x * b.y - a.y * b.x;
export const unit = (v) => { const l = Math.sqrt(v.x * v.x + v.y * v.y); return l < 1e-9 ? { x: 0, y: 0 } : { x: v.x / l, y: v.y / l }; };
export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
/** The angle between two directions, in degrees, 0…180. */
export const angleBetween = (a, b) => { const la = Math.sqrt(dot(a, a)); const lb = Math.sqrt(dot(b, b)); return la < 1e-9 || lb < 1e-9 ? 0 : Math.acos(clamp(dot(a, b) / (la * lb), -1, 1)) * 180 / Math.PI; };

/** The place on a cubic at t. */
export const at = (P, t) => {
  const u = 1 - t; const a = u * u * u; const b = 3 * u * u * t; const c = 3 * u * t * t; const d = t * t * t;
  return { x: a * P[0].x + b * P[1].x + c * P[2].x + d * P[3].x, y: a * P[0].y + b * P[1].y + c * P[2].y + d * P[3].y };
};
/** The way a cubic runs at t (not of length one). At an end whose handle lies on it, the way towards the next point that does not. */
export const wayAt = (P, t) => {
  const u = 1 - t;
  let x = 3 * (u * u * (P[1].x - P[0].x) + 2 * u * t * (P[2].x - P[1].x) + t * t * (P[3].x - P[2].x));
  let y = 3 * (u * u * (P[1].y - P[0].y) + 2 * u * t * (P[2].y - P[1].y) + t * t * (P[3].y - P[2].y));
  if (x * x + y * y < 1e-12) {
    const [a, b] = t < 0.5 ? [P[0], dist(P[0], P[2]) > 1e-6 ? P[2] : P[3]] : [dist(P[3], P[1]) > 1e-6 ? P[1] : P[0], P[3]];
    x = b.x - a.x; y = b.y - a.y;
  }
  return { x, y };
};
/** How sharply a cubic bends at t: 1 / radius, with its sign (left turn positive). */
export const bendAt = (P, t) => {
  const u = 1 - t;
  const x1 = 3 * (u * u * (P[1].x - P[0].x) + 2 * u * t * (P[2].x - P[1].x) + t * t * (P[3].x - P[2].x));
  const y1 = 3 * (u * u * (P[1].y - P[0].y) + 2 * u * t * (P[2].y - P[1].y) + t * t * (P[3].y - P[2].y));
  const x2 = 6 * (u * (P[2].x - 2 * P[1].x + P[0].x) + t * (P[3].x - 2 * P[2].x + P[1].x));
  const y2 = 6 * (u * (P[2].y - 2 * P[1].y + P[0].y) + t * (P[3].y - 2 * P[2].y + P[1].y));
  const s = x1 * x1 + y1 * y1; return s < 1e-12 ? 0 : (x1 * y2 - y1 * x2) / (s * Math.sqrt(s));
};
/** A cubic cut in two at t (de Casteljau). */
export const split = (P, t) => {
  const a = lerp(P[0], P[1], t); const b = lerp(P[1], P[2], t); const c = lerp(P[2], P[3], t);
  const d = lerp(a, b, t); const e = lerp(b, c, t); const f = lerp(d, e, t);
  return [[P[0], a, d, f], [f, e, c, P[3]]];
};
/** The part of a cubic between two places. */
export const part = (P, t0, t1) => (t0 <= 0 ? (t1 >= 1 ? P : split(P, t1)[0]) : t1 >= 1 ? split(P, t0)[1] : split(split(P, t0)[1], (t1 - t0) / (1 - t0))[0]);

const roots = (p0, p1, p2, p3, margin) => {
  const a = -p0 + 3 * p1 - 3 * p2 + p3; const b = 2 * (p0 - 2 * p1 + p2); const c = p1 - p0; const out = [];
  if (Math.abs(a) < 1e-9) { if (Math.abs(b) > 1e-9) out.push(-c / b); }
  else { const disc = b * b - 4 * a * c; if (disc >= 0) { const s = Math.sqrt(disc); out.push((-b + s) / (2 * a), (-b - s) / (2 * a)); } }
  return out.filter(t => t > margin && t < 1 - margin);
};
/** Where a cubic is at its leftmost, rightmost, highest or lowest, away from its ends: sorted places. */
export const extremesOf = (P, margin = 0.02) => [...roots(P[0].x, P[1].x, P[2].x, P[3].x, margin), ...roots(P[0].y, P[1].y, P[2].y, P[3].y, margin)].sort((a, b) => a - b).filter((t, i, all) => !i || t - all[i - 1] > 1e-3);

/** How long a cubic is (16 chords: within a thousandth for the curves of letters). */
export const lengthOf = (P) => {
  if (P.length === 2) return dist(P[0], P[1]);
  let s = 0; let px = P[0].x; let py = P[0].y;
  for (let k = 1; k <= 16; k++) { const q = at(P, k / 16); const x = q.x - px; const y = q.y - py; s += Math.sqrt(x * x + y * y); px = q.x; py = q.y; }
  return s;
};

/** The place on a cubic (or a line of two points) nearest to p: { t, x, y, d }. */
export const nearestT = (P, p) => {
  if (P.length === 2) {
    const dx = P[1].x - P[0].x; const dy = P[1].y - P[0].y; const L = dx * dx + dy * dy;
    const t = L ? clamp(((p.x - P[0].x) * dx + (p.y - P[0].y) * dy) / L, 0, 1) : 0; const x = P[0].x + dx * t; const y = P[0].y + dy * t;
    return { t, x, y, d: Math.sqrt((x - p.x) * (x - p.x) + (y - p.y) * (y - p.y)) };
  }
  const ax = P[0].x; const ay = P[0].y; const bx = P[1].x; const by = P[1].y; const cx = P[2].x; const cy = P[2].y; const dx = P[3].x; const dy = P[3].y;
  const far = (t) => { const u = 1 - t; const a = u * u * u; const b = 3 * u * u * t; const c = 3 * u * t * t; const d = t * t * t; const x = a * ax + b * bx + c * cx + d * dx - p.x; const y = a * ay + b * by + c * cy + d * dy - p.y; return x * x + y * y; };
  let best = 0; let least = Infinity;
  for (let k = 0; k <= 16; k++) { const d = far(k / 16); if (d < least) { least = d; best = k / 16; } }
  // Newton on the distance, kept inside the stretch round the best of the seventeen
  let t = best; const lo = Math.max(0, best - 1 / 16); const hi = Math.min(1, best + 1 / 16);
  for (let k = 0; k < 6; k++) {
    const u = 1 - t; const qx = u * u * u * ax + 3 * u * u * t * bx + 3 * u * t * t * cx + t * t * t * dx - p.x; const qy = u * u * u * ay + 3 * u * u * t * by + 3 * u * t * t * cy + t * t * t * dy - p.y;
    const x1 = 3 * (u * u * (bx - ax) + 2 * u * t * (cx - bx) + t * t * (dx - cx)); const y1 = 3 * (u * u * (by - ay) + 2 * u * t * (cy - by) + t * t * (dy - cy));
    const x2 = 6 * (u * (cx - 2 * bx + ax) + t * (dx - 2 * cx + bx)); const y2 = 6 * (u * (cy - 2 * by + ay) + t * (dy - 2 * cy + by));
    const den = x1 * x1 + y1 * y1 + qx * x2 + qy * y2; if (Math.abs(den) < 1e-12) break;
    const next = clamp(t - (qx * x1 + qy * y1) / den, lo, hi); if (Math.abs(next - t) < 1e-7) { t = next; break; } t = next;
  }
  if (far(t) > least) t = best;
  const q = at(P, t); return { t, x: q.x, y: q.y, d: Math.sqrt(far(t)) };
};

/**
 * A contour as its stretches, in order: [{ i, P, line }]. `i` is the place in the contour of the point the stretch
 * begins at; `P` holds the contour's own points (two for a line, four for a curve). TrueType's curves are given as
 * cubics (`quad: true`), so every stretch can be handled alike.
 */
export const piecesOf = (given, closed = true) => {
  const c = given.some((p, i) => !p.on && !p.cubic && !given[(i + 1) % given.length].on && !given[(i + 1) % given.length].cubic) ? explicitImplied(given) : given;
  const n = c.length; const first = c.findIndex(p => p.on); const out = [];
  if (first < 0 || n < 2) return out;
  const start = closed ? first : 0; const count = closed ? n : n - 1;
  for (let k = 0; k < count;) {
    const i = (start + k) % n; const a = c[i]; const b = c[(i + 1) % n];
    if (b.on) { out.push({ i, P: [a, b], line: true }); k += 1; continue; }
    if (b.cubic) { out.push({ i, P: [a, b, c[(i + 2) % n], c[(i + 3) % n]], line: false }); k += 3; continue; }
    const e = c[(i + 2) % n];
    out.push({ i, P: [a, { x: a.x + (b.x - a.x) * 2 / 3, y: a.y + (b.y - a.y) * 2 / 3 }, { x: e.x + (b.x - e.x) * 2 / 3, y: e.y + (b.y - e.y) * 2 / 3 }, e], line: false, quad: true }); k += 2;
  }
  return out;
};
const R = (v) => Math.round(v) + 0; // (never -0)
/** A point on the curve as the contour holds it; the very same object when nothing about it changes. */
export const nodeOf = (p, round = true, smooth = p.smooth) => {
  const x = round ? R(p.x) : p.x; const y = round ? R(p.y) : p.y;
  if (p.on === true && x === p.x && y === p.y && !p.smooth === !smooth && !p.cubic) return p;
  return smooth ? { x, y, on: true, smooth: true } : { x, y, on: true };
};
export const handleOf = (p, round = true) => {
  const x = round ? R(p.x) : p.x; const y = round ? R(p.y) : p.y;
  return p.on === false && p.cubic === true && x === p.x && y === p.y ? p : { x, y, on: false, cubic: true };
};
/** Stretches back as a contour. An open one ends with the last stretch's end. */
export const fromPieces = (pieces, closed = true, round = true) => {
  const out = [];
  pieces.forEach((s) => { out.push(nodeOf(s.P[0], round)); if (s.P.length === 4) out.push(handleOf(s.P[1], round), handleOf(s.P[2], round)); });
  if (!closed && pieces.length) { const last = pieces[pieces.length - 1].P; out.push(nodeOf(last[last.length - 1], round)); }
  return out;
};

/** A stretch as places along it: flat arrays x, y (no end point), `steps` to a curve, one to a line. */
export const flatten = (pieces, steps = 12) => {
  const xs = []; const ys = []; const of = [];
  pieces.forEach((s, k) => {
    if (s.P.length === 2) { xs.push(s.P[0].x); ys.push(s.P[0].y); of.push(k); return; }
    for (let j = 0; j < steps; j++) { const q = at(s.P, j / steps); xs.push(q.x); ys.push(q.y); of.push(k); }
  });
  return { xs, ys, of };
};

/** The nearest place on a contour's stretches: { k (which stretch), t, x, y, d }, or null. */
export const nearestOnPieces = (pieces, p, reach = Infinity) => {
  let best = null;
  for (let k = 0; k < pieces.length; k++) {
    const P = pieces[k].P; const least = best ? best.d : reach;
    if (least < Infinity) {
      // a stretch whose box is further off than the best so far cannot win
      let x0 = P[0].x; let x1 = x0; let y0 = P[0].y; let y1 = y0;
      for (let j = 1; j < P.length; j++) { const q = P[j]; if (q.x < x0) x0 = q.x; else if (q.x > x1) x1 = q.x; if (q.y < y0) y0 = q.y; else if (q.y > y1) y1 = q.y; }
      const dx = p.x < x0 ? x0 - p.x : p.x > x1 ? p.x - x1 : 0; const dy = p.y < y0 ? y0 - p.y : p.y > y1 ? p.y - y1 : 0;
      if (dx * dx + dy * dy > least * least) continue;
    }
    const hit = nearestT(P, p);
    if (hit.d <= least && (!best || hit.d < best.d)) best = { k, ...hit };
  }
  return best;
};

/**
 * The cubic from the first to the last of a run of places that leaves along t1 and arrives against t2 (both of length
 * one, t2 pointing back into the run), nearest to the places between (least squares on the two handle lengths, then
 * each place moved to where the curve is nearest: Schneider's way). Returns { P, far, at }: the curve, how far the
 * worst place lies from it, and which place that is.
 *
 * This is the one fitter: the pencil and the pens (pencilFit.js, penOps.js), what a brush or an eraser makes of a line and
 * what is traced from a picture (curveFit.js, strokeOutline.js, traceOutline.js) all ask here for their curves.
 * @param rounds  how often the places are moved and the handles found again, at most
 * @param opts    enough: near enough, stop there; hopeless: so far off that another round is no use;
 *   best: give the nearest of all the rounds, and stop at the first that is no nearer than the one before
 */
export const fitCubic = (pts, t1, t2, rounds = 4, { enough = 1e-3, hopeless = Infinity, best = false } = {}) => {
  const n = pts.length; const p0 = pts[0]; const p3 = pts[n - 1]; const L = dist(p0, p3);
  const third = () => [p0, { x: p0.x + t1.x * L / 3, y: p0.y + t1.y * L / 3 }, { x: p3.x + t2.x * L / 3, y: p3.y + t2.y * L / 3 }, p3];
  if (n < 3) return { P: third(), far: 0, at: 0 };
  let u = new Float64Array(n); for (let i = 1; i < n; i++) u[i] = u[i - 1] + dist(pts[i], pts[i - 1]);
  const total = u[n - 1] || 1; for (let i = 1; i < n; i++) u[i] /= total;
  const px = p0.x; const py = p0.y; const sx = p3.x; const sy = p3.y; const ax = t1.x; const ay = t1.y; const bx = t2.x; const by = t2.y;
  let P = null; let far = 0; let where = 0; let kept = null;
  for (let round = 0; round <= rounds; round++) {
    let c00 = 0; let c01 = 0; let c11 = 0; let x0 = 0; let x1 = 0;
    for (let i = 0; i < n; i++) {
      const t = u[i]; const v = 1 - t; const b0 = v * v * v; const b1 = 3 * v * v * t; const b2 = 3 * v * t * t; const b3 = t * t * t;
      const ux = ax * b1; const uy = ay * b1; const wx = bx * b2; const wy = by * b2;
      c00 += ux * ux + uy * uy; c01 += ux * wx + uy * wy; c11 += wx * wx + wy * wy;
      const qx = pts[i].x - px * (b0 + b1) - sx * (b2 + b3); const qy = pts[i].y - py * (b0 + b1) - sy * (b2 + b3);
      x0 += ux * qx + uy * qy; x1 += wx * qx + wy * qy;
    }
    const det = c00 * c11 - c01 * c01;
    let a = Math.abs(det) > 1e-9 ? (x0 * c11 - x1 * c01) / det : 0; let b = Math.abs(det) > 1e-9 ? (c00 * x1 - c01 * x0) / det : 0;
    // handles that turn back or run far past the other end make loops
    if (a < L * 1e-3 || b < L * 1e-3 || a > L * 3 || b > L * 3) { a = L / 3; b = L / 3; }
    const cx = px + ax * a; const cy = py + ay * a; const dx = sx + bx * b; const dy = sy + by * b;
    P = [p0, { x: cx, y: cy }, { x: dx, y: dy }, p3]; far = 0; where = 0;
    const next = round < rounds ? new Float64Array(n) : null; if (next) next[n - 1] = 1;
    for (let i = 1; i < n - 1; i++) {
      const t = u[i]; const v = 1 - t;
      const qx = v * v * v * px + 3 * v * v * t * cx + 3 * v * t * t * dx + t * t * t * sx - pts[i].x; const qy = v * v * v * py + 3 * v * v * t * cy + 3 * v * t * t * dy + t * t * t * sy - pts[i].y;
      const e = qx * qx + qy * qy; if (e > far) { far = e; where = i; }
      if (!next) continue;
      const d1x = 3 * (v * v * (cx - px) + 2 * v * t * (dx - cx) + t * t * (sx - dx)); const d1y = 3 * (v * v * (cy - py) + 2 * v * t * (dy - cy) + t * t * (sy - dy));
      const d2x = 6 * (v * (dx - 2 * cx + px) + t * (sx - 2 * dx + cx)); const d2y = 6 * (v * (dy - 2 * cy + py) + t * (sy - 2 * dy + cy));
      const den = d1x * d1x + d1y * d1y + qx * d2x + qy * d2y;
      next[i] = Math.abs(den) < 1e-9 ? t : clamp(t - (qx * d1x + qy * d1y) / den, 0, 1);
    }
    far = Math.sqrt(far);
    if (best) { if (kept && far >= kept.far) return kept; kept = { P, far, at: where }; }
    if (!next || far <= enough || far >= hopeless) break;
    u = next;
  }
  return { P, far, at: where };
};

/** How far the furthest of some places lies from a cubic (each place measured to its nearest on the curve). */
export const farFrom = (P, pts) => { let far = 0; for (let i = 0; i < pts.length; i++) { const d = nearestT(P, pts[i]).d; if (d > far) far = d; } return far; };

/** Where two endless lines cross (a + s·u and b + k·v), with how far along each: { x, y, s, k }, or null when they run alike. */
export const crossing = (a, u, b, v) => {
  const den = cross(u, v); if (Math.abs(den) < 1e-9) return null;
  const w = sub(b, a); const s = cross(w, v) / den; const k = cross(w, u) / den;
  return { x: a.x + u.x * s, y: a.y + u.y * s, s, k };
};

/** Stretches cut at their leftmost, rightmost, highest and lowest places; a point made there is smooth. */
export const cutAtExtremes = (pieces, margin = 0.02, least = 0) => pieces.flatMap((s) => {
  if (s.P.length !== 4) return [s];
  let ts = extremesOf(s.P, margin);
  // an extreme that lies no further out than the ends do (by `least`) is no gain
  if (least > 0) ts = ts.filter((t) => { const q = at(s.P, t); const a = s.P[0]; const b = s.P[3]; return q.x < Math.min(a.x, b.x) - least || q.x > Math.max(a.x, b.x) + least || q.y < Math.min(a.y, b.y) - least || q.y > Math.max(a.y, b.y) + least; });
  if (!ts.length) return [s];
  const out = []; let rest = s.P; let done = 0;
  ts.forEach((t) => { const [l, r] = split(rest, (t - done) / (1 - done)); out.push({ P: l, line: false }); rest = [{ ...r[0], on: true, smooth: true }, r[1], r[2], r[3]]; done = t; });
  out.push({ P: rest, line: false });
  return out;
});
