// Rulers that lie on the canvas to draw along. Every shape of ruler becomes the same thing, an edge:
// one or more paths of straight pieces, arcs (of circles and ellipses) and cubics. On an edge there
// is the nearest place to a point, the length up to it, the way it runs there and its marks; a hand's
// line that begins or runs near it is pulled onto it.
//
//   { id, shape, x, y, turn: degrees, lock?, hide?, name?, …the numbers of its shape (SHAPES) }
//
// All lengths are font units, angles are degrees anticlockwise; y goes up. Nothing here changes a glyph.

import { toSegments } from './contourOps';
import { fitLine, fitLoop } from './curveFit';

const TAU = Math.PI * 2;
const RAD = Math.PI / 180;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const dist = (a, b) => { const x = a.x - b.x; const y = a.y - b.y; return Math.sqrt(x * x + y * y); };
const mid = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const tidyTurn = (deg) => { const v = ((deg % 360) + 360) % 360; return v > 180 ? v - 360 : v; };
let seq = 0;
const newId = () => `r${Date.now().toString(36)}${(seq++).toString(36)}`;

// --- pieces of an edge -------------------------------------------------------------------------------

export const linePiece = (a, b) => ({ kind: 'line', a: { x: a.x, y: a.y }, b: { x: b.x, y: b.y } });
/** Part of an ellipse: from the angle `from` on by `sweep`, in radians of the ellipse's own circle. */
export const arcPiece = ({ cx, cy, rx, ry = rx, rot = 0, from = 0, sweep = TAU }) => ({ kind: 'arc', cx, cy, rx, ry, rot, from, sweep });
export const cubicPiece = (P) => ({ kind: 'cubic', P });
const isRound = (q) => Math.abs(q.rx - q.ry) < 1e-9;

/** The place at t (0…1) of a piece. */
export const pieceAt = (q, t) => {
  if (q.kind === 'line') return mid(q.a, q.b, t);
  if (q.kind === 'arc') {
    const a = q.from + q.sweep * t; const x = q.rx * Math.cos(a); const y = q.ry * Math.sin(a); const c = Math.cos(q.rot); const s = Math.sin(q.rot);
    return { x: q.cx + c * x - s * y, y: q.cy + s * x + c * y };
  }
  const [p, h, i, e] = q.P; const u = 1 - t; const a = u * u * u; const b = 3 * u * u * t; const c = 3 * u * t * t; const d = t * t * t;
  return { x: a * p.x + b * h.x + c * i.x + d * e.x, y: a * p.y + b * h.y + c * i.y + d * e.y };
};
/** How the place moves with t: first and second derivative. */
const moving = (q, t) => {
  if (q.kind === 'line') return { x: q.b.x - q.a.x, y: q.b.y - q.a.y, xx: 0, yy: 0 };
  if (q.kind === 'arc') {
    const a = q.from + q.sweep * t; const c = Math.cos(q.rot); const s = Math.sin(q.rot); const k = q.sweep;
    const x = -q.rx * Math.sin(a) * k; const y = q.ry * Math.cos(a) * k; const u = -q.rx * Math.cos(a) * k * k; const v = -q.ry * Math.sin(a) * k * k;
    return { x: c * x - s * y, y: s * x + c * y, xx: c * u - s * v, yy: s * u + c * v };
  }
  const [p, h, i, e] = q.P; const u = 1 - t; const a = 3 * u * u; const b = 6 * u * t; const c = 3 * t * t;
  return {
    x: a * (h.x - p.x) + b * (i.x - h.x) + c * (e.x - i.x), y: a * (h.y - p.y) + b * (i.y - h.y) + c * (e.y - i.y),
    xx: 6 * (u * (i.x - 2 * h.x + p.x) + t * (e.x - 2 * i.x + h.x)), yy: 6 * (u * (i.y - 2 * h.y + p.y) + t * (e.y - 2 * i.y + h.y)),
  };
};
/** The way a piece runs at t, as a unit vector. */
export const wayAt = (q, t) => {
  let m = moving(q, t); let l = Math.hypot(m.x, m.y);
  // a handle of no length: look a little further in
  if (l < 1e-6) { const a = pieceAt(q, Math.max(0, t - 0.01)); const b = pieceAt(q, Math.min(1, t + 0.01)); m = { x: b.x - a.x, y: b.y - a.y }; l = Math.hypot(m.x, m.y); }
  return l ? { x: m.x / l, y: m.y / l } : { x: 1, y: 0 };
};
const bendAt = (q, t) => { const m = moving(q, t); const l = Math.hypot(m.x, m.y); return l < 1e-6 ? 0 : Math.abs(m.x * m.yy - m.y * m.xx) / (l * l * l); };

// Gauss–Legendre, five places: enough for a sixteenth of a curve
const GAUSS = [0.5384693101056831, 0.47862867049936647, 0.906179845938664, 0.23692688505618908];
const speed = (q, t) => { const m = moving(q, t); return Math.sqrt(m.x * m.x + m.y * m.y); };
const between = (q, a, b) => { const h = (b - a) / 2; const c = (a + b) / 2; let s = 0.5688888888888889 * speed(q, c); for (let i = 0; i < 4; i += 2) s += GAUSS[i + 1] * (speed(q, c + h * GAUSS[i]) + speed(q, c - h * GAUSS[i])); return s * h; };
const STEPS = 16;
const tables = new WeakMap();
const tableOf = (q) => {
  if (!tables.has(q)) { const s = [0]; for (let i = 0; i < STEPS; i++) s.push(s[i] + between(q, i / STEPS, (i + 1) / STEPS)); tables.set(q, s); }
  return tables.get(q);
};
const even = (q) => q.kind === 'line' || (q.kind === 'arc' && isRound(q));
export const pieceLength = (q) => (q.kind === 'line' ? dist(q.a, q.b) : q.kind === 'arc' && isRound(q) ? q.rx * Math.abs(q.sweep) : tableOf(q)[STEPS]);
const lengthTo = (q, t) => { if (even(q)) return pieceLength(q) * t; const i = Math.min(STEPS - 1, Math.floor(t * STEPS)); return tableOf(q)[i] + between(q, i / STEPS, t); };
const tAtLength = (q, s) => {
  const L = pieceLength(q); if (L < 1e-9) return 0; if (even(q)) return clamp(s / L, 0, 1);
  if (s <= 0) return 0; if (s >= L) return 1;
  const tab = tableOf(q); let i = 0; while (i < STEPS - 1 && tab[i + 1] < s) i++;
  let t = (i + (s - tab[i]) / (tab[i + 1] - tab[i] || 1)) / STEPS;
  for (let k = 0; k < 4; k++) { const off = lengthTo(q, t) - s; if (Math.abs(off) < 1e-6) break; t = clamp(t - off / (speed(q, t) || 1), i / STEPS, (i + 1) / STEPS); }
  return t;
};

