// Live strokes changed as strokes: rubbed in two, cut with the knife, gone on with from an end, drawn again,
// sized with the pen as it was. What comes out is live strokes again (live.js), never a bare outline, so each piece can still be
// bent, made thicker or given another brush. Everything here is plain data in and out; the outlines are made by live.js.

import { asNumbers } from './outline';
import { insideOf } from './rubTips';
import { newId, openLine, packLine } from './live';
import { withHandOf } from './aids';
import { steady } from './curveFit';
import { modelled } from './modelLine';
import { brushNow } from './brushSet';
import { brushStops, isNewBrush, readBrush } from './brushes';
import { usualPace } from './nibMoves';
import { nibSizeFor, nibStops } from './strokeOutline';
import { cleanNibs, nibAt } from './strokeWidths';

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const mix = (a, b, t) => { const o = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, t: (a.t || 0) + ((b.t || 0) - (a.t || 0)) * t }; if (a.p != null && b.p != null) o.p = a.p + (b.p - a.p) * t; if (a.turn != null && b.turn != null) o.turn = a.turn + (b.turn - Math.round((b.turn - a.turn) / 180) * 180 - a.turn) * t; return o; }; // (a nib is the same after half a turn: from 175° to −175° it is ten degrees)
const sums = (l) => { const s = [0]; for (let i = 1; i < l.length; i++) s.push(s[i - 1] + dist(l[i], l[i - 1])); return s; };

/** The line the nib runs along, steadied as it is painted, with the pressure and the lean of the hand at each place. */
export const nibLine = (item) => {
  const line = openLine(item.line); const raw = item.raw ? openLine(item.raw) : line;
  const calm = item.steady && line.length > 2 ? steady(line, item.steady) : line;
  return calm === line && raw === line ? line : carried(calm, raw);
};
/** A line with what the hand's own line (`raw`) says at each part of its way: its pressure, its lean, its times. */
export const carried = (line, raw) => withHandOf(raw.length > line.length ? atPlacesOf(line, raw) : line, raw, true);
/** A line with places added so far along it as the hand's own places lie along theirs: a straight stroke has only its two ends, and what the pen said lies between them. */
const atPlacesOf = (line, raw) => {
  const s = sums(line); const all = s.at(-1); const h = sums(raw); const long = h.at(-1); if (!(all > 0) || !(long > 0)) return line; const out = []; let k = 0;
  line.forEach((p, i) => {
    out.push(p); if (i + 1 === line.length) return; const d = s[i + 1] - s[i]; if (!(d > 0)) return;
    for (; k < h.length; k++) { const at = (h[k] / long) * all - s[i]; if (at >= d - 1e-3) break; if (at > 1e-3) out.push({ x: p.x + ((line[i + 1].x - p.x) * at) / d, y: p.y + ((line[i + 1].y - p.y) * at) / d, t: 0 }); }
  });
  return out;
};
/** A line that says how quick the hand usually was along the longer one it belongs to. */
const paced = (line, pace) => (pace > 0 && line.length ? [{ ...line[0], pace }, ...line.slice(1)] : line);
/** Whether a line comes back to where it began. */
const isRing = (l) => l.length > 3 && dist(l[0], l[l.length - 1]) < 1;
/** The stretch of a line from `from` to `to` (units along it). */
const slice = (line, from, to) => {
  const s = sums(line); const out = []; const put = (p) => { if (!out.length || dist(p, out[out.length - 1]) > 1e-6) out.push(p); };
  for (let i = 0; i + 1 < line.length; i++) {
    const d = s[i + 1] - s[i]; if (d <= 0 || s[i + 1] < from || s[i] > to) continue;
    if (!out.length) put(mix(line[i], line[i + 1], clamp((from - s[i]) / d, 0, 1)));
    if (s[i + 1] <= to) put(line[i + 1]); else put(mix(line[i], line[i + 1], (to - s[i]) / d));
  }
  return out;
};
/** The places set by hand along a stroke, said again for the piece `from`–`to` (shares). */
const nibsIn = (nibs, from, to) => {
  const all = cleanNibs(nibs); if (!all.length || !(to > from)) return null;
  const at = [0, ...all.map(o => (o.at - from) / (to - from)).filter(t => t > 1e-6 && t < 1 - 1e-6), 1];
  const out = cleanNibs(at.map(t => ({ ...nibAt(all, from + t * (to - from), {}), at: t }))); return out.length ? out : null;
};
/** What an end is once the stroke was parted there: a straight cut along the edge of what parted it (a taper, a hook or a ball belongs to the end that is gone). */
const partedBrush = (brush, atStart, atEnd, cutIn = null, cutOut = null) => {
  if (!atStart && !atEnd) return brush;
  const rec = isNewBrush(brush) ? brush : { ...readBrush(brush), name: brush.name };
  const end = (cut) => (cut ? { kind: 'cut', angle: cut.angle } : { kind: 'nib' });
  return { ...rec, ends: { entry: atStart ? end(cutIn) : rec.ends?.entry || { kind: 'nib' }, exit: atEnd ? end(cutOut) : rec.ends?.exit || { kind: 'nib' } } };
};
/**
 * Pieces of a stroke as strokes of their own.
 * @param spans  [[from, to], …] in units along `nibLine(item)`, in order
 * @param cut    { angle }: parted by a straight cut (the knife); or (at) → the same, for the place at `at` units
 */
