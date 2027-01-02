// The outline of a brush stroke, made from its centre line (brush engine 2). Pure geometry.
//
// 1. The hand's line is fitted with a few cubics (the "skeleton"): cut at its corners and at its
//    leftmost, rightmost, highest and lowest places, each piece fitted by the curve fitter.
// 2. The skeleton is walked. At each place the nib has a size, a thinness and an angle (nibMoves.js),
//    and on each side of the direction of travel the outline passes through the nib's support
//    point: the point of the nib furthest out to that side.
// 3. Where the support point jumps from one corner of the nib to the next, the outline runs along
//    the nib's edge: on the outside of a turn that is a straight piece, on the inside the two
//    branches cross and are cut where they meet. A short edge of a thin flat nib at a sharp turn
//    would leave a small step on the outside: it is filled to one corner.
// 4. The two sides are closed by the ends (the nib's own shape, round, flat, a cut, a ball) and the
//    whole is fitted: one cubic between two nodes. Nodes are the ends of the sides, corners,
//    extremes, the places where the nib's corners change, and the borders of tapers. None of
//    these depends on the size, so one stroke painted at two sizes has the same points and the two
//    can be blended.
// 5. A stroke that runs over itself is not made here: `null` is given and the caller joins the
//    nib's hulls (`strokeHulls`) as the first engine did.
//
// Angles: anticlockwise from the baseline, y up (see nib.js). Contours come back clockwise, as
// TrueType wants outer contours.

import { fitRun, fitOne, cornersIn, densify, steady, fitLoop } from './curveFit';
import { nibShape, tineShapes, supportOf, edgeBetween, nibOutline, hullOf, nibThickness } from './nib';
import { movesAlong, endMoves, endLengths, usualPace } from './nibMoves';
import { POOL_REACH, poolScale } from './inkPool';
import { nibAt, cleanNibs } from './strokeWidths';
import { isRing } from './closeRing';
import { isModelled } from './modelLine';
import { serifsOf } from './serifEnds';
import { inkLines, seedOf } from './inkEdge';

const RAD = Math.PI / 180; const TAU = Math.PI * 2;
const r = Math.round;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
const dist = (a, b) => { const x = a.x - b.x; const y = a.y - b.y; return Math.sqrt(x * x + y * y); };
const unit = (x, y) => { const l = Math.sqrt(x * x + y * y); return l < 1e-12 ? { x: 0, y: 0 } : { x: x / l, y: y / l }; };
const fromChord = (p, a, b) => { const dx = b.x - a.x; const dy = b.y - a.y; const L = dx * dx + dy * dy; const t = L ? clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / L, 0, 1) : 0; return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy); };
const straight = (pts, tol) => { const a = pts[0]; const b = pts[pts.length - 1]; for (let i = 1; i < pts.length - 1; i++) if (!(fromChord(pts[i], a, b) <= tol)) return false; return true; };

/** Where a series turns round by more than `least` (indices, never the first or the last). */
const turnsIn = (v, least) => {
  const out = []; let hi = 0; let lo = 0; let dir = 0;
  for (let i = 1; i < v.length; i++) {
    if (dir >= 0 && v[i] >= v[hi]) hi = i;
    if (dir <= 0 && v[i] <= v[lo]) lo = i;
    if (dir >= 0 && v[hi] - v[i] > least) { if (hi > 0) out.push(hi); dir = -1; lo = i; } else if (dir <= 0 && v[i] - v[lo] > least) { if (lo > 0) out.push(lo); dir = 1; hi = i; }
  }
  return out;
};
/** The highest, lowest, leftmost and rightmost places inside a run: [{ i, axis }] in order. */
const extremesIn = (run, least) => {
  if (run.length < 5) return [];
  const found = [...turnsIn(run.map(p => p.x), least).map(i => ({ i, axis: 'x' })), ...turnsIn(run.map(p => p.y), least).map(i => ({ i, axis: 'y' }))].filter(e => e.i > 1 && e.i < run.length - 2).sort((a, b) => a.i - b.i);
  return found.filter((e, k) => !k || e.i - found[k - 1].i > 1);
};

// --- 1. the skeleton ---------------------------------------------------------------------------------

/**
 * A hand's line as a few cubics: [[p0, h1, h2, p3] or [p0, p3], …]. Corners stay corners; pieces end
 * at the line's extremes, where they run level or upright.
 * @param loose  how far the curve may stray to save a point (never less than `tolerance`): more for a hand that shook. A line
 *   that strays no further than this from its chord, now to one side and now to the other, was meant straight; one that
 *   bows to one side only keeps its bow
 */
export const fitSkeleton = (line, tolerance = 1.5, loose = tolerance) => {
  const given = line.filter((p, i) => i === 0 || dist(p, line[i - 1]) > 1e-6); if (given.length < 2) return [];
  const pts = densify(given, Math.max(4, tolerance * 4), false);
  const cuts = [0, ...cornersIn(pts, Math.max(6, tolerance * 5)), pts.length - 1]; const out = []; // (sharp turns, and places the hand marked as corners)
  // (a ring: its seam is a place of the line like any other, so the line leaves it on the way it came)
  const N = pts.length - 1; const far = Math.max(3, Math.min(6, N >> 3)); const seam = isRing(given) && !given[0].corner && !given[given.length - 1].corner && N > 12 ? unit(pts[far].x - pts[N - far].x, pts[far].y - pts[N - far].y) : null;
  for (let k = 0; k + 1 < cuts.length; k++) {
    const run = pts.slice(cuts[k], cuts[k + 1] + 1); const m = run.length - 1; if (m < 1) continue;
    if (straight(run, tolerance) || (loose > tolerance && straight(run, loose) && swaysAbout(run, tolerance * 0.5))) { out.push([run[0], run[m]]); continue; }
    const ex = extremesIn(run, loose * 2.5); const stops = [0, ...ex.map(e => e.i), m];
    const axis = (e, sign) => { const a = run[Math.max(0, e.i - 2)]; const b = run[Math.min(m, e.i + 2)]; return e.axis === 'x' ? { x: 0, y: sign * (Math.sign(b.y - a.y) || 1) } : { x: sign * (Math.sign(b.x - a.x) || 1), y: 0 }; };
    for (let j = 0; j + 1 < stops.length; j++) {
      const sub = run.slice(stops[j], stops[j + 1] + 1); const w = Math.min(loose > tolerance ? Math.max(3, Math.min(6, sub.length >> 2)) : 3, sub.length - 1); const z = sub.length - 1;
      const t1 = j ? axis(ex[j - 1], 1) : seam && !k ? seam : unit(sub[w].x - sub[0].x, sub[w].y - sub[0].y);
      const t2 = j + 2 < stops.length ? axis(ex[j], -1) : seam && k + 2 === cuts.length ? { x: -seam.x, y: -seam.y } : unit(sub[z - w].x - sub[z].x, sub[z - w].y - sub[z].y);
      fitRun(sub, t1, t2, loose).forEach(P => out.push(P));
    }
  }
  return out;
};

/** Whether a line lies now on one side of its chord and now on the other (each time by more than `least`), twice over or more. */
const swaysAbout = (run, least) => {
  const a = run[0]; const b = run[run.length - 1]; const d = unit(b.x - a.x, b.y - a.y); let side = 0; let turns = 0;
  run.forEach((p) => { const off = (p.x - a.x) * -d.y + (p.y - a.y) * d.x; if (Math.abs(off) < least) return; if (side && Math.sign(off) !== side) turns++; side = Math.sign(off); }); return turns > 0;
};

/** Places along the skeleton, close together: { x, y, tx, ty, s, corner }. At a corner there are two at one place, one for each direction. */
const stationsOf = (pieces, step) => {
  const st = []; let s = 0; let prev = null;
  pieces.forEach((P) => {
    const line = P.length === 2;
    const len = line ? dist(P[0], P[1]) : (dist(P[0], P[1]) + dist(P[1], P[2]) + dist(P[2], P[3]) + dist(P[0], P[3])) / 2;
    const n = Math.max(line ? 1 : 4, Math.min(64, Math.ceil(len / step)));
    for (let j = 0; j <= n; j++) {
      const t = j / n; const u = 1 - t; let x; let y; let dx; let dy;
      if (line) { x = lerp(P[0].x, P[1].x, t); y = lerp(P[0].y, P[1].y, t); dx = P[1].x - P[0].x; dy = P[1].y - P[0].y; } else {
        const a = u * u * u; const b = 3 * u * u * t; const c = 3 * u * t * t; const d = t * t * t;
        x = a * P[0].x + b * P[1].x + c * P[2].x + d * P[3].x; y = a * P[0].y + b * P[1].y + c * P[2].y + d * P[3].y;
        dx = u * u * (P[1].x - P[0].x) + 2 * u * t * (P[2].x - P[1].x) + t * t * (P[3].x - P[2].x); dy = u * u * (P[1].y - P[0].y) + 2 * u * t * (P[2].y - P[1].y) + t * t * (P[3].y - P[2].y);
        if (dx * dx + dy * dy < 1e-12) { dx = P[3].x - P[0].x; dy = P[3].y - P[0].y; }
      }
      const T = unit(dx, dy); const q = { x, y, tx: T.x, ty: T.y, s, corner: false };
      if (j === 0 && prev) {
        // the same place as the last one: a second one only where the direction breaks
        if (prev.tx * T.x + prev.ty * T.y > 0.9976) continue;
        q.corner = true;
      } else if (prev) { s += Math.sqrt((x - prev.x) ** 2 + (y - prev.y) ** 2); q.s = s; }
      st.push(q); prev = q;
    }
  });
  return st;
};

// --- 2. the nib at each place -------------------------------------------------------------------------

const shapes = new Map(); // nib (as text) → its shape; a nib is the same at most places of a stroke
const shapeFor = (nib, key, thin, tine) => {
  const k = `${key}|${r(thin * 2000)}|${tine}`; let s = shapes.get(k);
  if (!s) { if (shapes.size > 400) shapes.clear(); s = tine < 0 ? nibShape(nib, thin) : tineShapes(nib, thin)[tine]; shapes.set(k, s); }
  return s;
};

/** The nib's support point at a place, to the left or the right of the way it goes: the offset from the centre, the corner of the nib it is, and the outward direction there. */
const sidePoint = (q, left, nudge = 0) => {
  // (the way the nib itself goes: the line's way, or its own where an end rolls it onto one corner)
  const tx = q.vx ?? q.tx; const ty = q.vy ?? q.ty; const grow = q.da / (q.a * (q.dc ?? 1));
  const c = Math.cos(q.th); const s = Math.sin(q.th); const nx = left ? -ty : ty; const ny = left ? tx : -tx;
  let mx = nx + nudge * tx; let my = ny + nudge * ty; let px = 0; let py = 0; let k = 0;
  for (let it = 0; it < 3; it++) {
    const [ux, uy, kk] = supportOf(q.shape, mx * c + my * s, -mx * s + my * c);
    px = q.a * (ux * c - uy * s); py = q.a * (ux * s + uy * c); k = kk;
    if (it === 2 || !q.da) break;
    // a nib that grows touches its outline a little ahead, one that shrinks a little behind
    const g = grow * (px * mx + py * my);
    const sn = clamp(left ? g : -g, -0.9, 0.9); const cs = Math.sqrt(1 - sn * sn);
    mx = nx * cs + ((left ? -1 : 1) * sn + nudge) * tx; my = ny * cs + ((left ? -1 : 1) * sn + nudge) * ty;
  }
  if (q.da && !q.dth && !q.shape.rx && !q.shape.ry && q.shape.core.length > 1) {
    // A nib with corners that grows or shrinks: each corner goes a way of its own, and it is the stroke's edge on this side when the whole
    // nib lies on the other side of that way. (Stepping towards it, as above, hops between two corners where the nib shrinks fast.)
    let best = null;
    q.shape.core.forEach((v, i) => {
      const cx = q.a * (v.x * c - v.y * s); const cy = q.a * (v.x * s + v.y * c);
      const wx = tx + grow * cx; const wy = ty + grow * cy; const len = Math.hypot(wx, wy); if (len < 1e-6) return;
      const ox = (left ? -wy : wy) / len + nudge * tx; const oy = (left ? wx : -wx) / len + nudge * ty;
      if (supportOf(q.shape, ox * c + oy * s, -ox * s + oy * c)[2] !== i) return;
      const near = ox * nx + oy * ny; if (!best || near > best.near) best = { near, i, cx, cy, ox, oy };
    });
    if (best) { px = best.cx; py = best.cy; k = best.i; mx = best.ox; my = best.oy; }
  }
  // the way the outline runs here; not known so simply while the nib turns
  const dx = q.dth ? undefined : tx + grow * px; const dy = q.dth ? undefined : ty + grow * py;
  return { px, py, k, ang: Math.atan2(my, mx), dx, dy };
};
const mix = (o, q, f) => {
  const T = unit(lerp(o.tx, q.tx, f), lerp(o.ty, q.ty, f)); const V = q.vx === undefined ? null : unit(lerp(o.vx, q.vx, f), lerp(o.vy, q.vy, f));
  return { x: lerp(o.x, q.x, f), y: lerp(o.y, q.y, f), tx: T.x, ty: T.y, ...(V ? { vx: V.x, vy: V.y, dc: lerp(o.dc, q.dc, f) } : {}), a: lerp(o.a, q.a, f), th: lerp(o.th, q.th, f), da: lerp(o.da, q.da, f), dth: lerp(o.dth, q.dth, f), ox: lerp(o.ox, q.ox, f), oy: lerp(o.oy, q.oy, f), shape: f < 0.5 ? o.shape : q.shape };
};

/**
 * The nib at every place of the walk: half its long side `a`, its angle `th` (radians), its shape,
 * how fast both change, and where its centre is (`ox`, `oy` from the line).
 */
