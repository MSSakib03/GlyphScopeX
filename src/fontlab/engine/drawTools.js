// Geometry for the editor's drawing tools: knife, pencil (freehand), snapping, Tunni points,
// and point types. Contours are the editor's: points { x, y, on, cubic? }.

import { hasOverlaps, removeOverlaps } from './pathops';
import { fromSegments, ptAt, splitAny, toSegments } from './contourOps';

const r = Math.round;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** The places where the endless line through a and b crosses a contour's segments: [{ ci, si, u, t }], u along the segment, t along a→b. */
const crossings = (segs, ci, a, b) => {
  const len = dist(a, b); const ux = (b.x - a.x) / len; const uy = (b.y - a.y) / len;
  const off = (p) => ux * (p.y - a.y) - uy * (p.x - a.x);
  const out = [];
  segs.forEach((s, si) => {
    const n = s.kind === 'line' ? 1 : 32;
    for (let k = 0; k < n; k++) {
      let lo = k / n; let hi = (k + 1) / n;
      const from = off(ptAt(s, lo)) >= 0; const to = off(ptAt(s, hi)) >= 0;
      if (from === to) continue;
      for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if ((off(ptAt(s, m)) >= 0) === from) lo = m; else hi = m; }
      const u = (lo + hi) / 2; const p = ptAt(s, u);
      out.push({ ci, si, u, x: p.x, y: p.y, t: (p.x - a.x) * ux + (p.y - a.y) * uy, turn: from ? 1 : -1 });
    }
  });
  return out;
};

/**
 * Cut the shapes that the drawn line a→b runs right across into pieces (FontLab Knife, FontForge
 * Knife); ink the line does not reach the other side of stays whole. Needs PathKit loaded.
 * Returns the new contours, or the same ones when nothing is cut.
 */
