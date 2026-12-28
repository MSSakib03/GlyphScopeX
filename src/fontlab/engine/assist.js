// The hand's line made tidy: what was meant as a straight line, a line with corners, an arc, a round
// or an S becomes exactly that, and everything else stays as it was drawn.
//
//   tidyLine(points, { mode, scale, width, … }) → { kind, figure, pts, closed, label } | null
//
// A figure is one of
//   { kind: 'line', a, b }
//   { kind: 'poly', pts: corners, closed }
//   { kind: 'arc', cx, cy, rx, ry, rot, from, sweep }   rx = ry in a circle; closed when it goes all the way round
//   { kind: 's', arcs: [arc, arc] }                     two arcs that flow into each other
// 'gentle' takes only what is clearly meant; 'exact' takes the nearest of them. Units are the font's,
// angles in radians; `scale` is pixels per unit, for what depends on the finger and not on the letter.

import { intersect } from './contourOps';
import { simplifyLine } from './drawTools';
import { arcPiece, linePiece, nearestOnPiece, pathOf, pathPoints, pieceAt } from './rulers';

const TAU = Math.PI * 2;
const RAD = Math.PI / 180;
const r = (v) => Math.round(v) + 0; // (no -0)
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const dist = (a, b) => { const x = a.x - b.x; const y = a.y - b.y; return Math.sqrt(x * x + y * y); };
const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
/** The smallest turn from one direction to another, in radians. */
const turnOf = (a, b) => { const d = (b - a) % TAU; return d > Math.PI ? d - TAU : d <= -Math.PI ? d + TAU : d; };
const wayOf = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);

// How far from the figure a hand may be, as parts of its size: the usual distance (rms) and the farthest place
const MODES = {
  gentle: { line: 0.035, path: 1.12, bow: 0.04, arc: [0.01, 0.027], round: [0.026, 0.065], oval: [0.0078, 0.02], s: [0.009, 0.024], side: 0.032, hollow: 0.018, soft: 0.034, sharp: 0.8, corner: 28, most: 8, sweep: 110, whole: 335, hook: 0.04 },
  exact: { line: 0.075, path: 1.35, bow: 0.055, arc: [0.032, 0.08], round: [0.055, 0.14], oval: [0.022, 0.055], s: [0.03, 0.075], side: 0.08, hollow: 0.06, soft: 0.13, sharp: 0.7, corner: 24, most: 12, sweep: 80, whole: 318, hook: 0.08 },
};
const N = 128;
const some = (l) => l.filter((_, i) => i % 2 === 0 || i === l.length - 1);

// --- the hand's line, made even ----------------------------------------------------------------------

/** `n` places at the same distance along the line, whatever the hand's pace. */
const evenly = (pts, n) => {
  const s = [0]; for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + dist(pts[i], pts[i - 1]));
  const L = s[s.length - 1]; const out = []; let j = 0;
  for (let i = 0; i < n; i++) { const at = L * i / (n - 1); while (j < pts.length - 2 && s[j + 1] < at) j++; out.push(lerp(pts[j], pts[j + 1], clamp((at - s[j]) / (s[j + 1] - s[j] || 1), 0, 1))); }
  return out;
};
const smooth = (q, w) => q.map((p, i) => { const k = Math.min(w, i, q.length - 1 - i); let x = 0; let y = 0; for (let j = i - k; j <= i + k; j++) { x += q[j].x; y += q[j].y; } return { x: x / (2 * k + 1), y: y / (2 * k + 1) }; });
/** The small hooks a pen makes as it lands and lifts, off: a sharp turn within `part` of the line's ends. */
const unhooked = (q, part) => {
  const most = Math.max(1, Math.floor(part * q.length)); const span = 7;
  const cut = (l) => { let at = 0; let worst = 65 * RAD; for (let i = 1; i <= most; i++) { const t = Math.abs(turnOf(wayOf(l[0], l[i]), wayOf(l[i], l[i + span]))); if (t > worst) { worst = t; at = i; } } return at ? l.slice(at) : l; };
  if (q.length < most + span + 4) return q; return cut(cut(q).slice().reverse()).slice().reverse();
};
const sizeOf = (q) => { let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity; q.forEach((p) => { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }); return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0, d: Math.hypot(x1 - x0, y1 - y0) }; };

// --- the best figure of a kind -----------------------------------------------------------------------

/** Solve a small set of equations in place. */
const solve = (A, b) => {
  const n = b.length;
  for (let i = 0; i < n; i++) {
    let k = i; for (let j = i + 1; j < n; j++) if (Math.abs(A[j][i]) > Math.abs(A[k][i])) k = j;
    if (Math.abs(A[k][i]) < 1e-14) return null; [A[i], A[k]] = [A[k], A[i]]; [b[i], b[k]] = [b[k], b[i]];
    for (let j = i + 1; j < n; j++) { const f = A[j][i] / A[i][i]; for (let c = i; c < n; c++) A[j][c] -= f * A[i][c]; b[j] -= f * b[i]; }
  }
  for (let i = n - 1; i >= 0; i--) { for (let c = i + 1; c < n; c++) b[i] -= A[i][c] * b[c]; b[i] /= A[i][i]; }
  return b;
};
/** Change numbers `v` until the distances `off(v)` are least (Levenberg–Marquardt); `by` is a small step of each. */
const settle = (off, v, by, rounds = 14) => {
  const cost = (l) => l.reduce((s, d) => s + d * d, 0); let e = off(v); let c = cost(e); let damp = 1e-3;
  for (let k = 0; k < rounds && c > 1e-12; k++) {
    const J = v.map((x, i) => { const w = v.slice(); w[i] = x + by[i]; const f = off(w); return f.map((d, j) => (d - e[j]) / by[i]); });
    let done = false;
    for (let tries = 0; tries < 6; tries++) {
      const A = J.map((a, i) => J.map((b, j) => { let s = 0; for (let m = 0; m < e.length; m++) s += a[m] * b[m]; return i === j ? s * (1 + damp) + 1e-12 : s; }));
      const g = J.map((a) => { let s = 0; for (let m = 0; m < e.length; m++) s -= a[m] * e[m]; return s; });
      const d = solve(A, g); const w = d && v.map((x, i) => x + d[i]); const f = w && off(w); const next = f ? cost(f) : Infinity;
      if (next < c) { done = c - next < c * 1e-7; v = w; e = f; c = next; damp = Math.max(1e-9, damp * 0.2); break; }
      damp *= 8; if (tries === 5) done = true;
    }
    if (done) break;
  }
  return { v, e };
};
const errorOf = (e) => { let s = 0; let most = 0; e.forEach((d) => { s += d * d; most = Math.max(most, Math.abs(d)); }); return { rms: Math.sqrt(s / Math.max(1, e.length)), most }; };