// a length the piece is not longer than
const sway = (q) => (q.kind === 'arc' ? Math.max(q.rx, q.ry) * Math.abs(q.sweep) : dist(q.P[0], q.P[1]) + dist(q.P[1], q.P[2]) + dist(q.P[2], q.P[3]));
/** The t of the place of a piece nearest to p, and how far it is. */
export const nearestOnPiece = (q, p) => {
  const far = (t) => dist(pieceAt(q, t), p);
  if (q.kind === 'line') {
    const x = q.b.x - q.a.x; const y = q.b.y - q.a.y; const l = x * x + y * y;
    const t = l ? clamp(((p.x - q.a.x) * x + (p.y - q.a.y) * y) / l, 0, 1) : 0; return { t, d: far(t) };
  }
  if (q.kind === 'arc' && isRound(q)) {
    const way = Math.sign(q.sweep) || 1; const a = (Math.atan2(p.y - q.cy, p.x - q.cx) - q.rot - q.from) * way; const on = ((a % TAU) + TAU) % TAU; const all = Math.abs(q.sweep);
    const t = on <= all ? on / all : TAU - on < on - all ? 0 : 1; return { t, d: far(t) };
  }
  const n = q.kind === 'arc' ? 24 : 12; const seen = [];
  for (let i = 0; i <= n; i++) { const a = pieceAt(q, i / n); seen.push((a.x - p.x) ** 2 + (a.y - p.y) ** 2); }
  const refine = (i) => {
    let lo = Math.max(0, i - 1) / n; let hi = Math.min(n, i + 1) / n; let t = i / n;
    for (let k = 0; k < 20; k++) {
      const a = pieceAt(q, t); const m = moving(q, t); const f = (a.x - p.x) * m.x + (a.y - p.y) * m.y;
      if (f > 0) hi = t; else lo = t;
      const g = m.x * m.x + m.y * m.y + (a.x - p.x) * m.xx + (a.y - p.y) * m.yy;
      let next = g > 0 ? t - f / g : (lo + hi) / 2; if (!(next >= lo && next <= hi)) next = (lo + hi) / 2;
      if (Math.abs(next - t) < 1e-7) { t = next; break; } t = next;
    }
    return { t, d: far(t) };
  };
  // a bent piece may come near in more places than one: each is looked at closely
  let best = null; const least = Math.min(...seen);
  seen.forEach((d, i) => { if ((i && seen[i - 1] < d) || (i < n && seen[i + 1] < d) || Math.sqrt(d) > Math.sqrt(least) + sway(q) / n) return; const at = refine(i); if (!best || at.d < best.d) best = at; });
  return best;
};

// --- paths --------------------------------------------------------------------------------------------

const boxOf = (q) => {
  if (q.kind === 'arc') { const r = Math.max(q.rx, q.ry); return [q.cx - r, q.cy - r, q.cx + r, q.cy + r]; }
  const l = q.kind === 'line' ? [q.a, q.b] : q.P; const xs = l.map(p => p.x); const ys = l.map(p => p.y);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
};
/** Pieces one after the other as a path that knows its length. */
export const pathOf = (pieces, closed = false) => {
  const kept = pieces.filter(q => pieceLength(q) > 1e-6); const at = [0]; kept.forEach((q, i) => at.push(at[i] + pieceLength(q)));
  return { pieces: kept, closed, at, length: at[at.length - 1], boxes: kept.map(boxOf) };
};
const pieceIndex = (path, s) => { let i = 0; while (i < path.pieces.length - 1 && path.at[i + 1] <= s) i++; return i; };
/** The place `s` units along a path, with the way it runs there. On a closed one the length goes round. */
export const placeAt = (path, s) => {
  const L = path.length; const on = path.closed ? ((s % L) + L) % L : clamp(s, 0, L);
  const i = pieceIndex(path, on); const q = path.pieces[i]; const t = tAtLength(q, on - path.at[i]); const p = pieceAt(q, t); const w = wayAt(q, t);
  return { x: p.x, y: p.y, tx: w.x, ty: w.y, bend: bendAt(q, t) };
};
/** The nearest place of a path: { x, y, d, s, side, tx, ty }; side is 1 left of the way it runs, -1 right. */
export const nearestOnPath = (path, p) => {
  let best = null; const outs = path.boxes.map((b) => { const x = Math.max(0, b[0] - p.x, p.x - b[2]); const y = Math.max(0, b[1] - p.y, p.y - b[3]); return Math.sqrt(x * x + y * y); });
  // the piece whose box is nearest goes first: most of the others need no look then
  const first = outs.indexOf(Math.min(...outs)); const look = (i) => {
    const q = path.pieces[i]; if (best && outs[i] > best.d + 1e-6) return;
    const { t, d } = nearestOnPiece(q, p); if (best && d > best.d + 1e-6) return;
    const at = pieceAt(q, t); const w = wayAt(q, t); const off = w.x * (p.y - at.y) - w.y * (p.x - at.x);
    // at a corner both pieces are as near: the one the point lies squarer to says which side it is on
    if (best && d > best.d - 1e-6 && Math.abs(off) <= Math.abs(best.off)) return;
    best = { x: at.x, y: at.y, d, s: path.at[i] + lengthTo(q, t), off, side: off < 0 ? -1 : 1, tx: w.x, ty: w.y };
  };
  if (first >= 0) look(first); for (let i = 0; i < path.pieces.length; i++) if (i !== first) look(i);
  return best;
};

/** Places along a path from length `a` to `b` (either way, also round a closed one), close enough together that nothing is more than `fine` units off. */
const placesAlong = (path, a, b, fine = 0.04) => {
  const way = b < a ? -1 : 1; const L = path.length; const out = []; const joints = path.at.slice(0, path.closed ? -1 : undefined);
  const nextJoint = (s) => {
    let best = b;
    joints.forEach((j) => { const v = path.closed ? j + L * (way > 0 ? Math.floor((s - j) / L + 1 + 1e-9) : Math.ceil((s - j) / L - 1 - 1e-9)) : j; if ((v - s) * way > 1e-6 && (best - v) * way > 0) best = v; });
    return best;
  };
  let s = a; let guard = 0;
  while ((b - s) * way > 1e-6 && guard++ < 6000) {
    const stop = nextJoint(s); const on = path.closed ? (((s + way * 1e-6) % L) + L) % L : clamp(s + way * 1e-6, 0, L); const q = path.pieces[pieceIndex(path, on)];
    const run = Math.abs(stop - s); let n = 1;
    if (q.kind !== 'line') {
      // the sharpest place of this stretch says how close the places must stand
      const i = pieceIndex(path, on); const lo = tAtLength(q, clamp(Math.min(s, stop) - path.at[i] - (path.closed ? L * Math.floor(Math.min(s, stop) / L + 1e-9) : 0), 0, pieceLength(q))); let k = 0;
      const span = even(q) ? 0 : run / pieceLength(q); for (let j = 0; j <= 16; j++) k = Math.max(k, bendAt(q, clamp(lo + span * j / 16, 0, 1)));
      n = clamp(Math.ceil(run * Math.sqrt(k / (8 * fine))), 2, 400);
    }
    for (let j = 0; j < n; j++) out.push({ s: s + (stop - s) * j / n, ...(j ? {} : { joint: true }) });
    s = stop;
  }
  out.push({ s: b }); return out;
};

/** A path as points no more than `fine` units off it; a closed one ends where it began. */
export const pathPoints = (path, fine = 0.04) => (path.pieces.length ? placesAlong(path, 0, path.length, fine).map(({ s }, i, all) => { const p = placeAt(path, path.closed && i === all.length - 1 ? 0 : s); return { x: p.x, y: p.y }; }) : []);

// --- the shapes ---------------------------------------------------------------------------------------

