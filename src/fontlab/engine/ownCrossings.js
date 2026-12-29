// Where one shape crosses itself: the loop of an α, the bar of a t that is one outline, a stroke written over its own beginning.
// Such an outline holds no crossing any more, only the corners it left: a side of one stroke comes to a corner, and beyond the
// other stroke the same side goes on. The way between two such corners (a `chord`) is where the one stroke ends on the other.
// The chords cut the ink into parts, and the Eraser takes the parts that are touched (`to-crossing`, eraser.js).
//
// Every edge has the ink on the side the outer contour has it. The parts are walked round edge by edge, a chord once each way;
// what is left is the edges of the parts that stay, a chord only where the part beyond it went. The old points stay the objects they were.

import { asNumbers, signedArea } from './outline';

const RAD = Math.PI / 180;
const CORNER = 18; // a turn smaller than this is a curve
const STRAY = 30; // how far a side may turn on its way under the other stroke
const r = Math.round;
const turnOf = (a, b) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d <= -Math.PI) d += 2 * Math.PI; return d; };
const inside = (x, y, v) => { let yes = false; const n = v.length; for (let i = 0, j = n - 2; i < n; j = i, i += 2) { const ay = v[i + 1]; const by = v[j + 1]; if ((ay > y) !== (by > y) && x < ((v[j] - v[i]) * (y - ay)) / (by - ay) + v[i]) yes = !yes; } return yes; };
const cut = (a, b, c, d) => { const s = (p, q, o) => (q.x - p.x) * (o.y - p.y) - (q.y - p.y) * (o.x - p.x); return s(a, b, c) * s(a, b, d) < 0 && s(c, d, a) * s(c, d, b) < 0; };

/** The corners that go into the ink: { ci, i, p, come, go } (the way the outline arrives and leaves, as angles). */
const innerCorners = (contours, sign) => contours.flatMap((c, ci) => {
  const n = c.length; if (n < 3) return [];
  return c.flatMap((p, i) => {
    if (!p.on) return [];
    let a = 1; while (a < n && Math.hypot(c[(i - a + n) % n].x - p.x, c[(i - a + n) % n].y - p.y) < 0.5) a++;
    let b = 1; while (b < n && Math.hypot(c[(i + b) % n].x - p.x, c[(i + b) % n].y - p.y) < 0.5) b++;
    const from = c[(i - a + n) % n]; const to = c[(i + b) % n]; const come = Math.atan2(p.y - from.y, p.x - from.x); const go = Math.atan2(to.y - p.y, to.x - p.x);
    return turnOf(come, go) * sign < -CORNER * RAD ? [{ ci, i, p, come, go }] : [];
  });
});

/** Whether what a chord takes off is a stroke and not a bump of the edge: it is not much flatter than the chord is long. */
const stands = (c, a, b, len) => {
  if (a.ci !== b.ci) return true; const n = c.length;
  const part = (i, j) => { let s = 0; for (let k = i, m = (j - i + n) % n; m > 0; m--) { const p = c[k]; k = (k + 1) % n; const q = c[k]; s += p.x * q.y - q.x * p.y; } const p = c[j]; const q = c[i]; return Math.abs(s + p.x * q.y - q.x * p.y) / 2; };
  return Math.min(part(a.i, b.i), part(b.i, a.i)) > len * len * 0.3;
};

/** The chords between corners, the straightest first; none crosses another or leaves the ink. */
const chordsOf = (contours, corners) => {
  const flat = contours.map(asNumbers); const ink = (x, y) => flat.reduce((k, v) => k + (inside(x, y, v) ? 1 : 0), 0) % 2 === 1; const all = [];
  corners.forEach((a) => corners.forEach((b) => {
    if (a === b) return; const len = Math.hypot(b.p.x - a.p.x, b.p.y - a.p.y); if (len < 2) return;
    const way = Math.atan2(b.p.y - a.p.y, b.p.x - a.p.x); const off = Math.abs(turnOf(a.come, way)) + Math.abs(turnOf(way, b.go));
    if (Math.abs(turnOf(a.come, way)) > STRAY * RAD || Math.abs(turnOf(way, b.go)) > STRAY * RAD) return;
    if (!stands(contours[a.ci], a, b, len)) return;
    if (![0.06, 0.25, 0.5, 0.75, 0.94].every(t => ink(a.p.x + (b.p.x - a.p.x) * t, a.p.y + (b.p.y - a.p.y) * t))) return;
    for (const v of flat) for (let i = 0, j = v.length - 2; i < v.length; j = i, i += 2) if (cut(a.p, b.p, { x: v[j], y: v[j + 1] }, { x: v[i], y: v[i + 1] })) return;
    all.push({ a, b, way, len, score: len * (1 + off * 2) });
  }));
  all.sort((x, y) => x.score - y.score); const out = [];
  all.forEach((c) => { if (!out.some(o => o.a === c.a || o.b === c.b || (o.a === c.b && o.b === c.a) || cut(o.a.p, o.b.p, c.a.p, c.b.p))) out.push(c); });
  return out;
};