const framesOf = (st, size, rec, { raw, nibs, usual = 0, tine = -1, ring = false, beside = 1 }) => {
  const n = st.length; const total = st[n - 1].s || 1; const nib = rec.nib; const key = rec.nibKey;
  const ends = rec.ends; const squeeze = Math.min(1, (total * 0.9) / Math.max(1, endLengths(ends) * size));
  const mv = movesAlong([...rec.moves, ...endMoves(ends, squeeze, rec.calm || 0)], size, st, raw || [], usual); const pools = rec.pool ? poolScale(st.map(q => q.s), size, raw, rec.pool) : null;
  const least = Math.max(1.5, (rec.least * size) / 2); const places = nibs?.length ? nibs : null;
  const base = { size, thinness: nib.thinness, angle: nib.angle };
  let lag = null; // how far the edge is turned from its fixed angle towards "across the stroke", kept from jumping
  for (let i = 0; i < n; i++) {
    const q = st[i]; const now = places ? nibAt(places, q.s / total, base) : base;
    const half = (now.size / 2) * mv.scale[i] * (pools ? pools[i] : 1); q.a = Math.max(least, half);
    q.thin = clamp(Math.max(now.thinness * mv.thin[i], least / q.a), 0.005, 1);
    const fixed = mv.set ? mv.set[i] : now.angle; let deg = fixed;
    if (rec.follow < 1) {
      let d = Math.atan2(q.ty, q.tx) / RAD + 90 + nib.lean - fixed;
      d -= Math.round((d - (lag ?? 0)) / 180) * 180; lag = d; deg = fixed + (1 - rec.follow) * d;
    }
    q.th = (deg + mv.turn[i]) * RAD; q.shape = shapeFor(nib, key, q.thin, tine); q.ox = 0; q.oy = 0;
  }
  for (let i = 0; i < n; i++) {
    let lo = Math.max(0, i - 1); let hi = Math.min(n - 1, i + 1);
    if (st[i].corner) lo = i; else if (st[hi].corner) hi = i; // each side of a corner by itself
    const ds = st[hi].s - st[lo].s; st[i].da = ds > 1e-9 ? (st[hi].a - st[lo].a) / ds : 0; st[i].dth = ds > 1e-9 ? (st[hi].th - st[lo].th) / ds : 0;
    if (Math.abs(st[i].da) < 1e-4) st[i].da = 0; if (Math.abs(st[i].dth) < 1e-6) st[i].dth = 0;
  }
  // an end rolled onto one corner of the nib: the nib shrinks towards that corner, not towards its middle
  ['entry', 'exit'].forEach((key2) => {
    const e = ends[key2]; if (e.kind !== 'point' || !(e.length > 0)) return; const L = e.length * squeeze * size; const sx = e.side === 'left' ? -1 : 1;
    for (let i = 0; i < n; i++) {
      const q = st[i]; const d = key2 === 'entry' ? q.s : total - q.s; if (d >= L) continue;
      const full = q.a / Math.max(0.05, lerp(e.tip ?? 0.05, 1, Math.sin((clamp(d / L, 0, 1) * Math.PI) / 2))); const far = sx * (full - q.a) * 0.92;
      q.ox += Math.cos(q.th) * far; q.oy += Math.sin(q.th) * far;
    }
  });
  const nudgeAt = (i) => (ring && (i === 0 || i === n - 1) ? 0 : i === n - 1 || st[i + 1].corner ? 0.01 : i === 0 || st[i].corner ? -0.01 : 0);
  // a stroke to one side of the line: at each place the nib stands beside it and touches it (`beside`: as a nib so many times larger would: the inside of a tube)
  const sided = rec.side === 'left' || rec.side === 'right';
  const square = (i) => (i === 0 ? ['flat', 'flare'].includes(ends.entry.kind) : i === n - 1 && ['flat', 'flare'].includes(ends.exit.kind)); // (such an end is cut across the line)
  if (sided) for (let i = 0; i < n; i++) { const q = st[i]; const e = sidePoint({ ...q, da: 0 }, rec.side === 'right', nudgeAt(i)); q.ox = -e.px * beside; q.oy = -e.py * beside; }
  // such a nib goes its own way: the line's, and along its edge as it grows
  if (sided ? st.some(q => q.da) : st.some(q => q.ox || q.oy)) for (let i = 0; i < n; i++) {
    let lo = Math.max(0, i - 1); let hi = Math.min(n - 1, i + 1);
    if (st[i].corner) lo = i; else if (st[hi].corner) hi = i;
    const a = st[lo]; const b = st[hi]; const ds = b.s - a.s; const vx = b.x + b.ox - a.x - a.ox; const vy = b.y + b.oy - a.y - a.oy; const len = Math.hypot(vx, vy);
    if (ds > 1e-9 && len > ds * 0.05 && (!sided || (!square(i) && st[i].da && vx * st[i].tx + vy * st[i].ty > len * 0.4))) { st[i].vx = vx / len; st[i].vy = vy / len; st[i].dc = len / ds; } else { st[i].vx = st[i].tx; st[i].vy = st[i].ty; st[i].dc = 1; }
  }
  for (let i = 0; i < n; i++) {
    // where a flat nib runs along its own edge two corners are equally far out: a run begins with the one behind and ends with the one in front
    const q = st[i]; const nudge = nudgeAt(i);
    q.L = sidePoint(q, true, nudge); q.R = sidePoint(q, false, nudge);
  }
  return st;
};

// --- 3. the two sides -----------------------------------------------------------------------------------

const cross = (ax, ay, bx, by) => ax * by - ay * bx;
/** Points of the nib's edge at a place, between two outward directions (world, radians), clockwise from `from`. */
const edgeAt = (q, from, to) => {
  let b = to; while (b > from + 1e-9) b -= TAU; while (b < from - TAU) b += TAU;
  const c = Math.cos(q.th); const s = Math.sin(q.th);
  return edgeBetween(q.shape, from - q.th, b - q.th).map(p => ({ x: q.x + q.ox + q.a * (p.x * c - p.y * s), y: q.y + q.oy + q.a * (p.x * s + p.y * c), ...(p.corner ? { node: 'corner' } : p.joint ? { node: 'smooth' } : {}) }));
};

/**
 * One side of the stroke as a line of close points. Points that must become nodes carry `node`:
 * 'corner', 'smooth', or the direction the outline has there.
 */
const sideOf = (fr, left) => {
  const pts = []; let back = false; const key = left ? 'L' : 'R';
  const at = (q, sp) => ({ x: q.x + q.ox + sp.px, y: q.y + q.oy + sp.py, dx: sp.dx, dy: sp.dy, s: q.s });
  const way = (sp) => (sp.dx === undefined ? 'smooth' : [sp.dx, sp.dy]);
  for (let i = 0; i < fr.length; i++) {
    const q = fr[i]; const sp = q[key]; const P = at(q, sp);
    if (i) {
      const o = fr[i - 1]; const so = o[key]; const Z = pts[pts.length - 1];
      if (q.corner) {
        const turn = cross(o.tx, o.ty, q.tx, q.ty);
        if (left ? turn < 0 : turn > 0) {
          // the outside of a corner: round the nib's own edge
          const arc = left ? edgeAt(q, so.ang, sp.ang) : edgeAt(q, sp.ang, so.ang).reverse();
          const sharp = !q.shape.rx && !q.shape.ry && q.shape.core.length > 1;
          if (Math.abs(Math.sin(o.th - q.th)) > 0.03) {
            // the nib has turned with the line: its edge as it came, back to its middle, its edge as it goes (what of this is the stroke's edge is found later)
            const came = left ? edgeAt(o, so.ang, sp.ang) : edgeAt(o, sp.ang, so.ang).reverse();
            for (let k = 1; k < came.length; k++) pts.push(came[k]);
            pts.push({ x: q.x + q.ox, y: q.y + q.oy, s: q.s, jump: true }); back = true;
            for (let k = 0; k < arc.length - 1; k++) pts.push(arc[k]);
            P.node = arc[arc.length - 1].node === 'corner' ? 'corner' : [q.tx, q.ty]; pts.push(P); continue;
          }
          if (sharp) fillStep(arc, o, q, q.a * 0.6);
          Z.node = arc[0].node === 'corner' ? 'corner' : [o.tx, o.ty]; P.node = arc[arc.length - 1].node === 'corner' ? 'corner' : [q.tx, q.ty];
          if (sharp) { Z.x = arc[0].x; Z.y = arc[0].y; P.x = arc[arc.length - 1].x; P.y = arc[arc.length - 1].y; }
          for (let k = 1; k < arc.length - 1; k++) pts.push(arc[k]);
        } else { back = true; Z.jump = true; P.jump = true; if (Math.abs(Math.sin(o.th - q.th)) > 0.03) pts.push({ x: q.x + q.ox, y: q.y + q.oy, s: q.s, jump: true }); }
      } else if (so.k !== sp.k) {
        // the support point goes to another corner of the nib between these two places: find where
        let lo = 0; let kLo = so.k;
        for (let guard = 0; guard < 8 && kLo !== sp.k; guard++) {
          let a = lo; let b = 1;
          for (let it = 0; it < 14; it++) { const m = (a + b) / 2; if (sidePoint(mix(o, q, m), left).k === kLo) a = m; else b = m; }
          const qa = mix(o, q, a); const qb = mix(o, q, b); const sa = sidePoint(qa, left); const sb = sidePoint(qb, left);
          const A = at(qa, sa); const B = at(qb, sb); A.s = B.s = lerp(o.s, q.s, b);
          const wx = qb.vx ?? qb.tx; const wy = qb.vy ?? qb.ty; const along = (B.x - A.x) * wx + (B.y - A.y) * wy; const len = Math.hypot(B.x - A.x, B.y - A.y);
          if (along < 0 && len < qb.a * 0.5) A.hop = [wx, wy];
          else if (along < 0) { back = true; A.jump = true; B.jump = true; } else if (len >= qb.a * 0.5) { A.node = way(sa); B.node = way(sb); A.flat = true; }
          pts.push(A, B); kLo = sb.k; lo = b;
        }
      } else if ((P.x - Z.x) * (q.vx ?? q.tx) + (P.y - Z.y) * (q.vy ?? q.ty) < -1e-9) back = true;
    }
    pts.push(P);
  }
  // a short hop back along the stroke (the nib's thin end changing corner on a line that is not steady):
  // what lies behind the place it left is passed over, the side goes straight on
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]; if (!p.hop) continue; const [tx, ty] = p.hop; let j = i + 1;
    while (j < pts.length && j - i < 60 && !pts[j].node && !pts[j].jump && !pts[j].hop && (pts[j].x - p.x) * tx + (pts[j].y - p.y) * ty <= 0) j++;
    if (j < pts.length && (pts[j].x - p.x) * tx + (pts[j].y - p.y) * ty > 0) pts.splice(i + 1, j - i - 1);
    else if (i + 1 < pts.length) { back = true; p.jump = true; pts[i + 1].jump = true; }
  }
  return { pts, back };
};

/** A short edge of a flat nib on the outside of a corner is filled out to one corner. `arc` is changed in place. */
const fillStep = (arc, o, q, short) => {
  for (let k = 0; k + 1 < arc.length; k++) {
    const A = arc[k]; const B = arc[k + 1]; const len = dist(A, B); if (len > short || len < 1e-6) continue;
    const din = k ? unit(A.x - arc[k - 1].x, A.y - arc[k - 1].y) : { x: o.tx, y: o.ty };
    const dout = k + 2 < arc.length ? unit(arc[k + 2].x - B.x, arc[k + 2].y - B.y) : { x: q.tx, y: q.ty };
    const den = cross(din.x, din.y, dout.x, dout.y); if (Math.abs(den) < 0.2) continue;
    const al = cross(B.x - A.x, B.y - A.y, dout.x, dout.y) / den; const X = { x: A.x + din.x * al, y: A.y + din.y * al };
    const be = (B.x - X.x) * dout.x + (B.y - X.y) * dout.y;
    if (al < -1e-6 || be < -1e-6 || al > len * 4 || be > len * 4) continue;
    arc.splice(k, 2, { ...X, node: 'corner' }); if (arc.length < 2) arc.push({ ...X, node: 'corner' });
    k--;
  }
};

// What the sides are, as they were walked, is not yet the edge of the stroke: on the inside of a turn a
// side runs back on itself, and where a stroke crosses itself its sides run through its own body. What
// the nib covers is known for certain: between two neighbouring places of the walk it is the hull of
// the nib at both. So the lines are cut where they cross, the stretches that lie inside one of those
// hulls go, and what is left is chained up again: the edge of the stroke and of the holes it leaves.

/**
 * What the nib covers along the walk, to be asked about a place: between each two neighbouring places
 * of the walk it is the hull of the nib at both. The hulls are made only where a question falls.
 */