/** The straight line nearest to places: its middle, direction and how far they lie from it. */
const straightOf = (q) => {
  let x = 0; let y = 0; q.forEach((p) => { x += p.x; y += p.y; }); x /= q.length; y /= q.length;
  let a = 0; let b = 0; let c = 0; q.forEach((p) => { const u = p.x - x; const v = p.y - y; a += u * u; b += u * v; c += v * v; });
  let way = Math.atan2(2 * b, a - c) / 2; const first = q[0]; const last = q[q.length - 1];
  if (Math.cos(way) * (last.x - first.x) + Math.sin(way) * (last.y - first.y) < 0) way += Math.PI;
  const ux = Math.cos(way); const uy = Math.sin(way); const on = (p) => { const t = (p.x - x) * ux + (p.y - y) * uy; return { x: x + ux * t, y: y + uy * t }; };
  const e = q.map(p => (p.y - y) * ux - (p.x - x) * uy);
  // how far it is hollow or full: the part of the distance that goes as an arc does
  let s = 0; let z = 0; e.forEach((d, i) => { const t = i / Math.max(1, e.length - 1) * 2 - 1; const w = t * t - 1 / 3; s += d * w; z += w * w; });
  return { x, y, way, ux, uy, on, hollow: z ? Math.abs(s / z) : 0, ...errorOf(e) };
};

/** A circle through places: { cx, cy, rx }. First by equations, then by the real distances. */
const circleOf = (q, size) => {
  // (counted from the middle and by the size, so that huge and tiny drawings are alike)
  const l = q.map(p => ({ x: (p.x - size.x) / size.d, y: (p.y - size.y) / size.d }));
  const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]; const b = [0, 0, 0];
  l.forEach((p) => { const w = [p.x, p.y, 1]; const z = p.x * p.x + p.y * p.y; for (let i = 0; i < 3; i++) { b[i] += w[i] * z; for (let j = 0; j < 3; j++) A[i][j] += w[i] * w[j]; } });
  const s = solve(A, b); if (!s) return null; const cx = s[0] / 2; const cy = s[1] / 2; const R = Math.sqrt(Math.max(1e-9, s[2] + cx * cx + cy * cy)); if (R > 60) return null;
  const { v, e } = settle(([x, y, k]) => l.map(p => Math.hypot(p.x - x, p.y - y) - k), [cx, cy, R], [1e-5, 1e-5, 1e-5]);
  if (!(v[2] > 0)) return null; const err = errorOf(e); return { cx: v[0] * size.d + size.x, cy: v[1] * size.d + size.y, rx: v[2] * size.d, ry: v[2] * size.d, rot: 0, rms: err.rms, most: err.most };
};
/** An ellipse through places; level when that fits about as well. */
const ellipseOf = (q, size, start) => {
  const l = q.map(p => ({ x: (p.x - size.x) / size.d, y: (p.y - size.y) / size.d }));
  const off = ([cx, cy, lx, ly, rot = 0]) => {
    const c = Math.cos(rot); const s = Math.sin(rot); const a = Math.exp(-2 * clamp(lx, -6, 4)); const b = Math.exp(-2 * clamp(ly, -6, 4));
    return l.map((p) => { const u = c * (p.x - cx) + s * (p.y - cy); const v = c * (p.y - cy) - s * (p.x - cx); const f = a * u * u + b * v * v; const g = Math.sqrt(a * a * u * u + b * b * v * v); return g < 1e-9 ? 1 : (f - 1) / (g * (1 + Math.sqrt(f))); });
  };
  const begin = start ? [(start.cx - size.x) / size.d, (start.cy - size.y) / size.d, Math.log(start.rx / size.d), Math.log(start.rx / size.d)] : [0, 0, Math.log(size.w / size.d / 2 + 1e-3), Math.log(size.h / size.d / 2 + 1e-3)];
  const by = [1e-5, 1e-5, 1e-5, 1e-5, 1e-5]; const level = settle(off, begin, by.slice(0, 4), 18); const lv = errorOf(level.e);
  const free = [0.5, -0.5].map((k) => { const x = settle(off, [...level.v, k], by, 18); return { ...x, ...errorOf(x.e) }; }).sort((a, b) => a.rms - b.rms)[0];
  const take = lv.rms <= free.rms * 1.25 + 0.0012 ? { v: [...level.v, 0], ...lv } : free;
  const [cx, cy, lx, ly] = take.v; let rx = Math.exp(lx) * size.d; let ry = Math.exp(ly) * size.d; let rot = take.v[4];
  // the longer half within 45° of level is the width: one way to say each ellipse
  rot = turnOf(0, rot); while (rot > Math.PI / 4) { rot -= Math.PI / 2; [rx, ry] = [ry, rx]; } while (rot <= -Math.PI / 4) { rot += Math.PI / 2; [rx, ry] = [ry, rx]; }
  if (Math.abs(rot) < 5 * RAD && take === free && lv.rms <= free.rms * 1.6 + 0.002) rot = 0;
  return { cx: cx * size.d + size.x, cy: cy * size.d + size.y, rx, ry, rot, rms: take.rms, most: take.most };
};
/** How the line goes round: the angle it begins at, how far it goes, and how much of it went back. */
const roundOf = (q, o) => {
  const c = Math.cos(o.rot); const s = Math.sin(o.rot); const at = (p) => Math.atan2((c * (p.y - o.cy) - s * (p.x - o.cx)) / o.ry, (c * (p.x - o.cx) + s * (p.y - o.cy)) / o.rx);
  const from = at(q[0]); let sweep = 0; let was = from; let all = 0; q.slice(1).forEach((p) => { const a = at(p); const d = turnOf(was, a); sweep += d; all += Math.abs(d); was = a; });
  return { from, sweep, back: all ? (all - Math.abs(sweep)) / 2 / all : 0 };
};
/** Two arcs that touch: they meet at (x, y) going the way `way`, bent by k1 before it and k2 after. */
const twoArcs = (q, size) => {
  const l = q.map(p => ({ x: (p.x - size.x) / size.d, y: (p.y - size.y) / size.d })); const n = l.length; let best = null;
  const off = ([x, y, way, k1, k2]) => {
    let m = 0; let near = Infinity; l.forEach((p, i) => { const d = (p.x - x) ** 2 + (p.y - y) ** 2; if (d < near && i > n * 0.08 && i < n * 0.92) { near = d; m = i; } });
    const nx = -Math.sin(way); const ny = Math.cos(way);
    return l.map((p, i) => { const u = p.x - x; const v = p.y - y; const k = i <= m ? k1 : k2; const a = k * (u * u + v * v) - 2 * (u * nx + v * ny); return a / (1 + Math.sqrt(Math.max(0, 1 + k * a))); });
  };
  const soft = smooth(l, 3); const bend = (a, b) => { const w = Math.floor((b - a) / 3); return turnOf(wayOf(soft[a], soft[a + w]), wayOf(soft[b - w], soft[b])) / (((b - a - w) / (n - 1)) * (len(l) || 1)); };
  [0.35, 0.5, 0.65].forEach((part) => {
    const m = r(part * (n - 1)); const w = 4; const begin = [soft[m].x, soft[m].y, wayOf(soft[m - w], soft[m + w]), bend(0, m), bend(m, n - 1)]; if (begin[3] * begin[4] >= 0) return;
    const x = settle(off, begin, [1e-5, 1e-5, 1e-5, 1e-4, 1e-4], 16); const err = errorOf(x.e); if (!best || err.rms < best.rms) best = { v: x.v, ...err };
  });
  if (!best || best.v[3] * best.v[4] >= 0) return null; const [x, y, way, k1, k2] = best.v; const J = { x: x * size.d + size.x, y: y * size.d + size.y };
  const arc = (k, end, before) => {
    const R = size.d / Math.abs(k); const c = { x: J.x - Math.sin(way) * size.d / k, y: J.y + Math.cos(way) * size.d / k }; const j = wayOf(c, J); const e = wayOf(c, end); const dir = Math.sign(k);
    let sweep = before ? (j - e) * dir : (e - j) * dir; sweep = ((sweep % TAU) + TAU) % TAU; return { kind: 'arc', cx: c.x, cy: c.y, rx: R, ry: R, rot: 0, from: before ? e : j, sweep: sweep * dir };
  };
  return { arcs: [arc(k1, q[0], true), arc(k2, q[n - 1], false)], rms: best.rms, most: best.most };
};
const len = (l) => l.reduce((s, p, i) => (i ? s + dist(p, l[i - 1]) : 0), 0);