export const knifeCut = (contours, a, b) => {
  const len = dist(a, b);
  if (len < 1) return contours;
  const slack = 2; // a line begun on the edge counts as begun before it
  const drawn = (h) => h.t >= -slack && h.t <= len + slack;
  const segsOf = (cs) => cs.map(c => (c.length > 2 ? toSegments(c) : []));
  const used = new Set(segsOf(contours).flatMap((s, i) => (crossings(s, i, a, b).some(drawn) ? [i] : [])));
  if (!used.size) return contours;
  const crossed = [...used].map(i => contours[i]);
  // what lies in a cut contour goes with it, in case the two are one shape
  contours.forEach((c, i) => { if (!used.has(i) && c.length && crossed.some(h => contains(h, c[0]))) used.add(i); });
  let shape = contours.filter((_, i) => used.has(i));
  if (hasOverlaps(shape)) shape = removeOverlaps(shape);
  const segs = segsOf(shape);
  // the stretches of ink along the line, by how the outline winds, that the drawn line crosses from edge to edge
  let cuts = []; let wind = 0; let from = null;
  segs.flatMap((s, i) => crossings(s, i, a, b)).sort((p, q) => p.t - q.t).forEach((h) => {
    const was = wind; wind += h.turn;
    if (!was) from = h;
    else if (!wind && drawn(from) && drawn(h) && h.t - from.t > 0.5) cuts.push([from, h]);
  });
  // one cut between a shape and its hole only opens a slit of no width: two are needed for pieces
  const joined = (i, j, by) => { const seen = new Set([i]); for (const at of seen) by.forEach(([p, q]) => { if (p.ci === at) seen.add(q.ci); if (q.ci === at) seen.add(p.ci); }); return seen.has(j); };
  cuts = cuts.filter(cut => cut[0].ci === cut[1].ci || joined(cut[0].ci, cut[1].ci, cuts.filter(x => x !== cut)));
  if (!cuts.length) return contours;
  // each contour as a ring of segments with an end at every cut; there the outline goes across and on along the other side
  const ends = cuts.flat(); const ring = []; const arrive = new Map(); const leave = new Map();
  segs.forEach((list, ci) => {
    const first = ring.length; const near = (h, p) => dist(h, p) < 0.5;
    const at = list.map((s, si) => { const here = ends.filter(h => h.ci === ci && h.si === si).sort((p, q) => p.u - q.u); const start = here.filter(h => near(h, s.P[0])); const stop = here.filter(h => !start.includes(h) && near(h, s.P[s.P.length - 1])); return { start, stop, mid: here.filter(h => !start.includes(h) && !stop.includes(h)) }; });
    list.forEach((s, si) => {
      const { start, stop, mid } = at[si];
      // one cut ends in this corner and the next begins there (a notch the line just touches): a side of no length keeps the two apart
      if (start.length && at[(si + list.length - 1) % list.length].stop.length) { start.forEach(h => arrive.set(h, ring.length)); ring.push({ kind: 'line', P: [s.P[0], s.P[0]], next: 0 }); }
      const parts = mid.length ? splitAny(s, mid.map(h => h.u)) : [s]; const base = ring.length;
      ring.push(...parts.map(q => ({ ...q, next: 0 })));
      start.forEach(h => leave.set(h, base));
      mid.forEach((h, k) => { arrive.set(h, base + Math.min(k, parts.length - 1)); leave.set(h, base + Math.min(k + 1, parts.length - 1)); });
      stop.forEach(h => { arrive.set(h, ring.length - 1); leave.set(h, -1); });
    });
    for (let i = first; i < ring.length; i++) ring[i].next = i + 1 < ring.length ? i + 1 : first;
    ends.forEach((h) => { if (h.ci !== ci) return; if (!arrive.has(h)) arrive.set(h, leave.get(h) === first ? ring.length - 1 : leave.get(h) - 1); if (leave.get(h) === -1) leave.set(h, ring[arrive.get(h)].next); });
  });
  const across = new Map(); const corner = new Set();
  cuts.forEach(([p, q]) => { across.set(arrive.get(p), leave.get(q)); across.set(arrive.get(q), leave.get(p)); });
  const pieces = []; const done = new Set();
  ring.forEach((_, i) => {
    if (done.has(i)) return;
    const loop = []; let at = i;
    while (!done.has(at)) {
      done.add(at); const s = ring[at]; loop.push(corner.has(at) ? { ...s, P: [{ ...s.P[0], smooth: undefined }, ...s.P.slice(1)] } : s);
      if (across.has(at)) {
        const to = across.get(at); corner.add(to);
        loop.push({ kind: 'line', P: [{ ...s.P[s.P.length - 1], smooth: undefined }, ring[to].P[0]] }); at = to;
      } else at = s.next;
    }
    // the loop may have been entered at a place that turned out to be a corner
    if (corner.has(i)) loop[0] = { ...loop[0], P: [{ ...loop[0].P[0], smooth: undefined }, ...loop[0].P.slice(1)] };
    pieces.push(loop);
  });
  const area = (c) => Math.abs(c.reduce((s, p, i) => { const q = c[(i + 1) % c.length]; return s + p.x * q.y - q.x * p.y; }, 0)) / 2;
  const none = (s) => s.kind === 'line' && r(s.P[0].x) === r(s.P[1].x) && r(s.P[0].y) === r(s.P[1].y);
  return [...contours.filter((_, i) => !used.has(i)), ...pieces.map(l => fromSegments(l.filter(s => !none(s)))).filter(c => c.length > 2 && area(c) >= 1)];
};

