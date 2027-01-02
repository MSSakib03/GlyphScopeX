// What a design does to one drawing: pure functions from contours to contours. They read the
// outline as it is (where strokes end, where corners and dots are) and never guess which letter
// it is. Most of them work on the outline as a dense line and draw it again with few points;
// those that join or cut shapes need the shape tools (PathKit) to have loaded.

import { toSegments, fromSegments, ptAt, intersect } from './contourOps';
import { fitLoop } from './curveFit';
import { combine, removeOverlaps, offsetOutline, pathOpsReady } from './pathops';
import { boundsOfContours } from './outline';
import { actionById } from './effects';
import { strokeWeight } from './stems';
import { inkEdge } from './inkEdge';

const r = Math.round;
const RAD = Math.PI / 180;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const unit = (x, y) => { const l = Math.hypot(x, y) || 1; return { x: x / l, y: y / l }; };
const dot = (a, b) => a.x * b.x + a.y * b.y;
const cross = (a, b) => a.x * b.y - a.y * b.x;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** Contours on whole units. */
export const whole = (cs) => cs.map(c => c.map(p => ({ ...p, x: r(p.x), y: r(p.y) })));
const moved = (cs, dx, dy) => cs.map(c => c.map(p => ({ ...p, x: p.x + dx, y: p.y + dy })));
/** The area a closed line holds: positive when it runs anticlockwise. */
export const areaOf = (line) => { let a = 0; for (let i = 0; i < line.length; i++) { const p = line[i]; const q = line[(i + 1) % line.length]; a += p.x * q.y - q.x * p.y; } return a / 2; };
/** The ink of an outline in square units (holes taken off; overlapping contours count twice). */
export const inkArea = (cs) => Math.abs(dense(cs, 8).reduce((s, l) => s + areaOf(l), 0));
/** Overlapping contours as one outline; as they are when that cannot be done. */
export const joined = (cs) => { if (!pathOpsReady() || !cs.length) return cs; try { return removeOverlaps(cs); } catch { return cs; } };

/** Contours as dense closed lines, a point every `step` units or closer. */
export const dense = (cs, step = 6) => cs.map((c) => {
  const out = [];
  toSegments(c).forEach((s) => {
    const P = s.P; let len = 0; for (let i = 1; i < P.length; i++) len += dist(P[i - 1], P[i]);
    const n = s.kind === 'line' ? Math.max(1, Math.ceil(len / (step * 3))) : clamp(Math.ceil(len / step), 2, 90);
    for (let k = 0; k < n; k++) { const q = ptAt(s, k / n); out.push({ x: q.x, y: q.y }); }
  });
  return out.filter((p, i) => dist(p, out[(i + 1) % out.length]) > 0.01);
}).filter(l => l.length > 2);
/** Dense lines as contours with few points, within `tolerance` units. */
export const fit = (lines, tolerance = 1.2) => whole(lines.map(l => fitLoop(l, { tolerance })).filter(c => c && c.length > 2));

/** A result is kept only when it is still a letter: it has ink, and neither far less nor far more of it than before. */
const kept = (was, now, { least = 0.3, most = 4 } = {}) => { if (!now?.length) return was; const a = inkArea(joined(was)); const b = inkArea(now); return a > 0 && b >= a * least && b <= a * most ? now : was; };

// --- where a line turns ---------------------------------------------------------------------------

/** For a closed line: the turn at each point in degrees (positive: the way round the line runs, so an outer corner), and the length of each step. */
const turnsOf = (line) => {
  const n = line.length; const way = Math.sign(areaOf(line)) || 1; const turn = new Array(n); const step = new Array(n);
  for (let i = 0; i < n; i++) {
    const a = line[(i - 1 + n) % n]; const b = line[i]; const c = line[(i + 1) % n];
    const u = { x: b.x - a.x, y: b.y - a.y }; const v = { x: c.x - b.x, y: c.y - b.y };
    turn[i] = (way * Math.atan2(cross(u, v), dot(u, v))) / RAD; step[i] = Math.hypot(v.x, v.y);
  }
  return { turn, step, way };
};
/** The point `far` units along the line from point `i` (back when `dir` is −1): { x, y, at: the last point passed }. */
const along = (line, step, i, far, dir) => {
  const n = line.length; let k = i; let left = far;
  for (let guard = 0; guard < n; guard++) {
    const j = (k + dir + n) % n; const l = dir > 0 ? step[k] : step[j];
    if (l >= left) { const t = l ? left / l : 0; return { x: line[k].x + (line[j].x - line[k].x) * t, y: line[k].y + (line[j].y - line[k].y) * t, at: k }; }
    left -= l; k = j;
  }
  return { ...line[i], at: i };
};

/**
 * The ends of strokes in an outline: places where the line turns right round within about a
 * stroke's width, between two sides that run back the same way. A flat cut, a slanted cut and a
 * round end are all found; a stroke that runs out to a point is not an end.
 * @returns {{ line: number, i: number, j: number, t: number, out: {x,y}, across: {x,y}, tip: {x,y}, deg: number }[]}
 *   i…j: the points of dense line `line` that make the end; t: the stroke's width there; out: the way the stroke points;
 *   tip: the middle of its far edge; deg: the way it points in degrees (0 right, 90 up).
 */