/** A line with corners: each side a straight line, each corner where two of them meet; null when it is not made of straight sides. */
const cornersOf = (q, size, m, slack) => {
  const n = q.length; const soft = smooth(q, 1).map((p, i) => ({ ...p, i })); const tol = Math.max(size.d * (m.side > 0.05 ? 0.05 : 0.035), slack * 1.5);
  let at = simplifyLine(soft, tol).map(p => p.i); if (at.length > m.most + 4) return null;
  // a place where the line hardly turns is no corner
  for (let again = true; again && at.length > 2;) { again = false; for (let k = 1; k < at.length - 1; k++) if (Math.abs(turnOf(wayOf(q[at[k - 1]], q[at[k]]), wayOf(q[at[k]], q[at[k + 1]]))) < m.corner * RAD * 0.8) { at = at.filter((_, i) => i !== k); again = true; break; } }
  let sides = [];
  for (let round = 0; round < 3; round++) {
    sides = at.slice(1).map((b, k) => { const a = at[k]; const cut = Math.max(1, Math.floor((b - a) * 0.14)); const l = q.slice(a + (k ? cut : 0), b + 1 - (k < at.length - 2 ? cut : 0)); return l.length > 2 ? straightOf(l) : null; });
    if (sides.some(s => !s)) return null; if (round === 2) break;
    at = at.map((i, k) => { if (!k || k === at.length - 1) return i; const c = cross(sides[k - 1], sides[k]); if (!c) return i; let best = i; let d = Infinity; for (let j = at[k - 1] + 3; j < at[k + 1] - 2; j++) { const e = dist(q[j], c); if (e < d) { d = e; best = j; } } return best; });
    if (at.some((i, k) => k && i - at[k - 1] < 5)) return null;
  }
  const span = at.slice(1).map((b, k) => dist(q[at[k]], q[b]));
  // a corner turns at one place; in a bend the halves of the sides next to it have turned already
  let turned = 0; let there = 0;
  for (let k = 1; k < sides.length; k++) {
    const i = at[k]; const half = (to) => { const cut = Math.max(1, r(Math.abs(to - i) * 0.12)) * Math.sign(to - i); const l = []; for (let j = i + cut; Math.abs(j - i) <= Math.max(4, Math.abs(to - i) * 0.55); j += Math.sign(to - i)) if (q[j]) l.push(q[j]); return l; };
    const before = half(at[k - 1]).reverse(); const after = half(at[k + 1]); if (before.length < 3 || after.length < 3) return null;
    const full = turnOf(sides[k - 1].way, sides[k].way); const near = turnOf(straightOf(before).way, straightOf(after).way) * Math.sign(full); turned += Math.abs(full); there += clamp(near, 0, Math.abs(full) * 1.15); if (near < Math.abs(full) * (m.sharp - 0.15)) return null;
  }
  if (there < turned * m.sharp) return null;
  let closed = false; const gap = dist(q[0], q[n - 1]); const around = len(q);
  if (sides.length > 2 && gap < around * (m.whole < 330 ? 0.12 : 0.07)) {
    const a = sides[0]; const z = sides[sides.length - 1];
    if (Math.abs(turnOf(z.way, a.way)) < 25 * RAD) { // begun in the middle of a side: the two ends are one side
      const l = [...q.slice(at[at.length - 2] + 3), ...q.slice(0, Math.max(1, at[1] - 2))]; const one = straightOf(l); one.way = Math.abs(turnOf(one.way, a.way)) > Math.PI / 2 ? one.way + Math.PI : one.way; sides = [one, ...sides.slice(1, -1)]; closed = sides.length > 2; if (!closed) return null; span[0] += span.pop();
    } else { const c = cross(z, a); closed = !!c && Math.max(dist(c, q[0]), dist(c, q[n - 1])) < around * 0.12; }
  }
  // each side must be straight for its own length, not only for that of the whole
  if (sides.some((s, k) => s.most > span[k] * m.side + slack || s.rms > span[k] * m.side * 0.55 + slack * 0.6 || s.hollow > span[k] * m.hollow + slack * 0.6)) return null;
  const count = sides.length; const pts = closed ? sides.map((s, k) => cross(sides[(k + count - 1) % count], s)) : [sides[0].on(q[0]), ...sides.slice(1).map((s, k) => cross(sides[k], s)), sides[count - 1].on(q[n - 1])];
  if (pts.some(p => !p)) return null; const edge = closed ? [...pts, pts[0]] : pts;
  for (let k = closed ? 0 : 1; k < pts.length - (closed ? 0 : 1); k++) {
    const before = pts[(k + pts.length - 1) % pts.length]; const next = pts[(k + 1) % pts.length]; if (Math.abs(turnOf(wayOf(before, pts[k]), wayOf(pts[k], next))) < m.corner * RAD) return null;
    // how far the hand cut the corner
    let d = Infinity; q.forEach((p) => { d = Math.min(d, dist(p, pts[k])); }); if (d > Math.min(dist(before, pts[k]), dist(next, pts[k])) * m.soft * 1.6 + slack * 2) return null;
  }
  const lines = edge.slice(1).map((b, i) => linePiece(edge[i], b)); const err = errorOf(q.map(p => Math.min(...lines.map(s => nearestOnPiece(s, p).d)))); return { pts, closed, rms: err.rms / size.d, most: err.most / size.d };
};
const cross = (a, b) => (Math.abs(Math.sin(a.way - b.way)) < 0.12 ? null : intersect(a, { x: a.x + a.ux, y: a.y + a.uy }, b, { x: b.x + b.ux, y: b.y + b.uy }));

