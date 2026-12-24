// An outline made from others (cut, thickened, joined) in one master, given to another master with the
// very same points: every stretch of it lies on a stretch of what it was made from, and goes where that
// stretch goes. No path operations, so contours and points can never come out differently, and where
// both masters are alike the outline is the same.

import { wrongDirection } from './outline';

const RUN = 48; // six pieces, eight numbers each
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
const at = (P, t) => {
  const u = 1 - t; const [a, b, c, d] = P;
  if (!c) return { x: u * a.x + t * b.x, y: u * a.y + t * b.y };
  if (!d) { const k = 2 * u * t; return { x: u * u * a.x + k * b.x + t * t * c.x, y: u * u * a.y + k * b.y + t * t * c.y }; }
  const k = 3 * u * u * t; const m = 3 * u * t * t; const v = u * u * u; const w = t * t * t; return { x: v * a.x + k * b.x + m * c.x + w * d.x, y: v * a.y + k * b.y + m * c.y + w * d.y };
};
const unit = (x, y) => { const l = Math.hypot(x, y); return l < 1e-9 ? null : [x / l, y / l]; };
const wayAt = (P, t) => { const a = at(P, Math.max(0, t - 0.02)); const b = at(P, Math.min(1, t + 0.02)); return unit(b.x - a.x, b.y - a.y); };

/** The contours of the sources as straight pieces, in both masters: 8 numbers a piece (from x y, to x y, then the same in the other). */
const piecesOf = (sources) => sources.flatMap(({ from, to }) => {
  const wrong = new Set(wrongDirection(from));
  return from.map((c, ci) => {
    const one = segmentsIn(c); const two = segmentsIn(to[ci]); const v = [];
    one.forEach((s, k) => { const n = s.P.length === 2 ? 1 : PIECES; for (let i = 0; i < n; i++) { const [a, b, x, y] = [at(s.P, i / n), at(s.P, (i + 1) / n), at(two[k].P, i / n), at(two[k].P, (i + 1) / n)]; if (Math.abs(a.x - b.x) + Math.abs(a.y - b.y) > 1e-6) v.push(a.x, a.y, b.x, b.y, x.x, x.y, y.x, y.y); } });
    const boxOf = (from0, to0) => { let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity; for (let i = from0; i < to0; i += 8) { x0 = Math.min(x0, v[i], v[i + 2]); x1 = Math.max(x1, v[i], v[i + 2]); y0 = Math.min(y0, v[i + 1], v[i + 3]); y1 = Math.max(y1, v[i + 1], v[i + 3]); } return [x0, y0, x1, y1]; };
    // a few pieces at a time have a box, so that most of an outline is passed over at once
    const boxes = []; for (let i = 0; i < v.length; i += RUN) boxes.push(...boxOf(i, Math.min(v.length, i + RUN)));
    return { v: Float64Array.from(v), boxes: Float64Array.from(boxes), box: boxOf(0, v.length), last: 0, turn: wrong.has(ci) ? -1 : 1 };
  }).filter(c => c.v.length);
});
const TURNED = 14; // running the other way counts as this many units further off
/** The place on a contour nearest to a point where the outline runs `way`: { d, i: its piece, t }. */
const nearestOn = (c, q, way, most = Infinity) => {
  const { v, boxes, box, turn } = c; const { x, y } = q; if (Math.max(0, box[0] - x, x - box[2], box[1] - y, y - box[3]) >= most) return null;
  let best = null; let least = most;
  const look = (i) => {
    const dx = v[i + 2] - v[i]; const dy = v[i + 3] - v[i + 1]; const l = dx * dx + dy * dy;
    let t = ((x - v[i]) * dx + (y - v[i + 1]) * dy) / l; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = v[i] + dx * t - x; const ey = v[i + 1] + dy * t - y; let d = Math.sqrt(ex * ex + ey * ey); if (d >= least) return;
    if (way) d += (TURNED * (1 - (turn * (dx * way[0] + dy * way[1])) / Math.sqrt(l))) / 2;
    if (d < least) { least = d; best = { d, i, t }; }
  };
  look(c.last); // near where the last one was, most often
  for (let from = 0, k = 0; from < v.length; from += RUN, k += 4) {
    if (Math.max(0, boxes[k] - x, x - boxes[k + 2], boxes[k + 1] - y, y - boxes[k + 3]) >= least) continue;
    for (let i = from; i < from + RUN && i < v.length; i += 8) look(i);
  }
  if (best) c.last = best.i;
  return best;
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
      const looks = (P.length === 3 ? [0.2, 0.5, 0.8] : [0.2, 1 / 3, 2 / 3, 0.8]).map(t => [at(P, t), wayAt(P, t)]); let best = null; let least = Infinity;
      (last ? [last, ...lines.filter(l => l !== last)] : lines).forEach((l) => {
        const bias = l === last ? 0 : 0.6 * looks.length; let sum = bias;
        for (const [q, way] of looks) { const hit = nearestOn(l, q, way, least - sum); if (!hit) return; sum += hit.d; if (sum >= least) return; }
        least = sum; best = l;
      });
      last = best || last || lines[0]; return last;
    });
    const move = (k, t) => { const q = at(segs[k].P, t); const way = wayAt(segs[k].P, t); return moveAt(on[k], nearestOn(on[k], q, way)); };
    // where a stretch was made longer than what it lies on (a bar run into a stem), its end goes with the line, not with the corner the line had
    const endOf = (k, t) => {
      const { P } = segs[k]; const near = P.length === 2 ? 0.5 : 1.5; let best = null;
      for (const u of t ? [1, 0.8, 0.5, 0.2] : [0, 0.2, 0.5, 0.8]) { const hit = nearestOn(on[k], at(P, u), wayAt(P, u)); if (!best || hit.d < best.d) best = hit; if (hit.d < near) break; }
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
  ref.forEach(c => c.forEach((q, i) => { if (!q.on || (i && i % 3 && ref.length < 40)) return; let least = Infinity; lines.forEach((l) => { const hit = nearestOn(l, q, null, least); if (hit) least = hit.d; }); sum += least; n++; }));
  return n ? sum / n : Infinity;
};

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