export const strokeEnds = (lines, { widest = Infinity, narrowest = 8 } = {}) => {
  const out = []; const ink = Math.sign(lines.reduce((a, l) => a + areaOf(l), 0)) || 1;
  lines.forEach((line, li) => {
    const n = line.length; if (n < 8 || Math.sign(areaOf(line)) !== ink) return; // the end of a counter is no stroke end
    const { turn, step } = turnsOf(line);
    const around = step.reduce((a, b) => a + b, 0); const most = Math.min(widest * 1.6, around * 0.3); const found = [];
    for (let i = 0; i < n; i++) {
      if (turn[i] < 4) continue;
      let sum = 0; let arc = 0;
      for (let m = 0; m < n - 2; m++) {
        const j = (i + m) % n; sum += turn[j];
        if (sum < -25 || arc > most) break;
        if (sum >= 165) { found.push({ i, j, m, arc }); break; } // right round: a slanted cut counts with both its corners
        arc += step[j];
      }
    }
    found.sort((a, b) => a.arc - b.arc); const used = new Uint8Array(n);
    found.forEach(({ i, m, arc }) => {
      for (let k = -2; k <= m + 2; k++) if (used[(i + k + n) % n]) return;
      const j = (i + m) % n; const A = line[i]; const B = line[j]; const chord = dist(A, B);
      if (chord < narrowest || chord > widest * 1.5 || chord < arc * 0.45) return;
      const reach = Math.max(chord * 0.9, 6); const before = along(line, step, i, reach, -1); const after = along(line, step, j, reach, 1);
      const a = unit(A.x - before.x, A.y - before.y); const b = unit(after.x - B.x, after.y - B.y);
      if (-dot(a, b) < 0.72) return; // the two sides do not run back the same way
      const u = unit(a.x - b.x, a.y - b.y); const t = Math.abs(cross({ x: B.x - A.x, y: B.y - A.y }, u));
      if (t < narrowest || t > widest || t < chord * 0.3) return;
      // a stroke that widens fast behind its end runs out to a point there (or stands in a joint): that is no end to shape
      const pb = along(line, step, i, t * 2, -1); const pa = along(line, step, j, t * 2, 1); if (Math.abs(cross({ x: pa.x - pb.x, y: pa.y - pb.y }, u)) > t * 1.5) return;
      const mid = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 }; let far = -Infinity;
      for (let k = 0; k <= m; k++) { const q = line[(i + k) % n]; far = Math.max(far, (q.x - mid.x) * u.x + (q.y - mid.y) * u.y); }
      const side = cross(u, { x: B.x - A.x, y: B.y - A.y }) >= 0 ? 1 : -1; const across = { x: -u.y * side, y: u.x * side };
      for (let k = 0; k <= m; k++) used[(i + k) % n] = 1;
      out.push({ line: li, i, j, t, out: u, across, tip: { x: mid.x + u.x * far, y: mid.y + u.y * far }, deg: Math.atan2(u.y, u.x) / RAD });
    });
  });
  return out;
};

const WAYS = { right: 0, up: 90, left: 180, down: -90 };
/** Whether an end points one of the ways asked for ('all', or a list of 'up', 'down', 'left', 'right'), within `within` degrees. */
const pointsTo = (end, where, within = 32) => where === 'all' || !where || [].concat(where).some((w) => { const d = Math.abs(((end.deg - WAYS[w] + 540) % 360) - 180); return d <= within; });

// --- shapes of an end -----------------------------------------------------------------------------
// A shape is a list of places [s, v, corner]: s runs across the stroke from −1 (one side) to 1 (the
// other), further out than ±1 it is counted in stroke widths past that side; v is counted in stroke
// widths from the far edge of the stroke (0) back along it (negative).

const arcPts = (n = 12) => Array.from({ length: n + 1 }, (_, k) => [-Math.cos((Math.PI * k) / n), -0.5 + 0.5 * Math.sin((Math.PI * k) / n)]);
const curve = (a, c, b, n = 7) => Array.from({ length: n + 1 }, (_, k) => { const t = k / n; const u = 1 - t; return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]; });
const mirror = (pts) => pts.slice().reverse().map(([s, v, c]) => [-s, v, c]);
const bothSides = (left) => [...left, ...mirror(left)];
/** The shapes an end can take, each with how far back along the stroke it reaches (in stroke widths). */
export const END_SHAPES = {
  flat: () => ({ back: 0.5, pts: [[-1, 0, 1], [1, 0, 1]] }),
  round: () => ({ back: 0.5, pts: arcPts() }),
  angled: ({ angle = 30 } = {}) => { const k = Math.tan(clamp(Math.abs(angle), 0, 60) * RAD); return { back: k + 0.2, pts: angle >= 0 ? [[-1, -k, 1], [1, 0, 1]] : [[-1, 0, 1], [1, -k, 1]] }; },
  flared: ({ amount = 25 } = {}) => { const f = clamp(amount, 0, 100) / 100; return { back: 1.7, pts: bothSides([...curve([-1, -1.6], [-1, -0.5], [-1 - f, 0]).map((q, i, l) => [...q, i === l.length - 1 ? 1 : 0])]) }; },
  slab: ({ reach = 50, thick = 32 } = {}) => { const e = reach / 100; const h = thick / 100; return { back: h, pts: bothSides([[-1, -h, 1], [-1 - e, -h, 1], [-1 - e, 0, 1]]) }; },
  hairline: ({ reach = 60 } = {}) => END_SHAPES.slab({ reach, thick: 12 }),
  bracketed: ({ reach = 55, thick = 20 } = {}) => { const e = reach / 100; const h = thick / 100; const b = Math.min(0.8, e * 1.2); return { back: h + b, pts: bothSides([...curve([-1, -h - b], [-1, -h], [-1 - e, -h]).map((q, i, l) => [...q, i === l.length - 1 ? 1 : 0]), [-1 - e, 0, 1]]) }; },
  wedge: ({ reach = 45, thick = 70 } = {}) => { const e = reach / 100; const w = thick / 100; return { back: w, pts: bothSides([[-1, -w, 1], [-1 - e, 0, 1]]) }; },
  // the triangle a brush leaves where a level stroke stops (uroko): it stands on the side given by `up`
  scale: ({ size = 80 } = {}) => { const k = size / 100; return { back: 1.9 * k + 0.2, up: true, pts: [[-1, 0, 1], [0.5, 0, 0], [1 + 0.95 * k, -0.3 * k, 1], [1, -1.8 * k, 1]] }; },
};

/**
 * Where the far edge of a foot or head stands. A round end runs past its line by its own roundness, as an o does; what has a flat
 * edge stands on the line. `stand`: { foot: height, heads: [heights] }; the end gets the place of its line when it reaches past it
 * by no more than it is round, or (a foot) stops as good as on it.
 */