/**
 * What the hand meant, as a figure with its own numbers (nothing caught yet), or null.
 * @param {{x:number,y:number}[]} points
 * @param {{ mode?: 'gentle'|'exact', scale?: number }} opts
 */
export const recognise = (points, { mode = 'gentle', scale = 1 } = {}) => {
  const m = MODES[mode] || MODES.gentle; const given = points.filter(p => Number.isFinite(p.x) && Number.isFinite(p.y)); const pts = given.filter((p, i) => !i || dist(p, given[i - 1]) > 1e-6);
  if (pts.length < 2) return null; const size0 = sizeOf(pts); const px = 1 / Math.max(1e-9, scale);
  if (size0.d < 6 * px) return null; // a dot
  if (pts.length === 2) return { kind: 'line', a: { x: pts[0].x, y: pts[0].y }, b: { x: pts[1].x, y: pts[1].y } };
  const all = evenly(pts, N); let q = unhooked(all, m.hook); if (q.length < N) q = evenly(q, N); const size = sizeOf(q);
  // the shake of a finger does not get smaller with the drawing
  const slack = Math.min(1.2 * px, size.d * 0.03); const soft = smooth(q, 1); const few = some(soft); const fits = (f, [rms, most]) => !!f && f.rms * size.d <= rms * size.d + slack * 0.6 && f.most * size.d <= most * size.d + slack * 1.4;
  const first = q[0]; const last = q[N - 1]; const chord = dist(first, last); const around = len(smooth(q, 3));

  const line = straightOf(soft); const straight = chord > size.d * 0.9 && around < chord * m.path + slack * 4 && line.most <= chord * m.line + slack;
  const circle = circleOf(few, size); const turn = circle && roundOf(q, circle);
  // a straight line of the hand bows a little; more than that, and as even as an arc, it is one
  const bow = circle ? circle.rx * (1 - Math.cos(Math.min(Math.PI, Math.abs(turn.sweep)) / 2)) / Math.max(chord, 1e-9) : 0;
  const bent = bow > m.bow || (bow > m.bow * 0.7 && circle.rms * size.d < line.rms * 0.3);
  if (straight && !(bent && fits(circle, m.arc))) return { kind: 'line', a: line.on(first), b: line.on(last) };
  if (straight && mode === 'exact' && !bent) return { kind: 'line', a: line.on(first), b: line.on(last) };

  const found = [];
  const poly = cornersOf(q, size, m, slack);
  const arcs = (f, limits, sweep) => {
    if (!f || Math.min(f.rx, f.ry) < 1e-6) return null; const go = roundOf(q, f); const deg = Math.abs(go.sweep) / RAD; if (go.back > (mode === 'exact' ? 0.1 : 0.05) || deg < sweep) return null;
    const whole = deg >= m.whole; if (deg > 460 || !fits(f, whole ? m.round : limits)) return null;
    // an arc reads as one only while the way round is open; a long gap in a round is a gap
    return { kind: 'arc', cx: f.cx, cy: f.cy, rx: f.rx, ry: f.ry, rot: f.rot, from: go.from, sweep: whole ? Math.sign(go.sweep) * TAU : go.sweep, ...(whole ? { closed: true } : {}), rms: f.rms };
  };
  const round = arcs(circle, m.arc, 12); if (round) found.push({ ...round, cost: round.rms });
  const about = circle ? Math.abs(turn.sweep) / RAD : 0;
  if ((about > 60 || !circle) && !(round && round.rms < 0.004)) {
    const f = ellipseOf(few, size, circle && circle.rx < size.d * 2 ? circle : null); const slim = Math.min(f.rx, f.ry) / Math.max(f.rx, f.ry);
    const oval = slim > 0.12 && Math.max(f.rx, f.ry) < size.d * 1.6 && Math.hypot(f.cx - size.x, f.cy - size.y) < size.d ? arcs(f, m.oval, m.sweep) : null;
    // nearly as wide as high: a hand meant the circle
    if (oval && !(round && (oval.closed ? slim > 0.9 : oval.rms > round.rms * 0.55 || slim > 0.93))) found.push({ ...oval, cost: oval.rms * 1.3 });
  }
  // (sides enough may stand for any bend)
  if (poly) found.push({ kind: 'poly', pts: poly.pts, closed: poly.closed, cost: poly.rms * (round ? 2.5 : found.length ? 1.2 : 1) });
  if (!found.length || (found.length === 1 && poly && poly.pts.length > 3)) {
    const s = twoArcs(few, size); const deg = s && s.arcs.map(a => Math.abs(a.sweep) / RAD);
    if (s && fits(s, m.s) && deg.every(d => d > 24 && d < 300) && s.arcs.every(a => a.rx < size.d * 5)) if (!poly || s.rms < poly.rms * 1.3) return { kind: 's', arcs: s.arcs };
    if (!found.length) return null;
  }
  const { cost: _cost, rms: _rms, ...best } = found.sort((a, b) => a.cost - b.cost)[0]; return best;
};