const num = (key, label, least, most, unit = '') => ({ key, label, least, most, unit });
const LONG = 20000;
/** The kinds of ruler: name, what they are for, their numbers and what those begin as (in a font of 1000 units). */
export const SHAPES = {
  straight: { name: 'Straight', about: 'A straight edge', fields: [num('length', 'Length', 10, LONG)], begin: { length: 600 } },
  arc: { name: 'Arc', about: 'Part of a circle', fields: [num('radius', 'Radius', 5, LONG), num('sweep', 'Arc', 1, 359, '°')], begin: { radius: 300, sweep: 180 } },
  circle: { name: 'Circle', about: 'A whole circle', fields: [num('radius', 'Radius', 5, LONG)], begin: { radius: 250 } },
  ellipse: { name: 'Ellipse', about: 'A long or flat round', fields: [num('rx', 'Half width', 5, LONG), num('ry', 'Half height', 5, LONG)], begin: { rx: 220, ry: 300 } },
  triangle: { name: 'Set square', about: 'A right angle with 30° and 60°, or two of 45°', fields: [num('length', 'Long side', 10, LONG), num('angle', 'Angle', 5, 85, '°')], begin: { length: 500, angle: 30 } },
  protractor: { name: 'Protractor', about: 'A line at any angle, and a half circle', fields: [num('radius', 'Radius', 10, LONG), num('angle', 'Angle', 0, 180, '°')], begin: { radius: 300, angle: 60 } },
  curve: { name: 'Curve', about: 'A French curve: drag its points', fields: [num('size', 'Size', 1, 2000, '%')], begin: { size: 100, closed: false, points: [[-250, -120], [-90, 90], [90, -90], [250, 120]] } },
  lines: { name: 'Parallel lines', about: 'Lines at the same distance, for even stems', fields: [num('length', 'Length', 10, LONG), num('gap', 'Spacing', 1, LONG), num('count', 'Lines', 2, 40)], begin: { length: 600, gap: 80, count: 2 } },
  taken: { name: 'From the letter', about: 'A contour or a stroke of the letter', fields: [num('size', 'Size', 1, 2000, '%')], begin: null },
};
const inUnits = ['length', 'radius', 'rx', 'ry', 'gap'];

/** A new ruler of a shape at a place, sized for the font. */
export const newRuler = (shape, { x = 0, y = 0, upm = 1000, ...more } = {}) => {
  const kind = SHAPES[shape]?.begin; if (!kind) return null; const k = upm / 1000; const sized = { ...kind };
  inUnits.forEach((key) => { if (key in sized) sized[key] = Math.round(sized[key] * k); });
  if (sized.points) sized.points = sized.points.map(([a, b]) => [Math.round(a * k), Math.round(b * k)]);
  return cleanRuler({ id: newId(), shape, x, y, turn: 0, ...sized, ...more });
};

/** A smooth curve through points (corners where a point says so), as pieces. */
export const throughPoints = (pts, closed) => {
  const n = pts.length; if (n < 2) return [];
  const at = (i) => (closed ? pts[(i + n) % n] : pts[clamp(i, 0, n - 1)]);
  // the way through a point is that of the circle through it and its neighbours
  const way = (i) => {
    const p = at(i); if (p.corner) return null; const a = at(i - 1); const b = at(i + 1); const l1 = dist(a, p); const l2 = dist(p, b);
    if (l1 < 1e-6 || l2 < 1e-6) return null;
    const x = (p.x - a.x) / l1 * l2 + (b.x - p.x) / l2 * l1; const y = (p.y - a.y) / l1 * l2 + (b.y - p.y) / l2 * l1; const l = Math.hypot(x, y); return l < 1e-6 ? null : { x: x / l, y: y / l };
  };
  // at a corner or an open end the curve leaves as the other end arrives, mirrored: a plain arc
  const mirrored = (w, a, b) => { const l = dist(a, b) || 1; const u = { x: (b.x - a.x) / l, y: (b.y - a.y) / l }; const k = 2 * (w.x * u.x + w.y * u.y); return { x: k * u.x - w.x, y: k * u.y - w.y }; };
  return Array.from({ length: closed ? n : n - 1 }, (_, i) => {
    const a = at(i); const b = at(i + 1); let w1 = way(i); let w2 = way(i + 1);
    if (!w1 && !w2) return linePiece(a, b);
    if (!w1) w1 = mirrored(w2, a, b); if (!w2) w2 = mirrored(w1, a, b);
    // handles as long as those of a circle's arc that turns as much
    const turn = Math.acos(clamp(w1.x * w2.x + w1.y * w2.y, -1, 1)); const h = dist(a, b) * (turn < 0.01 ? 1 / 3 : (2 / 3) * Math.tan(turn / 4) / Math.sin(turn / 2));
    return cubicPiece([{ x: a.x, y: a.y }, { x: a.x + w1.x * h, y: a.y + w1.y * h }, { x: b.x - w2.x * h, y: b.y - w2.y * h }, { x: b.x, y: b.y }]);
  });
};
/** A contour's segments as pieces. */
const contourPieces = (contour) => toSegments(contour).map(({ kind, P }) => {
  if (kind === 'line') return linePiece(P[0], P[1]);
  const Q = kind === 'quad' ? [P[0], mid(P[0], P[1], 2 / 3), mid(P[2], P[1], 2 / 3), P[2]] : P; return cubicPiece(Q.map(p => ({ x: p.x, y: p.y })));
});

/** The edge as it lies in the ruler itself, before it is moved and turned: lists of pieces. */
const ownEdge = (r) => {
  const half = (r.length || 0) / 2; const O = { x: 0, y: 0 };
  if (r.shape === 'straight') return [{ pieces: [linePiece({ x: -half, y: 0 }, { x: half, y: 0 })] }];
  if (r.shape === 'arc') return [{ pieces: [arcPiece({ cx: 0, cy: 0, rx: r.radius, from: (90 + r.sweep / 2) * RAD, sweep: -r.sweep * RAD })] }];
  if (r.shape === 'circle') return [{ pieces: [arcPiece({ cx: 0, cy: 0, rx: r.radius, from: Math.PI / 2 })], closed: true }];
  if (r.shape === 'ellipse') return [{ pieces: [arcPiece({ cx: 0, cy: 0, rx: r.rx, ry: r.ry, from: Math.PI / 2 })], closed: true }];
  if (r.shape === 'lines') return Array.from({ length: r.count }, (_, i) => { const y = ((r.count - 1) / 2 - i) * r.gap; return { pieces: [linePiece({ x: -half, y }, { x: half, y })] }; });
  if (r.shape === 'triangle') {
    // the right angle lies at the ruler's place; `length` is the longer of the two sides there. Each side ends at its corners
    const steep = Math.tan(r.angle * RAD); const a = { x: steep > 1 ? r.length / steep : r.length, y: 0 }; const b = { x: 0, y: steep > 1 ? r.length : r.length * steep };
    return [[O, a], [a, b], [b, O]].map(([p, q]) => ({ pieces: [linePiece(p, q)] }));
  }
  if (r.shape === 'protractor') { const a = r.angle * RAD; return [{ pieces: [linePiece({ x: -r.radius, y: 0 }, { x: r.radius, y: 0 })] }, { pieces: [arcPiece({ cx: 0, cy: 0, rx: r.radius, from: 0, sweep: Math.PI })] }, { pieces: [linePiece(O, { x: r.radius * Math.cos(a), y: r.radius * Math.sin(a) })], ray: true }]; }
  const k = (r.size || 100) / 100;
  if (r.shape === 'curve') return [{ pieces: throughPoints(r.points.map(([x, y, corner]) => ({ x: x * k, y: y * k, corner: !!corner })), r.closed), closed: !!r.closed }];
  if (r.shape === 'taken') {
    const big = r.contour.map(([x, y, on]) => ({ x: x * k, y: y * k, on: on === 1, ...(on === 2 ? { cubic: true } : {}) }));
    if (!r.open) return [{ pieces: contourPieces(big), closed: true }];
    // an open one is kept as cubics end to end; what a contour would close it with is left off
    return [{ pieces: contourPieces([...big, { ...big[big.length - 1], x: big[big.length - 1].x + 1, y: big[big.length - 1].y + 1 }]).slice(0, -2) }];
  }
  return [];
};
const laid = (q, r) => {
  const c = Math.cos(r.turn * RAD); const s = Math.sin(r.turn * RAD); const to = (p) => ({ x: r.x + c * p.x - s * p.y, y: r.y + s * p.x + c * p.y });
  if (q.kind === 'line') return { ...q, a: to(q.a), b: to(q.b) };
  if (q.kind === 'cubic') return { ...q, P: q.P.map(to) };
  const m = to({ x: q.cx, y: q.cy }); return { ...q, cx: m.x, cy: m.y, rot: q.rot + r.turn * RAD };
};
const edges = new WeakMap();
/** The edge of a ruler where it lies: its paths. */
export const edgesOf = (r) => {
  if (!edges.has(r)) edges.set(r, ownEdge(r).map(e => ({ ...pathOf(e.pieces.map(q => laid(q, r)), !!e.closed), ...(e.ray ? { ray: true } : {}) })).filter(e => e.pieces.length));
  return edges.get(r);
};
export const edgeLength = (r) => edgesOf(r).reduce((s, e) => s + e.length, 0);