const standing = (line, end, stand) => {
  const { out: u, tip, t } = end; if (!stand || Math.abs(u.y) < 0.9) return tip;
  const round = -Math.max(...[end.i, end.j].map(k => (line[k].x - tip.x) * u.x + (line[k].y - tip.y) * u.y)); if (round < t * 0.08) return tip; // (a cut end stands where it was put)
  const most = round > t * 0.3 ? Math.max(round, t * 0.55) : round * 1.1 + 2; // (a half circle: its radius)
  const past = (y) => (u.y < 0 ? y - tip.y : tip.y - y); const fits = (y) => Number.isFinite(y) && past(y) <= most && past(y) >= (u.y < 0 ? -t * 0.12 : 0);
  const y = (u.y < 0 ? [stand.foot] : stand.heads || []).filter(fits).sort((a, b) => Math.abs(past(a)) - Math.abs(past(b)))[0]; if (y === undefined) return tip;
  return { x: tip.x + (u.x / u.y) * (y - tip.y), y };
};

/** One end drawn again in a shape: the new points for the line, or null when the stroke is too short for it. */
const capFor = (line, step, end, shape, o) => {
  const n = line.length; const { out: u, across, t } = end; const made = END_SHAPES[shape](o); const tip = shape === 'round' || shape === 'scale' ? end.tip : standing(line, end, o?.stand);
  const depth = (q) => ((q.x - tip.x) * u.x + (q.y - tip.y) * u.y) / t; const over = (q) => ((q.x - tip.x) * across.x + (q.y - tip.y) * across.y) / t;
  const flat = Math.abs(depth(line[end.i]) - depth(line[end.j])) < 0.3; const v0 = flat || shape !== 'flat' ? 0 : (depth(line[end.i]) + depth(line[end.j])) / 2;
  const back = Math.max(made.back - v0, -Math.min(depth(line[end.i]), depth(line[end.j]))) + 0.15;
  // each side is followed back until it is `back` stroke widths behind the far edge
  const walk = (from, dir) => { let k = from; let gone = 0; for (let g = 0; g < n / 2; g++) { if (depth(line[k]) <= -back) return k; const j = (k + dir + n) % n; gone += dir > 0 ? step[k] : step[j]; if (gone > t * (back + 2.5)) return -1; k = j; } return -1; };
  const i = walk(end.i, -1); const j = walk(end.j, 1); if (i < 0 || j < 0 || i === j) return null;
  const fa = over(line[i]); const fb = over(line[j]); if (fb - fa < 0.4 || fb - fa > 1.9) return null; // the sides have run apart or together: no plain stroke
  if (made.back > 0.6) { const pb = along(line, step, end.i, t * 3.2, -1); const pa = along(line, step, end.j, t * 3.2, 1); const way = unit(tip.x - (pa.x + pb.x) / 2, tip.y - (pa.y + pb.y) / 2); if (dot(way, u) < 0.965) return null; } // the stroke bends just behind its end: a serif or a flare would stand askew
  let pts = made.pts; if (made.up && across.y < -0.3) pts = mirror(pts); else if (made.up && Math.abs(across.y) <= 0.3 && across.x > 0) pts = mirror(pts);
  if (o?.only) { const side = (sgn) => { const w = WAYS[o.only]; const d = { x: Math.cos(w * RAD), y: Math.sin(w * RAD) }; return dot({ x: across.x * sgn, y: across.y * sgn }, d); }; const keep = side(1) >= side(-1) ? 1 : -1; pts = pts.map(([s, v, c]) => (Math.sign(s) === keep || Math.abs(s) <= 1 ? [s, v, c] : [Math.sign(s), v, c])); }
  const w = fb - fa; const place = ([s, v, c]) => { const a = s < -1 ? fa + (s + 1) : s > 1 ? fb + (s - 1) : fa + ((s + 1) / 2) * w; const d = (shape === 'round' ? v * w : v) + v0; return { x: tip.x + across.x * a * t + u.x * d * t, y: tip.y + across.y * a * t + u.y * d * t, ...(c ? { corner: true } : {}) }; };
  return { i, j, pts: pts.map(place) };
};

/**
 * Every stroke end of an outline in one shape.
 * @param {object} o  stand: { foot, heads } the lines a flat edge stands on (see `standing`); bodies: leave the ends of small separate shapes; shape: a key of END_SHAPES or 'ball'; where: 'all' or the ways the ends point; widest: ends wider than this are left; the shape's own settings
 * @returns the new contours (the same ones when no end was found)
 */
export const shapeEnds = (cs, { shape = 'round', where = 'all', within = 32, widest = null, narrowest = 8, tolerance = 1.2, bodies = false, ...o } = {}) => {
  const whole0 = joined(cs); const lines = whole0.map(c => dense([c], 5)[0] || []); const limit = widest ?? Math.max(30, strokeWeight(whole0) * 3.2);
  // with `bodies`, small separate shapes (accents, dots, marks) keep their ends: they are no stems
  const span = lines.map((l) => { let x0 = Infinity; let x1 = -Infinity; let y0 = Infinity; let y1 = -Infinity; l.forEach((p) => { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }); return Math.hypot(x1 - x0, y1 - y0); }); const big = Math.max(0, ...span);
  const ends = strokeEnds(lines, { widest: limit, narrowest }).filter(e => pointsTo(e, where, within) && (!bodies || span[e.line] >= big * 0.45)); if (!ends.length) return cs;
  const balls = []; const kind = shape === 'ball' ? 'round' : shape; let any = false; const usual = strokeWeight(whole0) * 1.15;
  const made = lines.map((line, li) => {
    const mine = ends.filter(e => e.line === li); if (!mine.length) return null;
    const { step } = turnsOf(line); const n = line.length; const caps = mine.map(e => ({ e, cap: capFor(line, step, e, kind, o) })).filter(x => x.cap);
    // an end's stretch may not run into another's
    const taken = new Uint8Array(n); const ok = caps.filter(({ cap }) => { const len = (cap.j - cap.i + n) % n; for (let k = 0; k <= len; k++) if (taken[(cap.i + k) % n]) return false; for (let k = 0; k <= len; k++) taken[(cap.i + k) % n] = 1; return true; });
    if (!ok.length) return null; any = true;
    const start = ok[0].cap.j; const order = ok.map(x => ({ ...x, from: (x.cap.i - start + n) % n, till: (x.cap.j - start + n) % n || n })).sort((a, b) => a.from - b.from);
    const next = []; let pos = 0;
    order.forEach(({ e, cap, from, till }) => {
      for (let k = pos; k <= from; k++) next.push(line[(start + k) % n]);
      next.push(...cap.pts); pos = till;
      if (shape === 'ball') { const R = (Math.min(e.t, usual || e.t) * clamp(o.size ?? 145, 120, 170)) / 200; balls.push(circle(e.tip.x - e.out.x * R, e.tip.y - e.out.y * R, R)); }
    });
    for (let k = pos; k < n; k++) next.push(line[(start + k) % n]);
    return next;
  });
  if (!any) return cs;
  let out = made.flatMap((line, li) => (line ? fit([line], tolerance) : [whole0[li]])); // a shape with no end to change stays point for point
  if (balls.length && pathOpsReady()) { try { out = whole(combine(out, balls, 'union')); } catch { /* the round ends stay */ } }
  return kept(cs, out);
};