/** Whether point p is inside the polygon of a contour's points (even-odd). */
const contains = (c, p) => {
  let inside = false;
  for (let i = 0, j = c.length - 1; i < c.length; j = i++) {
    const a = c[i]; const b = c[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
};

/** Ramer–Douglas–Peucker: the fewest points that keep a line within `tol` of the original. */
export const simplifyLine = (pts, tol) => {
  if (pts.length < 3) return pts.slice();
  const keep = new Array(pts.length).fill(false); keep[0] = true; keep[pts.length - 1] = true;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop();
    let best = -1; let bd = 0;
    const A = pts[s]; const B = pts[e]; const dx = B.x - A.x; const dy = B.y - A.y; const L2 = dx * dx + dy * dy || 1;
    for (let i = s + 1; i < e; i++) {
      // to the stretch between them, not to the endless line: a line may run back over itself or end where it began
      const t = Math.max(0, Math.min(1, ((pts[i].x - A.x) * dx + (pts[i].y - A.y) * dy) / L2));
      const d = Math.hypot(A.x + dx * t - pts[i].x, A.y + dy * t - pts[i].y);
      if (d > bd) { bd = d; best = i; }
    }
    if (bd > tol && best > 0) { keep[best] = true; stack.push([s, best], [best, e]); }
  }
  return pts.filter((_, i) => keep[i]);
};

/** simplifyLine for a closed loop (no repeated end point): split at the point farthest from the start. */
export const simplifyLoop = (pts, tol) => {
  if (pts.length < 4) return pts.slice();
  let m = 0; let md = -1;
  pts.forEach((p, i) => { const d = dist(p, pts[0]); if (d > md) { md = d; m = i; } });
  const a = simplifyLine(pts.slice(0, m + 1), tol);
  const b = simplifyLine([...pts.slice(m), pts[0]], tol);
  return [...a, ...b.slice(1, -1)];
};

/**
 * A freehand line as a smooth closed contour (FontLab Pencil): the drawn points are thinned,
 * then joined with cubic curves through them (Catmull–Rom). Corners sharper than 60° stay corners.
 */
export const fitFreehand = (points, { tolerance = 6, closed = true, loop = false } = {}) => {
  const raw = points.filter((p, i) => i === 0 || dist(p, points[i - 1]) >= 1);
  let pts = loop ? raw : simplifyLine(raw, tolerance);
  if (closed && !loop && pts.length > 2 && dist(pts[0], pts[pts.length - 1]) < tolerance * 3) pts = pts.slice(0, -1);
  if (pts.length < 3) return null;
  const n = pts.length;
  const at = (i) => pts[(i + n) % n];
  const corner = (i) => {
    const a = at(i - 1); const p = at(i); const b = at(i + 1);
    const v1 = { x: p.x - a.x, y: p.y - a.y }; const v2 = { x: b.x - p.x, y: b.y - p.y };
    const cos = (v1.x * v2.x + v1.y * v2.y) / ((Math.hypot(v1.x, v1.y) * Math.hypot(v2.x, v2.y)) || 1);
    return cos < 0.5;
  };
  return throughPoints(pts, corner);
};

/**
 * A closed contour through the clicked points (FontLab's Rapid tool): a click is a corner, a
 * smooth click (pts[i].smooth) a point the curve flows through; corners join with straight
 * lines, and the curves around smooth points follow their neighbours (Catmull–Rom).
 */
export const rapidContour = (pts) => {
  if (pts.length < 3) return null;
  return throughPoints(pts, (i) => !pts[((i % pts.length) + pts.length) % pts.length].smooth);
};

const throughPoints = (pts, corner) => {
  const n = pts.length;
  const at = (i) => pts[(i + n) % n];
  const out = [];
  for (let i = 0; i < n; i++) {
    const p0 = at(i - 1); const p1 = at(i); const p2 = at(i + 1); const p3 = at(i + 2);
    out.push({ x: r(p1.x), y: r(p1.y), on: true, ...(corner(i) ? {} : { smooth: true }) });
    const t1 = corner(i) ? { x: 0, y: 0 } : { x: (p2.x - p0.x) / 6, y: (p2.y - p0.y) / 6 };
    const t2 = corner(i + 1) ? { x: 0, y: 0 } : { x: (p3.x - p1.x) / 6, y: (p3.y - p1.y) / 6 };
    if (!t1.x && !t1.y && !t2.x && !t2.y) continue; // a straight line between two corners
    out.push({ x: r(p1.x + t1.x), y: r(p1.y + t1.y), on: false, cubic: true });
    out.push({ x: r(p2.x - t2.x), y: r(p2.y - t2.y), on: false, cubic: true });
  }
  return out;
};

/**
 * The nearest snap target within `tol` units, per axis: x to vertical lines and points, y to
 * horizontal lines and points. Returns { x, y, sx, sy } with sx/sy what each snapped to.
 */
export const snapTo = (x, y, { xs = [], ys = [], points = [] }, tol) => {
  let bx = null; let by = null;
  const tryX = (v, what) => { const d = Math.abs(v - x); if (d <= tol && (!bx || d < bx.d)) bx = { v, d, what }; };
  const tryY = (v, what) => { const d = Math.abs(v - y); if (d <= tol && (!by || d < by.d)) by = { v, d, what }; };
  xs.forEach(v => tryX(v, 'guide')); ys.forEach(v => tryY(v, 'line'));
  points.forEach(p => { tryX(p.x, 'point'); tryY(p.y, 'point'); });
  return { x: bx ? bx.v : x, y: by ? by.v : y, sx: bx?.what || null, sy: by?.what || null };
};

/** Where the two handle lines of a cubic meet (FontLab's Tunni point), or null when they are parallel. */
export const tunniPoint = (P0, P1, P2, P3) => {
  // P0 + t·(P1−P0) = P3 + s·(P2−P3)
  const cross = (a, b) => a.x * b.y - a.y * b.x;
  const d1 = { x: P1.x - P0.x, y: P1.y - P0.y }; const d2 = { x: P2.x - P3.x, y: P2.y - P3.y }; const w = { x: P3.x - P0.x, y: P3.y - P0.y };
  const d = cross(d1, d2);
  if (Math.abs(d) < 1e-9) return null;
  const t = cross(w, d2) / d; const s = cross(w, d1) / d;
  if (t <= 0 || s <= 0) return null;
  return { x: P0.x + t * d1.x, y: P0.y + t * d1.y };
};

/**
 * Move the Tunni point toward `to`: both handles get the same tension (share of the way to the
 * Tunni point), as far as `to` is along the line from the curve's middle to the Tunni point.
 */
export const dragTunni = (P0, P1, P2, P3, to) => {
  const T = tunniPoint(P0, P1, P2, P3);
  if (!T) return null;
  const k1 = dist(P0, P1) / (dist(P0, T) || 1); const k2 = dist(P3, P2) / (dist(P3, T) || 1);
  const base = (k1 + k2) / 2;
  // project `to` on the line P0+P3 midpoint → T
  const M = { x: (P0.x + P3.x) / 2, y: (P0.y + P3.y) / 2 };
  const L = dist(M, T) || 1;
  const along = ((to.x - M.x) * (T.x - M.x) + (to.y - M.y) * (T.y - M.y)) / (L * L);
  const k = Math.max(0.05, Math.min(1.2, base * along));
  return [
    { ...P1, x: r(P0.x + (T.x - P0.x) * k), y: r(P0.y + (T.y - P0.y) * k) },
    { ...P2, x: r(P3.x + (T.x - P3.x) * k), y: r(P3.y + (T.y - P3.y) * k) },
  ];
};

/** Make the selected on-curve points corners (no smooth flag) or smooth. */
export const setPointType = (contours, keys, smooth) => contours.map((c, ci) => c.map((p, pi) => {
  if (!p.on || !keys.has(`${ci}:${pi}`)) return p;
  const q = { ...p };
  if (smooth) q.smooth = true; else delete q.smooth;
  return q;
}));

/**
 * Corners at the selected on-curve points (FontLab smart corners, applied): 'round' puts a curve
 * of the radius in the corner, 'chamfer' cuts it straight, 'trap' cuts an ink trap (a notch into
 * the corner) of that depth. Works next to lines and curves (along the handle direction).
 */
export const cornerPoints = (contours, keys, radius, mode = 'round') => contours.map((c, ci) => {
  const n = c.length;
  if (n < 3 || radius <= 0) return c;
  let area = 0; c.forEach((p, i) => { const q = c[(i + 1) % n]; area += p.x * q.y - q.x * p.y; });
  const out = [];
  c.forEach((p, i) => {
    if (!p.on || !keys.has(`${ci}:${i}`)) { out.push(p); return; }
    const a = c[(i - 1 + n) % n]; const b = c[(i + 1) % n];
    const la = dist(a, p); const lb = dist(b, p);
    if (la < 1 || lb < 1) { out.push(p); return; }
    const ua = { x: (a.x - p.x) / la, y: (a.y - p.y) / la }; const ub = { x: (b.x - p.x) / lb, y: (b.y - p.y) / lb };
    const cos = ua.x * ub.x + ua.y * ub.y;
    if (cos < -0.98) { out.push(p); return; } // smooth: no corner here
    // next to a curve, stay within 40% of its handle; next to a line, within half of it
    const ka = Math.min(radius, la * (a.on ? 0.5 : 0.4)); const kb = Math.min(radius, lb * (b.on ? 0.5 : 0.4));
    const pa = { x: r(p.x + ua.x * ka), y: r(p.y + ua.y * ka), on: true };
    const pb = { x: r(p.x + ub.x * kb), y: r(p.y + ub.y * kb), on: true };
    if (mode === 'chamfer') { out.push(pa, pb); return; }
    if (mode === 'trap') {
      // into the ink along the bisector: inside the angle at a convex corner, away from it at a concave one
      const bx = ua.x + ub.x; const by = ua.y + ub.y; const bl = Math.hypot(bx, by) || 1;
      const turn = (p.x - a.x) * (b.y - p.y) - (p.y - a.y) * (b.x - p.x);
      const convex = Math.sign(turn) === Math.sign(area);
      const k = (convex ? 1 : -1) * radius * 0.8;
      out.push(pa, { x: r(p.x + (bx / bl) * k), y: r(p.y + (by / bl) * k), on: true }, pb);
      return;
    }
    out.push(pa, { x: p.x, y: p.y, on: false }, pb);
  });
  return out;
});

/**
 * Mesh warp (FontLab's Mesh transformation): a 3×3 grid of nodes over `box`; moving nodes bends
 * the points inside the box with them (bilinear within each of the four cells). A straight edge the mesh
 * bends between its two points gets two handles there, so that it follows as well.
 * @param {object[][]} contours
 * @param {Set<string>|null} keys  'ci:pi' points to move; null for every point
 * @param {{x0:number,y0:number,x1:number,y1:number}} box
 * @param {{x:number,y:number}[]} nodes  9 nodes, row by row from the bottom left
 */
export const meshWarp = (contours, keys, box, nodes) => {
  const w = box.x1 - box.x0 || 1; const h = box.y1 - box.y0 || 1;
  const at = (i, j) => nodes[j * 3 + i];
  const map = (x, y) => {
    const u = Math.max(0, Math.min(1, (x - box.x0) / w)) * 2; const v = Math.max(0, Math.min(1, (y - box.y0) / h)) * 2;
    const i = Math.min(1, Math.floor(u)); const j = Math.min(1, Math.floor(v));
    const s = u - i; const t = v - j;
    const a = at(i, j); const b = at(i + 1, j); const c = at(i, j + 1); const d = at(i + 1, j + 1);
    return {
      x: (1 - s) * (1 - t) * a.x + s * (1 - t) * b.x + (1 - s) * t * c.x + s * t * d.x,
      y: (1 - s) * (1 - t) * a.y + s * (1 - t) * b.y + (1 - s) * t * c.y + s * t * d.y,
    };
  };
  const goes = (ci, pi) => !keys || keys.has(`${ci}:${pi}`);
  return contours.map((c, ci) => c.flatMap((p, pi) => {
    if (!goes(ci, pi)) return [p];
    const q = map(p.x, p.y); const to = { ...p, x: Math.round(q.x), y: Math.round(q.y) };
    const n = c[(pi + 1) % c.length]; if (!p.on || !n.on || c.length < 2 || !goes(ci, (pi + 1) % c.length)) return [to];
    // where the thirds of the edge come to lie, and how far that is from a straight line
    const e = map(n.x, n.y); const [a, b] = [1, 2].map(k => map(p.x + ((n.x - p.x) * k) / 3, p.y + ((n.y - p.y) * k) / 3)); const len = Math.hypot(e.x - q.x, e.y - q.y) || 1;
    if (Math.max(...[a, b].map(m => Math.abs((m.x - q.x) * (e.y - q.y) - (m.y - q.y) * (e.x - q.x)) / len)) < 1) return [to];
    const h = (z) => [(-5 * q[z] + 18 * a[z] - 9 * b[z] + 2 * e[z]) / 6, (2 * q[z] - 9 * a[z] + 18 * b[z] - 5 * e[z]) / 6]; const x = h('x'); const y = h('y');
    return [to, ...[0, 1].map(k => ({ x: Math.round(x[k]), y: Math.round(y[k]), on: false, cubic: true }))];
  }));
};

/** Chosen points ('ci:pi') as they are numbered after `meshWarp` gave straight edges handles. */
export const keysAfterWarp = (before, after, keys) => {
  const out = new Set();
  after.forEach((c, ci) => { let i = 0; const was = before[ci] || []; c.forEach((p, pi) => { if (!p.on && was[i - 1]?.on && (was[i % was.length]?.on)) return; if (keys.has(`${ci}:${i}`)) out.add(`${ci}:${pi}`); i++; }); });
  return out;
};

/** The 3×3 nodes of an unbent mesh over a box. */
export const meshNodes = (box) => {
  const out = [];
  for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) out.push({ x: box.x0 + (box.x1 - box.x0) * i / 2, y: box.y0 + (box.y1 - box.y0) * j / 2 });
  return out;
};

/**
 * Which of the nine mesh nodes stand on the canvas (numbers in `meshNodes`): all of them, but where two would lie nearer than
 * `apart` units to each other the middle column (or row) steps aside, so that every node that stands there can be taken by a finger.
 */
export const meshStands = (box, apart = 0) => { const thin = (box.x1 - box.x0) / 2 < apart; const low = (box.y1 - box.y0) / 2 < apart; return Array.from({ length: 9 }, (_, i) => i).filter(i => !(thin && i % 3 === 1) && !(low && Math.floor(i / 3) === 1)); };