export const partsOf = (item, spans, { cut = null, line = nibLine(item) } = {}) => {
  const total = sums(line).at(-1); const ring = isRing(line);
  const cutAt = (v) => (typeof cut === 'function' ? cut(v) : cut);
  const pace = usualPace(openLine(item.raw || item.line)); // (its quick and slow parts were measured by the pace of the whole)
  const one = (pts, from, to, atStart, atEnd, a = from, z = to) => {
    const { raw: _raw, bends: _bends, curled: _curled, at: _at, steady: _steady, nibs: _nibs, ...same } = item; const nibs = nibsIn(item.nibs, from / total, to / total);
    return { ...same, id: newId(), line: packLine(paced(pts, pace), 0.4, ...(item.steady ? [] : [1])), brush: partedBrush(item.brush, atStart, atEnd, atStart ? cutAt(a) : null, atEnd ? cutAt(z) : null), ...(nibs ? { nibs } : {}) };
  };
  const list = spans.filter(([a, b]) => b > a); const first = list[0]; const last = list[list.length - 1];
  // a ring parted once is one open stroke, through the place where it began
  if (ring && list.length > 1 && first[0] <= 1e-6 && last[1] >= total - 1e-6) {
    const joined = one([...slice(line, last[0], total), ...slice(line, 0, first[1]).slice(1)], 0, total, true, true, last[0], first[1]); delete joined.nibs;
    // (what was set by hand along the ring goes with its two pieces)
    const share = (total - last[0]) / (total - last[0] + first[1]); const a = nibsIn(item.nibs, last[0] / total, 1); const z = nibsIn(item.nibs, 0, first[1] / total); if (a || z) joined.nibs = [...(a || []).map(o => ({ ...o, at: o.at * share })), ...(z || []).map(o => ({ ...o, at: share + o.at * (1 - share) }))];
    return [...list.slice(1, -1).map(([a, b]) => one(slice(line, a, b), a, b, true, true)), joined];
  }
  return list.map(([a, b]) => one(slice(line, a, b), a, b, a > 1e-6, b < total - 1e-6));
};

// --- the eraser -----------------------------------------------------------------------------------------------