// --- caught by what is there --------------------------------------------------------------------------

/** The angles, in degrees from 0 to 180, that straight edges of these contours run at: those that make up a good part of them, the most used first. */
export const anglesOf = (contours, { least = 30, most = 8 } = {}) => {
  const bins = new Map(); let total = 0;
  contours.forEach(c => c.forEach((p, i) => { const b = c[(i + 1) % c.length]; if (!p.on || !b.on) return; const l = dist(p, b); if (l < least) return; const deg = ((wayOf(p, b) / RAD) % 180 + 180) % 180; const k = r(deg * 2) / 2 % 180; const was = bins.get(k) || { l: 0, sum: 0 }; const d = deg - k > 90 ? deg - 180 : deg; bins.set(k, { l: was.l + l, sum: was.sum + d * l }); total += l; }));
  const out = []; [...bins.values()].sort((a, b) => b.l - a.l).forEach(({ l, sum }) => { const deg = ((sum / l) % 180 + 180) % 180; if (l < total * 0.02 || out.length >= most || out.some(o => Math.abs(turnOf(o * 2 * RAD, deg * 2 * RAD)) < 3 * RAD)) return; out.push(r(deg * 100) / 100); }); return out;
};
/** The way `way` (radians) turned to the nearest of level, upright and the given angles (degrees) within `within` degrees; null when none is. */
const caughtWay = (way, angles, within) => {
  let best = null; [0, 90, ...angles].forEach((deg, i) => { const d = turnOf(way * 2, deg * RAD * 2) / 2; const far = Math.abs(d) / RAD; if (far <= within && (!best || far < best.far - (i < 2 ? 0 : 1e-9))) best = { far, way: way + d, square: i < 2 }; }); return best;
};
/** From a, the end of a line towards b turned to whole steps of `step` degrees, or to one of the angles near it. */
export const stepAngle = (a, b, { step = 15, angles = [] } = {}) => {
  const l = dist(a, b); if (l < 1e-9) return { x: b.x, y: b.y }; const deg = wayOf(a, b) / RAD; let to = r(deg / step) * step;
  angles.forEach((x) => [x, x + 180, x - 180].forEach((y) => { if (Math.abs(y - deg) < Math.abs(to - deg)) to = y; })); const k = l * Math.cos((deg - to) * RAD); return { x: a.x + Math.cos(to * RAD) * k, y: a.y + Math.sin(to * RAD) * k };
};
const nearestOf = (list, v, tol) => { let best = null; list.forEach((x) => { const d = Math.abs(x - v); if (d <= tol && (best === null || d < Math.abs(best - v))) best = x; }); return best; };
const nearPoint = (points, p, tol) => { let best = null; let d = tol; points.forEach((q) => { const e = dist(q, p); if (e <= d) { d = e; best = q; } }); return best; };