/** The nearest place on the edge of the rulers: { ruler, path: index, x, y, d, s, side, tx, ty }, or null when none is within `reach`. */
export const nearestEdge = (rulers, p, reach = Infinity) => {
  let best = null;
  rulers.forEach((ruler) => { if (ruler.hide) return; edgesOf(ruler).forEach((e, path) => { const at = nearestOnPath(e, p); if (at && at.d <= reach && (!best || at.d < best.d)) best = { ...at, ruler, path }; }); });
  return best;
};

// --- drawing along ------------------------------------------------------------------------------------

const lerp = (a, b, t) => a + (b - a) * t;
const withHand = (p, a, b, t) => {
  const out = { ...p };
  ['p', 't', 'turn'].forEach((k) => { if (a[k] != null) out[k] = b[k] == null ? a[k] : k === 'turn' ? a.turn + (((b.turn - a.turn) % 180 + 270) % 180 - 90) * t : lerp(a[k], b[k], t); });
  return out;
};
/** The edge from length `a` to `b`, `off` units to its left; at a corner the two sides are carried on to where they meet. */
const alongEdge = (path, a, b, off) => {
  const way = b < a ? -1 : 1; const places = placesAlong(path, a, b); const out = [];
  if (!off) return places.map(({ s }) => { const p = placeAt(path, s); return { x: p.x, y: p.y, s }; });
  const put = (s, nudge = 0) => { const o = placeAt(path, s); const p = nudge ? placeAt(path, s + nudge) : o; return { x: o.x - p.ty * off, y: o.y + p.tx * off, s, tx: p.tx * way, ty: p.ty * way }; };
  const corners = [];
  places.forEach(({ s, joint }, i) => {
    if (!joint || !i) { out.push(put(s, i ? (i === places.length - 1 ? -way * 1e-5 : 0) : way * 1e-5)); return; }
    const p = put(s, -way * 1e-5); const q = put(s, way * 1e-5); const cos = p.tx * q.tx + p.ty * q.ty;
    if (cos > 0.9999) { out.push(p); return; }
    const o = placeAt(path, s); const n1 = { x: p.x - o.x, y: p.y - o.y }; const n2 = { x: q.x - o.x, y: q.y - o.y };
    const k = 1 + cos; const turn = p.tx * q.ty - p.ty * q.tx; const inner = turn * off * way > 0;
    if (k < 0.2) { out.push(p, q); return; }
    out.push({ x: o.x + (n1.x + n2.x) / k, y: o.y + (n1.y + n2.y) / k, s, tx: p.tx, ty: p.ty, corner: true });
    if (inner) corners.push({ s, cut: Math.abs(off) * Math.tan(Math.acos(clamp(cos, -1, 1)) / 2) });
  });
  // inside a corner the stretch next to it lies beyond the meeting; inside a bend tighter than `off` the line would run back
  const kept = out.filter(p => p.corner || !corners.some(c => Math.abs(c.s - p.s) < c.cut - 1e-6));
  return kept.filter((p, i) => { if (!i || p.corner) return true; const o = kept[i - 1]; return (p.x - o.x) * p.tx + (p.y - o.y) * p.ty > -1e-6; }).map(({ x, y, s }) => ({ x, y, s }));
};

/**
 * A hand's line pulled onto the rulers it was drawn along; the rest of it stays as it is.
 * A line takes to an edge when it begins within `reach` of it, or comes within `reach` while running
 * along it, and lets go when the hand goes further than `free` away. Past the end of an open edge it
 * stops at the end, so a ruler of 300 gives a line of 300. Going back shortens the line.
 *
 * @param {object[]} rulers
 * @param {{x:number,y:number,p?:number,t?:number,turn?:number}[]} pts
 * @param {{ reach?: number, free?: number, far?: number, hold?: number, side?: 'middle'|'outside', width?: number, step?: number, stick?: number }} opts
 *   far, hold: a firmer hold (see `RULER_HOLD` and `rulerHold`): the line lets go at once only beyond `far`, and between
 *   `free` and `far` only once the hand, still out, is `hold` away from where it went out. Without them it lets go beyond `free` at once.
 *   side 'outside': the stroke (`width` wide) lies beside the edge, where the hand is, and touches it;
 *   step: begin and end on whole steps from the edge's beginning; stick: ends this near an end of the edge go to it
 * @returns {{ pts: object[], touched: boolean, on: null | { ruler: object, path: number, from: number, to: number, length: number, angle: number|null, whole: boolean } }}
 *   on: the stretch the line ends on now (whole: all the way round a closed edge)
 */
/**
 * The stretches of a hand's line that lie on rulers, and how the line stands with a ruler at its last sample.
 * Letting go: at once beyond `far`; beyond `free` only once the hand, still out there, is `hold` away from where it
 * went out (a jolt goes out and comes back: it never gets that far; a hand that means to leave does within a few
 * samples). With `hold` 0 it lets go at the first sample beyond `free`. A line that has let go is free from where it first went beyond `free`, so the turn away is kept as drawn.
 */
/**
 * Whether a stretch is only a curve that passes an edge: the hand's way beside it is one even bow (a round of a letter that
 * touches or crosses the ruler), not a line that keeps to it with the shake of a hand. `way`: [place along the edge, distance to its left];
 * `across`: it came to the edge and left it again in the middle of the line.
 */