const coversOf = (fr, size, rec) => {
  const n = fr.length; const tips = new Array(n); const hulls = new Array(n); const more = []; const cuts = [];
  if (!fr.ring && n > 1) [[0, rec.ends.entry, -1], [n - 1, rec.ends.exit, 1]].forEach(([i, end, way]) => {
    if (['nib', 'taper', 'point', 'hook', 'blob'].includes(end.kind)) return;
    const q = fr[i]; const got = endShape(end, q, { x: way * q.tx, y: way * q.ty }, size); more.push(...got.more.map(pts => ({ pts }))); if (got.cut) cuts.push({ s: q.s, far: cutReach(fr, i, way, got.cut), at: got.cut[0], n: got.cut[1] });
  });
  const tipAt = (i) => { if (!tips[i]) { let t = tipOf(fr[i], 0.15); cuts.forEach((c) => { if (Math.abs(fr[i].s - c.s) <= c.far) t = clipTo(t, c.at, c.n); }); tips[i] = t; } return tips[i]; };
  // (two places on one spot are a corner of the line: there the nib covers its shape at each, not what lies between two shapes; one that stands beside the line goes round the corner)
  const beside = rec.side !== 'both';
  const hullAt = (i) => { if (!hulls[i]) { const pts = fr[i + 1].s === fr[i].s && !beside ? hullOf(tipAt(i + 1)) : hullOf([...tipAt(i), ...tipAt(i + 1)]); hulls[i] = { pts }; } return hulls[i]; };
  const within = (p, l, eps) => { if (l.length < 3) return false; for (let i = 0, j = l.length - 1; i < l.length; j = i++) { const u = l[j]; const v = l[i]; const ex = v.x - u.x; const ey = v.y - u.y; if (ex * (p.y - u.y) - ey * (p.x - u.x) < eps * Math.sqrt(ex * ex + ey * ey)) return false; } return true; };
  /** Whether a place lies inside what the nib covers, by more than `eps`. */
  return (p, eps) => {
    for (let i = 0; i + 1 < n; i++) {
      const q = fr[i]; const o = fr[i + 1]; const far = Math.max(q.a, o.a) * 1.45 + (o.s - q.s) + Math.hypot(o.ox - q.ox, o.oy - q.oy);
      const dx = p.x - q.x - q.ox; const dy = p.y - q.y - q.oy; if (dx * dx + dy * dy > far * far) continue;
      if (within(p, hullAt(i).pts, eps)) return true;
    }
    return more.some(m => within(p, m.pts, eps));
  };
};
/** A closed line without points that lie on one spot (what the one that goes said of itself is kept). */
const dense = (pts) => {
  const out = [];
  pts.forEach((p) => { if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return; const z = out[out.length - 1]; if (z && Math.abs(z.x - p.x) < 1e-6 && Math.abs(z.y - p.y) < 1e-6) { if (p.node && z.node !== 'corner') z.node = p.node; if (p.jump) z.jump = true; if (p.endL) z.endL = true; if (p.endR) z.endR = true; } else out.push(p); });
  while (out.length > 1 && Math.abs(out[0].x - out[out.length - 1].x) < 1e-6 && Math.abs(out[0].y - out[out.length - 1].y) < 1e-6) { const p = out.pop(); if (p.node && out[0].node !== 'corner') out[0].node = p.node; }
  return out;
};

/** A closed line without spikes: where it runs back along itself (no further than `slack` from where it came), the tip of that is cut off. */
const unspiked = (pts, slack = 0.6) => {
  const spike = (a, b, c) => { const ux = b.x - a.x; const uy = b.y - a.y; const vx = c.x - b.x; const vy = c.y - b.y; const lu = Math.hypot(ux, uy); const lv = Math.hypot(vx, vy); return lu > 1e-9 && lv > 1e-9 && ux * vx + uy * vy < -0.9 * lu * lv && Math.abs(ux * vy - uy * vx) / Math.max(lu, lv) < slack; };
  const out = [];
  pts.forEach((p) => { out.push(p); while (out.length > 2 && spike(out[out.length - 3], out[out.length - 2], out[out.length - 1])) out.splice(out.length - 2, 1); });
  for (let guard = 0; guard < pts.length && out.length > 3; guard++) {
    const n = out.length;
    if (spike(out[n - 2], out[n - 1], out[0])) out.pop(); else if (spike(out[n - 1], out[0], out[1])) out.shift(); else break;
  }
  return out;
};

/**
 * The edge of what closed lines enclose, where the lines cross themselves and each other.
 * @param lines  closed lines of points, each with the stroke on its right
 * @param covers  gives what the nib covers (`coversOf`); asked for only where lines cross
 * @returns loops of points (an outer edge runs clockwise, a hole's the other way), or null where the pieces do not chain
 */
const edgeOf = (given, covers, size, eps = 0.25) => {
  const lines = given;
  // (the boxes are kept along the longer way of the lines, so that few of them lie over each other)
  let bx0 = Infinity; let bx1 = -Infinity; let by0 = Infinity; let by1 = -Infinity; lines.forEach(l => l.forEach((p) => { if (p.x < bx0) bx0 = p.x; if (p.x > bx1) bx1 = p.x; if (p.y < by0) by0 = p.y; if (p.y > by1) by1 = p.y; }));
  const X = bx1 - bx0 >= by1 - by0 ? 'x' : 'y'; const Y = X === 'x' ? 'y' : 'x';
  const segs = lines.map((l, c) => l.map((a, i) => { const b = l[(i + 1) % l.length]; return { a, b, c, i, x0: Math.min(a[X], b[X]), x1: Math.max(a[X], b[X]), y0: Math.min(a[Y], b[Y]), y1: Math.max(a[Y], b[Y]), cuts: null }; }));
  const all = segs.flat().sort((p, q) => p.x0 - q.x0); let found = 0;
  for (let u = 0; u < all.length; u++) {
    const A = all[u];
    for (let v = u + 1; v < all.length; v++) {
      const B = all[v]; if (B.x0 > A.x1) break;
      if (B.y0 > A.y1 || B.y1 < A.y0) continue;
      if (A.c === B.c) { const d = Math.abs(A.i - B.i); if (d === 1 || d === lines[A.c].length - 1) continue; }
      const rx = A.b.x - A.a.x; const ry = A.b.y - A.a.y; const sx = B.b.x - B.a.x; const sy = B.b.y - B.a.y; const den = rx * sy - ry * sx; if (Math.abs(den) < 1e-12) continue;
      const t = ((B.a.x - A.a.x) * sy - (B.a.y - A.a.y) * sx) / den; const w = ((B.a.x - A.a.x) * ry - (B.a.y - A.a.y) * rx) / den;
      if (t < 0 || t >= 1 || w < 0 || w >= 1) continue;
      const node = { x: A.a.x + rx * t, y: A.a.y + ry * t, at: [null, null] };
      (A.cuts ||= []).push({ t, node, k: 0 }); (B.cuts ||= []).push({ t: w, node, k: 1 }); found++;
    }
  }
  // (a side is not the nib's edge to a hair where the nib turns or grows: only what lies deeper than `deep` is surely covered)
  const deep = Math.max(0.6, size * 0.012);
  const wholeDead = (l, cv) => { let n = 0; for (let k = 0; k < 5; k++) { const i = Math.floor((l.length * (k + 0.5)) / 5); const a = l[i]; const b = l[(i + 1) % l.length]; if (cv({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, deep)) n++; } return n > 2; };
  if (!found) { if (lines.length === 1) return lines; const cv = covers(); return lines.filter(l => !wholeDead(l, cv)); }
  // each line as its points and crossings in order; a stretch runs from one crossing to the next
  const items = segs.map(ss => ss.flatMap((sg) => { const out = [{ p: sg.a }]; if (sg.cuts) sg.cuts.sort((p, q) => p.t - q.t).forEach((cu) => { out.push({ p: sg.a, node: cu.node, k: cu.k }); }); return out; }));
  const cv = covers(); const stretches = [];
  items.forEach((its, c) => {
    const xs = its.flatMap((it, i) => (it.node ? [i] : [])); const n = its.length;
    if (!xs.length) { const l = lines[c]; if (!wholeDead(l, cv)) stretches.push({ c, pts: l, alive: true, whole: true }); return; }
    xs.forEach((i0, k) => {
      const i1 = xs[(k + 1) % xs.length]; const span = ((i1 - i0 + n) % n) || n; const pts = [];
      for (let j = 0; j <= span; j++) { const it = its[(i0 + j) % n]; pts.push(it.node ? it.node : it.p); }
      // alive where most of a few places along it are not covered (a short stretch cannot lie deep: it is asked more exactly)
      let sum = 0; let lens = [0]; for (let j = 1; j < pts.length; j++) { sum += dist(pts[j], pts[j - 1]); lens.push(sum); }
      const placeAt = (d) => { let j = 1; while (j < pts.length - 1 && lens[j] < d) j++; const e = lens[j] - lens[j - 1]; const t = e > 0 ? (d - lens[j - 1]) / e : 0; return { x: lerp(pts[j - 1].x, pts[j].x, t), y: lerp(pts[j - 1].y, pts[j].y, t) }; };
      const by = clamp(sum * 0.05, eps, deep);
      const votes = (sum < 2 ? [0.5] : sum < 12 ? [0.15, 0.5, 0.85] : [0.1, 0.3, 0.5, 0.7, 0.9]).map(v => (cv(placeAt(sum * v), by) ? 0 : 1)); const alive = votes.reduce((p, q) => p + q, 0) * 2 > votes.length;
      const st = { c, pts, alive, from: its[i0], to: its[i1 % n], len: sum, used: false }; stretches.push(st);
      its[i0].node.at[its[i0].k] = { ...(its[i0].node.at[its[i0].k] || {}), out: st }; its[i1 % n].node.at[its[i1 % n].k] = { ...(its[i1 % n].node.at[its[i1 % n].k] || {}), in: st };
    });
  });
  // chains: from each stretch on at the crossing it ends in, by the other line's way out where that is alive, else straight on
  const loops = []; const order = [...stretches].sort((p, q) => (q.len || 0) - (p.len || 0)); const bridge = Math.max(4, size * 0.12);
  for (const first of order) {
    if (!first.alive || first.used) continue;
    if (first.whole) { loops.push(first.pts); continue; }
    const chain = []; let cur = first; let lost = false; let dropped = [];
    for (let guard = 0; guard < stretches.length + 2; guard++) {
      cur.used = true; cur.place = chain.length; cur.chain = first; chain.push(cur);
      const end = cur.to.node; const other = end.at[1 - cur.to.k]?.out; const own = end.at[cur.to.k]?.out;
      let next = other?.alive ? other : own?.alive ? own : null;
      // (a few units that were judged covered, where the edge goes on just beyond them: a judgement too fine at a place where three lines meet)
      if (!next) next = [own, other].find(st => st && !st.used && st.len < bridge && st.to.node.at.some(w => w?.out && w.out.alive && (!w.out.used || w.out === first))) || null;
      if (!next) { lost = true; break; }
      if (next.used) { if (next.chain === first) dropped = chain.splice(0, next.place); else lost = true; break; } // (back on itself further on: what led there is no part of the loop)
      cur = next;
    }
    const long = chain.reduce((s, st) => s + st.len, 0);
    if (lost) { if (long > size * 1.5) return null; continue; }
    if (dropped.reduce((s, st) => s + st.len, 0) > size * 1.5) return null; // (a long way that led into a loop is the edge of something too: a counter, not a crumb)
    const loop = [];
    chain.forEach((st, i) => {
      const before = chain[(i - 1 + chain.length) % chain.length]; const node = st.from.node; const X = { x: node.x, y: node.y, s: st.from.p.s, g: st.from.p.g };
      // the crossing itself: a corner where the edge goes over to the other line, unless it hardly turns there
      if (node.at[st.from.k].in !== before) {
        const o = before.pts[before.pts.length - 2]; const u1 = unit(X.x - o.x, X.y - o.y); const u2 = unit(st.pts[1].x - X.x, st.pts[1].y - X.y);
        if (!(u1.x * u2.x + u1.y * u2.y > 0.92)) { X.node = 'corner'; const gone = node.at[1 - st.from.k].out; if (gone && !gone.alive && gone.to.node === node && !gone.pts.some(p => p.jump || p.node === 'corner')) X.tight = true; }
      }
      loop.push(X); for (let j = 1; j < st.pts.length - 1; j++) loop.push(st.pts[j]);
    });
    const clean = unspiked(loop); if (clean.length > 2) loops.push(clean);
  }
  return loops;
};

/** The corners left by too tight a curve, rounded with about the radius `rad`. */
const roundTight = (pts, rad) => {
  let out = pts;
  for (let i = 1; i + 1 < out.length; i++) {
    if (!out[i].tight) continue;
    const X = out[i]; let a = i - 1; let b = i + 1;
    const d1 = unit(X.x - out[a].x, X.y - out[a].y); const d2 = unit(out[b].x - X.x, out[b].y - X.y);
    const half = Math.acos(clamp(d1.x * d2.x + d1.y * d2.y, -1, 1)) / 2; const reach = Math.min(rad * Math.tan(half), rad * 3);
    if (!(reach > 0.75)) { delete X.tight; continue; }
    let la = dist(X, out[a]); while (a > 0 && la < reach && !out[a].node) { la += dist(out[a], out[a - 1]); a--; }
    let lb = dist(X, out[b]); while (b < out.length - 1 && lb < reach && !out[b].node) { lb += dist(out[b], out[b + 1]); b++; }
    const A = out[a]; const B = out[b]; const way = unit(B.x - A.x, B.y - A.y);
    const mid = [0.25, 0.5, 0.75].map((t) => { const u = 1 - t; return { x: u * u * A.x + 2 * u * t * X.x + t * t * B.x, y: u * u * A.y + 2 * u * t * X.y + t * t * B.y, s: X.s, ...(t === 0.5 ? { node: [way.x, way.y] } : {}) }; });
    out = [...out.slice(0, a + 1), ...mid, ...out.slice(b)]; i = a + 3;
  }
  return out;
};

// --- 4. the ends ----------------------------------------------------------------------------------------

/** Cut a side at the line through `c` across `nc` (what lies on the side `nc` points to goes); a side that stops short is drawn on to the line. False where more than `most` of it would go: the line bends away beside a cut that runs nearly along it. */
const cutSide = (pts, c, nc, T, most) => {
  const over = (p) => (p.x - c.x) * nc.x + (p.y - c.y) * nc.y;
  let j = pts.length - 1; const end = pts[j];
  if (over(end) <= 0) { const k = -over(end) / Math.max(0.2, T.x * nc.x + T.y * nc.y); pts.push({ x: end.x + T.x * k, y: end.y + T.y * k, s: end.s, node: 'corner' }); delete end.node; return true; }
  let gone = 0; while (j > 1 && over(pts[j - 1]) > 0) { gone += dist(pts[j], pts[j - 1]); if (gone > most) return false; j--; }
  const a = pts[j - 1]; const b = pts[j]; const da = over(a); const db = over(b); const t = da === db ? 0 : clamp(-da / (db - da), 0, 1);
  pts.length = j; pts.push({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), s: a.s, node: 'corner' });
  return true;
};
/** Shorten a side to where it leaves a circle round its end. False where all of it lies in the circle, or its end does not (a flat nib nearly along the stroke reaches out of a small ball). */
const leaveCircle = (pts, c, rad) => {
  let j = pts.length - 1; if (dist(pts[j], c) > rad + 0.5) return false;
  while (j > 1 && dist(pts[j - 1], c) <= rad) j--;
  if (j === 1 && dist(pts[0], c) <= rad) return false;
  const a = pts[j - 1]; const b = pts[j]; let lo = 0; let hi = 1;
  for (let it = 0; it < 20; it++) { const m = (lo + hi) / 2; if (Math.hypot(lerp(a.x, b.x, m) - c.x, lerp(a.y, b.y, m) - c.y) <= rad) hi = m; else lo = m; }
  pts.length = j; pts.push({ x: lerp(a.x, b.x, hi), y: lerp(a.y, b.y, hi), s: a.s, node: 'corner' });
  return true;
};