/** A circle as a contour of four curves. */
export const circle = (cx, cy, R) => { const k = R * 0.5523; return [[cx + R, cy, 1], [cx + R, cy + k, 0], [cx + k, cy + R, 0], [cx, cy + R, 1], [cx - k, cy + R, 0], [cx - R, cy + k, 0], [cx - R, cy, 1], [cx - R, cy - k, 0], [cx - k, cy - R, 0], [cx, cy - R, 1], [cx + k, cy - R, 0], [cx + R, cy - k, 0]].map(([x, y, on]) => ({ x: r(x), y: r(y), on: !!on, ...(!on ? { cubic: true } : {}) })); };
const polygon = (pts) => pts.map(([x, y]) => ({ x: r(x), y: r(y), on: true }));

// --- corners --------------------------------------------------------------------------------------

/**
 * Corners made soft: each is cut back by up to `radius` units and bridged with a curve.
 * `which`: 'all', 'outer' (the corners that stick out) or 'inner' (those in the crotches).
 */
export const softenCorners = (cs, { radius = 20, which = 'all', least = 35, tolerance = 1 } = {}) => {
  if (radius <= 0) return cs;
  const lines = dense(joined(cs), 5); let any = false;
  const made = lines.map((line) => {
    const n = line.length; const { turn, step } = turnsOf(line);
    const at = []; for (let i = 0; i < n; i++) if (Math.abs(turn[i]) >= least && (which === 'all' || (which === 'outer') === (turn[i] > 0))) at.push(i);
    if (!at.length) return line;
    const all = []; for (let i = 0; i < n; i++) if (Math.abs(turn[i]) >= least) all.push(i);
    const gap = (a, b) => { let l = 0; for (let k = a; k !== b; k = (k + 1) % n) l += step[k]; return l; };
    const around = step.reduce((a, b) => a + b, 0);
    const cuts = at.map((i) => {
      const k = all.indexOf(i); const prev = all[(k - 1 + all.length) % all.length]; const next = all[(k + 1) % all.length];
      const room = all.length > 1 ? Math.min(gap(prev, i), gap(i, next)) / 2 : around / 4; const d = Math.min(radius * Math.min(2, Math.tan((Math.abs(turn[i]) * RAD) / 2)), room * 0.98);
      return d < 1.5 ? null : { i, a: along(line, step, i, d, -1), b: along(line, step, i, d, 1) };
    }).filter(Boolean);
    if (!cuts.length) return line; any = true;
    // a lies between the points a.at − 1 and a.at, b between b.at and b.at + 1: what is between them goes
    const drop = new Uint8Array(n); const byStart = new Map();
    cuts.forEach((c) => { for (let k = c.a.at; ; k = (k + 1) % n) { drop[k] = 1; if (k === c.b.at) break; } byStart.set(c.a.at, c); });
    const next = [];
    for (let k = 0; k < n; k++) {
      const c = byStart.get(k); if (c) { const C = line[c.i]; curve([c.a.x, c.a.y], [C.x, C.y], [c.b.x, c.b.y], 8).forEach(([x, y]) => next.push({ x, y })); }
      if (!drop[k]) next.push(line[k]);
    }
    return next;
  });
  return any ? kept(cs, fit(made, tolerance)) : cs;
};


// --- thick and thin -------------------------------------------------------------------------------

const fitBox = (cs, b) => { const n = boundsOfContours(cs); if (!n || !b || n.xMax === n.xMin || n.yMax === n.yMin) return cs; const kx = (b.xMax - b.xMin) / (n.xMax - n.xMin); const ky = (b.yMax - b.yMin) / (n.yMax - n.yMin); return cs.map(c => c.map(p => ({ ...p, x: b.xMin + (p.x - n.xMin) * kx, y: b.yMin + (p.y - n.yMin) * ky }))); };
const islands = (cs) => { const ls = dense(cs, 10); const way = Math.sign(ls.reduce((s, l) => s + areaOf(l), 0)) || 1; return ls.filter(l => Math.sign(areaOf(l)) === way).length; };
/**
 * More or less difference between thick and thin strokes, as a flat pen held at `angle` makes it
 * (the angle of the pen's edge, anticlockwise from the baseline). amount > 0: the strokes that run
 * along the pen's edge get thinner by up to `amount` units; amount < 0: they get thicker, towards
 * one thickness everywhere. Strokes across the edge keep their weight, and the letter its size.
 */