/** Whether the eraser came anywhere near a stroke: a look at the boxes, before anything is worked out. */
const nearTrails = (item, trails, R) => {
  const pad = R + (item.size || 0) * 2.5; let a = null; let b = null; const more = (o, x, y) => (o ? { x0: Math.min(o.x0, x), y0: Math.min(o.y0, y), x1: Math.max(o.x1, x), y1: Math.max(o.y1, y) } : { x0: x, y0: y, x1: x, y1: y });
  (item.line || []).forEach(([x, y]) => { a = more(a, x, y); }); trails.forEach(t => t.forEach((p) => { b = more(b, p.x, p.y); }));
  return !!a && !!b && a.x0 - pad <= b.x1 && b.x0 <= a.x1 + pad && a.y0 - pad <= b.y1 && b.y0 <= a.y1 + pad;
};
/** What the nib covers at places along the stroke: [{ x, y, s, tip: [{ x, y }] }]. */
const stopsAlong = (item) => {
  const line = openLine(item.line); const opts = { raw: openLine(item.raw || item.line), steadyBy: item.steady || 0 };
  if (isNewBrush(item.brush)) return nibStops(line, nibSizeFor(line, item.size, readBrush(item.brush), item.steady || 0), readBrush(item.brush), { ...opts, tolerance: item.tol || 1.5, nibs: item.nibs || null }).map(q => ({ x: q.x, y: q.y, s: q.s, tip: q.tips.flat() }));
  let s = 0; const stops = brushStops(line, item.size, item.brush, opts);
  return stops.map((q, i) => { if (i) s += dist(q, stops[i - 1]); const c = Math.cos((q.turn * Math.PI) / 180); const n = Math.sin((q.turn * Math.PI) / 180); return { x: q.x, y: q.y, s, tip: Array.from({ length: 16 }, (_, k) => { const a = (k / 16) * 2 * Math.PI; const u = q.a * Math.cos(a); const v = q.b * Math.sin(a); return { x: q.x + c * u - n * v, y: q.y + n * u + c * v }; }) }; });
};
/**
 * A stroke the eraser went over. Where the tip took it away right across, the stroke is parted there and what is left
 * stays strokes, each cut along the edge of what was rubbed.
 * @param trails  the hand's lines, [[{ x, y }, …], …] (several: the sides of a mirror)
 * @param width   the eraser's
 * @param band    what it covers as contours, when it is more than a round tip on a line (rubTips.js)
 * @returns  the strokes left (none: it is gone); the same stroke when the tip never touched it; null when the tip only nibbled at it, or did both: that is no matter for a
 *   centre line, the outline is rubbed as any other
 */