/** How an end is cut aslant: `u` the way of the cut, `nc` across it and out of the stroke. `T`: the way out of the stroke. */
const cutWay = (end, q, T) => {
  const outwards = (u) => { const nc = { x: -u.y, y: u.x }; return nc.x * T.x + nc.y * T.y < 0 ? { x: -nc.x, y: -nc.y } : nc; };
  const deg = end.angle ?? q.th / RAD; let u = { x: Math.cos(deg * RAD), y: Math.sin(deg * RAD) }; let nc = outwards(u);
  // a cut that runs nearly along the stroke would have no end: turn it to 20° off
  if (nc.x * T.x + nc.y * T.y < 0.34) { const side = Math.sign(cross(T.x, T.y, u.x, u.y)) || 1; const w = 20 * RAD * side; u = { x: T.x * Math.cos(w) - T.y * Math.sin(w), y: T.x * Math.sin(w) + T.y * Math.cos(w) }; nc = outwards(u); }
  return { u, nc };
};

/**
 * Close one end. `A` is the side the outline arrives on and `B` the side it leaves on, both
 * running towards this end; `q` the last place, `T` the way out of the stroke there. Gives the
 * points between the two sides' ends and may shorten the sides; null where the end cannot be closed so.
 */
const capOf = (end, q, T, A, B, sa, sb, size) => {
  const a = A[A.length - 1]; const b = B[B.length - 1]; const c = { x: q.x + q.ox, y: q.y + q.oy }; const kind = end.kind;
  const tiny = q.a < Math.max(2.3, size * 0.035) || dist(a, b) < 2.6;
  if (tiny && kind !== 'ball') {
    // a tip: one point where the two sides meet
    A.pop(); B.pop(); const reach = Math.min(q.a, 3);
    return [{ x: (a.x + b.x) / 2 + T.x * reach * 0.6, y: (a.y + b.y) / 2 + T.y * reach * 0.6, node: 'corner' }];
  }
  if (kind === 'flat' || kind === 'flare') { a.node = 'corner'; b.node = 'corner'; return []; }
  if (kind === 'cut') {
    const { nc } = cutWay(end, q, T);
    return cutSide(A, c, nc, T, q.a * 4) && cutSide(B, c, nc, T, q.a * 4) ? [] : null;
  }
  if (kind === 'ball') {
    const rad = (end.size || 1.6) * Math.max(dist(a, b) / 2, 1.5);
    if (rad > 2 && leaveCircle(A, c, rad) && leaveCircle(B, c, rad)) {
      const p = A[A.length - 1]; const z = B[B.length - 1]; const from = Math.atan2(p.y - c.y, p.x - c.x); let to = Math.atan2(z.y - c.y, z.x - c.x);
      while (to > from) to -= TAU; const m = Math.max(6, Math.ceil((from - to) / 0.2)); const out = [];
      for (let i = 1; i < m; i++) { const w = from + ((to - from) * i) / m; out.push({ x: c.x + rad * Math.cos(w), y: c.y + rad * Math.sin(w) }); }
      return out;
    }
    if (rad > 2) return null; // (the ball covers all of one side of a short stroke, or a side runs out of it: the pieces are joined instead)
  }
  if (kind === 'round' && (q.shape.core.length > 1 || Math.abs(q.shape.rx - q.shape.ry) > 0.02)) {
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; const rad = dist(a, b) / 2; const from = Math.atan2(a.y - mid.y, a.x - mid.x); const out = [];
    const sq = Math.abs((a.x - b.x) * T.x + (a.y - b.y) * T.y) < rad * 0.2;
    a.node = sq ? [T.x, T.y] : 'corner'; b.node = sq ? [T.x, T.y] : 'corner';
    for (let i = 1; i < 12; i++) { const w = from - (Math.PI * i) / 12; out.push({ x: mid.x + rad * Math.cos(w), y: mid.y + rad * Math.sin(w) }); }
    return out;
  }
  // the nib's own edge
  const arc = edgeAt(q, sa.ang, sb.ang); const first = arc[0]; const last = arc[arc.length - 1];
  a.node = first.node === 'corner' ? 'corner' : sa.dx === undefined ? 'smooth' : [sa.dx, sa.dy]; b.node = last.node === 'corner' ? 'corner' : sb.dx === undefined ? 'smooth' : [sb.dx, sb.dy];
  return arc.slice(1, -1);
};

// --- 5. from a line of points with nodes to a contour ---------------------------------------------------

const cubicTurns = (p0, p1, p2, p3) => {
  const a = -p0 + 3 * p1 - 3 * p2 + p3; const b = 2 * (p0 - 2 * p1 + p2); const c = p1 - p0; const out = [];
  if (Math.abs(a) < 1e-9) { if (Math.abs(b) > 1e-9) out.push(-c / b); } else { const d = b * b - 4 * a * c; if (d >= 0) { const q = Math.sqrt(d); out.push((-b + q) / (2 * a), (-b - q) / (2 * a)); } }
  return out.filter(t => t > 0.02 && t < 0.98);
};

const pathLength = (pts) => { let sum = 0; for (let i = 1; i < pts.length; i++) sum += dist(pts[i], pts[i - 1]); return sum; };
/** A cubic cut where it turns round well inside itself, so every extreme has a point. */
const atTurns = (P) => {
  if (P.length !== 4) return [P];
  const ts = [...cubicTurns(P[0].x, P[1].x, P[2].x, P[3].x), ...cubicTurns(P[0].y, P[1].y, P[2].y, P[3].y)].filter(t => t > 0.2 && t < 0.8).sort((a, b) => a - b);
  if (!ts.length) return [P];
  const t = ts[0]; const mid = (a, b) => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) });
  const a = mid(P[0], P[1]); const b = mid(P[1], P[2]); const c = mid(P[2], P[3]); const d = mid(a, b); const e = mid(b, c); const m = mid(d, e);
  return [[P[0], a, d, m], ...(ts.length > 1 ? atTurns([m, e, c, P[3]]) : [[m, e, c, P[3]]])];
};

/**
 * A closed line of close points as a contour: a point at each `node`, at the extremes between
 * them, and one cubic from each to the next (more only where one strays too far).
 */
export const fitMarked = (loop, tolerance = 1.5, size = 0) => {
  const pts = [];
  const merge = (z, p) => { if (p.node && z.node !== 'corner') z.node = p.node; };
  loop.forEach((p) => { if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return; const z = pts[pts.length - 1]; if (z && Math.abs(z.x - p.x) < 0.05 && Math.abs(z.y - p.y) < 0.05) merge(z, p); else pts.push({ ...p }); });
  while (pts.length > 1 && Math.abs(pts[0].x - pts[pts.length - 1].x) < 0.05 && Math.abs(pts[0].y - pts[pts.length - 1].y) < 0.05) merge(pts[0], pts.pop());
  let n = pts.length; if (n < 3) return null;
  // a smooth node runs the way its two neighbours lie
  pts.forEach((p, i) => { if (p.node === 'smooth') { const a = pts[(i - 1 + n) % n]; const b = pts[(i + 1) % n]; const d = unit(b.x - a.x, b.y - a.y); p.node = [d.x, d.y]; } });
  let nodes = pts.flatMap((p, i) => (p.node ? [i] : []));
  // nodes that whole units would put on one spot are one node (a corner wins)
  for (let k = 0; k < nodes.length && nodes.length > 1;) {
    const i = nodes[k]; const j = nodes[(k + 1) % nodes.length]; const a = pts[i]; const b = pts[j];
    // (a corner of the nib rounded so little that it is no curve: the corner is where the two ways meet)
    let X = null;
    if (i !== j && Array.isArray(a.node) && Array.isArray(b.node) && dist(a, b) < 7) {
      const da = unit(a.node[0], a.node[1]); const db = unit(b.node[0], b.node[1]); const den = cross(da.x, da.y, db.x, db.y);
      // (… or turns so little that the corner lies within half a unit of the curve)
      if (Math.abs(den) > 0.2) { const t = cross(b.x - a.x, b.y - a.y, db.x, db.y) / den; X = { x: a.x + da.x * t, y: a.y + da.y * t }; const off = Math.hypot(X.x - (a.x + b.x) / 2, X.y - (a.y + b.y) / 2) / 2; if (!(t > 0 && ((dist(a, b) < 3.6 && dist(X, a) < 2.6 && dist(X, b) < 2.6) || (off < 0.55 && dist(X, a) < 4.5 && dist(X, b) < 4.5)))) X = null; }
    }
    if (i === j || ((j - i + n) % n) > 8 || (!X && (Math.abs(a.x - b.x) > 1.6 || Math.abs(a.y - b.y) > 1.6))) { k++; continue; }
    const gone = a.node === 'corner' && b.node !== 'corner' ? j : a.node !== 'corner' && b.node === 'corner' ? i : j;
    if (a.node !== 'corner' && b.node !== 'corner') { if (X) { a.x = X.x; a.y = X.y; } a.node = 'corner'; }
    // what lay between the two goes with the one that goes
    for (let v = gone === j ? (i + 1) % n : i; v !== (gone === j ? (j + 1) % n : j); v = (v + 1) % n) pts[v].gone = true;
    delete pts[gone].node; delete pts[gone].flat; nodes = nodes.filter(v => v !== gone);
  }
  if (pts.some(p => p.gone)) { const live = pts.filter(p => !p.gone); if (live.length < 3) return null; pts.length = 0; pts.push(...live); n = pts.length; nodes = pts.flatMap((p, i) => (p.node ? [i] : [])); }
  if (!nodes.length) { let top = 0; pts.forEach((p, i) => { if (p.y > pts[top].y) top = i; }); pts[top].node = [1, 0]; nodes = [top]; }
  const out = []; const far = size ? clamp(size * 0.028, tolerance * 0.5, tolerance * 1.5) : tolerance * 1.5; const small = Math.max(8, size * 0.125); const near = Math.max(tolerance * 3, size * 0.06);
  const on = (p, smooth) => out.push({ x: r(p.x), y: r(p.y), on: true, ...(smooth ? { smooth: true } : {}) });
  const dirAt = (run, i, step) => {
    const p = run[i]; const m = run.length - 1; const o = run[clamp(i + step * Math.min(2, m), 0, m)]; const cx = o.x - p.x; const cy = o.y - p.y;
    let d = null; const next = run[i + step];
    if (Array.isArray(p.node)) d = unit(p.node[0], p.node[1]);
    else if (p.dx !== undefined && next && next.dx !== undefined && p.g === next.g) d = unit(p.dx, p.dy);
    if (!d || (!d.x && !d.y)) { const q = run[i + step]; return unit(q.x - p.x, q.y - p.y); }
    return d.x * cx + d.y * cy < 0 ? { x: -d.x, y: -d.y } : d;
  };
  nodes.forEach((from, k) => {
    const to = nodes[(k + 1) % nodes.length]; const span = ((to - from + n) % n) || n;
    const run = Array.from({ length: span + 1 }, (_, i) => pts[(from + i) % n]); const m = span;
    on(run[0], run[0].node !== 'corner');
    // (`flat` says the next point is reached in a straight line: where that point has gone the line has to bear it out)
    if (m === 1 || straight(run, run[0].flat ? tolerance : tolerance * 0.25)) return;
    // an extreme right beside a node is that node's own business: a piece a few units long helps nobody
    const little = dist(run[0], run[m]) < small && pathLength(run) < small * 1.6; // (a few units of arc get no point at their extreme)
    const ex = little ? [] : extremesIn(run, tolerance).filter(e => dist(run[e.i], run[0]) > near && dist(run[e.i], run[m]) > near); const stops = [0, ...ex.map(e => e.i), m];
    const axis = (e, sign) => { const a = run[e.i - 2]; const b = run[e.i + 2]; return e.axis === 'x' ? { x: 0, y: sign * (Math.sign(b.y - a.y) || 1) } : { x: sign * (Math.sign(b.x - a.x) || 1), y: 0 }; };
    for (let j = 0; j + 1 < stops.length; j++) {
      const sub = run.slice(stops[j], stops[j + 1] + 1);
      const t1 = j ? axis(ex[j - 1], 1) : dirAt(run, 0, 1); const t2 = j + 2 < stops.length ? axis(ex[j], -1) : dirAt(run, m, -1);
      let made = fitOne(sub, t1, t2, tolerance); made = made.far > far && sub.length > 6 ? fitRun(sub, t1, t2, Math.max(tolerance, far * 0.6)) : [made.piece];
      (little || (dist(sub[0], sub[sub.length - 1]) < small && pathLength(sub) < small * 1.6) ? made : made.flatMap(atTurns)).forEach((P, i) => {
        if (i || j) on(P[0], true);
        if (P.length === 4) out.push({ x: r(P[1].x), y: r(P[1].y), on: false, cubic: true }, { x: r(P[2].x), y: r(P[2].y), on: false, cubic: true });
      });
    }
  });
  return tidy(out);
};