const passes = (way, reach, across = false) => {
  const n = way.length; if (n < 5) return false; const all = way.map(w => w[0]); const lo = Math.min(...all); const hi = Math.max(...all); const L = hi - lo; if (L < reach * (across ? 1 : 2)) return false;
  // the bow that fits best: o = a + b·u + c·u², with u from -1 to 1 along the stretch
  let u1 = 0; let u2 = 0; let u3 = 0; let u4 = 0; let o0 = 0; let o1 = 0; let o2 = 0; const at = way.map(([s, o]) => [(s - lo) / (L / 2) - 1, o]);
  at.forEach(([u, o]) => { const q = u * u; u1 += u; u2 += q; u3 += q * u; u4 += q * q; o0 += o; o1 += o * u; o2 += o * q; });
  const det = n * (u2 * u4 - u3 * u3) - u1 * (u1 * u4 - u3 * u2) + u2 * (u1 * u3 - u2 * u2); if (Math.abs(det) < 1e-9) return false;
  const a = (o0 * (u2 * u4 - u3 * u3) - u1 * (o1 * u4 - u3 * o2) + u2 * (o1 * u3 - u2 * o2)) / det; const b = (n * (o1 * u4 - o2 * u3) - o0 * (u1 * u4 - u2 * u3) + u2 * (u1 * o2 - u2 * o1)) / det; const c = (n * (u2 * o2 - u3 * o1) - u1 * (u1 * o2 - o1 * u2) + o0 * (u1 * u3 - u2 * u2)) / det;
  if ((across || L > reach * 3) && Math.abs(b) > L * (L > reach * 5 ? 0.11 : 0.175)) return true; // it goes across at a slant
  const bow = Math.abs(c); if (bow < reach * 0.5 || bow < L * 0.06 || Math.abs(b) > bow * 1.6) return false;
  return Math.sqrt(at.reduce((sum, [u, o]) => sum + (o - a - b * u - c * u * u) ** 2, 0) / n) < bow * 0.33;
};
const runsOn = (usable, pts, { reach, free, far, hold }) => {
  const runs = []; let run = null; let travel = 0; let barred = null; let d = Infinity; // the edge just left takes the line again only once it is out of reach
  const gone = [0]; for (let i = 1; i < pts.length; i++) gone.push(gone[i - 1] + dist(pts[i], pts[i - 1]));
  pts.forEach((p, i) => {
    if (run) {
      const e = run.e; const at = nearestOnPath(e, p); let s = at.s; const L = e.length; d = at.d;
      if (e.closed) s += L * Math.round((run.last - s) / L);
      // the edge may come near itself: the hand cannot have gone further along it than it moved
      const jump = Math.abs(s - run.last) > (gone[i] - travel) * 3 + reach * 2;
      const past = !e.closed && (at.s <= 1e-6 || at.s >= L - 1e-6);
      if (!past && !jump) run.way.push([s, at.off]);
      if (at.d > free && !past) {
        if (run.out == null) { run.out = i; run.kept = run.way.length - 1; }
        if (at.d > far || dist(p, pts[run.out]) >= hold) { run.end = run.out; if (!passes(run.way.slice(0, run.kept), reach, run.begin > 0)) runs.push(run); barred = e; run = null; }
        return;
      }
      run.out = null;
      if (jump) return;
      travel = gone[i]; run.last = s; run.seen.push({ s, i }); run.sides += at.off; return;
    }
    const at = nearestEdge(usable, p, reach); if (!at) { barred = null; return; }
    const e = edgesOf(at.ruler)[at.path]; if (e === barred) return;
    if (i) { let j = i - 1; while (j > 0 && gone[i] - gone[j] < reach) j--; const l = dist(p, pts[j]); if (l < 1e-6 || Math.abs((p.x - pts[j].x) * at.tx + (p.y - pts[j].y) * at.ty) / l < 0.85) return; }
    travel = gone[i]; d = at.d; run = { e, ruler: at.ruler, path: at.path, begin: i, first: at.s, last: at.s, seen: [{ s: at.s, i }], way: [[at.s, at.off]], sides: at.off, out: null };
  });
  if (run && hold !== Infinity && passes(run.way, reach)) run = null; // (a locked ruler holds whatever the hand does)
  // how near it is to letting go: by how far out it is, and by how long it has been out
  const leaving = run && run.out != null ? clamp(Math.max(far > free && Number.isFinite(far) ? (d - free) / (far - free) : 0, hold > 0 ? dist(pts[pts.length - 1], pts[run.out]) / hold : 0), 0.01, 1) : 0;
  const open = run ? { run, d, leaving } : null;
  if (run) { run.end = pts.length; runs.push(run); }
  return { runs, open };
};

// How a ruler holds the pen. Out of the box a line takes to an edge within RULER_REACH pixels and lets go the
// moment the hand is RULER_FREE times as far away: a tremor of 35 px does that, which a finger on glass makes
// without meaning to. `RULER_HOLD` are the numbers of the firmer hold, to be handed to `pullOnto` (through
// `rulerHold`) once it is switched on:
//   far   beyond this the line lets go at once: a clear pull away, more than four fingertips' wobble
//   hold  nearer than `far` the hand must get this far from where it went out, and still be out; a jolt comes back first
// A finger hides the edge it draws along and trembles more than a pen's point, so it catches from further and is held
// for longer; a mouse is steady and exact, and is let go a little sooner than a pen.
export const RULER_REACH = 14;
export const RULER_FREE = 2.5;
export const RULER_HOLD = Object.freeze({
  pen: Object.freeze({ reach: 14, free: 2.5, far: 4, hold: 28 }),
  touch: Object.freeze({ reach: 20, free: 2.5, far: 4, hold: 40 }),
  mouse: Object.freeze({ reach: 14, free: 2.5, far: 3.5, hold: 20 }),
});
/**
 * The options of the firmer hold for a pointer, in the units of the drawing: for `pullOnto` and `onRuler`.
 * @param pointerType  'pen' | 'touch' | 'mouse' (a pointer event's own word)
 * @param scale  pixels for one unit (the zoom)
 * @returns {{ reach: number, free: number, far: number, hold: number }}
 */
export const rulerHold = (pointerType = 'pen', scale = 1) => {
  const h = RULER_HOLD[pointerType] || RULER_HOLD.pen; const k = 1 / Math.max(1e-6, scale); const reach = h.reach * k;
  return { reach, free: reach * h.free, far: reach * h.far, hold: h.hold * k };
};

/**
 * Whether the hand is on a ruler at its last sample, for a sign on the screen.
 * @param opts  as `pullOnto` takes them (reach, free, far, hold)
 * @returns {{ on: boolean, leaving: number, ruler: object|null, path: number, x: number, y: number, distance: number }}
 *   leaving: 0 held fast … 1 about to be let go (the hand is beyond `free`; the sign can fade by it);
 *   x, y: the place on the edge under the hand; distance: how far the hand is from it
 */
export const onRuler = (rulers, pts, { reach = RULER_REACH, free = reach * RULER_FREE, far = Infinity, hold = 0 } = {}) => {
  const off = { on: false, leaving: 0, ruler: null, path: -1, x: 0, y: 0, distance: Infinity };
  const usable = (rulers || []).filter(r => r && !r.hide); if (!usable.length || !pts?.length) return off;
  const { open } = runsOn(usable, pts, { reach, free, far, hold }); if (!open) return off;
  const at = nearestOnPath(open.run.e, pts[pts.length - 1]);
  return { on: true, leaving: open.leaving, ruler: open.run.ruler, path: open.run.path, x: at.x, y: at.y, distance: at.d };
};

/**
 * Two stretches that follow one another round a corner of a ruler (a set square) meet in it: the hand leaves the one side a
 * little before the corner and takes to the other a little after it, and what it did between is not the ruler's shape.
 */
const roundCorners = (runs, pts, { reach, free, hold }) => {
  runs.forEach((x, k) => {
    const y = runs[k + 1]; if (!y || x.ruler !== y.ruler || x.e === y.e || x.e.closed || y.e.closed) return;
    const from = x.last >= x.first ? x.e.length : 0; const to = y.last >= y.first ? 0 : y.e.length;
    const p = placeAt(x.e, from); const q = placeAt(y.e, to); if (dist(p, q) > 0.5) return;
    // the sharper the corner, the longer the other side is still within reach of the first
    const near = 1.4 * (free / Math.max(0.3, Math.abs(p.tx * q.ty - p.ty * q.tx)) + hold + reach); if (Math.abs(from - x.last) > near || Math.abs(to - y.first) > near) return;
    const turned = x.seen.reduce((best, o) => (Math.abs(o.s - from) < Math.abs(best.s - from) ? o : best)); let least = Infinity; for (let i = turned.i; i <= y.begin; i++) least = Math.min(least, dist(pts[i], p)); if (least > free) return;
    x.last = from; y.first = to; y.joined = x; x.meets = true;
  });
};
/** Where the last way of one line and the first of the next cross, when the lines lie beside their edges; null when they hardly turn. */
const meeting = (l, m) => {
  if (l.length < 2 || m.length < 2) return null; const a = l[l.length - 2]; const b = l[l.length - 1]; const c = m[0]; const d = m[1]; const ux = b.x - a.x; const uy = b.y - a.y; const vx = d.x - c.x; const vy = d.y - c.y; const den = ux * vy - uy * vx;
  if (Math.abs(den) < 0.15 * Math.hypot(ux, uy) * Math.hypot(vx, vy)) return null; const t = ((c.x - a.x) * vy - (c.y - a.y) * vx) / den; return { x: a.x + ux * t, y: a.y + uy * t };
};