export const eraseStroke = (item, given, width, band = null) => {
  const trails = band ? band.map((c) => { const v = asNumbers(c); const l = []; for (let i = 0; i <= v.length; i += 2) l.push({ x: v[i % v.length], y: v[(i % v.length) + 1] }); return l; }) : given;
  if (!nearTrails(item, trails, band ? 1 : width / 2)) return item;
  if (item.kind !== 'stroke' || item.line?.length < 2 || item.brush?.motif || (isNewBrush(item.brush) && item.brush.stamp != null)) return null; // (parted, a pattern or a broken line would be laid out anew on each piece)
  const R = width / 2; const segs = trails.flatMap(t => (t.length > 1 ? t.slice(1).map((b, i) => [t[i], b]) : t.length ? [[t[0], t[0]]] : [])); if (!segs.length) return null;
  const inBand = band ? insideOf(band) : null;
  const within = inBand ? (p) => inBand(p.x, p.y) : (p, r = R) => segs.some(([a, b]) => { const dx = b.x - a.x; const dy = b.y - a.y; const L = dx * dx + dy * dy; const t = L ? clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / L, 0, 1) : 0; return Math.hypot(a.x + dx * t - p.x, a.y + dy * t - p.y) <= r; });
  const stops = stopsAlong(item); if (stops.length < 2) return null;
  const total = stops[stops.length - 1].s; const n = stops.length;
  const looks = stops.map((q, i) => {
    const a = stops[Math.max(0, i - 1)]; const b = stops[Math.min(n - 1, i + 1)]; const L = dist(a, b) || 1; const T = { x: (b.x - a.x) / L, y: (b.y - a.y) / L }; const N = { x: -T.y, y: T.x };
    let lo = Infinity; let hi = -Infinity; q.tip.forEach((p) => { const d = (p.x - q.x) * N.x + (p.y - q.y) * N.y; if (d < lo) lo = d; if (d > hi) hi = d; });
    let hit = 0; for (let k = 0; k < 9; k++) { const d = lo + ((hi - lo) * (k + 0.5)) / 9; if (within({ x: q.x + N.x * d, y: q.y + N.y * d })) hit++; }
    return { s: q.s, wide: hi - lo, gone: hit >= 8, some: hit > 0 };
  });
  if (!looks.some(q => q.some)) return item; if (!looks.some(q => q.gone)) return null;
  const kept = []; let i = 0;
  while (i < n) {
    if (looks[i].gone) { i++; continue; }
    let j = i; while (j + 1 < n && !looks[j + 1].gone) j++;
    // just beside what is gone the tip may still have touched an edge of the stroke; further off it must not have
    const far = (k) => looks[k].wide * 1.5 + R; const left = looks[i].s; const right = looks[j].s;
    for (let k = i; k <= j; k++) if (looks[k].some && !(i > 0 && looks[k].s - left < far(i)) && !(j < n - 1 && right - looks[k].s < far(j))) return null;
    kept.push([i === 0 ? 0 : left, j === n - 1 ? Infinity : right, i > 0 ? looks[i - 1].s : 0, j < n - 1 ? looks[j + 1].s : Infinity]);
    i = j + 1;
  }
  // the stops are measured along the painted line; the same places on the line that is kept. Each piece ends where the line leaves
  // the rubbed place, and is cut along its edge
  const line = nibLine(item); const s = sums(line); const all = s.at(-1); const k = all / (total || 1);
  const at = (d) => { let m = 0; while (m < line.length - 2 && s[m + 1] < d) m++; return mix(line[m], line[m + 1], clamp((d - s[m]) / (s[m + 1] - s[m] || 1), 0, 1)); };
  const edge = (from, to) => { let lo = from; let hi = to; if (!within(at(lo))) { const back = Math.sign(from - to) * R; for (let q = 0; q < 24 && !within(at(clamp(lo, 0, all))); q++) lo += back / 12; lo = clamp(lo, 0, all); } const on = Math.sign(to - from) || 1; for (let q = 0; q < 80 && within(at(hi)) && hi > 0 && hi < all; q++) hi = clamp(hi + on * R * 0.1, 0, all); for (let q = 0; q < 14; q++) { const m = (lo + hi) / 2; if (within(at(m))) lo = m; else hi = m; } return hi; };
  /** The way of the rubbed place's edge at a place of the line: across the shortest way from the eraser's path to it. */
  const cut = (d) => { const p = at(d); let best = null; segs.forEach(([a, b]) => { const dx = b.x - a.x; const dy = b.y - a.y; const L = dx * dx + dy * dy; const t = L ? clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / L, 0, 1) : 0; const vx = p.x - a.x - dx * t; const vy = p.y - a.y - dy * t; const q = Math.hypot(vx, vy); if (L && band ? !best || q < best.q - 1e-6 : !best || q < best.q) best = { q, vx: band ? dy : vx, vy: band ? -dx : vy }; }); return { angle: angleOf(-best.vy, best.vx) }; };
  const spans = kept.map(([a, b, inA, inB]) => [a === 0 ? 0 : edge(inA * k, a * k), b === Infinity ? all : edge(inB * k, b * k)]).filter(([a, b]) => b - a > Math.max(2, item.size * 0.12));
  return partsOf(item, spans, { line, cut });
};

// --- the knife -------------------------------------------------------------------------------------------------

/**
 * A stroke cut along the line a–b: the pieces, each still a stroke, their ends cut along that line. Null when the line does
 * not go right through it (then the outline is cut, as any other).
 */