/** A straight line caught: its angle, then its place and its ends. */
const catchLine = ({ a, b }, o) => {
  const way = wayOf(a, b); const to = caughtWay(way, o.angles, o.turn); const m = lerp(a, b, 0.5); const l = dist(a, b);
  const pa = nearPoint(o.points, a, o.tol); const pb = nearPoint(o.points, b, o.tol); const edges = o.width ? [-o.width / 2, o.width / 2] : [0];
  if (to?.square) {
    const level = Math.abs(Math.sin(to.way)) < 0.5; const along = level ? 'x' : 'y'; const across = level ? 'y' : 'x';
    // a stroke lies against a line with its edge; another stroke's end is met by the middle
    const lines = level ? o.ys : o.xs; let v = null; [pa, pb].forEach((p) => { if (p && (v === null || Math.abs(p[across] - m[across]) < Math.abs(v - m[across]))) v = p[across]; });
    lines.forEach((x) => edges.forEach((e) => { const w = x - e; if (Math.abs(w - m[across]) <= o.tol && (v === null || Math.abs(w - m[across]) < Math.abs(v - m[across]))) v = w; }));
    if (v === null) v = r(m[across]); const dir = Math.sign(b[along] - a[along]) || 1;
    const end = (p, hit, out) => { if (hit) return hit[along]; const list = (level ? o.xs : o.ys).flatMap(x => (o.width ? [x, x - out * o.cap] : [x])); return nearestOf(list, p[along], o.tol) ?? r(p[along]); };
    const s = end({ [along]: m[along] - dir * l / 2 }, pa, -dir); const e = end({ [along]: m[along] + dir * l / 2 }, pb, dir); if (Math.abs(e - s) < 1e-6) return { a, b };
    return { a: { [along]: s, [across]: v }, b: { [along]: e, [across]: v } };
  }
  if (pa && pb && dist(pa, pb) > 1e-6) return { a: { x: pa.x, y: pa.y }, b: { x: pb.x, y: pb.y } };
  const w = to ? to.way : way; const u = { x: Math.cos(w), y: Math.sin(w) };
  // through the point it meets, else about its own middle
  const through = pa || pb || m; const from = pa ? pa : pb ? { x: pb.x - u.x * l, y: pb.y - u.y * l } : { x: m.x - u.x * l / 2, y: m.y - u.y * l / 2 }; const till = pb ? pb : { x: from.x + u.x * l, y: from.y + u.y * l };
  const slide = (p) => {
    // along its own way up to a line it nearly meets
    let best = null; const take = (t) => { if (Math.abs(t) <= o.tol && (best === null || Math.abs(t) < Math.abs(best))) best = t; };
    if (Math.abs(u.y) > 0.17) o.ys.forEach(y => take((y - p.y) / u.y)); if (Math.abs(u.x) > 0.17) o.xs.forEach(x => take((x - p.x) / u.x)); return best === null ? null : { x: p.x + u.x * best, y: p.y + u.y * best };
  };
  const whole = (p) => (to || through !== m ? { x: p.x, y: p.y } : { x: r(p.x), y: r(p.y) });
  return { a: pa ? { x: pa.x, y: pa.y } : slide(from) || whole(from), b: pb ? { x: pb.x, y: pb.y } : slide(till) || whole(till) };
};
const catchPoly = (f, o) => {
  const n = f.pts.length; const count = f.closed ? n : n - 1; const at = (i) => f.pts[(i + n) % n];
  const sides = Array.from({ length: count }, (_, i) => { const a = at(i); const b = at(i + 1); const to = caughtWay(wayOf(a, b), o.angles, o.turn); const way = to ? to.way : wayOf(a, b); const m = lerp(a, b, 0.5); return { x: m.x, y: m.y, way, ux: Math.cos(way), uy: Math.sin(way), square: !!to?.square }; });
  const edges = o.width ? [-o.width / 2, o.width / 2] : [0];
  sides.forEach((s) => { if (!s.square) return; const level = Math.abs(s.uy) < 0.5; const k = level ? 'y' : 'x'; s[k] = nearestOf((level ? o.ys : o.xs).flatMap(v => edges.map(e => v - e)), s[k], o.tol) ?? r(s[k]); s.ux = level ? Math.sign(s.ux) : 0; s.uy = level ? 0 : Math.sign(s.uy); });
  const meet = (i) => { const c = cross(sides[(i + count - 1) % count], sides[i % count]); return c && dist(c, at(i)) < Math.max(o.tol * 2, dist(at(i), at(i + 1)) * 0.3) ? c : { x: at(i).x, y: at(i).y }; };
  const pts = f.pts.map((p, i) => { if (f.closed || (i && i < n - 1)) return meet(i); const s = i ? sides[count - 1] : sides[0]; const hit = nearPoint(o.points, p, o.tol); const t = (p.x - s.x) * s.ux + (p.y - s.y) * s.uy; const on = { x: s.x + s.ux * t, y: s.y + s.uy * t }; if (!hit) return on; if (!s.square) return { x: hit.x, y: hit.y }; return s.uy ? { x: on.x, y: hit.y } : { x: hit.x, y: on.y }; });
  return { ...f, pts: pts.map(p => ({ x: Math.abs(p.x - r(p.x)) < 1e-6 ? r(p.x) : p.x, y: Math.abs(p.y - r(p.y)) < 1e-6 ? r(p.y) : p.y })) };
};
const pieceOf = (f) => arcPiece(f);
/** A figure moved, turned by `by` radians and made `k` times as large about `o`. */
const carried = (f, o, k, by, d = { x: 0, y: 0 }) => {
  const c = Math.cos(by) * k; const s = Math.sin(by) * k; const to = (p) => ({ x: o.x + c * (p.x - o.x) - s * (p.y - o.y) + d.x, y: o.y + s * (p.x - o.x) + c * (p.y - o.y) + d.y });
  if (f.kind === 'line') return { ...f, a: to(f.a), b: to(f.b) };
  if (f.kind === 'poly') return { ...f, pts: f.pts.map(to) };
  if (f.kind === 's') return { ...f, arcs: f.arcs.map(a => carried(a, o, k, by, d)) };
  const m = to({ x: f.cx, y: f.cy }); const circle = Math.abs(f.rx - f.ry) < 1e-9; return { ...f, cx: m.x, cy: m.y, rx: f.rx * k, ry: f.ry * k, ...(circle ? { from: f.from + by } : { rot: f.rot + by }) };
};
/** Where a figure begins and ends. */
export const endsOf = (f) => {
  if (f.kind === 'line') return [f.a, f.b]; if (f.kind === 'poly') return f.closed ? [f.pts[0], f.pts[0]] : [f.pts[0], f.pts[f.pts.length - 1]];
  if (f.kind === 's') return [pieceAt(pieceOf(f.arcs[0]), 0), pieceAt(pieceOf(f.arcs[1]), 1)]; return [pieceAt(pieceOf(f), 0), pieceAt(pieceOf(f), 1)];
};
const catchRound = (f, o, exact) => {
  const circle = Math.abs(f.rx - f.ry) < 1e-9; const level = Math.abs(f.rot) < 1e-9; let g = { ...f };
  if (f.closed) {
    if (!level && !circle) return { ...g, cx: r(g.cx), cy: r(g.cy), rx: r(g.rx), ry: r(g.ry) };
    // its four outermost places lie on whole units, and on the font's lines when near
    const edges = o.width / 2 || 0; const side = (lines, v, out) => nearestOf(lines.map(x => x - out * edges), v, o.tol);
    const fit = (c, k, lines) => { const lo = side(lines, c - k, -1); const hi = side(lines, c + k, 1); return { lo, hi }; };
    const Y = fit(g.cy, g.ry, o.ys); const X = fit(g.cx, g.rx, o.xs); let rx = Math.max(1, r(g.rx)); let ry = Math.max(1, r(g.ry));
    if (Y.lo !== null && Y.hi !== null) ry = (Y.hi - Y.lo) / 2; if (X.lo !== null && X.hi !== null) rx = (X.hi - X.lo) / 2;
    if (circle) { const both = Y.lo !== null && Y.hi !== null ? ry : X.lo !== null && X.hi !== null ? rx : r(g.rx); rx = both; ry = both; }
    const mid = (c, k, s) => (s.lo !== null ? s.lo + k : s.hi !== null ? s.hi - k : r(c)); return { ...g, cx: mid(g.cx, rx, X), cy: mid(g.cy, ry, Y), rx, ry };
  }
  const [a, b] = endsOf(f); const pa = nearPoint(o.points, a, o.tol); const pb = nearPoint(o.points, b, o.tol); const line = (p) => { const x = nearestOf(o.xs, p.x, o.tol); const y = nearestOf(o.ys, p.y, o.tol); return x === null && y === null ? null : { x: x ?? p.x, y: y ?? p.y }; };
  const ta = pa || line(a); const tb = pb || line(b);
  if (!ta && !tb) {
    const span = Math.abs(f.sweep) / RAD;
    if (exact && (circle || level)) {
      // a quarter or a half round is exactly that
      const quarter = Math.PI / 2; const s = r(g.from / quarter) * quarter; const e = r((g.from + g.sweep) / quarter) * quarter; const near = 5 * RAD; const from = Math.abs(s - g.from) < near ? s : g.from; const to = Math.abs(e - g.from - g.sweep) < near ? e : g.from + g.sweep; if (Math.abs(to - from) > 0.2) g = { ...g, from, sweep: to - from };
    }
    return span >= 85 && (circle || level) ? { ...g, cx: r(g.cx), cy: r(g.cy), rx: r(g.rx), ry: r(g.ry) } : g;
  }
  if (!ta || !tb) { const [p, t] = ta ? [a, ta] : [b, tb]; return carried(g, p, 1, 0, { x: t.x - p.x, y: t.y - p.y }); }
  return betweenEnds(g, a, b, ta, tb, circle || !level);
};
const betweenEnds = (f, a, b, ta, tb, turns) => {
  const was = dist(a, b); const now = dist(ta, tb); if (was < 1e-6 || now < 1e-6 || Math.abs(now / was - 1) > 0.25) return carried(f, a, 1, 0, { x: ta.x - a.x, y: ta.y - a.y });
  if (turns) return carried(f, a, now / was, wayOf(ta, tb) - wayOf(a, b), { x: ta.x - a.x, y: ta.y - a.y });
  // a level ellipse stays level: wider and higher, each for itself
  const kx = Math.abs(b.x - a.x) > was * 0.3 ? (tb.x - ta.x) / (b.x - a.x) : 1; const ky = Math.abs(b.y - a.y) > was * 0.3 ? (tb.y - ta.y) / (b.y - a.y) : 1;
  return { ...f, cx: ta.x + (f.cx - a.x) * kx, cy: ta.y + (f.cy - a.y) * ky, rx: f.rx * Math.abs(kx), ry: f.ry * Math.abs(ky) };
};
/**
 * A figure caught by what is on the page: level, upright or an angle of the font when within `turn`
 * degrees; ends on points and lines, a stroke's edge on a line, rounds between two lines, within `tol`.
 * @param {{ angles?: number[], xs?: number[], ys?: number[], points?: object[], tol?: number, turn?: number, width?: number, cap?: number, exact?: boolean }} opts
 *   width: the stroke's; 0 for an outline. cap: how far its end reaches past the line (half the width for a round one)
 */