export const penContrast = (cs, { angle = 30, amount = 20 } = {}) => {
  if (!pathOpsReady() || !amount || !cs.length) return cs;
  const all = joined(cs); const dotted = new Set(findDots(all).map(d => d.contour)); const dots = all.filter((c, i) => dotted.has(i)); const base = all.filter((c, i) => !dotted.has(i)); if (!base.length) return cs; // dots keep their size
  const box = boundsOfContours(base); const v = { x: -Math.sin(angle * RAD), y: Math.cos(angle * RAD) }; const before = islands(base);
  const run = (d) => {
    if (amount < 0) return actionById('shadow').run(moved(base, (-v.x * d) / 2, (-v.y * d) / 2), { dx: v.x * d, dy: -v.y * d, solid: true });
    const steps = Math.max(1, Math.ceil(d / 14)); let out = base;
    for (let k = 1; k <= steps && out.length; k++) { const s = (d * k) / (2 * steps); out = combine(combine(out, moved(base, v.x * s, v.y * s), 'intersect'), moved(base, -v.x * s, -v.y * s), 'intersect'); }
    return out;
  };
  for (let d = Math.abs(amount), tries = 0; tries < 3; d /= 2, tries++) {
    try { const out = run(d); if (!out.length || (amount > 0 && islands(out) !== before)) continue; const done = whole([...fitBox(out, box), ...dots]); const got = kept(cs, done, { least: 0.35, most: 3 }); if (got !== cs) return got; } catch { /* a smaller step is tried */ }
  }
  return cs;
};

// --- lean, width, heights -------------------------------------------------------------------------

/** The drawing leaning by `angle` degrees (to the right when positive); the height `pivot` stays in place. */
export const lean = (cs, { angle = 10, pivot = 0 } = {}) => { const k = Math.tan(clamp(angle, -45, 45) * RAD); return k ? whole(cs.map(c => c.map(p => ({ ...p, x: p.x + (p.y - pivot) * k })))) : cs; };

/** Narrower or wider by `width` percent, with the upright strokes as thick as they were; the left edge stays where it was. @returns {{ contours, grew }} grew: how much wider the drawing is now, in units */
export const widen = (cs, { width = 100 } = {}) => {
  if (!pathOpsReady() || width === 100 || !cs.length) return { contours: cs, grew: 0 };
  try { const base = joined(cs); const a = boundsOfContours(base); const made = whole(actionById('condense').run(base, { width, keepStems: true })); const m = boundsOfContours(made); const out = m ? moved(made, a.xMin - m.xMin, 0) : made; const b = boundsOfContours(out); const got = kept(cs, out); return got === cs ? { contours: cs, grew: 0 } : { contours: out, grew: r((b.xMax - b.xMin) - (a.xMax - a.xMin)) }; } catch { return { contours: cs, grew: 0 }; }
};

/**
 * Heights moved: `knots` is a list of [from, to] pairs; a height between two knots moves in
 * proportion, one beyond the last moves as far as that knot does. Small separate shapes (dots,
 * marks: no taller or wider than `rigid` units) move as a whole, so that a dot stays a dot.
 */
export const moveHeights = (cs, knots, { rigid = 0 } = {}) => {
  const ks = knots.filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b)).sort((a, b) => a[0] - b[0]); if (!ks.length || ks.every(([a, b]) => a === b)) return cs;
  const map = (y) => { if (y <= ks[0][0]) return y + ks[0][1] - ks[0][0]; const last = ks[ks.length - 1]; if (y >= last[0]) return y + last[1] - last[0]; const i = ks.findIndex(([a]) => a >= y); const [a, A] = ks[i - 1]; const [b, B] = ks[i]; return A + ((B - A) * (y - a)) / (b - a || 1); };
  return whole(cs.map((c) => {
    const b = boundsOfContours([c]); if (rigid && b && b.xMax - b.xMin <= rigid && b.yMax - b.yMin <= rigid) { const m = (b.yMin + b.yMax) / 2; const dy = map(m) - m; return c.map(p => ({ ...p, y: p.y + dy })); }
    return c.map(p => ({ ...p, y: map(p.y) }));
  }));
};

/** The whole drawing bigger or smaller inside its square by `size` percent, about (cx, cy), with strokes as thick as they were. */
export const fillFace = (cs, { size = 100, cx = 500, cy = 380 } = {}) => {
  if (size === 100 || !cs.length) return cs; const k = size / 100;
  const scaled = cs.map(c => c.map(p => ({ ...p, x: cx + (p.x - cx) * k, y: cy + (p.y - cy) * k })));
  if (!pathOpsReady()) return whole(scaled);
  try { const base = joined(whole(scaled)); const stem = strokeWeight(joined(cs)); const out = offsetOutline(base, (stem * (1 - k)) / 2, { join: 'round' }); return kept(cs, whole(out), { least: 0.2, most: 5 }); } catch { return whole(scaled); }
};

// --- the form of curves ---------------------------------------------------------------------------

/** Curves squarer (amount > 0) or more pointed (amount < 0): every curve's handles get longer or shorter by `amount` percent, never past where they would cross. */
export const squareness = (cs, { amount = 20 } = {}) => {
  if (!amount) return cs; const f = 1 + clamp(amount, -60, 80) / 100;
  return whole(cs.map((c) => {
    const segs = toSegments(c).map((s) => {
      if (s.kind === 'line') return s;
      const P = s.kind === 'cubic' ? s.P : [s.P[0], { x: s.P[0].x + ((s.P[1].x - s.P[0].x) * 2) / 3, y: s.P[0].y + ((s.P[1].y - s.P[0].y) * 2) / 3 }, { x: s.P[2].x + ((s.P[1].x - s.P[2].x) * 2) / 3, y: s.P[2].y + ((s.P[1].y - s.P[2].y) * 2) / 3 }, s.P[2]];
      const X = intersect(P[0], P[1], P[3], P[2]); const reach = (from, h) => { const l = dist(from, h); if (l < 0.5) return h; let k = f; if (X) { const room = dist(from, X) * 0.96; if (dot({ x: X.x - from.x, y: X.y - from.y }, { x: h.x - from.x, y: h.y - from.y }) > 0) k = Math.min(f, Math.max(room / l, Math.min(1, f))); } return { ...h, x: from.x + (h.x - from.x) * k, y: from.y + (h.y - from.y) * k }; };
      return { kind: 'cubic', P: [P[0], reach(P[0], P[1]), reach(P[3], P[2]), P[3]] };
    });
    return fromSegments(segs);
  }));
};

