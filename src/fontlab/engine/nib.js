// The tip of a pen as plain data, and its geometry.
//
// ANGLES, here and in every file of the brush engine: the direction of the nib's WRITING EDGE (its
// long side), in degrees anticlockwise from the baseline, with y up; 0 = the edge lies along the
// baseline, 90 = it stands upright. A stroke that runs along the edge is a hairline, one that runs
// across it has the full width. Half a turn gives the same nib, so angles are kept in 0–180.
//
// A nib:
//   shape     'ellipse', 'rect' or 'poly'
//   thinness  short side / long side (0.02–1)
//   round     how round the corners of a rectangle are (0 sharp … 1 an oval)
//   slant     a rectangle's short sides lean by this many degrees (a reed cut askew)
//   pinch     one long side shrinks: 0 rectangle … 1 triangle
//   angle     where the writing edge points (see above)
//   lean      for a nib that follows the stroke: how far from square across it the edge is held
//   points    'poly': up to 8 points [x, y] in a box −1…1; their convex hull is the nib
//   tines     how many parallel edges the nib has (scroll nib 2, music nib 3–5)
//   gap       the share of the edge that is the room between the tines
//
// For the geometry a nib is a convex polygon (the `core`, anticlockwise, long half side = 1) with
// an oval of rx × ry rolled round it: a sharp rectangle has no oval, an ellipse has a core of one
// point. The outline of a stroke is the path of the nib's support point: the point of the nib that
// lies furthest out to one side of the direction of travel.

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const num = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? clamp(n, lo, hi) : d; };
const RAD = Math.PI / 180;

/** An angle of a nib's edge brought into 0–180. */
export const edgeAngle = (deg) => { const a = ((Number(deg) || 0) % 180 + 180) % 180; return Math.abs(a - 180) < 1e-9 ? 0 : a; };

export const NIB = { shape: 'ellipse', thinness: 1, round: 1, slant: 0, pinch: 0, angle: 0, lean: 0, tines: 1, gap: 0.4 };

/** The hull of points (anticlockwise, y up). */
export const hullOf = (pts) => {
  const p = [...pts].sort((a, b) => a.x - b.x || a.y - b.y); if (p.length < 3) return p;
  const half = (l) => { const o = []; l.forEach((q) => { while (o.length > 1 && (o[o.length - 1].x - o[o.length - 2].x) * (q.y - o[o.length - 2].y) - (o[o.length - 1].y - o[o.length - 2].y) * (q.x - o[o.length - 2].x) <= 1e-12) o.pop(); o.push(q); }); o.pop(); return o; };
  return [...half(p), ...half(p.reverse())];
};

/** A nib with every setting present and in range, whatever it was read from. */
export const cleanNib = (n) => {
  const g = n && typeof n === 'object' ? n : {};
  const out = {
    shape: ['ellipse', 'rect', 'poly'].includes(g.shape) ? g.shape : NIB.shape,
    thinness: num(g.thinness, 0.02, 1, NIB.thinness), round: num(g.round, 0, 1, g.shape === 'rect' || g.shape === 'poly' ? 0 : 1),
    slant: num(g.slant, -60, 60, 0), pinch: num(g.pinch, 0, 1, 0), angle: edgeAngle(g.angle), lean: num(g.lean, -90, 90, 0),
    tines: Math.round(num(g.tines, 1, 5, 1)), gap: num(g.gap, 0.05, 0.9, NIB.gap),
  };
  if (out.shape === 'poly') {
    const pts = (Array.isArray(g.points) ? g.points : []).filter(p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])).map(p => ({ x: clamp(p[0], -1, 1), y: clamp(p[1], -1, 1) }));
    const hull = hullOf(pts).slice(0, 8);
    if (hull.length < 3) out.shape = 'rect'; else out.points = hull.map(p => [Math.round(p.x * 1000) / 1000, Math.round(p.y * 1000) / 1000]);
  }
  return out;
};

const same = (a, b) => Math.abs(a.x - b.x) < 1e-9 && Math.abs(a.y - b.y) < 1e-9;
/** A shape whose edges know their outward directions: { core, rx, ry, out: angle (radians) of each edge's outward side } */
const withEdges = (core, rx, ry) => {
  const pts = core.filter((p, i) => !core.slice(0, i).some(q => same(p, q)));
  const c = pts.length > 2 ? hullOf(pts) : pts; const n = c.length;
  const out = n < 2 ? [] : c.map((p, i) => { const q = c[(i + 1) % n]; return Math.atan2(-(q.x - p.x), q.y - p.y); });
  return { core: c.length ? c : [{ x: 0, y: 0 }], rx, ry, out };
};

/**
 * The nib as geometry, in its own frame (edge along x, long half side 1). `thin` may differ from the
 * nib's own when a move changes it along the stroke.
 */