/** Pieces that whole units have shrunk to nothing go; a curve that just overshoots its end is held to it, so no extreme lies between two points. */
const tidy = (c) => {
  let pts = c;
  for (let i = 0; i < pts.length && pts.length > 3;) {
    const n = pts.length; const p = pts[i]; if (!p.on) { i++; continue; }
    const next = pts[(i + 1) % n]; const end = next.on ? next : pts[(i + 3) % n];
    if (end !== p && end.x === p.x && end.y === p.y) { const drop = new Set(next.on ? [(i + 1) % n] : [(i + 1) % n, (i + 2) % n, (i + 3) % n]); const corner = !p.smooth || !end.smooth; pts = pts.filter((_, k) => !drop.has(k)); if (corner) delete p.smooth; continue; }
    i++;
  }
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const p = pts[i]; const h1 = pts[(i + 1) % n]; if (!p.on || h1.on) continue; const h2 = pts[(i + 2) % n]; const e = pts[(i + 3) % n];
    if (h1.x === p.x && h1.y === p.y && h2.x === e.x && h2.y === e.y) { h1.gone = true; h2.gone = true; continue; }
    ['x', 'y'].forEach((ax) => {
      cubicTurns(p[ax], h1[ax], h2[ax], e[ax]).forEach((t) => { if (t < 0.2) h1[ax] = p[ax]; else if (t > 0.8) h2[ax] = e[ax]; });
    });
  }
  pts = pts.filter(p => !p.gone);
  // a curve that is a straight line is one, and a point in the middle of a straight line is none
  const onLine = (p, a, b) => fromChord(p, a, b) <= 0.5 && (p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y) >= 0 && (p.x - b.x) * (a.x - b.x) + (p.y - b.y) * (a.y - b.y) >= 0;
  for (let i = 0; i < pts.length; i++) {
    const m = pts.length; const p = pts[i]; const h1 = pts[(i + 1) % m]; if (!p.on || h1.on) continue; const h2 = pts[(i + 2) % m]; const e = pts[(i + 3) % m];
    if (onLine(h1, p, e) && onLine(h2, p, e)) { h1.gone = true; h2.gone = true; }
  }
  pts = pts.filter(p => !p.gone);
  for (let i = 0; i < pts.length && pts.length > 4;) {
    const m = pts.length; const a = pts[(i - 1 + m) % m]; const p = pts[i]; const b = pts[(i + 1) % m];
    if (a.on && p.on && b.on && a !== b && (a.x !== b.x || a.y !== b.y) && onLine(p, a, b)) { pts.splice(i, 1); if (i > 0) i--; continue; }
    i++;
  }
  // long sides one unit off level or upright are made so
  pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; if (!p.on || !q.on) return; const dx = Math.abs(p.x - q.x); const dy = Math.abs(p.y - q.y); if (dy === 1 && dx > 60) q.y = p.y; else if (dx === 1 && dy > 60) q.x = p.x; });
  return pts.filter(p => p.on).length >= 2 && pts.length >= 3 ? pts : null;
};

/** A contour as short straight stretches. */
const flat = (c, per = 6) => {
  const out = []; const n = c.length; const first = c.findIndex(p => p.on); if (first < 0) return out;
  for (let k = 0; k < n;) {
    const p = c[(first + k) % n]; const q = c[(first + k + 1) % n]; out.push(p);
    if (q.on) { k++; continue; }
    const h2 = c[(first + k + 2) % n]; const e = c[(first + k + 3) % n];
    for (let j = 1; j < per; j++) { const t = j / per; const u = 1 - t; out.push({ x: u * u * u * p.x + 3 * u * u * t * q.x + 3 * u * t * t * h2.x + t * t * t * e.x, y: u * u * u * p.y + 3 * u * u * t * q.y + 3 * u * t * t * h2.y + t * t * t * e.y }); }
    k += 3;
  }
  return out;
};
const areaOf = (l) => { let a = 0; for (let i = 0; i < l.length; i++) { const p = l[i]; const q = l[(i + 1) % l.length]; a += p.x * q.y - q.x * p.y; } return a / 2; };
/** Whether a closed line of points never runs across itself. */
export const isSimple = (l) => {
  const n = l.length; const side = (a, b, p) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
  // (the stretches in order of their left ends: only those that overlap along x are looked at together)
  const segs = l.map((a, i) => { const b = l[(i + 1) % n]; return { a, b, i, x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), y0: Math.min(a.y, b.y), y1: Math.max(a.y, b.y) }; }).sort((p, q) => p.x0 - q.x0);
  for (let u = 0; u < n; u++) {
    const s = segs[u];
    for (let v = u + 1; v < n && segs[v].x0 <= s.x1; v++) {
      const t = segs[v]; const gap = Math.abs(s.i - t.i);
      if (gap < 2 || gap === n - 1 || t.y0 > s.y1 || t.y1 < s.y0) continue;
      if (side(s.a, s.b, t.a) * side(s.a, s.b, t.b) < 0 && side(t.a, t.b, s.a) * side(t.a, t.b, s.b) < 0) return false;
    }
  }
  return true;
};

const inside = (p, l) => { let in1 = false; for (let i = 0, j = l.length - 1; i < l.length; j = i++) { const a = l[i]; const b = l[j]; if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) in1 = !in1; } return in1; };

// --- the whole stroke -------------------------------------------------------------------------------------

/** The line a brush paints along, steadied; null for a dot. */
const lineOf = (points, size, steadyBy) => {
  const given = points.filter((p, i) => i === 0 || dist(p, points[i - 1]) > 1e-6); if (!given.length) return null;
  const line = steadyBy && given.length > 2 ? steady(given, steadyBy) : given; let total = 0; for (let i = 1; i < line.length; i++) total += dist(line[i], line[i - 1]);
  return total < Math.max(1, size * 0.04) ? { dot: given[0] } : { line, total, ...(steadyBy && isModelled(given) ? { shook: shakeOf(given, line) } : {}) };
};

/** How much a hand shook: how far its places lie from the line made of them, on the whole. */
const shakeOf = (given, line) => {
  let sum = 0; let j = 0;
  given.forEach((p) => { let best = Infinity; for (let k = j; k + 1 < line.length && k < j + 40; k++) { const d = fromChord(p, line[k], line[k + 1]); if (d < best) { best = d; j = k; } } sum += best * best; });
  return Math.sqrt(sum / given.length);
};
/** How far the skeleton may stray for a stroke this wide by a hand that shook so: up to a twentieth of the width. */
const looseFor = (got, size, tolerance) => (got.shook > 0 ? clamp(got.shook * 3.5, tolerance, Math.max(tolerance, size * 0.055)) : tolerance);

/** A hook at an end: the line runs on in a small curl. An end may also run on straight (`out`). */
const withHooks = (line, size, ends) => {
  let out = line;
  [['exit', 1], ['entry', -1]].forEach(([key, way]) => {
    const e = ends[key]; if (e.kind !== 'hook' && !e.out) return;
    const l = way > 0 ? out : [...out].reverse();
    if (e.kind !== 'hook') { const z = l[l.length - 1]; const o = l[l.length - 2]; const T = unit(z.x - o.x, z.y - o.y); const more = { x: z.x + T.x * e.out * size, y: z.y + T.y * e.out * size }; out = way > 0 ? [...l, more] : [...l, more].reverse(); return; } const z = l[l.length - 1]; let k = l.length - 2; while (k > 0 && dist(l[k], z) < Math.max(2, size * 0.2)) k--;
    const T = unit(z.x - l[k].x, z.y - l[k].y); const rad = Math.max(2, (e.length || 0.6) * size * 0.5); const turn = (e.angle ?? 120) * RAD * way; const m = 8; const more = [];
    // a curl of radius `rad`: positive turns to the left of the way the stroke was written
    const side = Math.sign(turn) || 1; const cx = z.x - side * T.y * rad; const cy = z.y + side * T.x * rad; const a0 = Math.atan2(z.y - cy, z.x - cx);
    for (let i = 1; i <= m; i++) { const w = a0 + (turn * i) / m; more.push({ x: cx + rad * Math.cos(w), y: cy + rad * Math.sin(w) }); }
    out = way > 0 ? [...l, ...more] : [...l, ...more].reverse();
  });
  return out;
};

const walk = (line, size, rec, opts, tine) => {
  const pieces = fitSkeleton(line, opts.tolerance, opts.loose); if (!pieces.length) return null;
  let total = 0; for (let i = 1; i < line.length; i++) total += dist(line[i], line[i - 1]);
  const step = Math.max(clamp(size * 0.1, 1.5, 12), total / 360);
  const st = stationsOf(pieces, step); if (st.length < 2) return null;
  // a ring: the line ends where it began, running the same way
  const a = st[0]; const z = st[st.length - 1];
  const ring = dist(a, z) < Math.max(1, opts.tolerance) && total > size * 2 && a.tx * z.tx + a.ty * z.ty > 0.85 && !endLengths(rec.ends) && !['hook', 'ball'].includes(rec.ends.entry.kind) && !['hook', 'ball'].includes(rec.ends.exit.kind);
  if (ring) { const T = unit(a.tx + z.tx, a.ty + z.ty); a.tx = z.tx = T.x; a.ty = z.ty = T.y; z.x = a.x; z.y = a.y; }
  const fr = framesOf(st, size, rec, { raw: opts.raw, nibs: opts.nibs, usual: opts.usual, tine, ring, beside: opts.beside });
  fr.ring = ring && Math.abs(a.a - z.a) < a.a * 0.03 && Math.abs(a.thin - z.thin) < 0.02 && Math.abs(Math.sin(a.th - z.th)) < 0.03;
  if (ring && !fr.ring) { a.L = sidePoint(a, true, -0.01); a.R = sidePoint(a, false, -0.01); z.L = sidePoint(z, true, 0.01); z.R = sidePoint(z, false, 0.01); }
  return fr;
};

const hash = (n, seed) => { const v = Math.sin(n * 127.1 + seed * 311.7) * 43758.5453; return v - Math.floor(v); };


/** Paper grain: small chips taken out of a side at a few places, each three corners. At most ten to a side, whatever its length. */
const chipped = (pts, left, rec, size, seed) => {
  const s = [0]; for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + dist(pts[i], pts[i - 1]));
  const total = s[s.length - 1]; const gap = Math.max(rec.grain * size, total / 10); const n = Math.floor(total / gap); if (n < 1) return pts;
  const at = (d) => { let k = 1; while (k < s.length - 1 && s[k] < d) k++; const t = (d - s[k - 1]) / (s[k] - s[k - 1] || 1); return { x: lerp(pts[k - 1].x, pts[k].x, t), y: lerp(pts[k - 1].y, pts[k].y, t), s: pts[k].s, k }; };
  const out = []; let done = 0;
  for (let j = 0; j < n; j++) {
    const u = (j + 0.25 + 0.5 * hash(j, seed)) * (total / n); const wide = size * (0.07 + 0.16 * hash(j, seed + 3)) * (0.6 + rec.rough * 0.6); const deep = size * rec.rough * (0.035 + 0.075 * hash(j, seed + 5));
    if (u - wide < size * 0.3 || u + wide > total - size * 0.3) continue;
    const A = at(u - wide); const B = at(u + wide); if (A.k <= done) continue;
    if (pts.slice(A.k - 1, B.k + 1).some(p => p.node)) continue; // nothing is chipped off a corner
    const lean = 0.3 + 0.4 * hash(j, seed + 7); const M = { x: lerp(A.x, B.x, lean), y: lerp(A.y, B.y, lean) }; const d = unit(B.x - A.x, B.y - A.y); const side = left ? 1 : -1;
    for (let k = done; k < A.k; k++) out.push(pts[k]);
    out.push({ x: A.x, y: A.y, s: A.s, node: 'corner' }, { x: M.x + side * d.y * deep, y: M.y - side * d.x * deep, s: A.s, node: 'corner' }, { x: B.x, y: B.y, s: B.s, node: 'corner' });
    done = B.k;
  }
  for (let k = done; k < pts.length; k++) out.push(pts[k]);
  return out;
};

/** A place in the stroke: at the walk's place `i`, `v` across it (−1 the right side … 1 the left side). */
const across = (fr, i, v) => { const q = fr[clamp(i, 0, fr.length - 1)]; const t = (v + 1) / 2; return { x: q.x + q.ox + lerp(q.R.px, q.L.px, t), y: q.y + q.oy + lerp(q.R.py, q.L.py, t) }; };
const lanesOf = (hairs) => Array.from({ length: hairs.count - 1 }, (_, j) => (-1 + (2 * (j + 1)) / hairs.count + (hash(j, hairs.seed) - 0.5) * (0.6 / hairs.count)) * hairs.spread);