// --- a crossing at a narrow angle ---
// There the pen's smooth side runs on from one stroke into the other and leaves no corner on it: only the notch between the
// two arms and the pointed end of the hole are left. The two places across from them are looked for on the sides.

/** The stretches of a contour: { i: the number of its first point, P: its two to four points, n: how many of the contour's it holds }. */
const stretches = (c) => {
  const out = []; const n = c.length; const first = c.findIndex(p => p.on); if (first < 0) return out;
  for (let k = 0, a = c[first]; k < n;) {
    const at = (j) => c[(first + k + j) % n]; const p = at(1); let P; let step;
    if (p.on) { P = [a, p]; step = 1; } else if (p.cubic) { P = [a, p, at(2), at(3)]; step = 3; } else { const q = at(2); P = [a, p, q.on ? q : { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, on: true }]; step = q.on ? 2 : 1; }
    out.push({ i: (first + k) % n, P, n: step }); a = P[P.length - 1]; k += step;
  }
  return out;
};
const mix = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
/** A stretch halved at t: the points of the first half and of the second, the place between them in both. */
const halves = (P, t) => { const one = [P[0]]; const two = [P[P.length - 1]]; let row = P; while (row.length > 1) { row = row.slice(1).map((q, i) => mix(row[i], q, t)); one.push(row[0]); two.unshift(row[row.length - 1]); } return [one, two]; };
const whole = (p, cubic) => ({ x: r(p.x), y: r(p.y), on: false, ...(cubic ? { cubic: true } : {}) });

/** The contours with a point put in where `cost` is least: { contours, p } or null. */
const pointWhere = (contours, cost) => {
  let best = null;
  contours.forEach((c, ci) => stretches(c).forEach((s) => { const len = Math.hypot(s.P[s.P.length - 1].x - s.P[0].x, s.P[s.P.length - 1].y - s.P[0].y); const n = Math.max(4, Math.min(40, Math.ceil(len / 6))); for (let k = 0; k <= n; k++) { const t = k / n; const p = halves(s.P, t)[0].at(-1); const w = cost(p); if (w < (best ? best.w : Infinity)) best = { ci, s, t, w }; } }));
  if (!best) return null; const c = contours[best.ci]; const { s, t } = best; const last = s.P[s.P.length - 1];
  if (t === 0 && c.includes(s.P[0])) return { contours, p: s.P[0] }; if (t === 1 && c.includes(last)) return { contours, p: last };
  const [one, two] = halves(s.P, t); const mid = one.at(-1); const p = { x: r(mid.x), y: r(mid.y), on: true }; const cubic = s.P.length === 4;
  const start = [...c.slice(s.i), ...c.slice(0, s.i)]; const kept = start.slice(s.n + (c.includes(last) ? 0 : 1)); // from the stretch's end on
  const head = c.includes(s.P[0]) ? [s.P[0]] : [whole(start[0], false), { x: r(s.P[0].x), y: r(s.P[0].y), on: true }];
  const tail = c.includes(last) ? [] : [{ x: r(last.x), y: r(last.y), on: true }, start[s.n]];
  const made = [...head, ...one.slice(1, -1).map(q => whole(q, cubic)), p, ...two.slice(1, -1).map(q => whole(q, cubic)), ...tail, ...kept.filter(q => !head.includes(q) && !tail.includes(q))];
  return { contours: contours.map((x, i) => (i === best.ci ? made : x)), p };
};

