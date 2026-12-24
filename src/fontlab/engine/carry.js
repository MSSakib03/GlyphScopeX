// An outline made from others (cut, thickened, joined) in one master, given to another master with the
// very same points: every stretch of it lies on a stretch of what it was made from, and goes where that
// stretch goes. No path operations, so contours and points can never come out differently, and where
// both masters are alike the outline is the same.

import { wrongDirection } from './outline';

const RUN = 48; // six pieces, eight numbers each
const MANY = 6; // so many boxes have one round them
const PIECES = 8; // how many straight pieces a curve is looked at in
/** A contour as segments: { P: its points, off: where its handles stand in the contour, b: its end there, or -1 for one between two handles }. */
const segmentsIn = (c) => {
  const n = c.length; const out = []; if (n < 2) return out;
  const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }); const first = c.findIndex(q => q.on);
  let from = first >= 0 ? c[first] : mid(c[n - 1], c[0]);
  for (let k = 0; k < n;) {
    const j = (first + 1 + k) % n; const q = c[j]; const e = (j + (q.cubic ? 2 : 1)) % n;
    if (q.on) { out.push({ P: [from, q], off: [], b: j }); from = q; k += 1; continue; }
    if (q.cubic) { out.push({ P: [from, q, c[(j + 1) % n], c[e]], off: [j, (j + 1) % n], b: e }); from = c[e]; k += 3; continue; }
    const to = c[e].on ? c[e] : mid(q, c[e]); out.push({ P: [from, q, to], off: [j], b: c[e].on ? e : -1 }); from = to; k += c[e].on ? 2 : 1;
  }
  return out;
};
// (numbers left in these, and no object for each place: thousands of places are looked at for one letter)
let atX = 0; let atY = 0;
const at = (P, t) => {
  const u = 1 - t; const a = P[0]; const b = P[1]; const c = P[2]; const d = P[3];
  if (!c) { atX = u * a.x + t * b.x; atY = u * a.y + t * b.y; return; }
  if (!d) { const k = 2 * u * t; atX = u * u * a.x + k * b.x + t * t * c.x; atY = u * u * a.y + k * b.y + t * t * c.y; return; }
  const k = 3 * u * u * t; const m = 3 * u * t * t; const v = u * u * u; const w = t * t * t; atX = v * a.x + k * b.x + m * c.x + w * d.x; atY = v * a.y + k * b.y + m * c.y + w * d.y;
};
const unit = (x, y) => { const l = Math.hypot(x, y); return l < 1e-9 ? null : [x / l, y / l]; };
let wayX = 0; let wayY = 0; // 0, 0: no way to tell
const wayAt = (P, t) => { at(P, Math.max(0, t - 0.02)); const x = atX; const y = atY; at(P, Math.min(1, t + 0.02)); const dx = atX - x; const dy = atY - y; const l = Math.hypot(dx, dy); if (l < 1e-9) { wayX = 0; wayY = 0; } else { wayX = dx / l; wayY = dy / l; } };
const looks = new Float64Array(16); // for each look along a segment: x, y and the way there