/** The far end of a brush whose hairs have parted: fingers with gaps between them, in place of the end's own shape. */
const fingers = (fr, hairs, size) => {
  const n = fr.length; const lanes = lanesOf(hairs).reverse(); const out = []; const wide = (0.32 / hairs.count) * (0.5 + hairs.drop);
  let room = fr[n - 1].s; for (let i = n - 1; i > 0; i--) if (fr[i].corner) { room = fr[n - 1].s - fr[i].s; break; } // (no finger reaches back round a corner of the line)
  const back = (d) => { let i = n - 1; while (i > 0 && fr[n - 1].s - fr[i].s < Math.min(d, room * 0.8)) i--; return i; };
  lanes.forEach((v, j) => {
    const deep = back(size * (0.5 + 1.6 * hash(j, hairs.seed + 21)) * (0.5 + hairs.drop)); const tip = back(size * 0.22 * hash(j, hairs.seed + 23));
    out.push({ ...across(fr, tip, v + wide), node: 'corner' }, { ...across(fr, deep, v), node: 'corner' }, { ...across(fr, tip, v - wide), node: 'corner' });
  });
  return out;
};
/** White streaks where a hair lifted: thin holes along the stroke, at most eight. */
const streaks = (fr, hairs, size, tol) => {
  const n = fr.length; const total = fr[n - 1].s; const out = []; const wide = (0.2 / hairs.count) * (0.5 + hairs.drop);
  const idx = (d) => { let lo = 0; let hi = n - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (fr[m].s < d) lo = m + 1; else hi = m; } return lo; };
  lanesOf(hairs).forEach((v, j) => {
    for (let k = 0; k < 2 && out.length < 8; k++) {
      if (hash(j * 7 + k, hairs.seed + 31) > 0.35 + hairs.drop * 0.6) continue;
      // later in the stroke the brush is drier
      const from = total * (0.12 + 0.4 * k + 0.3 * hash(j * 7 + k, hairs.seed + 33)); const len = size * (1.2 + 2.6 * hash(j * 7 + k, hairs.seed + 35)); const to = Math.min(from + len, total - size * 2.4);
      if (to - from < size * 0.9) continue;
      const i0 = idx(from); const i1 = idx(to); if (i1 - i0 < 4) continue;
      let ok = true; for (let i = i0; i <= i1; i++) { const q = fr[i]; if (q.corner || Math.hypot(q.L.px - q.R.px, q.L.py - q.R.py) * wide < 2.2) { ok = false; break; } }
      if (!ok) continue;
      const lens = (i) => Math.sin((Math.PI * (i - i0)) / (i1 - i0)) ** 0.7; const up = []; const down = [];
      for (let i = i0; i <= i1; i++) { up.push(across(fr, i, v + wide * lens(i))); if (i > i0 && i < i1) down.push(across(fr, i, v - wide * lens(i))); }
      up[0].node = 'corner'; up[up.length - 1].node = 'corner';
      const c = fitMarked([...up, ...down.reverse()], tol, size); if (!c) continue;
      const l = flat(c); if (!isSimple(l)) continue;
      out.push(areaOf(l) < 0 ? [c[0], ...c.slice(1).reverse()] : c);
    }
  });
  return out;
};

const closed = (c, hole, why = null) => { if (!c) { why?.('no fit'); return null; } const l = flat(c, 12); if (l.some(p => !Number.isFinite(p.x) || !Number.isFinite(p.y)) || !isSimple(l)) { why?.('crosses itself', c); return null; } const area = areaOf(l); if (Math.abs(area) < 4) { why?.('no area'); return null; } return { c: (area > 0) !== hole ? [c[0], ...c.slice(1).reverse()] : c, l, area: Math.abs(area) }; };

/**
 * Whether the contours hold what lies between the nib's two sides at every place of the walk (within `slack`): a last look that nothing was cut away
 * wrongly. The middle everywhere, and a place to each side of it where no cut end is near. Where the stroke is a hair there is nothing to lose.
 */
const holdsLine = (fr, ls, slack, ends) => {
  const total = fr[fr.length - 1].s; const cut = (q, end, d) => !fr.ring && end.kind === 'cut' && d < q.a * 4;
  return fr.every((q) => {
    const w = Math.hypot(q.L.px - q.R.px, q.L.py - q.R.py); if (w < slack * 2) return true;
    return (w < slack * 7 || cut(q, ends.entry, q.s) || cut(q, ends.exit, total - q.s) ? [0.5] : [0.5, 0.18, 0.82]).every((t) => {
      const p = { x: q.x + q.ox + lerp(q.R.px, q.L.px, t), y: q.y + q.oy + lerp(q.R.py, q.L.py, t) }; if (ls.filter(l => inside(p, l)).length % 2) return true;
      for (const l of ls) for (let i = 0; i < l.length; i++) if (fromChord(p, l[i], l[(i + 1) % l.length]) <= slack) return true;
      return false;
    });
  });
};

/** Loops of close points as contours: rounded where a curve was too tight, chipped by the paper's grain, fitted. Null when one of them cannot be made. */
const contoursOf = (loops, fr, size, rec, opts, { tips = null, hold = fr } = {}) => {
  const tol = opts.tolerance; const inner = (rec.inner ?? 0.06) * size; const speck = Math.max(6, (size * 0.05) ** 2); const out = []; const flats = [];
  const seed = r(fr[0].x * 7 + fr[0].y * 13) % 997;
  for (const loop of loops) {
    const area = areaOf(loop); if (Math.abs(area) < speck) continue;
    let pts = loop;
    // a sharp turn that is left without a mark is a corner all the same
    pts.forEach((p, i) => { if (p.node) return; const o = pts[(i - 1 + pts.length) % pts.length]; const n = pts[(i + 1) % pts.length]; const u1 = unit(p.x - o.x, p.y - o.y); const u2 = unit(n.x - p.x, n.y - p.y); if ((u1.x || u1.y) && (u2.x || u2.y) && u1.x * u2.x + u1.y * u2.y < 0.5) { p.node = 'corner'; p.tight = true; } });
    if (tips) pts = tips(pts);
    if (inner > 0 && pts.some(p => p.tight)) { const k = pts.findIndex(p => p.node && !p.tight); if (k >= 0) pts = roundTight([...pts.slice(k), ...pts.slice(0, k)], inner); }
    if (rec.rough > 0) pts = byRuns(pts, (run, g) => (g === 1 || g === 3 ? chipped(run, true, rec, size, seed + g * 37) : run));
    // (curves that cross each other where the line is tight: once more, held closer to the line)
    const got = closed(fitMarked(pts, tol, size), area > 0) || closed(fitMarked(pts, tol * 0.5, size * 0.5), area > 0, opts.why);
    if (!got) { if (Math.abs(area) < (size * 0.2) ** 2) continue; return null; }
    out.push(got.c); flats.push(got.l);
  }
  if (!out.length) { opts.why?.('nothing left'); return null; }
  // (a chipped edge and a split end may bite past the middle: there the check says nothing)
  if (!(rec.rough > 0) && !holdsLine(hold, flats, tol * 2 + 1, rec.ends)) { opts.why?.('a side lost the line', out[0]); return null; }
  return out;
};
/** A loop taken apart into its runs of one kind (`g`), each handed to `fn`, and put together again. */
const byRuns = (loop, fn) => {
  let k = loop.findIndex((p, i) => p.g !== loop[(i - 1 + loop.length) % loop.length].g); if (k < 0) k = 0;
  const pts = [...loop.slice(k), ...loop.slice(0, k)]; const out = [];
  for (let i = 0; i < pts.length;) { let j = i; while (j < pts.length && pts[j].g === pts[i].g) j++; out.push(...fn(pts.slice(i, j), pts[i].g)); i = j; }
  return out;
};

/** A side turned to run the other way (in place). The mark "straight from here to the next point" goes to the point that now comes first. */
const turned = (pts) => { pts.reverse(); for (let i = 1; i < pts.length; i++) if (pts[i].flat) { delete pts[i].flat; pts[i - 1].flat = true; } return pts; };

/** A ring: the two sides are two closed lines, and there are no ends. */
const outlineRing = (fr, size, rec, opts) => {
  const sides = [true, false].map((left) => { const pts = sideOf(fr, left).pts.slice(0, -1).map(p => ({ ...p, g: left ? 1 : 3 })); return left ? pts : turned(pts); });
  if (sides[0].length < 4 || sides[1].length < 4) return null;
  const loops = edgeOf(sides.map(dense), () => coversOf(fr, size, rec), size); if (!loops) { opts.why?.('the edge does not close'); return null; }
  return contoursOf(loops, fr, size, rec, opts);
};

/** One nib (or one tine) along a line: its contours, or null when the stroke must be joined from hulls. */
const outlineOne = (fr, size, rec, opts) => {
  if (fr.ring) return outlineRing(fr, size, rec, opts);
  const n = fr.length; const tol = opts.tolerance;
  const L = sideOf(fr, true).pts; const R = sideOf(fr, false).pts;
  if (L.length < 2 || R.length < 2) return null;
  const ends = rec.ends; const total = fr[n - 1].s; const squeeze = Math.min(1, (total * 0.9) / Math.max(1, endLengths(ends) * size));
  // where a taper begins the side gets a node of its own
  const marks = [];
  if (ends.entry.length > 0) marks.push([ends.entry.length * squeeze * size, 1]);
  if (ends.exit.length > 0) marks.push([total - ends.exit.length * squeeze * size, -1]);
  // (the node is the first place where the stroke has its full width, so that what follows a taper can be a straight line)
  marks.forEach(([end, way]) => {
    if (end < size * 0.15 || end > total - size * 0.15) return;
    // (the nib still grows for a place or two past the taper's own end)
    let at = end; const steady = fr.filter(q => (q.s - end) * way > -0.5 && Math.abs(q.s - end) < size * 0.5 && !q.da); if (steady.length) at = way > 0 ? steady[0].s : steady[steady.length - 1].s;
    [L, R].forEach((side) => { let best = -1; let d = size * 0.25; side.forEach((p, i) => { if (i && i < side.length - 1 && p.s !== undefined && (p.s - at) * way > -0.5 && Math.abs(p.s - at) < d) { d = Math.abs(p.s - at); best = i; } }); if (best > 0 && !side[best].node) side[best].node = 'smooth'; });
  });
  L[0].node ||= 'corner'; R[0].node ||= 'corner'; L[L.length - 1].node ||= 'corner'; R[R.length - 1].node ||= 'corner';
  const q0 = fr[0]; const q1 = fr[n - 1];
  // the far end: from the left side round to the right one; then the near end, both sides turned to run towards it
  const split = rec.hairs && total > size * 2.5 && q1.a > size * 0.2 && ['nib', 'round', 'flat'].includes(ends.exit.kind);
  // (a line that ends where it began has one ball there, not two that lie on each other)
  const oneBall = ends.exit.kind === 'ball' && ends.entry.kind === 'ball' && Math.hypot(q1.x + q1.ox - q0.x - q0.ox, q1.y + q1.oy - q0.y - q0.oy) < 1;
  const capOut = capOf(oneBall ? { kind: 'flat' } : ends.exit, q1, { x: q1.tx, y: q1.ty }, L, R, q1.L, q1.R, size);
  if (!capOut) { opts.why?.('an end does not meet both sides'); return null; }
  if (split) { L[L.length - 1].endL = true; R[R.length - 1].endR = true; }
  L.reverse(); turned(R);
  const capIn = capOf(ends.entry, q0, { x: -q0.tx, y: -q0.ty }, R, L, q0.R, q0.L, size);
  if (!capIn) { opts.why?.('an end does not meet both sides'); return null; }
  L.reverse();
  const tag = (l, g) => l.map(p => ({ ...p, g }));
  // (straight ends that lie on each other, the line ending where and as it began: the two sides are two closed lines, with no slit between them)
  const shut = !capOut.length && !capIn.length && L.length > 3 && R.length > 3 && Math.hypot(q1.x + q1.ox - q0.x - q0.ox, q1.y + q1.oy - q0.y - q0.oy) < 1 && dist(L[0], L[L.length - 1]) < size * 0.15 && dist(R[0], R[R.length - 1]) < size * 0.15 && q0.tx * q1.tx + q0.ty * q1.ty > 0.85 && total > size * 2;
  const raw = shut ? [dense(tag(L, 1)), dense(tag(R, 3))] : [dense([...tag(L, 1), ...tag(capOut, 2), ...tag(R, 3), ...tag(capIn, 4)])];
  const loops = edgeOf(raw, () => coversOf(fr, size, rec), size); if (!loops) { opts.why?.('the edge does not close'); return null; }
  // a brush whose hairs have parted: fingers in place of the far end, where that end is whole
  const tips = split ? (pts) => { const i = pts.findIndex(p => p.endL); const j = pts.findIndex(p => p.endR); if (i < 0 || j < 0) return pts; const turned = [...pts.slice(i), ...pts.slice(0, i)]; const k = (j - i + pts.length) % pts.length; return turned.slice(1, k).every(p => p.g === 2) ? [turned[0], ...fingers(fr, rec.hairs, size).map(p => ({ ...p, g: 2 })), ...turned.slice(k)] : pts; } : null;
  let cs = contoursOf(loops, fr, size, rec, opts, { tips, hold: split ? fr.filter(q => q.s < total - size * 1.5) : fr });
  if (!cs && tips) cs = contoursOf(loops, fr, size, rec, opts, { hold: fr }); // (the fingers ran into the stroke: the end stays whole)
  if (!cs) return null;
  return [...cs, ...(rec.hairs && total > size * 4 && cs.length === 1 ? streaks(fr, rec.hairs, size, tol) : [])];
};