// --- wear -----------------------------------------------------------------------------------------

const noise = (seed, period) => { const at = (i) => { let s = (Math.imul(((i % period) + period) % period ^ seed, 2654435761) >>> 0) || 1; s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 20001) / 10000 - 1; }; return (x) => { const i = Math.floor(x); const t = x - i; const k = (1 - Math.cos(t * Math.PI)) / 2; return at(i) * (1 - k) + at(i + 1) * k; }; };
/** An uneven edge, as worn type or a dry pen prints: the outline moves in and out by up to `amount` units, in waves about `grain` units long. */
export const wear = (cs, { amount = 6, grain = 40, seed = 7 } = {}) => {
  if (amount <= 0) return cs;
  const lines = dense(joined(cs), Math.max(4, grain / 6));
  const made = lines.map((line, li) => {
    const n = line.length; let s = 0; const around = line.reduce((a, p, i) => a + dist(p, line[(i + 1) % n]), 0); const waves = Math.max(3, r(around / grain));
    const big = noise(seed + li * 131, waves); const small = noise(seed + 977 + li * 131, waves * 3);
    return line.map((p, i) => { const a = line[(i - 1 + n) % n]; const b = line[(i + 1) % n]; const t = unit(b.x - a.x, b.y - a.y); const x = (s / around) * waves; const d = (big(x) * 0.7 + small(x * 3) * 0.3) * amount; s += dist(p, b); return { x: p.x - t.y * d, y: p.y + t.x * d }; });
  });
  return kept(cs, fit(made, 0.8));
};

/** …with ink standing in the corners (`fill`) and the tips softened (`soft`), in units: the edge of inkEdge.js. */
export const inked = (cs, o) => kept(cs, inkEdge(joined(cs), o));

// --- hollow, lined, shadowed, cut -----------------------------------------------------------------

/** Hollow letters: a wall `width` units thick along the inside of the outline. */
export const hollow = (cs, { width = 22 } = {}) => { if (!pathOpsReady() || width <= 0) return cs; try { const base = joined(cs); const inner = offsetOutline(base, -width); return inner.length ? kept(cs, whole(combine(base, inner, 'difference')), { least: 0.1 }) : cs; } catch { return cs; } };
/** A white line inside every stroke that is thick enough for it: `inset` units from the edge, `width` units wide. */
export const inlined = (cs, { inset = 18, width = 8 } = {}) => { if (!pathOpsReady() || width <= 0) return cs; try { const base = joined(cs); const outer = offsetOutline(base, -inset, { join: 'round' }); if (!outer.length) return cs; const inner = offsetOutline(base, -(inset + width), { join: 'round' }); const band = inner.length ? combine(outer, inner, 'difference') : outer; return band.length ? kept(cs, whole(combine(base, band, 'difference')), { least: 0.4 }) : cs; } catch { return cs; } };
/** A shadow behind the letter, `dx` units across and `dy` units down: 'block' joins it to the letter, 'drop' leaves a gap of `gap` units between them. */
export const shadowed = (cs, { dx = 30, dy = 30, kind = 'block', gap = 10 } = {}) => {
  if (!pathOpsReady() || (!dx && !dy)) return cs;
  try {
    const base = joined(cs); if (kind === 'block') return kept(cs, whole(actionById('shadow').run(base, { dx, dy, solid: true })), { most: 8 });
    const far = combine(moved(base, dx, -dy), offsetOutline(base, gap, { join: 'round' }), 'difference'); return kept(cs, whole([...base, ...far]), { most: 8 });
  } catch { return cs; }
};
/** Whether a point is in the ink of dense lines (of an outline without overlaps). */
const inInk = (lines, x, y) => { let n = 0; lines.forEach((l) => { if (l) for (let i = 0; i < l.length; i++) { const p = l[i]; const q = l[(i + 1) % l.length]; if ((p.y > y) !== (q.y > y) && x < p.x + ((q.x - p.x) * (y - p.y)) / (q.y - p.y)) n++; } }); return n % 2 === 1; };
/**
 * Stencil letters: every closed counter is opened by a bridge `bridge` units wide above and below it. A bridge runs
 * straight across the stroke it cuts, so a slanted stroke is cut square to its own way, not upright.
 */
export const stencil = (cs, { bridge = 30, angle = 0 } = {}) => {
  const lean = Math.tan(clamp(angle, -60, 60) * RAD); // `angle`: the bridges run aslant across the stroke, all to one side
  if (!pathOpsReady() || bridge <= 0) return cs;
  const base = joined(cs); const lines = base.map(c => dense([c], 8)[0] || null); const way = Math.sign(lines.reduce((s, l) => s + (l ? areaOf(l) : 0), 0)) || 1; const cuts = []; const most = strokeWeight(base) * 2.2 || 200;
  base.forEach((c, i) => {
    const l = lines[i]; if (!l || Math.sign(areaOf(l)) === way) return; const b = boundsOfContours([c]); const x = (b.xMin + b.xMax) / 2; const mid = { x, y: (b.yMin + b.yMax) / 2 };
    // where the counter's edge crosses its middle upright: the highest and the lowest place, and the way the edge runs there
    const hits = []; l.forEach((p, k) => { const q = l[(k + 1) % l.length]; if ((p.x <= x) !== (q.x <= x)) hits.push({ x, y: p.y + ((q.y - p.y) * (x - p.x)) / (q.x - p.x), t: unit(q.x - p.x, q.y - p.y) }); }); if (hits.length < 2) return;
    hits.sort((p, q) => p.y - q.y); [hits[hits.length - 1], hits[0]].forEach((h) => {
      let n = { x: -h.t.y, y: h.t.x }; if (dot(n, { x: h.x - mid.x, y: h.y - mid.y }) < 0) n = { x: -n.x, y: -n.y }; // out of the counter, across the stroke
      let far = 0; for (let d = 3; d <= most + 3; d += 3) { if (!inInk(lines, h.x + n.x * d, h.y + n.y * d)) { far = d; break; } } if (!far) return; // no way out within a stroke's width: a joint, left whole
      const w = bridge / 2; const along = h.t.x < 0 || (h.t.x === 0 && h.t.y < 0) ? -1 : 1; const at = (d, side) => { const s = side + d * lean * along * (n.y < 0 ? -1 : 1); return [h.x + n.x * d + h.t.x * s, h.y + n.y * d + h.t.y * s]; }; cuts.push(polygon([at(-4, -w), at(far + 4, -w), at(far + 4, w), at(-4, w)]));
    });
  });
  if (!cuts.length) return cs;
  try { return kept(cs, whole(combine(base, cuts, 'difference')), { least: 0.5 }); } catch { return cs; }
};