const EIGHTHS = Array.from({ length: PIECES }, (_, i) => { const t = (i + 1) / PIECES; const u = 1 - t; return [u * u, 2 * u * t, t * t, u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]; });
/** The contours of the sources as straight pieces, in both masters: 8 numbers a piece (from x y, to x y, then the same in the other). */
const piecesOf = (sources) => sources.flatMap(({ from, to }) => {
  const wrong = new Set(wrongDirection(from));
  return from.map((c, ci) => {
    const one = segmentsIn(c); const two = segmentsIn(to[ci]); const v = [];
    one.forEach((s, k) => {
      const [a, b, c2, d] = s.P; const [e, f, g, h] = two[k].P; let ax = a.x; let ay = a.y; let ex = e.x; let ey = e.y;
      for (let i = 0, n = c2 ? PIECES : 1; i < n; i++) {
        let bx; let by; let fx; let fy; const w = EIGHTHS[i];
        if (!c2) { bx = b.x; by = b.y; fx = f.x; fy = f.y; } else if (!d) { bx = w[0] * a.x + w[1] * b.x + w[2] * c2.x; by = w[0] * a.y + w[1] * b.y + w[2] * c2.y; fx = w[0] * e.x + w[1] * f.x + w[2] * g.x; fy = w[0] * e.y + w[1] * f.y + w[2] * g.y; } else {
          bx = w[3] * a.x + w[4] * b.x + w[5] * c2.x + w[6] * d.x; by = w[3] * a.y + w[4] * b.y + w[5] * c2.y + w[6] * d.y; fx = w[3] * e.x + w[4] * f.x + w[5] * g.x + w[6] * h.x; fy = w[3] * e.y + w[4] * f.y + w[5] * g.y + w[6] * h.y;
        }
        if (Math.abs(ax - bx) + Math.abs(ay - by) > 1e-6) v.push(ax, ay, bx, by, ex, ey, fx, fy); ax = bx; ay = by; ex = fx; ey = fy;
      }
    });
    const boxOf = (from0, to0) => { let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity; for (let i = from0; i < to0; i += 8) { x0 = Math.min(x0, v[i], v[i + 2]); x1 = Math.max(x1, v[i], v[i + 2]); y0 = Math.min(y0, v[i + 1], v[i + 3]); y1 = Math.max(y1, v[i + 1], v[i + 3]); } return [x0, y0, x1, y1]; };
    // a few pieces at a time have a box, so that most of an outline is passed over at once
    const boxes = []; for (let i = 0; i < v.length; i += RUN) boxes.push(...boxOf(i, Math.min(v.length, i + RUN)));
    const wide = []; for (let i = 0; i < v.length; i += RUN * MANY) wide.push(boxOf(i, Math.min(v.length, i + RUN * MANY)));
    return { v: new Float64Array(v), wide, boxes: new Float64Array(boxes), box: boxOf(0, v.length), last: 0, turn: wrong.has(ci) ? -1 : 1 };
  }).filter(c => c.v.length);
});
const THREE = [0.2, 0.5, 0.8]; const FOUR = [0.2, 1 / 3, 2 / 3, 0.8];
const TURNED = 14; // running the other way counts as this many units further off
/** The place on a contour nearest to a point (x, y) where the outline runs (wx, wy), or 0, 0 for any way: { d, i: its piece, t }. */
const nearestOn = (c, x, y, wx, wy, most = Infinity) => {
  const { v, boxes, wide, box, turn } = c; const way = wx !== 0 || wy !== 0; if (Math.max(0, box[0] - x, x - box[2], box[1] - y, y - box[3]) >= most) return null;
  let at = -1; let on = 0; let least = most;
  // near where the last one was, most often; then a few pieces at a time
  for (let from = -RUN, k = -4; from < v.length; from += RUN, k += 4) {
    if (k >= 0 && k % (4 * MANY) === 0) { const w = wide[k / (4 * MANY)]; if (w[0] - x >= least || x - w[2] >= least || w[1] - y >= least || y - w[3] >= least) { from += RUN * (MANY - 1); k += 4 * (MANY - 1); continue; } }
    if (k >= 0 && (boxes[k] - x >= least || x - boxes[k + 2] >= least || boxes[k + 1] - y >= least || y - boxes[k + 3] >= least)) continue;
    const till = k < 0 ? c.last + 8 : Math.min(from + RUN, v.length);
    for (let i = k < 0 ? c.last : from; i < till; i += 8) {
      const x0 = v[i]; const y0 = v[i + 1]; const dx = v[i + 2] - x0; const dy = v[i + 3] - y0; const l = dx * dx + dy * dy;
      let t = ((x - x0) * dx + (y - y0) * dy) / l; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = x0 + dx * t - x; const ey = y0 + dy * t - y; let d = Math.sqrt(ex * ex + ey * ey); if (d >= least) continue;
      if (way) d += (TURNED * (1 - (turn * (dx * wx + dy * wy)) / Math.sqrt(l))) / 2;
      if (d < least) { least = d; at = i; on = t; }
    }
  }
  if (at < 0) return null;
  c.last = at; return { d: least, i: at, t: on };
};
/** How a place moves to the other master, and which way the line runs there. */
const moveAt = (c, { i, t }) => {
  const { v } = c; const x = v[i] + (v[i + 2] - v[i]) * t; const y = v[i + 1] + (v[i + 3] - v[i + 1]) * t;
  return { x: v[i + 4] + (v[i + 6] - v[i + 4]) * t - x, y: v[i + 5] + (v[i + 7] - v[i + 5]) * t - y, way: unit(v[i + 6] - v[i + 4], v[i + 7] - v[i + 5]) || unit(v[i + 2] - v[i], v[i + 3] - v[i + 1]) };
};
/** Where a point that two stretches meet in goes: to where the moved ones meet, or midway when they run alike. */
const meeting = (A, B) => {
  const half = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 }; const gap = Math.hypot(A.x - B.x, A.y - B.y); if (gap < 0.3) return half;
  const cross = A.way[0] * B.way[1] - A.way[1] * B.way[0]; if (Math.abs(cross) < 0.2) return half;
  const s = ((B.x - A.x) * B.way[1] - (B.y - A.y) * B.way[0]) / cross; const hit = { x: A.x + A.way[0] * s, y: A.y + A.way[1] * s };
  return Math.hypot(hit.x - half.x, hit.y - half.y) <= gap * 3 + 1 ? hit : half;
};