/** The nib at a place of the walk, as a polygon. */
const tipOf = (q, step = 0.4) => { const c = Math.cos(q.th); const s = Math.sin(q.th); return nibOutline(q.shape, step).map(p => ({ x: q.x + q.ox + q.a * (p.x * c - p.y * s), y: q.y + q.oy + q.a * (p.x * s + p.y * c) })); };
/** A polygon cut by the line through `a` across `n`: what lies on the side `n` points to goes. */
const clipTo = (poly, a, n) => {
  const out = []; const over = (p) => (p.x - a.x) * n.x + (p.y - a.y) * n.y;
  poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length]; const dp = over(p); const dq = over(q); if (dp <= 0) out.push(p); if ((dp < 0 && dq > 0) || (dp > 0 && dq < 0)) { const t = dp / (dp - dq); out.push({ x: lerp(p.x, q.x, t), y: lerp(p.y, q.y, t) }); } });
  return out;
};
const discOf = (c, rad, m = 20) => Array.from({ length: m }, (_, i) => ({ x: c.x + rad * Math.cos((TAU * i) / m), y: c.y + rad * Math.sin((TAU * i) / m) }));
/** How far back from an end (units along the line) its cut reaches: about the nib's own size, and no further than the line keeps coming its way. What a line that turned round there, or came across the cut, had painted before is not its end. `cut`: a place on it and the way out. */
const cutReach = (fr, i, way, [at, n]) => {
  const q = fr[i]; const most = q.a * 2.4; let k = i; const over = (o) => (o.x + o.ox - at.x) * n.x + (o.y + o.oy - at.y) * n.y; const own = Math.max(0, over(q)) + 0.5;
  while (k - way >= 0 && k - way < fr.length && Math.abs(fr[k - way].s - q.s) < most) { const o = fr[k - way]; if (o.tx * q.tx + o.ty * q.ty <= 0 || over(o) > own) return Math.max(1e-6, Math.abs(fr[k].s - q.s)); k -= way; }
  return most;
};
/** What the shape of an end does to the nib's polygons near it: { cut: [a place, the side that goes] or null, more: polygons the end adds }. As `capOf` closes it. */
const endShape = (end, q, T, size) => {
  const c = { x: q.x + q.ox, y: q.y + q.oy }; const a = { x: c.x + q.L.px, y: c.y + q.L.py }; const b = { x: c.x + q.R.px, y: c.y + q.R.py }; const wide = dist(a, b); const kind = end.kind;
  if (kind === 'ball') { const rad = (end.size || 1.6) * Math.max(wide / 2, 1.5); return { cut: null, more: rad > 2 ? [discOf(c, rad)] : [] }; }
  if (q.a < Math.max(2.3, size * 0.035) || wide < 2.6) return { cut: null, more: [] };
  const chord = () => { const u = unit(b.x - a.x, b.y - a.y); const n = { x: -u.y, y: u.x }; return n.x * T.x + n.y * T.y < 0 ? { x: -n.x, y: -n.y } : n; };
  if (kind === 'flat' || kind === 'flare') return { cut: [a, chord()], more: [] };
  if (kind === 'cut') {
    const { nc } = cutWay(end, q, T);
    // (a side that stops short of the cut is drawn on to it, as `cutSide` does)
    const over = (p) => (p.x - c.x) * nc.x + (p.y - c.y) * nc.y; const k = T.x * nc.x + T.y * nc.y; const to = (p) => { const d = over(p) / k; return { x: p.x - T.x * d, y: p.y - T.y * d }; }; const on = hullOf([to(a), to(b), ...[a, b].filter(p => over(p) < 0)]);
    return { cut: [c, nc], more: on.length > 2 ? [on] : [] };
  }
  if (kind === 'round' && (q.shape.core.length > 1 || Math.abs(q.shape.rx - q.shape.ry) > 0.02)) { const n = chord(); return { cut: [a, n], more: [clipTo(discOf({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, wide / 2, 24), a, { x: -n.x, y: -n.y })] }; }
  return { cut: null, more: [] };
};
/**
 * The nib at places along the walk, for joining or showing piece by piece: [{ x, y, s, tips: a polygon
 * for each tine, more: polygons an end adds }]. `walks`: the walk of each tine (the same places).
 */
const stopsOf = (walks, size, rec, every = false) => {
  const fr = walks[0]; const n = fr.length; const gap = size * 0.12; const out = []; let last = -Infinity;
  fr.forEach((q, i) => {
    if (!every && i && i < n - 1 && !q.corner && !fr[i + 1].corner && q.s - last < gap) return; last = q.s;
    out.push({ x: q.x, y: q.y, s: q.s, tips: walks.map(w => tipOf(w[i], every ? 0.15 : 0.4)), more: [], ...(rec.side !== 'both' ? { beside: true } : {}) });
  });
  if (fr.ring || n < 2) return out;
  // the ends' own shapes: a straight cut takes away what the nib would paint beyond it, a ball is added
  const uncut = out.map(o => [...o.tips]);
  [[0, rec.ends.entry, -1], [n - 1, rec.ends.exit, 1]].forEach(([i, end, way]) => {
    if (end.kind === 'nib' || end.kind === 'taper' || end.kind === 'point' || end.kind === 'hook' || end.kind === 'blob') return;
    walks.forEach((w, t) => {
      const q = w[i]; const { cut, more } = endShape(end, q, { x: way * q.tx, y: way * q.ty }, size); const at = i ? out[out.length - 1] : out[0]; const far = cut ? cutReach(w, i, way, cut) : 0;
      if (cut) out.forEach((o) => { if (Math.abs(o.s - q.s) <= far) o.tips[t] = clipTo(o.tips[t], cut[0], cut[1]); });
      at.more.push(...more);
    });
  });
  // (the two ends of a very short stroke lie across each other: cuts that would leave nothing at all are none)
  walks.forEach((_, t) => { if (out.every(o => o.tips[t].length < 3)) out.forEach((o, i) => { o.tips[t] = uncut[i][t]; }); });
  return out;
};
/** What the nib covers from each stop to the next: a list of convex polygons for each stop but the last (for one stop alone: one list). */
export const stopSteps = (stops) => {
  const full = (l) => l.filter(c => c.length > 2);
  if (stops.length < 2) return stops.map(o => full([...o.tips.map(hullOf), ...o.more]));
  // (two stops on one spot are a corner of the line: a nib that turns there covers both its shapes, not all that lies between them; one that stands beside the line goes round the corner)
  return stops.slice(1).map((o, i) => full([...o.tips.map((t, k) => (o.s === stops[i].s && i && !o.beside ? hullOf(t) : hullOf([...stops[i].tips[k], ...t]))), ...(i ? [] : stops[0].more), ...o.more]));
};
/** The hulls of each two neighbouring places: what the first engine joined, and what is shown while a stroke is drawn. */
const hullsOf = (fr, size, rec) => stopSteps(stopsOf([fr], size, rec)).flat();

const PLAIN_ENDS = { entry: { kind: 'nib' }, exit: { kind: 'nib' } };
const dotFrame = (at, size, rec, opts, tine, way = { x: 1, y: 0 }) => framesOf([{ x: at.x, y: at.y, tx: way.x, ty: way.y, s: 0, corner: false }], size, { ...rec, moves: rec.moves.filter(m => m.from === 'pressure' || m.from === 'tilt' || m.from === 'twist'), ends: PLAIN_ENDS, side: 'both' }, { raw: opts.raw, nibs: opts.nibs, tine })[0];
/** The nib set down once at a place, as a contour. `way`: the direction the stroke has there. */
const dotOf = (at, size, rec, opts, tine = -1, way = { x: 1, y: 0 }) => {
  const q = dotFrame(at, size, rec, opts, tine, way);
  return closed(fitMarked(edgeAt(q, Math.PI, -Math.PI), opts.tolerance, size), false)?.c || null;
};

/**
 * A line cut into the pieces of a broken line: each [from, to] along it, so that the first begins at its start and the last ends at its end.
 * `round`: the line ends where it began; then as many gaps as pieces go round it, and no piece lies on another where the ends meet.
 */
export const stampSpans = (total, size, stamp, gap, round = false) => {
  if (round) {
    const D = Math.max(0, stamp || 0) * size; const n = Math.max(2, Math.round(total / (D > 0 ? D + gap * size : size * (1 + gap))));
    if (total / n - D >= size * 0.15) return Array.from({ length: n }, (_, i) => [(total * i) / n, (total * i) / n + D]);
  }
  if (!(stamp > 0)) { const n = Math.max(2, Math.round(total / (size * (1 + gap))) + 1); return Array.from({ length: n }, (_, i) => [(total * i) / (n - 1), (total * i) / (n - 1)]); }
  const D = stamp * size; const G = gap * size; let n = Math.max(1, Math.round((total + G) / (D + G)));
  while (n > 1 && (total - n * D) / (n - 1) < size * 0.15) n--;
  if (n === 1) return [[0, total]];
  const room = (total - n * D) / (n - 1); return Array.from({ length: n }, (_, i) => [i * (D + room), i * (D + room) + D]);
};
/**
 * A stencil's line: whole pieces with a bridge between each two (a narrow gap cut straight across the stroke, where the
 * sheet holds together). The bridges keep their width and the pieces share what is left, so a line always begins and
 * ends in ink; one too short for two fair pieces has no bridge.
 * @param every   how long a piece is meant to be, in brush sizes
 * @param bridge  how wide a bridge is, in brush sizes
 * @param round   the line ends where it began: at least two bridges, one of them where the ends meet (no seam is left there)
 */
export const bridgeSpans = (total, size, every, bridge, round = false) => {
  const G = bridge * size; const E = Math.max(0.5, every) * size; if (!(G > 0) || !(total > 0)) return [[0, total]];
  if (round) { const n = Math.max(2, Math.round(total / (E + G))); const piece = total / n - G; if (piece < size) return [[0, total]]; return Array.from({ length: n }, (_, i) => [(total * i) / n + G / 2, (total * (i + 1)) / n - G / 2]); }
  let n = Math.max(1, Math.round((total + G) / (E + G))); while (n > 1 && (total - (n - 1) * G) / n < size) n--;
  const piece = (total - (n - 1) * G) / n; return Array.from({ length: n }, (_, i) => [i * (piece + G), i * (piece + G) + piece]);
};
/** The part of a line between two distances along it. */
const cutLine = (line, from, to) => {
  const out = []; let s = 0;
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i]; const b = line[i + 1]; const d = dist(a, b); const e = s + d;
    if (e >= from && s <= to && d > 0) {
      const t0 = clamp((from - s) / d, 0, 1); const t1 = clamp((to - s) / d, 0, 1);
      if (!out.length) out.push({ x: lerp(a.x, b.x, t0), y: lerp(a.y, b.y, t0) });
      const p = { x: lerp(a.x, b.x, t1), y: lerp(a.y, b.y, t1) }; if (dist(p, out[out.length - 1]) > 1e-6) out.push(p);
    }
    s = e;
  }
  return out;
};
const lengthOf = (line) => { let s = 0; for (let i = 1; i < line.length; i++) s += dist(line[i], line[i - 1]); return s; };
/** The hand's line between two shares of its length, with what the pen said there: for a piece of a broken stroke. */
const handPart = (raw, from, to) => {
  const all = lengthOf(raw); if (raw.length < 2 || !(all > 0)) return raw; const out = []; let s = 0; const lo = from * all; const hi = to * all;
  const at = (a, b, t) => { const p = { ...a, x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) }; ['p', 't'].forEach((k) => { if (a[k] != null && b[k] != null) p[k] = lerp(a[k], b[k], t); }); return p; };
  for (let i = 0; i + 1 < raw.length; i++) {
    const a = raw[i]; const b = raw[i + 1]; const d = dist(a, b); const e = s + d;
    if (e >= lo && s <= hi && d > 0) { if (!out.length) out.push(at(a, b, clamp((lo - s) / d, 0, 1))); if (hi > lo) out.push(e <= hi ? b : at(a, b, (hi - s) / d)); }
    s = e;
  }
  return out;
};
/** What was set by hand along a line `total` long, said again for the stretch `from`–`to` of it; `by`: the sizes grow by so much. */
const nibsPart = (nibs, from, to, total, by = 1) => {
  if (!nibs?.length) return null;
  const own = [0, ...nibs.map(o => (o.at * total - from) / (to - from)).filter(t => t > 0 && t < 1), 1].map(t => ({ ...nibAt(nibs, (from + t * (to - from)) / total, {}), at: t })).filter(o => Object.keys(o).length > 1);
  return own.length ? own.map(o => (o.size == null ? o : { ...o, size: o.size * by })) : null;
};

const strokeParts = (line, size, rec, opts) => {
  const tines = rec.nib.tines > 1 ? Array.from({ length: rec.nib.tines }, (_, i) => i) : [-1]; const parts = [];
  tines.forEach((t) => {
    const fr = walk(line, size, rec, opts, t); if (!fr) return;
    let why = ''; let tried = null; const cs = outlineOne(fr, size, rec, { ...opts, why: (w, c) => { why = w; tried = c || null; } });
    const cuts = [[rec.ends.entry, fr[0], -1], [rec.ends.exit, fr[fr.length - 1], 1]].map(([end, q, way]) => { if (end.kind !== 'cut') return end; const { u } = cutWay(end, q, { x: way * q.tx, y: way * q.ty }); return { ...end, angle: Math.atan2(u.y, u.x) / RAD }; });
    parts.push(cs ? { contours: cs, ends: cuts } : { ends: cuts, hulls: hullsOf(fr, size, rec), why, ...(opts.debug && tried ? { tried } : {}) });
  });
  return parts;
};

/** The same for a brush that may be hollow (a tube): then the same stroke, thinner, is cut out of it. */
const tubeParts = (line, wide, rec, opts) => {
  if (!(rec.hollow > 0) || rec.nib.tines > 1) return strokeParts(line, wide, rec, opts);
  const one = { ...rec, hairs: null }; Object.defineProperty(one, 'nibKey', { value: rec.nibKey, enumerable: false }); // (a streak in an empty inside would be ink)
  const parts = strokeParts(line, wide, one, opts); if (parts.length !== 1) return parts;
  // where an end is cut straight the inside stops short of it; a closed line has no ends
  const wall = (wide * (1 - rec.hollow)) / 2; const all = lengthOf(line); const { entry, exit } = rec.ends;
  const on = (l) => { const p = l.find(q => dist(q, l[0]) >= wide * 0.1) || l[l.length - 1]; return unit(p.x - l[0].x, p.y - l[0].y); }; const a = on(line); const z = on([...line].reverse());
  const shut = dist(line[0], line[line.length - 1]) < 1 && all > wide * 2 && a.x * z.x + a.y * z.y < -0.85 && [entry, exit].every(e => ['nib', 'round', 'flat', 'cut', 'flare'].includes(e.kind));
  const short = (e) => (!shut && (['flat', 'cut', 'flare'].includes(e.kind) || rec.nib.shape !== 'ellipse') ? wall : 0);
  const from = short(entry); const to = all - short(exit); const whole = !from && to === all; const inner = whole ? line : to > from ? cutLine(line, from, to) : [];
  // (what was set by hand holds for the inside too, or a thin place would be all hole; an end is cut the same way, and a taper is as long as the stroke's own: lengths are said in sizes of the nib)
  const long = (e) => (e.length > 0 ? { ...e, length: e.length / rec.hollow } : e); const within = { ...one, ends: { entry: long(parts[0].ends[0]), exit: long(parts[0].ends[1]) } }; Object.defineProperty(within, 'nibKey', { value: rec.nibKey, enumerable: false });
  const hole = inner.length > 1 ? strokeParts(inner, wide * rec.hollow, within, { ...opts, raw: whole ? opts.raw : handPart(opts.raw, from / all, to / all), usual: opts.usual || usualPace(opts.raw), nibs: nibsPart(opts.nibs, from, to, all, rec.hollow), beside: 1 / rec.hollow }) : [];
  // (a closed line has an inside of its own: the thinner stroke's contours, each turned round, leave the two walls)
  if (parts[0].contours && hole[0]?.contours && !(wall < wide * rec.rough * 0.12)) parts[0].contours.push(...hole[0].contours.map(turnedRound));
  else if (hole.length) [parts[0].less] = hole; // (one of the two has to be joined from its pieces, or chips of the edge go deeper than the wall: cut out when that is done)
  return parts;
};
const turnedRound = (c) => [c[0], ...c.slice(1).reverse()];