/** The four chords of a crossing whose sides left no corner: { contours, chords, corners } or null. */
const narrow = (contours, corners, sign) => {
  if (contours.some(c => c.some(p => !p.on && !p.cubic))) return null; // (a pen's outline has curves with two handles)
  const sharp = corners.filter(k => Math.abs(turnOf(k.come, k.go)) > 70 * RAD); let best = null;
  const isHole = contours.map(c => signedArea(c) * sign < 0);
  sharp.filter(k => !isHole[k.ci]).forEach(notch => sharp.filter(k => isHole[k.ci]).forEach((end) => {
    const len = Math.hypot(notch.p.x - end.p.x, notch.p.y - end.p.y); const hole = contours[end.ci]; const mid = hole.reduce((s, p) => ({ x: s.x + p.x / hole.length, y: s.y + p.y / hole.length }), { x: 0, y: 0 });
    // the notch lies on from the hole's pointed end, away from the hole
    if (len > 2 && Math.abs(turnOf(Math.atan2(end.p.y - mid.y, end.p.x - mid.x), Math.atan2(notch.p.y - end.p.y, notch.p.x - end.p.x))) < 50 * RAD && (!best || len < best.len)) best = { notch: notch.p, end: end.p, len };
  }));
  if (!best) return null; const { notch: C, end: H, len } = best; const side = (p) => ((H.x - C.x) * (p.y - C.y) - (H.y - C.y) * (p.x - C.x)) / len;
  const across = (s) => (p) => { if (side(p) * s < 1) return Infinity; const w = Math.hypot(p.x - C.x, p.y - C.y) + Math.hypot(p.x - H.x, p.y - H.y); return w < len * 4 + 200 ? w : Infinity; };
  const one = pointWhere(contours, across(1)); const two = one && pointWhere(one.contours, across(-1)); if (!two) return null;
  const nodeOf = (p) => { const ci = two.contours.findIndex(c => c.includes(p)); const c = two.contours[ci]; const i = c.indexOf(p); const a = c[(i - 1 + c.length) % c.length]; const b = c[(i + 1) % c.length]; return { ci, i, p, come: Math.atan2(p.y - a.y, p.x - a.x), go: Math.atan2(b.y - p.y, b.x - p.x) }; };
  const [c, h, s, t] = [C, H, one.p, two.p].map(nodeOf);
  return { contours: two.contours, chords: [[c, s], [c, t], [h, s], [h, t]].map(([a, b]) => ({ a, b, way: Math.atan2(b.p.y - a.p.y, b.p.x - a.p.x), len: Math.hypot(b.p.x - a.p.x, b.p.y - a.p.y), straight: true })) };
};

/** The points between the ends of a chord: none for a straight side, the handles of a curve for a bent one. */
const chordPoints = (c, cubic, back) => {
  if (!cubic || c.straight || (Math.abs(turnOf(c.a.come, c.way)) < 0.04 && Math.abs(turnOf(c.way, c.b.go)) < 0.04)) return [];
  const h = c.len / 3; const pts = [[c.a.p.x + Math.cos(c.a.come) * h, c.a.p.y + Math.sin(c.a.come) * h], [c.b.p.x - Math.cos(c.b.go) * h, c.b.p.y - Math.sin(c.b.go) * h]].map(([x, y]) => ({ x: r(x), y: r(y), on: false, cubic: true }));
  return back ? pts.reverse() : pts;
};

/** The loops that a set of edges makes: at a corner the way that keeps closest to the ink is taken. */
const loopsOf = (edges, sign) => {
  const from = new Map(); edges.forEach(e => from.set(e.a, [...(from.get(e.a) || []), e])); const used = new Set(); const out = [];
  edges.forEach((first) => {
    if (used.has(first)) return; const loop = []; let e = first;
    while (e && !used.has(e)) {
      used.add(e); loop.push(e); const next = (from.get(e.b) || []).filter(x => (!used.has(x) || x === first) && !(x.chord && x.chord === e.chord));
      const was = e; e = next.reduce((best, x) => (!best || turnOf(was.arrives, x.leaves) * sign > turnOf(was.arrives, best.leaves) * sign ? x : best), null); if (e === first) break;
    }
    out.push(loop);
  });
  return out;
};
const contourOf = (loop) => loop.flatMap(e => [...(e.a ? [e.a.p] : []), ...e.pts]);
// a corner that became a place on a straight side is no longer needed; on a curve it is smooth now
const calm = (c, nodes) => c.flatMap((p, i) => {
  if (!nodes.has(p)) return [p]; const a = c[(i - 1 + c.length) % c.length]; const b = c[(i + 1) % c.length]; const d = Math.abs(turnOf(Math.atan2(p.y - a.y, p.x - a.x), Math.atan2(b.y - p.y, b.x - p.x)));
  if (a.on && b.on && d < 0.02 && c.length > 3) return []; return !(a.on && b.on) && d < 0.09 && !p.smooth ? [{ ...p, smooth: true }] : [p];
});

/**
 * One shape (its outer contour with its holes) parted where it crosses itself.
 * @param touches  (contour runs as numbers [x, y, …], the loop as numbers) => whether the tip is on the part
 * @returns {{ gone: object[][], left: object[][] } | null} the parts that are touched (none: only the middle of a crossing is) and what stays;
 *   null when it does not cross itself or all of it is touched
 */