export const pullOnto = (rulers, pts, { reach = RULER_REACH, free = reach * RULER_FREE, far = Infinity, hold = 0, side = 'middle', width = 0, step = 0, stick = reach * 0.6 } = {}) => {
  const usable = rulers.filter(r => r && !r.hide); if (!usable.length || !pts.length) return { pts, touched: false, on: null };
  const { runs } = runsOn(usable, pts, { reach, free, far, hold }); roundCorners(runs, pts, { reach, free, hold });
  const out = []; let before = null; let from = 0; let on = null; let touched = false;
  runs.forEach((x) => {
    const e = x.e; const L = e.length;
    // left again after hardly any way along it: the hand only began there
    if (x.end < pts.length && Math.abs(x.last - x.first) < reach && !x.meets) return;
    touched = true;
    const settle = (s) => { if (!e.closed) { if (Math.abs(s) <= stick) return 0; if (Math.abs(s - L) <= stick) return L; } const v = step > 0 ? Math.round(s / step) * step : Math.round(s); return e.closed ? v : clamp(v, 0, L); };
    let a = x.begin ? x.first : settle(x.first); let b = x.end < pts.length ? x.last : settle(x.last); let whole = false;
    if (e.closed && Math.abs(b - a) >= L - Math.max(stick, 1)) { b = a + Math.sign(b - a) * L; whole = true; }
    // the hand's pressure and pace where it was last at each place, for it may have gone back
    const way = b < a ? -1 : 1; const hand = []; x.seen.forEach((q) => { while (hand.length && (hand[hand.length - 1].s - q.s) * way >= 0) hand.pop(); hand.push(q); });
    const off = side === 'outside' ? (x.sides < 0 ? -1 : 1) * width / 2 : 0;
    const line = Math.abs(b - a) < 1e-6 ? alongEdge(e, a, a, off) : alongEdge(e, a, b, off); let h = 0; const has = ['p', 't', 'turn'].some(k => pts[x.seen[0].i][k] != null);
    // on a straight stretch the pressure needs places of its own
    const feel = has && pts[x.seen[0].i].p != null ? hand.filter(q => (q.s - a) * way > 1 && (b - q.s) * way > 1) : [];
    const all = feel.length && !off ? [...line, ...feel.map(q => { const p = placeAt(e, q.s); return { x: p.x, y: p.y, s: q.s }; })].sort((p, q) => (p.s - q.s) * way) : line;
    const run1 = all.map(({ x: px, y: py, s }) => {
      if (!has) return { x: px, y: py };
      while (h < hand.length - 2 && (hand[h + 1].s - s) * way < 0) h++;
      const u = hand[h]; const v = hand[Math.min(h + 1, hand.length - 1)]; return withHand({ x: px, y: py }, pts[u.i], pts[v.i], u.s === v.s ? 0 : clamp((s - u.s) / (v.s - u.s), 0, 1));
    });
    if (whole && run1.length > 2) { const l = run1.length - 1; run1[l] = { ...run1[l], x: run1[0].x, y: run1[0].y }; }
    // round a corner the hand's own way is left out; beside the edge the two lines are carried on to where they meet
    if (x.joined && before?.x === x.joined) { const at = off ? meeting(before.line, run1) : null; if (at) { Object.assign(before.line[before.line.length - 1], at); run1.shift(); } else if (!off) run1.shift(); } else out.push(...pts.slice(from, x.begin));
    before = { x, line: run1 }; out.push(...run1); from = x.end;
    if (x.end === pts.length) {
      const q = e.pieces.length === 1 && e.pieces[0].kind === 'line' ? placeAt(e, 0) : null;
      on = { ruler: x.ruler, path: x.path, from: a, to: b, length: Math.abs(b - a), angle: q ? tidyTurn(Math.atan2(q.ty * way, q.tx * way) / RAD) : null, whole };
    }
  });
  if (!touched) return { pts, touched: false, on: null };
  out.push(...pts.slice(from)); return { pts: out, touched, on };
};

// --- marks --------------------------------------------------------------------------------------------

/** The distance between small marks, in units, so they stand at least `apart` pixels from each other: 1, 2 or 5 times a power of ten. */
export const markStep = (scale, apart = 6) => { const least = apart / Math.max(1e-6, scale); const ten = 10 ** Math.floor(Math.log10(Math.max(1, least))); return [1, 2, 5, 10].map(k => k * ten).find(v => v >= least - 1e-9) || ten * 10; };
/** The marks of a ruler: [{ x, y, nx, ny, at, size: 0 small | 1 middle | 2 large, label? }], nx/ny pointing off the edge. The half circle of a protractor is marked in degrees. */
export const marksOf = (r, { scale = 1, most = 1500 } = {}) => {
  const out = [];
  edgesOf(r).forEach((e, k) => {
    const degrees = r.shape === 'protractor' && k === 1; const per = degrees ? e.length / 180 : 1; const total = degrees ? 180 : e.length;
    let step = degrees ? [1, 5, 10, 30].find(v => v * per * scale >= 5) || 30 : markStep(scale); while (total / step > most) step *= 10;
    const n = Math.floor(total / step + 1e-6);
    for (let i = 0; i <= n; i++) {
      if (e.closed && i === n && Math.abs(n * step - total) < 1e-3) break;
      const at = i * step; const p = placeAt(e, at * per); const size = i % 10 === 0 ? 2 : i % 5 === 0 ? 1 : 0;
      out.push({ x: p.x, y: p.y, nx: -p.ty, ny: p.tx, at, path: k, size, ...(size === 2 ? { label: degrees ? `${Math.round(at)}°` : String(Math.round(at)) } : {}) });
    }
  });
  return out;
};
/** A ruler as SVG path data; `sx`, `sy` take font units to the screen. */
export const rulerPath = (r, sx = v => v, sy = v => v) => edgesOf(r).map((e) => {
  const at = (p) => `${sx(p.x).toFixed(1)} ${sy(p.y).toFixed(1)}`;
  return placesAlong(e, 0, e.length, 0.2).map(({ s }, i) => `${i ? 'L' : 'M'}${at(placeAt(e, s))}`).join('') + (e.closed ? 'Z' : '');
}).join('');

// --- moving, turning, sizing --------------------------------------------------------------------------