export const cutStroke = (item, a, b) => {
  if (item.kind !== 'stroke' || item.line?.length < 2 || item.brush?.motif || (isNewBrush(item.brush) && item.brush.stamp != null)) return null;
  const line = nibLine(item); const s = sums(line); const total = s.at(-1); const wx = b.x - a.x; const wy = b.y - a.y; const W = Math.hypot(wx, wy); if (!(W > 0)) return null;
  const at = [];
  for (let i = 0; i + 1 < line.length; i++) {
    const p = line[i]; const q = line[i + 1]; const rx = q.x - p.x; const ry = q.y - p.y; const den = rx * wy - ry * wx; if (Math.abs(den) < 1e-9) continue;
    const t = ((a.x - p.x) * wy - (a.y - p.y) * wx) / den; const u = ((a.x - p.x) * ry - (a.y - p.y) * rx) / den; if (t < 0 || t >= 1 || u < 0 || u > 1) continue;
    const sin = Math.abs(den) / (W * (Math.hypot(rx, ry) || 1)); const half = (item.size * 0.45) / Math.max(0.2, sin);
    // right through: the line goes on past both edges
    if (sin < 0.2 || u * W < Math.min(half, W * 0.45) || (1 - u) * W < Math.min(half, W * 0.45)) continue;
    at.push(s[i] + t * dist(p, q));
  }
  const least = Math.max(2, item.size * 0.1); const cuts = at.sort((x, y) => x - y).filter((v, i, l) => v > least && v < total - least && (!i || v - l[i - 1] > least)); if (!cuts.length) return null;
  if (isRing(line) && cuts.length === 1) return [{ ...partsOf(item, [[0, cuts[0]], [cuts[0], total]], { cut: { angle: angleOf(wx, wy) }, line })[0] }];
  return partsOf(item, [0, ...cuts].map((v, i) => [v, cuts[i] ?? total]), { cut: { angle: angleOf(wx, wy) }, line });
};
const angleOf = (x, y) => { const d = (Math.atan2(y, x) * 180) / Math.PI; return ((Math.round(d * 10) / 10) % 180 + 180) % 180; };

// --- going on from an end --------------------------------------------------------------------------------------

const sameBrush = (a, b) => JSON.stringify(a?.nib ?? a) === JSON.stringify(b?.nib ?? b) && brushNow(a?.name) === brushNow(b?.name);
/** The end of a stroke a new one may go on from: { item, end: 'start' | 'end', x, y, d }; null when none is within `reach` of p. Only strokes of the same brush and width: one pen that was lifted and set down again. */
export const endNear = (strokes, p, reach, { brush, size }) => {
  let best = null;
  strokes.forEach((item) => {
    if (item.kind !== 'stroke' || item.size !== size || !sameBrush(item.brush, brush) || item.line.length < 2) return;
    const l = item.line; if (Math.hypot(l[0][0] - l[l.length - 1][0], l[0][1] - l[l.length - 1][1]) < 1) return; // (a ring has no end)
    [['start', l[0]], ['end', l[l.length - 1]]].forEach(([end, [x, y]]) => { const d = Math.hypot(x - p.x, y - p.y); if (d <= reach && (!best || d < best.d)) best = { item, end, x, y, d }; });
  });
  return best;
};
/** A hand's line with the places that matter, its times as they are; as it is where it was packed before (thinned out twice, too few times would be left to read the pace by). */
const thin = (l, fresh = true) => (fresh && l.length > 2 ? openLine(packLine(l, 0.4)).map(p => ({ ...p, t: p.t + (l[0].t || 0) })) : l);
/** The stroke gone on with: the hand's new line put to its end (or before its start). `steadyBy`: how the new part is steadied; `raw`: the hand's own places, where the new part is a straight line of two. */
export const goOn = (item, end, pts, { steadyBy = 0, raw = null } = {}) => {
  const old = nibLine(item); const from0 = end === 'end' ? old.at(-1) : old[0]; const more = steadyBy && pts.length > 2 ? withHandOf(steady(modelled(pts), steadyBy), pts, true) : pts.length === 2 && raw?.length > 2 ? carried([{ x: from0.x, y: from0.y }, pts[1]], raw) : pts; const l1 = sums(old).at(-1); const l2 = sums(more).at(-1); const all = l1 + l2 || 1;
  const t0 = end === 'end' ? old.at(-1).t || 0 : (more.at(-1).t || 0) - (more[0].t || 0); const later = (l) => { const from = l[0].t || 0; return l.map(p => ({ ...p, t: t0 + 16 + (p.t || 0) - from })); };
  const line = end === 'end' ? [...thin(old, item.steady), ...thin(later(more)).slice(1)] : [...thin([...more].reverse().map((p, i, l) => ({ ...p, t: (l[0].t || 0) - (p.t || 0) }))), ...thin(later(old), item.steady).slice(1)];
  const { raw: _raw, bends: _bends, curled: _curled, steady: _steady, nibs, ...same } = item; const [from, to] = end === 'end' ? [0, l1 / all] : [l2 / all, 1];
  const kept = cleanNibs(nibs).map(o => ({ ...o, at: from + o.at * (to - from) }));
  return { ...same, line: packLine(paced(line, usualPace(openLine(item.raw || item.line))), 0.4, 1), ...(kept.length ? { nibs: kept } : {}) };
};