export const catchFigure = (f, { angles = [], xs = [], ys = [], points = [], tol = 0, turn = 4, width = 0, cap = width / 2, exact = false } = {}) => {
  const o = { angles, xs, ys, points, tol, turn, width, cap };
  if (f.kind === 'line') return { ...f, ...catchLine(f, o) };
  if (f.kind === 'poly') return catchPoly(f, o);
  if (f.kind === 'arc') return catchRound(f, o, exact);
  const [a, b] = endsOf(f); const pa = nearPoint(points, a, tol); const pb = nearPoint(points, b, tol); if (!pa && !pb) return f;
  if (pa && pb) return betweenEnds(f, a, b, pa, pb, true); const [p, t] = pa ? [a, pa] : [b, pb]; return carried(f, p, 1, 0, { x: t.x - p.x, y: t.y - p.y });
};

// --- held, sized and turned ---------------------------------------------------------------------------

/** Whether the finger has rested at the end of its line for `ms`: every place of that time within `px` pixels. `now`: the time by the same clock. */
export const isHeld = (pts, now, { ms = 500, px = 5, scale = 1 } = {}) => {
  if (pts.length < 3) return false; const last = pts[pts.length - 1]; const reach = px / scale; let i = pts.length - 1; while (i > 0 && dist(pts[i - 1], last) <= reach) i--;
  // the finger that rests sends nothing: the time runs on from the first place there; a dot that never moved is no line
  return i > 0 && now - (pts[i].t ?? now) >= ms;
};
/**
 * Whether the hand rests at the end of its line, told from what the pointer itself said and not from when
 * the page got round to it. A page that is busy hears of a moving hand late and in bursts: the newest place
 * it knows is then old though the hand never stopped. So the page must also have looked, on time and
 * without a new place, for `quiet` ms: had the hand moved, its places would have come in between. The browser hands
 * the places over with a frame: where the screen is slow and the page is not, the looks also say how many frames there
 * were (`f`), and two of them must have passed.
 * @param pts    the places of the line with their own time `t` (the event's)
 * @param looks  [{ at, n, f }] when the page looked (same clock) and how many places it had then, oldest first
 * @param o      ms, px, scale: as `isHeld`; beat: how far apart the looks are meant to be; late: how much later one may come
 */