export const moveRuler = (r, dx, dy) => (r.lock || (!dx && !dy) ? r : { ...r, x: r.x + dx, y: r.y + dy });
/** Turn about a place (its own by default). */
export const turnRuler = (r, deg, about = r) => {
  if (r.lock || !deg) return r; const c = Math.cos(deg * RAD); const s = Math.sin(deg * RAD); const x = r.x - about.x; const y = r.y - about.y;
  return { ...r, x: about.x + c * x - s * y, y: about.y + s * x + c * y, turn: tidyTurn(r.turn + deg) };
};
/** Make it k times as large about a place. The number of lines and angles stay. */
export const sizeRuler = (r, k, about = r) => {
  if (r.lock || !(k > 0) || k === 1) return r; const next = { ...r, x: about.x + (r.x - about.x) * k, y: about.y + (r.y - about.y) * k };
  SHAPES[r.shape].fields.forEach(({ key, least, most }) => { if (inUnits.includes(key) || key === 'size') next[key] = clamp(r[key] * k, least, most); });
  return next;
};
/** Two fingers that went from a, b to a2, b2 (font units): the ruler goes, turns and grows with them. `step`: turn in whole steps of so many degrees when near one. */
export const pinchRuler = (r, a, b, a2, b2, { size = true, turn = true, near = 2 } = {}) => {
  if (r.lock) return r; const from = mid(a, b, 0.5); const to = mid(a2, b2, 0.5); const was = Math.max(1e-6, dist(a, b)); const now = dist(a2, b2);
  let deg = turn && was > 1e-3 && now > 1e-3 ? (Math.atan2(b2.y - a2.y, b2.x - a2.x) - Math.atan2(b.y - a.y, b.x - a.x)) / RAD : 0;
  // level, upright and 45° are caught
  if (deg) { const want = Math.round((r.turn + deg) / 45) * 45; if (Math.abs(want - r.turn - deg) < near) deg = want - r.turn; }
  let next = moveRuler(r, to.x - from.x, to.y - from.y); next = turnRuler(next, deg, to); return size ? sizeRuler(next, now / was, to) : next;
};

const toOwn = (r, p) => { const c = Math.cos(r.turn * RAD); const s = Math.sin(r.turn * RAD); const x = p.x - r.x; const y = p.y - r.y; return { x: c * x + s * y, y: c * y - s * x }; };
const fromOwn = (r, x, y) => { const c = Math.cos(r.turn * RAD); const s = Math.sin(r.turn * RAD); return { x: r.x + c * x - s * y, y: r.y + s * x + c * y }; };
/** The handles of a ruler: [{ id, x, y, what }]. */
export const rulerHandles = (r) => {
  if (r.lock) return []; const at = (id, what, x, y) => ({ id, what, ...fromOwn(r, x, y) }); const half = r.length / 2;
  if (r.shape === 'straight') return [at('a', 'end', -half, 0), at('b', 'end', half, 0)];
  if (r.shape === 'lines') { const y = (r.count - 1) / 2 * r.gap; return [at('a', 'end', -half, y), at('b', 'end', half, y), at('gap', 'spacing', 0, -y)]; }
  if (r.shape === 'arc') { const a = (90 - r.sweep / 2) * RAD; return [at('radius', 'radius', 0, r.radius), at('sweep', 'arc', r.radius * Math.cos(a), r.radius * Math.sin(a)), at('turn', 'turn', 0, r.radius / 2)]; }
  if (r.shape === 'circle') return [at('radius', 'radius', r.radius, 0)];
  if (r.shape === 'ellipse') return [at('rx', 'half width', r.rx, 0), at('ry', 'half height', 0, r.ry), at('turn', 'turn', r.rx / 2, 0)];
  if (r.shape === 'triangle') { const steep = Math.tan(r.angle * RAD); return [at('long', 'long side', steep > 1 ? 0 : r.length, steep > 1 ? r.length : 0)]; }
  if (r.shape === 'protractor') { const a = r.angle * RAD; return [at('angle', 'angle', r.radius * Math.cos(a), r.radius * Math.sin(a)), at('turn', 'turn', -r.radius, 0)]; }
  const k = r.size / 100;
  if (r.shape === 'curve') return r.points.map(([x, y], i) => at(`p${i}`, 'point', x * k, y * k));
  const xs = r.contour.map(p => p[0] * k); const ys = r.contour.map(p => p[1] * k); return [at('size', 'size', Math.max(...xs), Math.max(...ys)), at('turn', 'turn', Math.max(...xs), Math.min(...ys))];
};
/** Drag a handle to a place. `step`: whole steps of so many degrees when turning. */
export const dragHandle = (r, id, to, { step = 0 } = {}) => {
  if (r.lock) return r; const p = toOwn(r, to); const far = Math.hypot(p.x, p.y); const field = (key) => SHAPES[r.shape].fields.find(f => f.key === key);
  const set = (key, v) => ({ ...r, [key]: clamp(Math.round(v), field(key).least, field(key).most) });
  const caught = (deg) => { if (step) return Math.round(deg / step) * step; const want = Math.round(deg / 45) * 45; return Math.abs(want - deg) < 1.5 ? want : Math.round(deg * 10) / 10; };
  if ((id === 'a' || id === 'b') && 'length' in r) {
    // the other end stays where it is; of parallel lines the first one is dragged
    const y = r.shape === 'lines' ? (r.count - 1) / 2 * r.gap : 0; const sign = id === 'a' ? 1 : -1; const other = fromOwn(r, sign * r.length / 2, y); const l = dist(other, to); if (l < 1) return r;
    const turn = tidyTurn(caught(Math.atan2((to.y - other.y) * -sign, (to.x - other.x) * -sign) / RAD)); const next = { ...r, turn, length: clamp(Math.round(l), 10, LONG) }; const now = fromOwn(next, sign * next.length / 2, y);
    return { ...next, x: next.x + other.x - now.x, y: next.y + other.y - now.y };
  }
  if (id === 'gap') { const top = (r.count - 1) / 2 * r.gap; const gap = clamp(Math.round((top - p.y) / (r.count - 1)), 1, LONG); const by = top - (r.count - 1) / 2 * gap; const at = fromOwn(r, 0, by); return { ...r, gap, x: at.x, y: at.y }; }
  if (id === 'radius') return set('radius', far);
  if (id === 'rx') return set('rx', Math.abs(p.x));
  if (id === 'ry') return set('ry', Math.abs(p.y));
  if (id === 'sweep') return set('sweep', 2 * (((90 - Math.atan2(p.y, p.x) / RAD) % 360 + 360) % 360));
  if (id === 'long') { const steep = Math.tan(r.angle * RAD) > 1; const turn = tidyTurn(caught(Math.atan2(to.y - r.y, to.x - r.x) / RAD - (steep ? 90 : 0))); return { ...set('length', far), turn }; }
  if (id === 'angle') { const deg = Math.atan2(p.y, p.x) / RAD; const near = Math.round(deg / 15) * 15; return set('angle', deg < 0 ? (deg < -90 ? 180 : 0) : step ? Math.round(deg / step) * step : Math.abs(near - deg) < 1.5 ? near : deg); }
  if (id === 'turn') {
    const was = rulerHandles(r).find(h => h.id === 'turn'); const deg = (Math.atan2(to.y - r.y, to.x - r.x) - Math.atan2(was.y - r.y, was.x - r.x)) / RAD; return { ...r, turn: tidyTurn(caught(r.turn + deg)) };
  }
  if (id === 'size') { const was = rulerHandles(r)[0]; const l = dist(was, r); return l < 1 ? r : set('size', r.size * far / l); }
  const i = Number(/^p(\d+)$/.exec(id)?.[1] ?? -1); if (r.shape !== 'curve' || !r.points[i]) return r;
  const k = r.size / 100; return { ...r, points: r.points.map((q, j) => (j === i ? [p.x / k, p.y / k, ...q.slice(2)] : q)) };
};
/** Set one of a ruler's numbers by hand (length, radius, x, turn …), kept within what it may be. */
export const setField = (r, key, value) => cleanRuler({ ...r, [key]: value }) || r;
/** A point more on a curve, at the place of its edge nearest to p; and one fewer. */
export const addCurvePoint = (r, p) => {
  if (r.shape !== 'curve' || r.points.length >= 60) return r; const e = edgesOf(r)[0]; if (!e) return r; const at = nearestOnPath(e, p); const own = toOwn(r, at); const k = r.size / 100; const i = pieceIndex(e, at.s) + 1;
  return { ...r, points: [...r.points.slice(0, i), [own.x / k, own.y / k], ...r.points.slice(i)] };
};
export const dropCurvePoint = (r, i) => (r.shape !== 'curve' || r.points.length <= (r.closed ? 3 : 2) || !r.points[i] ? r : { ...r, points: r.points.filter((_, j) => j !== i) });