/**
 * A stroke whose end lies on the middle line of another (where "Snap ends" puts it) goes along when that one is moved or bent
 * (`was` → `now`): the join stays a join. The same stroke when neither end lies there.
 */
export const endFollows = (item, was, now, { near = 2.5 } = {}) => {
  if (item.kind !== 'stroke' || item.id === was.id || item.line.length < 2 || was.line.length !== now.line.length) return item;
  const place = ([x, y]) => {
    let best = null;
    for (let i = 0; i + 1 < was.line.length; i++) { const [ax, ay] = was.line[i]; const [bx, by] = was.line[i + 1]; const dx = bx - ax; const dy = by - ay; const L = dx * dx + dy * dy; if (!L) continue; const t = clamp(((x - ax) * dx + (y - ay) * dy) / L, 0, 1); const d = Math.hypot(ax + dx * t - x, ay + dy * t - y); if (!best || d < best.d) best = { d, i, t }; }
    if (!best || best.d > near) return null; const at = (l) => [0, 1].map(k => l[best.i][k] + (l[best.i + 1][k] - l[best.i][k]) * best.t); const a = at(was.line); const b = at(now.line); return [b[0] - a[0], b[1] - a[1]];
  };
  const go = [place(item.line[0]), place(item.line[item.line.length - 1])]; if (!go.some(g => g && Math.hypot(...g) > 0.05)) return item;
  // each end goes its way, and the line between them follows, less and less
  const l = item.line; const s = [0]; for (let i = 1; i < l.length; i++) s.push(s[i - 1] + Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1])); const all = s[s.length - 1] || 1; const [a, b] = go.map(g => g || [0, 0]); const one = (v) => Math.round(v * 10) / 10;
  return { ...item, line: l.map(([x, y, ...more], i) => { const t = s[i] / all; return [one(x + a[0] * (1 - t) + b[0] * t), one(y + a[1] * (1 - t) + b[1] * t), ...more]; }) };
};

// --- drawn again ------------------------------------------------------------------------------------------------