export const restsAt = (pts, looks, { ms = 500, px = 5, scale = 1, beat = 80, late = 60, quiet = 200 } = {}) => {
  const now = looks[looks.length - 1]; if (!now || now.n !== pts.length || !isHeld(pts, now.at, { ms, px, scale })) return false;
  for (let i = looks.length - 1; i > 0; i--) {
    const a = looks[i - 1]; const b = looks[i];
    if (a.n !== pts.length || b.at - a.at > beat + late) return false; // a place came in between, or the page was held up
    if (now.at - a.at >= quiet && (now.f === undefined || now.f - a.f >= 2)) return true;
  }
  return false;
};
/** The figure with the place the finger took hold of (`from`) now at `to`: a line turns about its beginning, a round grows and turns about its middle. */
export const dragFigure = (f, from, to, { size = true, turn = true } = {}) => {
  if (f.kind === 'line') return { ...f, b: { x: f.b.x + to.x - from.x, y: f.b.y + to.y - from.y } };
  const closed = isClosed(f); const o = closed ? (f.kind === 'arc' ? { x: f.cx, y: f.cy } : { x: f.pts.reduce((s, p) => s + p.x, 0) / f.pts.length, y: f.pts.reduce((s, p) => s + p.y, 0) / f.pts.length }) : endsOf(f)[0];
  const was = dist(o, from); const now = dist(o, to); if (was < 1e-6 || now < 1e-6) return f; return carried(f, o, size ? Math.max(0.02, now / was) : 1, turn ? turnOf(wayOf(o, from), wayOf(o, to)) : 0);
};

// --- a figure as a line and as an outline --------------------------------------------------------------

export const isClosed = (f) => !!f.closed;
const piecesOf = (f) => {
  if (f.kind === 'line') return [linePiece(f.a, f.b)]; if (f.kind === 'arc') return [pieceOf(f)]; if (f.kind === 's') return f.arcs.map(pieceOf);
  const l = f.closed ? [...f.pts, f.pts[0]] : f.pts; return l.slice(1).map((b, i) => linePiece(l[i], b));
};
/** The points of a figure for a live stroke: two for a straight line, close together on a round; a closed one ends where it began. */
export const figurePoints = (f, fine = 0.04) => pathPoints(pathOf(piecesOf(f), isClosed(f)), fine);

/** An arc as cubics cut at its outermost places: [[p0, h1, h2, p3], …]. */
export const arcCubics = (f) => {
  const { cx, cy, rx, ry, rot, from, sweep } = f; const c = Math.cos(rot); const s = Math.sin(rot); const way = Math.sign(sweep) || 1; const all = Math.abs(sweep); const least = Math.min(4 * RAD, all / 6); const closed = isClosed(f);
  const outer = [Math.atan2(-ry * s, rx * c), Math.atan2(ry * c, rx * s)].flatMap(a => [a, a + Math.PI]).map(a => ((((a - from) * way) % TAU) + TAU) % TAU).sort((a, b) => a - b);
  let cuts = closed ? [...outer, outer[0] + TAU] : [0, ...outer.filter(a => a > least && a < all - least), all];
  // the parts of a long, leaning ellipse are not alike: none more than a quarter round
  cuts = cuts.flatMap((a, i) => { if (!i) return [a]; const w = cuts[i - 1]; const n = Math.ceil((a - w) / (Math.PI / 2) - 0.05); return Array.from({ length: Math.max(1, n) }, (_, k) => w + (a - w) * (k + 1) / Math.max(1, n)); });
  const place = (a, dx = 0, dy = 0) => { const x = rx * (Math.cos(a) + dx); const y = ry * (Math.sin(a) + dy); return { x: cx + c * x - s * y, y: cy + s * x + c * y }; };
  return cuts.slice(1).map((e, i) => { const a = from + way * cuts[i]; const b = from + way * e; const k = (4 / 3) * Math.tan((b - a) / 4); return [place(a), place(a, -k * Math.sin(a), k * Math.cos(a)), place(b, k * Math.sin(b), -k * Math.cos(b)), place(b)]; });
};
/**
 * The figure as closed contours, for the pencil: an open one is closed with a straight line, as the
 * pencil does. A straight line holds no ink: none.
 */
export const figureContours = (f, { whole = true } = {}) => {
  const n = whole ? r : (v) => v; const on = (p, soft) => ({ x: n(p.x), y: n(p.y), on: true, ...(soft ? { smooth: true } : {}) }); const off = (p) => ({ x: n(p.x), y: n(p.y), on: false, cubic: true });
  if (f.kind === 'line') return []; if (f.kind === 'poly') return f.pts.length < 3 ? [] : [f.pts.map(p => on(p))];
  const segs = f.kind === 's' ? f.arcs.flatMap(arcCubics) : arcCubics(f); const closed = isClosed(f); const c = segs.flatMap((s, i) => [on(s[0], closed || i > 0), off(s[1]), off(s[2])]);
  if (!closed) c.push(on(segs[segs.length - 1][3])); return [c];
};

const nameOf = (f) => {
  if (f.kind === 'line') return 'Straight line'; if (f.kind === 's') return 'S curve'; if (f.kind === 'poly') return f.closed ? (f.pts.length === 3 ? 'Triangle' : f.pts.length === 4 ? 'Four sides' : 'Shape with corners') : 'Line with corners';
  const circle = Math.abs(f.rx - f.ry) < 1e-9; return f.closed ? (circle ? 'Circle' : 'Ellipse') : circle ? 'Arc' : 'Arc of an ellipse';
};
/** A figure with all that the screen needs of it. */
export const figureLine = (figure) => ({ kind: figure.kind, figure, pts: figurePoints(figure), closed: isClosed(figure), label: nameOf(figure) });
/** The hand's line made tidy and caught by what is there (options of recognise and catchFigure), or null when it stays as drawn. */
export const tidyLine = (points, { mode = 'gentle', scale = 1, tol = 8 / scale, ...caught } = {}) => {
  if (mode === 'off') return null; const f = recognise(points, { mode, scale }); if (!f) return null;
  return figureLine(catchFigure(f, { ...caught, tol, exact: mode === 'exact' }));
};