/**
 * `ref`, an outline made from the `from` of every source, as it is made from their `to`.
 * @param {{ from: object[][], to: object[][] }[]} sources  outlines with the same points in both masters
 * @returns the outline with the points of `ref`, whole units
 */
export const carry = (ref, sources) => {
  const lines = piecesOf(sources); if (!lines.length) return ref;
  if (lines.every(({ v }) => v.every((n, i) => i % 8 > 3 || Math.abs(n - v[i + 4]) < 1e-6))) return ref;
  return ref.map((c) => {
    const segs = segmentsIn(c); if (!segs.length) return c;
    // the contour each segment lies on: the nearest all along it, and of two as near the one the last lay on
    let last = null;
    const on = segs.map(({ P }) => {
      const places = P.length === 3 ? THREE : FOUR; const n = places.length; let best = null; let least = Infinity;
      for (let i = 0; i < n; i++) { at(P, places[i]); looks[i * 4] = atX; looks[i * 4 + 1] = atY; wayAt(P, places[i]); looks[i * 4 + 2] = wayX; looks[i * 4 + 3] = wayY; }
      const look = (l) => {
        const bias = l === last ? 0 : 0.6 * n; let sum = bias; if (sum >= least) return;
        for (let i = 0; i < n * 4; i += 4) { const hit = nearestOn(l, looks[i], looks[i + 1], looks[i + 2], looks[i + 3], least - sum); if (!hit) return; sum += hit.d; if (sum >= least) return; }
        least = sum; best = l;
      };
      if (last) look(last); for (const l of lines) if (l !== last) look(l);
      last = best || last || lines[0]; return last;
    });
    const hitAt = (k, t) => { const { P } = segs[k]; at(P, t); const x = atX; const y = atY; wayAt(P, t); return nearestOn(on[k], x, y, wayX, wayY); };
    const move = (k, t) => moveAt(on[k], hitAt(k, t));
    // where a stretch was made longer than what it lies on (a bar run into a stem), its end goes with the line, not with the corner the line had
    const endOf = (k, t) => {
      const { P } = segs[k]; const near = P.length === 2 ? 0.5 : 1.5; let best = null;
      for (const u of t ? [1, 0.8, 0.5, 0.2] : [0, 0.2, 0.5, 0.8]) { const hit = hitAt(k, u); if (!best || hit.d < best.d) best = hit; if (hit.d < near) break; }
      return moveAt(on[k], best);
    };
    const ends = segs.map((_, k) => { const next = (k + 1) % segs.length; return meeting(endOf(k, 1), endOf(next, 0)); }); // the end of each
    const out = c.map(q => ({ ...q }));
    segs.forEach(({ P, off, b }, k) => {
      const d0 = ends[(k - 1 + segs.length) % segs.length]; const d3 = ends[k]; const put = (i, q, x, y) => { out[i].x = q.x + x; out[i].y = q.y + y; };
      if (b >= 0) put(b, P[P.length - 1], d3.x, d3.y);
      if (!off.length) return;
      const small = Math.hypot(P[P.length - 1].x - P[0].x, P[P.length - 1].y - P[0].y) < 5; const by = (t) => (small ? { x: d0.x + (d3.x - d0.x) * t, y: d0.y + (d3.y - d0.y) * t } : move(k, t));
      // the handles that let the curve pass where its middle goes
      if (P.length === 3) { const m = by(0.5); put(off[0], P[1], 2 * m.x - (d0.x + d3.x) / 2, 2 * m.y - (d0.y + d3.y) / 2); return; }
      const m = by(1 / 3); const n = by(2 / 3); const one = (z) => (-5 * d0[z] + 18 * m[z] - 9 * n[z] + 2 * d3[z]) / 6; const two = (z) => (2 * d0[z] - 9 * m[z] + 18 * n[z] - 5 * d3[z]) / 6;
      put(off[0], P[1], one('x'), one('y')); put(off[1], P[2], two('x'), two('y'));
    });
    // where a curve runs on smoothly it does so here too
    out.forEach((q, i) => {
      const a = out[(i - 1 + out.length) % out.length]; const b = out[(i + 1) % out.length]; if (!q.smooth || !q.on || (a.on && b.on)) return;
      const u = unit(q.x - a.x, q.y - a.y); const w = unit(b.x - q.x, b.y - q.y); if (!u || !w || u[0] * w[0] + u[1] * w[1] < 0.8) return;
      const A = c[(i - 1 + c.length) % c.length]; const B = c[(i + 1) % c.length]; const [e, g] = [unit(c[i].x - A.x, c[i].y - A.y), unit(B.x - c[i].x, B.y - c[i].y)]; if (e && g && Math.abs(u[0] * w[1] - u[1] * w[0]) <= Math.abs(e[0] * g[1] - e[1] * g[0]) + 0.02) return;
      const s = a.on ? u : b.on ? w : unit(u[0] + w[0], u[1] + w[1]); const la = Math.hypot(q.x - a.x, q.y - a.y); const lb = Math.hypot(b.x - q.x, b.y - q.y);
      if (!a.on) { a.x = q.x - s[0] * la; a.y = q.y - s[1] * la; } if (!b.on) { b.x = q.x + s[0] * lb; b.y = q.y + s[1] * lb; }
    });
    return out.map(q => ({ ...q, x: Math.round(q.x), y: Math.round(q.y) }));
  });
};