/** A stroke drawn again: the new line in the old one's place, with its brush, width and name; an end let go within `reach` of the old one's end takes that very place, so a join stays a join. `raw`: the hand's own places, where the line is a straight one of two. */
export const drawnAgain = (item, pts, { reach = 0, steadyBy = 0, tolerance = 1.5, raw = null } = {}) => {
  const old = openLine(item.line); const ends = [old[0], old[old.length - 1]]; let line = pts.slice();
  // written the other way round: its ends are matched the other way
  const turned = dist(line[0], ends[1]) + dist(line[line.length - 1], ends[0]) < dist(line[0], ends[0]) + dist(line[line.length - 1], ends[1]); const [a, z] = turned ? [ends[1], ends[0]] : ends;
  if (dist(line[0], a) <= reach) line = [{ ...line[0], x: a.x, y: a.y }, ...line.slice(1)];
  if (line.length > 1 && dist(line[line.length - 1], z) <= reach) line = [...line.slice(0, -1), { ...line[line.length - 1], x: z.x, y: z.y }];
  const { raw: _raw, bends: _bends, curled: _curled, steady: _steady, nibs: _nibs, at: _at, ...same } = item;
  return { ...same, line: packLine(modelled(line), 0.4), ...(line.length === 2 && raw?.length > 2 ? { raw: packLine(raw) } : {}), ...(steadyBy ? { steady: Math.round(steadyBy * 10) / 10 } : {}), tol: Math.round(tolerance * 10) / 10 };
};

// --- sized with the pen as it was ---------------------------------------------------------------------------------

/** A stroke moved, sized or turned by a matrix [a, b, c, d, e, f] with its line, not its outline; the pen keeps its width (`keepPen`), or grows with it. `turn`: by how many degrees the matrix turns, so that the nib turns along. */
export const transformStroke = (item, m, { keepPen = true, turn = 0 } = {}) => {
  const [a, b, c, d, e, f] = m; const k = Math.sqrt(Math.abs(a * d - b * c)) || 1; const one = (v) => Math.round(v * 10) / 10;
  // (how the pen leaned at a place, the fifth of its numbers, turns with it; the pace on the first grows with the line)
  const go = (l) => l.map(([x, y, ...more]) => { const q = [...more]; if (turn && q[2] != null) q[2] = one(q[2] + turn); if (q[4]) q[4] = Math.round(q[4] * k * 1000) / 1000; return [one(a * x + c * y + e), one(b * x + d * y + f), ...q]; });
  const by = keepPen ? 1 : k;
  const br = item.brush; const angle = (v) => (((v + turn) % 180) + 180) % 180;
  const ends = br?.ends && Object.fromEntries(Object.entries(br.ends).map(([k, q]) => [k, q?.kind === 'cut' && q.angle != null ? { ...q, angle: angle(q.angle) } : q])); // (a cut lies at an angle of its own, also where the nib follows the line)
  const brush = !turn || !br ? br : isNewBrush(br) ? { ...br, ...(br.follow === 0 ? {} : { nib: { ...br.nib, angle: angle(br.nib?.angle || 0) } }), ...(ends ? { ends } : {}) } : br.turn === 'line' ? br : { ...br, angle: ((v) => (v > 90 ? v - 180 : v))(angle(br.angle || 0)) };
  const held = turn && item.nibs?.length ? cleanNibs(item.nibs).filter(o => o.angle != null).map(o => o.angle + turn) : []; const half = held.some(v => Math.abs(v) > 360) ? Math.round((Math.min(...held) + Math.max(...held)) / 360) * 180 : 0; // (half a turn is the same nib: turned again and again the numbers stay small)
  const nibs = item.nibs && (by !== 1 || turn) ? cleanNibs(item.nibs).map(o => ({ ...o, ...(o.size == null ? {} : { size: one(o.size * by) }), ...(o.angle == null ? {} : { angle: o.angle + turn - half }) })) : item.nibs;
  return { ...item, brush, line: go(item.line), ...(item.raw ? { raw: go(item.raw) } : {}), size: Math.max(2, Math.round(item.size * by)), ...(item.steady ? { steady: one(item.steady * k) } : {}), ...(nibs ? { nibs } : {}) };
};
/** Joined strokes sized with their pens as they were (live.js 'join'). */
export const transformJoined = (item, m, opts = {}) => ({ ...item, items: item.items.map(it => transformStroke(it, m, opts)), ...(item.base ? { base: item.base.map(c => c.map(p => ({ ...p, x: Math.round(m[0] * p.x + m[2] * p.y + m[4]), y: Math.round(m[1] * p.x + m[3] * p.y + m[5]) }))) } : {}) });