// --- dots -----------------------------------------------------------------------------------------

/**
 * The dots of a drawing: small separate shapes about as wide as they are tall.
 * @returns {{ contour: number, cx, cy, area, size }[]} of the joined outline `base`
 */
export const findDots = (base, { largest = null } = {}) => {
  const lines = base.map(c => dense([c], 6)[0] || null); const way = Math.sign(lines.reduce((s, l) => s + (l ? areaOf(l) : 0), 0)) || 1; const most = largest ?? Math.max(40, strokeWeight(base) * 2.6);
  const boxes = base.map(c => boundsOfContours([c])); const inside = (a, b) => a.xMin >= b.xMin && a.xMax <= b.xMax && a.yMin >= b.yMin && a.yMax <= b.yMax;
  return base.flatMap((c, i) => {
    const l = lines[i]; if (!l || Math.sign(areaOf(l)) !== way) return []; const b = boxes[i]; const w = b.xMax - b.xMin; const h = b.yMax - b.yMin; const area = Math.abs(areaOf(l));
    if (w > most || h > most || w < 4 || h < 4 || Math.max(w, h) > Math.min(w, h) * 1.7 || area < w * h * 0.45) return [];
    if (boxes.some((o, k) => k !== i && (inside(o, b) || inside(b, o)))) return []; // a ring, or something inside a counter
    return [{ contour: i, cx: (b.xMin + b.xMax) / 2, cy: (b.yMin + b.yMax) / 2, area, size: Math.sqrt(area) }];
  });
};
/**
 * Three small strokes on the head of a letter, each with a small foot-wide top, the middle one the tallest: the crown (tagin) of
 * Hebrew letters. They stand on the head furthest to the left, where scribes put them on letters with more than one.
 * height: of the middle one, in units; thick: of a stroke; stem: how thick the font's level strokes are.
 */
export const crown = (cs, { height = 90, thick = 18, stem = 80 } = {}) => {
  const base = joined(cs); const lines = dense(base, 6); if (!lines.length || !(height > 0)) return cs;
  const all = lines.flat(); const lo = Math.min(...all.map(p => p.x)); const hi = Math.max(...all.map(p => p.x)); const top = Math.max(...all.map(p => p.y)); if (!(hi - lo > 4)) return cs;
  const topAt = (x) => lines.reduce((best, l) => l.reduce((m, p, i) => { const q = l[(i + 1) % l.length]; if ((p.x <= x) === (q.x <= x)) return m; const y = p.y + ((q.y - p.y) * (x - p.x)) / (q.x - p.x); return y > m ? y : m; }, best), -Infinity);
  const step = Math.max(1, (hi - lo) / 160); let from = null; let to = null;
  for (let x = lo + step / 2; x < hi; x += step) { const up = topAt(x) > top - stem * 0.9; if (up) { if (from === null) from = x; to = x; } else if (from !== null && to - from >= Math.max(thick, stem * 0.3)) break; else if (from !== null) { from = null; } }
  if (from === null) return cs;
  const mid = (from + to) / 2; const half = Math.max(0, (to - from) / 2 - thick * 0.6); const gap = Math.min(Math.max(thick * 2.1, stem * 0.6), Math.max(thick * 1.9, (to - from - thick) / 2)); const w = thick / 2;
  const tags = [[-1, 0.76], [0, 1], [1, 0.76]].map(([k, tall]) => {
    const x = mid + k * Math.min(gap, half); const at = topAt(x); // (on a narrow head they fan out from it)
     const foot = (Number.isFinite(at) ? at : top) - Math.min(stem * 0.4, thick * 1.5); const cx = mid + k * gap; const head = top + height * tall; const lean = k * thick * 0.35; const cap = thick * 0.95;
    return polygon([[x - w, foot], [cx + lean - w, head - cap], [cx + lean - cap, head - cap * 0.55], [cx + lean, head], [cx + lean + cap, head - cap * 0.55], [cx + lean + w, head - cap], [x + w, foot]]);
  });
  return joined([...base, ...tags]);
};
const DOT = {
  round: (x, y, a) => circle(x, y, Math.sqrt(a / Math.PI)),
  square: (x, y, a) => { const h = Math.sqrt(a) / 2; return polygon([[x - h, y - h], [x - h, y + h], [x + h, y + h], [x + h, y - h]]); },
  rhombic: (x, y, a) => { const h = Math.sqrt(a / 2); return polygon([[x - h, y], [x, y + h], [x + h, y], [x, y - h]]); },
};
/**
 * Dots in one shape and size. shape: 'round', 'square', 'rhombic' (a square on its corner, as a reed pen makes it) or 'drawn';
 * size: percent of what was drawn; spacing: percent of the distance between dots that belong together.
 */