/** How far, in the middle, the points of an outline are off the outlines it was made from. */
export const strayFrom = (ref, outlines) => {
  const lines = piecesOf(outlines.map(from => ({ from, to: from }))); let sum = 0; let n = 0; if (!lines.length) return Infinity;
  ref.forEach(c => c.forEach((q, i) => { if (!q.on || (i && i % 3 && ref.length < 40)) return; let least = Infinity; lines.forEach((l) => { const hit = nearestOn(l, q.x, q.y, 0, 0, least); if (hit) least = hit.d; }); sum += least; n++; }));
  return n ? sum / n : Infinity;
};

/** For places: how far each is off these outlines. */
export const distanceTo = (outlines) => { const lines = piecesOf([{ from: outlines, to: outlines }]); return (q) => lines.reduce((least, l) => nearestOn(l, q.x, q.y, 0, 0, least)?.d ?? least, Infinity); };

/** An outline pushed out by `d` along its corners, with the same points. `wrong`: contours that run the other way round. */
export const pushed = (contours, d, wrong = new Set(wrongDirection(contours))) => (!d ? contours : contours.map((c, ci) => {
  const n = c.length; const by = wrong.has(ci) ? -d : d;
  return c.map((p, i) => {
    let a = i; let b = i;
    do { a = (a - 1 + n) % n; } while (a !== i && c[a].x === p.x && c[a].y === p.y);
    do { b = (b + 1) % n; } while (b !== i && c[b].x === p.x && c[b].y === p.y);
    const u = unit(p.x - c[a].x, p.y - c[a].y); const w = unit(c[b].x - p.x, c[b].y - p.y); if (!u || !w) return p;
    // ink lies to the right of the way an outline runs, so the paper is to the left
    const x = -(u[1] + w[1]); const y = u[0] + w[0]; const l = Math.hypot(x, y); if (l < 1e-6) return p;
    const k = by / Math.max(0.35, l / 2); return { ...p, x: p.x + (x / l) * k, y: p.y + (y / l) * k };
  });
}));