export const nibShape = (nib, thin = nib.thinness) => {
  const t = clamp(thin, 0.005, 1);
  if (nib.shape === 'ellipse') return withEdges([{ x: 0, y: 0 }], 1, t);
  if (nib.shape === 'poly' && nib.points) { const r = nib.round * t * 0.5; const k = 1 - r; return withEdges(nib.points.map(([x, y]) => ({ x: x * k, y: y * t * (1 - nib.round * 0.5) })), r, r); }
  // corners cut by quarter ovals, as the first engine drew them: `round` of each half side
  const k = nib.round < 0.03 ? 0 : nib.round; const rx = Math.min(1, Math.max(t, k) * k); const ry = t * k;
  const a = 1 - rx; const b = t - ry; const lean = Math.sin(nib.slant * RAD) * b; const up = Math.cos(nib.slant * RAD); const top = a * (1 - nib.pinch);
  return withEdges([{ x: -a - lean, y: -b * up }, { x: a - lean, y: -b * up }, { x: top + lean, y: b * up }, { x: -top + lean, y: b * up }], rx, ry);
};

/** The tines of a split nib as shapes of their own, side by side along the edge. */
export const tineShapes = (nib, thin = nib.thinness) => {
  const whole = nibShape(nib, thin); const n = nib.tines; if (n < 2) return [whole];
  const h = (1 - nib.gap) / n; const room = (2 * nib.gap) / (n - 1);
  return Array.from({ length: n }, (_, i) => { const x0 = -1 + h + i * (2 * h + room); return withEdges(whole.core.map(p => ({ x: p.x * h + x0, y: p.y })), Math.min(whole.rx * h, whole.ry || whole.rx * h), whole.ry); });
};

/**
 * The support point of a shape towards (mx, my), both in the nib's frame: the point furthest that
 * way. Gives [x, y, index of the core's corner].
 */
export const supportOf = (shape, mx, my) => {
  const c = shape.core; let k = 0; let best = -Infinity;
  // two corners that are as good as equally far out (a flat nib running along its own edge): the first one, always, so the outline does not hop between them
  for (let i = 0; i < c.length; i++) { const d = c[i].x * mx + c[i].y * my; if (i === 0 || d > best + 2e-3 * (Math.abs(c[i].x - c[k].x) + Math.abs(c[i].y - c[k].y))) { best = d; k = i; } }
  let x = c[k].x; let y = c[k].y;
  if (shape.rx || shape.ry) { const ax = shape.rx * shape.rx * mx; const ay = shape.ry * shape.ry * my; const d = Math.sqrt(ax * mx + ay * my) || 1; x += ax / d; y += ay / d; }
  return [x, y, k];
};

/** How far the shape reaches towards (mx, my). */
export const reachOf = (shape, mx, my) => { const [x, y] = supportOf(shape, mx, my); return x * mx + y * my; };

/**
 * The edge of a shape between two outward directions (radians, in the nib's frame), going
 * clockwise from `from` down to `to` (`from` ≥ `to`): [{ x, y, corner }] where `corner` marks a
 * sharp corner of the nib. `step`: the most an oval part turns between two points.
 */
export const edgeBetween = (shape, from, to, step = 0.17) => {
  const { core, rx, ry, out } = shape; const n = core.length; const pts = []; const round = rx > 1e-9 || ry > 1e-9;
  const oval = (k, a) => { const cx = Math.cos(a); const cy = Math.sin(a); const d = Math.sqrt(rx * rx * cx * cx + ry * ry * cy * cy) || 1; return { x: core[k].x + (rx * rx * cx) / d, y: core[k].y + (ry * ry * cy) / d }; };
  const arc = (k, a, b) => {
    if (!round) { pts.push({ x: core[k].x, y: core[k].y, corner: true }); return; }
    const m = Math.max(1, Math.ceil((a - b) / step - 1e-9));
    for (let i = 0; i <= m; i++) pts.push({ ...oval(k, a + ((b - a) * i) / m), ...(n > 1 && (i === 0 || i === m) ? { joint: true } : {}) });
  };
  if (n < 2) { arc(0, from, to); return pts; }
  // the corner that is furthest out just after `from`, then round the core against its order
  let k = supportOf({ core, rx: 0, ry: 0 }, Math.cos(from - 1e-7), Math.sin(from - 1e-7))[2]; let a = from;
  for (let guard = 0; guard < 4 * n + 4; guard++) {
    // corner k is furthest out between the outward sides of the edge before it and the edge after it
    let edge = out[(k - 1 + n) % n]; while (edge > a + 1e-9) edge -= 2 * Math.PI; while (edge <= a - 2 * Math.PI + 1e-9) edge += 2 * Math.PI;
    if (edge <= to + 1e-9) { arc(k, a, to); break; }
    arc(k, a, edge); a = edge; k = (k - 1 + n) % n;
  }
  return pts;
};

/** The whole outline of a shape as a polygon (anticlockwise). */
export const nibOutline = (shape, step = 0.3) => { const pts = edgeBetween(shape, Math.PI, -Math.PI, step).reverse(); return pts.filter((p, i) => !same(p, pts[(i + 1) % pts.length])); };

/**
 * How thick a stroke of this nib is when it runs in the direction `dir` (degrees), as a share of
 * the nib's long side. A rectangle W × h at angle a: W·|sin(d − a)| + h·|cos(d − a)|; an ellipse:
 * √(W²sin² + h²cos²).
 */
export const nibThickness = (nib, dir, thin = nib.thinness) => {
  const a = (dir + 90 - nib.angle) * RAD; const s = nibShape(nib, thin);
  return (reachOf(s, Math.cos(a), Math.sin(a)) + reachOf(s, -Math.cos(a), -Math.sin(a))) / 2;
};