// --- taken from the letter ----------------------------------------------------------------------------

const takenFrom = (contour, open, more) => {
  const xs = contour.map(p => p.x); const ys = contour.map(p => p.y); if (contour.length < 2 || ![...xs, ...ys].every(Number.isFinite)) return null;
  const x = Math.round((Math.min(...xs) + Math.max(...xs)) / 2); const y = Math.round((Math.min(...ys) + Math.max(...ys)) / 2);
  return cleanRuler({ id: newId(), shape: 'taken', x, y, turn: 0, size: 100, ...(open ? { open: true } : {}), contour: contour.map(p => [p.x - x, p.y - y, p.on ? 1 : p.cubic ? 2 : 0]), ...more });
};
/** A contour of the letter as a ruler, lying where the contour is. */
export const rulerFromContour = (contour, more = {}) => (contour?.length > 2 ? takenFrom(contour, false, more) : null);
/** The line of a stroke ([{ x, y }]) as a ruler; one that comes back to its beginning is closed. */
export const rulerFromLine = (pts, more = {}, tolerance = 0.5) => {
  const line = pts.filter((p, i) => !i || dist(p, pts[i - 1]) > 1e-6); if (line.length < 2) return null;
  if (line.length > 4 && dist(line[0], line[line.length - 1]) < 1) { const c = fitLoop(line.slice(0, -1).map(p => ({ x: p.x, y: p.y })), { tolerance }); return c ? takenFrom(c, false, more) : null; }
  const segs = fitLine(line.map(p => ({ x: p.x, y: p.y })), tolerance); if (!segs.length) return null;
  const c = [{ ...segs[0][0], on: true }]; segs.forEach((s) => { if (s.length === 4) c.push({ ...s[1], on: false, cubic: true }, { ...s[2], on: false, cubic: true }); c.push({ ...s[s.length - 1], on: true }); });
  return takenFrom(c.map(({ x, y, on, cubic }) => ({ x, y, on, ...(cubic ? { cubic } : {}) })), true, more);
};
/** Lines beside a straight one: `count` parallels at `gap`, the first where the straight ruler lies. */
export const parallelTo = (r, { gap = 80, count = 2 } = {}) => {
  if (r.shape !== 'straight') return null; const n = clamp(Math.round(count), 2, 40); const at = fromOwn(r, 0, -(n - 1) / 2 * gap);
  return cleanRuler({ id: newId(), shape: 'lines', x: at.x, y: at.y, turn: r.turn, length: r.length, gap, count: n });
};

// --- keeping them -------------------------------------------------------------------------------------

const fine = (v) => Math.round(v * 100) / 100;
const number = (v, none) => (typeof v === 'number' && Number.isFinite(v) ? v : none);
const places = (l, most) => (Array.isArray(l) ? l.filter(p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])).slice(0, most) : []);
/** A ruler with only what it should have, every number within its bounds; null when it is none (from a damaged file, say). */
export const cleanRuler = (r) => {
  const kind = r && typeof r === 'object' && Object.hasOwn(SHAPES, r.shape) ? SHAPES[r.shape] : null; if (!kind) return null;
  const out = { id: typeof r.id === 'string' && r.id ? r.id.slice(0, 60) : newId(), shape: r.shape, x: clamp(number(r.x, 0), -1e5, 1e5), y: clamp(number(r.y, 0), -1e5, 1e5), turn: tidyTurn(number(r.turn, 0)) };
  kind.fields.forEach(({ key, least, most }) => { const v = clamp(number(r[key], kind.begin?.[key] ?? 100), least, most); out[key] = key === 'count' ? Math.round(v) : v; });
  if (r.shape === 'curve') { out.closed = !!r.closed; out.points = places(r.points, 60).map(p => [p[0], p[1], ...(p[2] ? [1] : [])]); if (out.points.length < (out.closed ? 3 : 2)) return null; }
  if (r.shape === 'taken') { out.contour = places(r.contour, 2000).map(p => [p[0], p[1], p[2] === 1 ? 1 : p[2] === 2 ? 2 : 0]); if (r.open) out.open = true; if (out.contour.filter(p => p[2] === 1).length < (r.open ? 2 : 0) || out.contour.length < (r.open ? 2 : 3)) return null; }
  if (r.lock) out.lock = true; if (r.hide) out.hide = true; if (typeof r.of === 'string' && r.of) out.of = r.of.slice(0, 80); /* (`of`: the name of the letter it was laid in; without it the ruler lies in every letter) */ if (typeof r.name === 'string' && r.name.trim()) out.name = r.name.trim().slice(0, 40);
  return out;
};
/** A ruler to be written to a file: numbers to a hundredth. */
export const packRuler = (r) => { const round = (v) => (typeof v === 'number' ? fine(v) : Array.isArray(v) ? v.map(round) : v); const c = cleanRuler(r); return c && Object.fromEntries(Object.entries(c).map(([k, v]) => [k, round(v)])); };
/** The rulers read back; what is damaged is left out. Each letter may have fifty of its own, beside the fifty that lie in every letter. */
export const readRulers = (list) => { const seen = new Set(); const count = new Map(); return (Array.isArray(list) ? list : []).flatMap((r) => { const c = cleanRuler(r); if (!c) return []; const n = count.get(c.of) || 0; if (n >= 50) return []; count.set(c.of, n + 1); if (seen.has(c.id)) c.id = newId(); seen.add(c.id); return [c]; }); };

const KEY = 'gsx-rulers';
const store0 = () => { try { return globalThis.localStorage || null; } catch { return null; } };
/** Rulers kept by name on this device, for every font; sizes are parts of the em. */
export const listOwnRulers = (store = store0()) => { try { const l = JSON.parse(store?.getItem(KEY) || '[]'); return readRulers(l).filter(r => r.name); } catch { return []; } };
const writeOwn = (list, store) => { if (!store) return false; try { store.setItem(KEY, JSON.stringify(list.map(packRuler))); return true; } catch { return false; } };
/** Keep a ruler under a name (one of the same name goes). It lies in a font of `upm` units; it is kept as for 1000. */
export const saveOwnRuler = (name, r, upm = 1000, store = store0()) => {
  const called = name.trim().slice(0, 40); if (!called) return false; const { lock: _lock, hide: _hide, ...free } = r;
  const kept = { ...sizeRuler({ ...free, x: 0, y: 0 }, 1000 / upm), name: called, id: `own-${called.toLowerCase()}` };
  return writeOwn([...listOwnRulers(store).filter(x => x.id !== kept.id), kept], store);
};
export const removeOwnRuler = (id, store = store0()) => { writeOwn(listOwnRulers(store).filter(r => r.id !== id), store); return listOwnRulers(store); };
/** A kept ruler laid on the canvas of a font. */
export const layOwnRuler = (own, { x = 0, y = 0, upm = 1000 } = {}) => cleanRuler({ ...sizeRuler({ ...own, x: 0, y: 0 }, upm / 1000), x, y, id: newId() });