export const shapeDots = (cs, { shape = 'round', size = 100, spacing = 100, largest = null } = {}) => {
  if (shape === 'drawn' && size === 100 && spacing === 100) return cs;
  const base = joined(cs); const dots = findDots(base, { largest }); if (!dots.length) return cs;
  // dots that stand close together are one group and keep their middle
  const group = dots.map((_, i) => i); const find = (i) => (group[i] === i ? i : (group[i] = find(group[i])));
  dots.forEach((a, i) => dots.forEach((b, k) => { if (k > i && Math.hypot(a.cx - b.cx, a.cy - b.cy) < (a.size + b.size) * 1.6) group[find(i)] = find(k); }));
  const out = base.filter((_, i) => !dots.some(d => d.contour === i)); const k = size / 100;
  dots.forEach((d, i) => {
    const mates = dots.filter((_, j) => find(j) === find(i)); const gx = mates.reduce((s, m) => s + m.cx, 0) / mates.length; const gy = mates.reduce((s, m) => s + m.cy, 0) / mates.length;
    const x = gx + ((d.cx - gx) * spacing) / 100; const y = gy + ((d.cy - gy) * spacing) / 100;
    if (shape === 'drawn') { const c = base[d.contour]; out.push(c.map(p => ({ ...p, x: r(x + (p.x - d.cx) * k), y: r(y + (p.y - d.cy) * k) }))); } else out.push(DOT[shape](x, y, d.area * k * k));
  });
  return out;
};

// --- the headline ---------------------------------------------------------------------------------

/**
 * The headline reaching past the letter: `left` and `right` units beyond where it ends now. `head`: { lo, hi, x0, x1, free } (headlineIn).
 * Where the headline runs free at an end, the end itself moves out, so it keeps its thickness and its shape (round, cut, or run out to a
 * point); where a stroke stands at the very end, a piece as thick as the headline is put on.
 */
export const headOverhang = (cs, head, { left = 0, right = 0 } = {}) => {
  if (!head || !pathOpsReady() || (left <= 0 && right <= 0)) return cs; const base = joined(cs); const t = Math.max(1, head.hi - head.lo); const free = head.free || []; const add = []; let any = false;
  const L = free.find(([a, b]) => a <= head.x0 + 2 && b - a >= t * 0.5); const R = free.find(([a, b]) => b >= head.x1 - 2 && b - a >= t * 0.5);
  const cutL = L && left > 0 ? head.x0 + Math.min(t * 1.5, (L[1] - L[0]) * 0.8) : null; const cutR = R && right > 0 ? head.x1 - Math.min(t * 1.5, (R[1] - R[0]) * 0.8) : null;
  const lo = head.lo - t * 0.6; const hi = head.hi + t * 0.6;
  const out = base.map((c) => { const line = dense([c], 5)[0]; if (!line) return c; let hit = false; const next = line.map((p) => { if (p.y < lo || p.y > hi) return p; if (cutL !== null && p.x <= cutL) { hit = true; return { ...p, x: p.x - left }; } if (cutR !== null && p.x >= cutR) { hit = true; return { ...p, x: p.x + right }; } return p; }); if (!hit) return c; any = true; return fit([next], 1)[0] || c; });
  if (left > 0 && !L) add.push(polygon([[head.x0 - left, head.lo], [head.x0 - left, head.hi], [head.x0 + 4, head.hi], [head.x0 + 4, head.lo]]));
  if (right > 0 && !R) add.push(polygon([[head.x1 - 4, head.lo], [head.x1 - 4, head.hi], [head.x1 + right, head.hi], [head.x1 + right, head.lo]]));
  if (!any && !add.length) return cs;
  try { return kept(cs, whole(add.length ? combine(out, add, 'union') : out), { most: 3 }); } catch { return cs; }
};
const freeAt = (head, end) => { const t = head.hi - head.lo; const f = head.free || []; return end === 'left' ? f.some(([a, b]) => a <= head.x0 + 2 && b - a >= t) : f.some(([a, b]) => b >= head.x1 - 2 && b - a >= t); };
/** The ends of the headline cut on a slant of `angle` degrees, as a flat pen leaves them; an end a stroke stands on is left. */
export const headEnds = (cs, head, { angle = 35 } = {}) => {
  if (!head || !pathOpsReady() || !angle) return cs; const t = head.hi - head.lo; const k = t * Math.tan(clamp(Math.abs(angle), 5, 60) * RAD); const cuts = []; const up = angle > 0;
  if (freeAt(head, 'left')) cuts.push(polygon(up ? [[head.x0 - 2, head.lo - 2], [head.x0 - 2, head.hi + 2], [head.x0 + k, head.lo - 2]] : [[head.x0 - 2, head.lo - 2], [head.x0 - 2, head.hi + 2], [head.x0 + k, head.hi + 2]]));
  if (freeAt(head, 'right')) cuts.push(polygon(up ? [[head.x1 + 2, head.hi + 2], [head.x1 + 2, head.lo - 2], [head.x1 - k, head.hi + 2]] : [[head.x1 + 2, head.hi + 2], [head.x1 + 2, head.lo - 2], [head.x1 - k, head.lo - 2]]));
  if (!cuts.length) return cs;
  try { return kept(cs, whole(combine(joined(cs), cuts, 'difference')), { least: 0.6 }); } catch { return cs; }
};
/** A headline that thins towards the right (or the left, with a minus) as a brush stroke does: `amount` percent of its thickness is gone at the thin end. Only where it runs free of the letter. */
export const headTaper = (cs, head, { amount = 50 } = {}) => {
  if (!head || !pathOpsReady() || !amount || !head.free?.length) return cs; const t = head.hi - head.lo; const d = (t * clamp(Math.abs(amount), 0, 85)) / 100; const w = head.x1 - head.x0 || 1;
  const at = (x) => (amount > 0 ? (x - head.x0) / w : (head.x1 - x) / w) * d;
  const cuts = head.free.filter(([a, b]) => b - a > 4).map(([a, b]) => polygon([[a, head.lo - 2], [a, head.lo + at(a)], [b, head.lo + at(b)], [b, head.lo - 2]]));
  try { return kept(cs, whole(combine(joined(cs), cuts, 'difference')), { least: 0.6 }); } catch { return cs; }
};