export const ownParts = (contours, touches) => {
  const sign = contours.reduce((s, c) => { const a = signedArea(c); return Math.abs(a) > Math.abs(s) ? a : s; }, 0) > 0 ? 1 : -1;
  const corners = innerCorners(contours, sign); if (corners.length < 2 || corners.length > 400) return null;
  const chords = chordsOf(contours, corners); const got = chords.length ? partsBy(contours, chords, sign, touches) : null; if (got) return got;
  const n = narrow(contours, corners, sign); return n ? partsBy(n.contours, n.chords, sign, touches) : null;
};
const partsBy = (contours, chords, sign, touches) => {
  const nodes = new Set(chords.flatMap(c => [c.a, c.b])); const cubic = contours.some(c => c.some(p => p.cubic)); const edges = []; const alone = [];
  contours.forEach((c, ci) => {
    const mine = [...nodes].filter(k => k.ci === ci).sort((a, b) => a.i - b.i); if (!mine.length) { alone.push(c); return; }
    mine.forEach((a, k) => { const b = mine[(k + 1) % mine.length]; const n = (b.i - a.i + c.length) % c.length || c.length; const pts = Array.from({ length: n - 1 }, (_, j) => c[(a.i + 1 + j) % c.length]); edges.push({ a, b, pts, leaves: a.go, arrives: b.come }); });
  });
  chords.forEach((c) => {
    const turn = c.way + Math.PI; edges.push({ a: c.a, b: c.b, pts: chordPoints(c, cubic, false), leaves: c.way, arrives: c.way, chord: c });
    edges.push({ a: c.b, b: c.a, pts: chordPoints(c, cubic, true), leaves: turn, arrives: turn, chord: c });
  });
  // the parts: each an outer loop, with the loops that run the other way and lie in it
  const loops = loopsOf(edges, sign).map((loop) => { const c = contourOf(loop); return { loop, c, v: asNumbers(c), area: signedArea(c) }; });
  alone.forEach(c => loops.push({ loop: null, c, v: asNumbers(c), area: signedArea(c) }));
  const parts = loops.filter(l => l.area * sign > 0).map(l => ({ ...l, holes: [] }));
  loops.filter(l => l.area * sign <= 0).forEach((h) => { const host = parts.filter(p => p.v !== h.v && inside(h.v[0], h.v[1], p.v)).sort((x, y) => Math.abs(x.area) - Math.abs(y.area))[0]; if (host) host.holes.push(h); });
  if (parts.length < 2) return null;
  const runs = (l) => (l.loop ? l.loop.filter(e => !e.chord).map(e => asLine([e.a.p, ...e.pts, e.b.p])) : [[...l.v, l.v[0], l.v[1]]]);
  const bare = parts.filter(p => [p, ...p.holes].every(l => l.loop?.every(e => e.chord))); // (the middle of a crossing, where both strokes lie: a touch there takes neither)
  const on = parts.filter(p => !bare.includes(p) && touches([p, ...p.holes].flatMap(runs), p.v, p.holes.map(h => h.v))); if (!on.length) return bare.some(p => touches([], p.v, [])) ? { gone: [], left: contours } : null; if (on.length + bare.length === parts.length) return null;
  const build = (list) => {
    const all = list.flatMap(p => [p, ...p.holes]); const mine = all.flatMap(l => l.loop || []); const both = new Map(); mine.forEach((e) => { if (e.chord) both.set(e.chord, (both.get(e.chord) || 0) + 1); });
    const made = loopsOf(mine.filter(e => !e.chord || both.get(e.chord) < 2), sign).map(l => calm(contourOf(l), new Set([...nodes].map(k => k.p)))).filter(c => c.length > 2 && Math.abs(signedArea(c)) > 16);
    return [...made, ...all.filter(l => !l.loop).map(l => l.c)];
  };
  return { gone: build(on), left: build(parts.filter(p => !on.includes(p))) };
};
/** A run of an outline that is not closed, as numbers. */
const asLine = (pts) => {
  const out = [pts[0].x, pts[0].y];
  for (let i = 1, a = pts[0]; i < pts.length;) {
    const p = pts[i]; if (p.on) { out.push(p.x, p.y); a = p; i++; continue; }
    const q = pts[i + 1]; const two = p.cubic; let end = two ? pts[i + 2] : q; let step = two ? 3 : 2; if (!two && q && !q.on) { end = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, on: true }; step = 1; } if (!end) break;
    for (let k = 1; k <= 12; k++) { const t = k / 12; const u = 1 - t; if (two) out.push(u * u * u * a.x + 3 * u * u * t * p.x + 3 * u * t * t * q.x + t * t * t * end.x, u * u * u * a.y + 3 * u * u * t * p.y + 3 * u * t * t * q.y + t * t * t * end.y); else out.push(u * u * a.x + 2 * u * t * p.x + t * t * end.x, u * u * a.y + 2 * u * t * p.y + t * t * end.y); }
    a = end; i += step;
  }
  return out;
};