// A stencil's bridges. `bridges` of a brush is 0–1; at 1 a bridge is 0.6 of the stroke's width, so the Stencil brush
// (0.5) has bridges of 0.3: stencil faces cut them between a quarter and a third of the stem, narrower ones tear in a
// real sheet and wider ones read as a dashed line. A piece between two bridges is about 3.5 widths long (`bridgeEvery`
// of a brush changes it): a stem of a letter drawn at the usual sizes gets one bridge or two, a bowl two to four.
export const BRIDGE_WIDTH = 0.6;
export const BRIDGE_EVERY = 3.5;

/** The feet and heads a brush sets where its stroke ends upright (serifEnds.js), and the brush with the level cuts they stand on. */
const serifed = (line, size, rec, opts) => {
  if (!rec.serif) return { rec, feet: [] }; const own = { size, thinness: rec.nib.thinness, angle: rec.nib.angle };
  const thick = (deg, start) => { const at = opts.nibs?.length ? nibAt(opts.nibs, start ? 0 : 1, own) : own; return rec.follow < 0.5 ? at.size : at.size * nibThickness({ ...rec.nib, angle: at.angle }, deg, at.thinness); };
  const got = serifsOf(line, rec.serif, thick, { size, least: Math.max(2, rec.least * size) }); const plain = { ...rec, serif: null, ends: { entry: got.entry || rec.ends.entry, exit: got.exit || rec.ends.exit } };
  Object.defineProperty(plain, 'nibKey', { value: rec.nibKey, enumerable: false }); return { rec: plain, feet: got.feet };
};

/** Whether a line is a headline: straight and level. */
const isLevel = (line) => { const a = line[0]; const b = line[line.length - 1]; const dx = Math.abs(b.x - a.x); return dx > 1 && Math.abs(b.y - a.y) < dx * 0.05 && straight(line, Math.max(1.5, dx * 0.02)); };

/**
 * The size the nib has along this line, as `paintNib` takes it: the size given, or for a headline of a
 * brush with a headline weight (`matra`) the size that gives that weight. What is set by hand along a
 * stroke (strokeWidths.js) is measured against it.
 */
export const nibSizeFor = (points, size, rec, steadyBy = 0) => {
  const got = lineOf(points, size, steadyBy);
  return got?.line && rec.matra > 0 && isLevel(got.line) ? (rec.matra * size) / Math.max(0.05, nibThickness(rec.nib, 0)) : size;
};

/**
 * What a brush paints along a line, in parts: each part is { contours } when the engine made it,
 * or { hulls, why } (convex pieces to be joined) when the stroke runs over itself; `less`, on a hollow line's part: another part, to be cut out of it. `overlap`: the parts
 * may lie over each other (the tines of a split nib) and should be joined by the caller.
 * @param rec  a brush in the new form, clean (brushSet.js `readBrush`)
 * @param opts { raw, steadyBy, tolerance, nibs: the nib set by hand at places along the line (strokeWidths.js) }
 */
export const paintNib = (points, size, rec, { raw = points, steadyBy = 0, tolerance = 1.5, nibs = null, debug = false } = {}) => {
  const opts = { raw, tolerance, nibs: nibs ? cleanNibs(nibs) : null, debug };
  const got = lineOf(points, size, steadyBy); if (!got || !(size > 0)) return { parts: [], overlap: false }; opts.loose = looseFor(got, size, tolerance);
  const tines = rec.nib.tines > 1 ? Array.from({ length: rec.nib.tines }, (_, i) => i) : [-1];
  if (got.dot) return { parts: tines.map(t => dotOf(got.dot, size, rec, opts, t)).filter(Boolean).map(c => ({ contours: [c] })), overlap: false };
  // a headline may have a weight of its own, whatever the nib would give it
  const wide = rec.matra > 0 && isLevel(got.line) ? (rec.matra * size) / Math.max(0.05, nibThickness(rec.nib, 0)) : size;
  if (rec.filled) { const c = got.line.length > 2 && fitLoop(got.line.map(p => ({ x: p.x, y: p.y })), { tolerance: Math.max(tolerance, 1.5), corner: 50 }); return { parts: c && c.length > 2 ? [{ contours: [areaOf(flat(c, 8)) > 0 ? turnedRound(c) : c] }] : [], overlap: false }; }
  const served = serifed(got.line, wide, rec, opts); if (served.rec !== rec) { const own = paintNib(points, size, served.rec, { raw, steadyBy, tolerance, nibs, debug }); return served.feet.length ? { parts: [...own.parts, ...served.feet.map(c => ({ contours: [c] }))], overlap: true } : own; }
  const line = withHooks(got.line, wide, rec.ends);
  if (rec.stamp != null) {
    const one = { ...rec, stamp: null, pool: 0 }; Object.defineProperty(one, 'nibKey', { value: rec.nibKey, enumerable: false }); const parts = []; const usual = usualPace(raw);
    const ring = got.line.length > 3 && got.total > wide * 3 && dist(got.line[0], got.line[got.line.length - 1]) < 1;
    stampSpans(got.total, wide, rec.stamp, rec.gap, ring).forEach(([from, to]) => {
      const piece = cutLine(got.line, from, Math.max(to, from + 1e-3)); if (!piece.length) return;
      if (to - from < Math.max(1, wide * 0.04)) { const b = cutLine(got.line, Math.max(0, from - 2), Math.min(got.total, from + 2)); const way = b.length > 1 ? unit(b[b.length - 1].x - b[0].x, b[b.length - 1].y - b[0].y) : { x: 1, y: 0 }; tines.forEach((t) => { const c = dotOf(piece[0], wide, one, { ...opts, raw: handPart(raw, from / got.total, from / got.total), nibs: null }, t, way); if (c) parts.push({ contours: [c] }); }); return; }
      parts.push(...tubeParts(piece, wide, one, { ...opts, raw: handPart(raw, from / got.total, to / got.total), usual, nibs: null }));
    });
    return { parts, overlap: tines.length > 1 };
  }
  if (rec.bridges > 0) {
    const ring = got.line.length > 3 && got.total > wide * 3 && dist(got.line[0], got.line[got.line.length - 1]) < 1;
    const spans = bridgeSpans(got.total, wide, rec.bridgeEvery ?? BRIDGE_EVERY, rec.bridges * BRIDGE_WIDTH, ring);
    if (spans.length > 1) {
      const parts = []; const FLAT = { kind: 'flat' }; const usual = usualPace(raw);
      spans.forEach(([from, to], i) => {
        // the cut at a bridge is straight across; the two ends of the stroke keep the brush's own ends
        const one = { ...rec, bridges: 0, ends: { entry: i === 0 && !ring ? rec.ends.entry : FLAT, exit: i === spans.length - 1 && !ring ? rec.ends.exit : FLAT } }; Object.defineProperty(one, 'nibKey', { value: rec.nibKey, enumerable: false });
        const piece = cutLine(got.line, from, to); if (piece.length < 2) return;
        parts.push(...tubeParts(piece, wide, one, { ...opts, raw: handPart(raw, from / got.total, to / got.total), usual, nibs: nibsPart(opts.nibs, from, to, got.total) }));
      });
      return { parts, overlap: tines.length > 1 };
    }
  }
  return { parts: tubeParts(line, wide, rec, opts), overlap: tines.length > 1 };
};

// --- the stroke while it is being drawn ---------------------------------------------------------------------

/**
 * The stops of a nib along a line (see `stopsOf`): where the nib is and what it covers there. With
 * `stopSteps` they give the stroke as convex pieces in the order it was drawn, so that a preview
 * can keep the pieces it has painted and work out only the newest ones.
 */
export const nibStops = (points, size, rec, { raw = points, steadyBy = 0, tolerance = 1.5, nibs = null } = {}) => {
  const opts = { raw, tolerance, nibs: nibs ? cleanNibs(nibs) : null };
  const got = lineOf(points, size, steadyBy); if (!got || !(size > 0)) return []; opts.loose = looseFor(got, size, tolerance);
  const tines = rec.nib.tines > 1 ? Array.from({ length: rec.nib.tines }, (_, i) => i) : [-1];
  if (got.dot) return [{ x: got.dot.x, y: got.dot.y, s: 0, tips: tines.map(t => tipOf(dotFrame(got.dot, size, rec, opts, t))), more: [] }];
  const line = withHooks(got.line, size, rec.ends); const walks = tines.map(t => walk(line, size, rec, opts, t));
  return walks.some(w => !w) ? [] : stopsOf(walks, size, rec);
};
/** The hulls a brush covers along a line, for a quick picture of the stroke while it is drawn. */
export const strokeHulls = (points, size, rec, opts = {}) => stopSteps(nibStops(points, size, rec, opts)).flat();

/**
 * What a brush paints along a line as polygons for a non-zero fill, with no path joiner: the very
 * outline `paintNib` gives (curves as short stretches, holes running the other way) and, where a
 * stroke runs over itself, the hulls that would be joined.
 */
export const strokePolys = (points, size, rec, opts = {}) => { const ls = paintNib(points, size, rec, opts).parts.flatMap(p => (p.contours ? [...p.contours, ...(p.less?.contours || []).map(turnedRound)].map(c => flat(c, 8)) : p.hulls.map(h => [...h].reverse()))); return rec.worn ? inkLines(ls, wornAs(rec, points, size)) : ls; };
/** What a brush with an inked edge (`worn`) asks of inkEdge.js for one stroke, in units. */
export const wornAs = ({ worn }, points, size) => { const a = points[0]; const z = points[points.length - 1]; return { amount: worn.amount * size, grain: Math.max(8, worn.grain * size), fill: worn.fill * size, soft: worn.soft * size, seed: seedOf(a.x, a.y, z.x, z.y, points[points.length >> 1].x) }; };

/** The nib alone, as it is set down: a polygon for each tine round (0, 0). `turn`: where a stylus leans, for a nib that follows it. */
export const nibRing = (rec, size, turn = null) => {
  const tines = rec.nib.tines > 1 ? Array.from({ length: rec.nib.tines }, (_, i) => i) : [-1];
  const one = { ...rec, moves: turn == null ? [] : rec.moves.filter(m => m.from === 'tilt') }; Object.defineProperty(one, 'nibKey', { value: rec.nibKey, enumerable: false });
  return tines.map(t => tipOf(dotFrame({ x: 0, y: 0 }, size, one, { raw: turn == null ? [] : [{ x: 0, y: 0, turn }], nibs: null }, t)));
};

/**
 * Whether a stroke of this brush can be shown piece by piece while it grows: what lies further back
 * than its ends reach must not change any more. Not so where the pace or the share of the whole
 * stroke is read, for a rough edge, parted hairs, a broken or hollow line and a headline's own weight.
 */
export const growsByPieces = (rec) => !rec.rough && !rec.worn && !rec.serif && !rec.filled && !rec.hairs && rec.stamp == null && !rec.bridges && !rec.hollow && !rec.matra && !rec.motif
  && !rec.moves.some(m => ['speed', 'part', 'done', 'left'].includes(m.from) || (m.from === 'pressure' && m.synth))
  && (rec.follow >= 1 || rec.nib.shape === 'ellipse' || (rec.nib.shape === 'rect' && !rec.nib.pinch && !rec.nib.slant));
/** How far along the line a change of the hand is felt in the nib, in brush sizes. */
export const nibReach = (rec) => Math.max(rec.pool ? POOL_REACH : 0.5, rec.calm || 0, ...rec.moves.map(m => m.damp || 0));

/**
 * The mark of the nib pulled once across its own edge, by the length of the edge: the dot that
 * Arabic letters are measured in (a rhombus for a reed pen, a round dot for a round nib).
 * @param pull  the direction of the pull in degrees; across the edge when none is given
 */
export const nibDot = (rec, size, { at = { x: 0, y: 0 }, pull = null } = {}) => {
  const way = ((pull ?? rec.nib.angle - 90) * Math.PI) / 180; const far = rec.nib.shape === 'ellipse' && rec.nib.thinness > 0.9 ? 0 : size;
  const one = { ...rec, ends: PLAIN_ENDS, moves: [], follow: 1, stamp: null, hollow: 0, hairs: null, rough: 0, side: 'both', matra: 0, nib: { ...rec.nib, tines: 1 } }; Object.defineProperty(one, 'nibKey', { value: JSON.stringify(one.nib), enumerable: false });
  const a = { x: at.x - (Math.cos(way) * far) / 2, y: at.y - (Math.sin(way) * far) / 2 }; const b = { x: at.x + (Math.cos(way) * far) / 2, y: at.y + (Math.sin(way) * far) / 2 };
  return paintNib(far ? [a, b] : [at], size, one, { raw: [] }).parts.flatMap(p => p.contours || []);
};
