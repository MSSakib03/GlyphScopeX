// Calligraphy brushes: a tip of any shape carried along a hand's line, growing and shrinking with
// pressure, speed and direction, and the outline of what it paints.
//
// A brush is plain data (all shares are 0–100), so it can be saved, shared and shown in a preview:
//   thin      the tip's short side, as a share of its long side (100: as wide as long)
//   angle     where the long side points, in degrees
//   edge      how round the tip's corners are (0 sharp, 100 an oval)
//   turn      'stay' (held at one angle), 'line' (turns with the stroke), 'pen' (follows the stylus)
//   pressure  how much pressing changes the size; `feel` −100 soft … 100 firm; `least` the thinnest it gets
//   speed     how much a quick stroke thins
//   swell     how much thinner side and up strokes are than down strokes (a pointed nib)
//   start, end  how long the ends taper, as a share of four brush widths
//   rough     how uneven the edge is
//   cap       the ends of a plain round pen: 'round', 'butt', 'square'
//   motif     a pattern to repeat along the line instead of a tip (motifs.js; 'glyph:name' repeats a glyph)
//   gap       room between its repeats, as a share of one (−50…200)

import { arcBand, arcOf } from './lineArc';
import { brushStroke, combine, removeOverlaps } from './pathops';
import { refit, steady } from './curveFit';
import { MOTIFS, patternAlong, patternPieces } from './motifs';
import { boundsOfContours, contoursToPath, reverseContour, signedArea } from './outline';
// brush engine 2 (see the end of this file)
import { BRUSH_GROUPS, BRUSH_SET, brushById, brushNow, cleanRecord, isNewBrush, readBrush } from './brushSet';
import { usualPace } from './nibMoves';
import { growsByPieces, nibDot, nibReach, nibRing, nibStops, paintNib, stopSteps, strokePolys, wornAs } from './strokeOutline';
import { inkEdge } from './inkEdge';

export const PLAIN = { thin: 100, angle: 0, edge: 100, turn: 'stay', pressure: 0, feel: 0, least: 15, speed: 0, swell: 0, start: 0, end: 0, rough: 0, cap: 'round' };
export const BRUSHES = [
  { id: 'round', name: 'Round pen', about: 'One thickness everywhere, round ends', ...PLAIN },
  { id: 'slant', name: 'Slanted pen', about: 'A little thick and thin: Bengali, Devanagari and their neighbours', ...PLAIN, thin: 54, angle: -28 },
  { id: 'broad', name: 'Broad pen', about: 'A flat nib at 30°: Latin, Cyrillic, Greek, Gothic', ...PLAIN, thin: 14, angle: 30, edge: 10 },
  { id: 'reed', name: 'Reed pen', about: 'The qalam: heavy level strokes for Arabic, Urdu, Persian, Hebrew', ...PLAIN, thin: 16, angle: 62, edge: 25, start: 6, end: 22 },
  { id: 'pointed', name: 'Pointed pen', about: 'Copperplate: hairlines up, swelling strokes down', ...PLAIN, pressure: 70, least: 10, swell: 85, start: 12, end: 18 },
  { id: 'brush', name: 'Ink brush', about: 'A soft brush with pointed ends: Chinese, Japanese, Korean, Mongolian', ...PLAIN, thin: 72, angle: 45, pressure: 85, least: 12, speed: 30, start: 16, end: 70 },
  { id: 'dry', name: 'Dry brush', about: 'The ink brush running out of ink, with a rough edge', ...PLAIN, thin: 45, angle: 40, edge: 50, pressure: 70, least: 25, speed: 35, start: 8, end: 40, rough: 45 },
  { id: 'marker', name: 'Marker', about: 'A chisel tip with soft corners, for signs and posters', ...PLAIN, thin: 42, angle: 45, edge: 40 },
  { id: 'ribbon', name: 'Ribbon', about: 'A flat tip that turns with the line, square at both ends', ...PLAIN, thin: 12, angle: 90, edge: 0, turn: 'line' },
  { id: 'chalk', name: 'Chalk', about: 'Blunt, with a crumbling edge', ...PLAIN, thin: 80, angle: 20, edge: 45, speed: 15, rough: 70 },
];
/** The patterns, as brushes. */
export const PATTERNS = MOTIFS.map(m => ({ id: `pat-${m.id}`, name: m.name, about: '', ...PLAIN, motif: m.id, gap: 0 }));
const LIMITS = { gap: [-50, 200], thin: [4, 100], angle: [-90, 90], edge: [0, 100], pressure: [0, 100], feel: [-100, 100], least: [2, 100], speed: [0, 100], swell: [0, 95], start: [0, 100], end: [0, 100], rough: [0, 100] };

/** A brush with every setting present and in range, whatever it was read from. */
export const cleanBrush = (b) => {
  if (isNewBrush(b)) return cleanRecord(b); // brush engine 2: a brush in the new form (brushSet.js)
  const base = { gap: 0, ...(BRUSHES.find(x => x.id === b?.id) || PATTERNS.find(x => x.id === b?.id) || BRUSHES[0]) }; const out = { ...base, ...(b || {}) };
  if (!out.motif || typeof out.motif !== 'string') { delete out.motif; delete out.gap; }
  Object.entries(LIMITS).forEach(([k, [lo, hi]]) => { if (!(k in out)) return; const v = Number(out[k]); out[k] = Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : base[k]; });
  if (!['stay', 'line', 'pen'].includes(out.turn)) out.turn = 'stay';
  if (!['round', 'butt', 'square'].includes(out.cap)) out.cap = 'round';
  return out;
};
/** Whether a brush is one oval tip that never changes: drawn with the exact stroker. */
const isPlain = (b) => !b.motif && b.edge >= 99 && b.turn === 'stay' && !b.pressure && !b.speed && !b.swell && !b.start && !b.end && !b.rough;

// --- brushes of one's own ------------------------------------------------------------------------

const KEY = 'gsx-brushes'; const LAST = 'gsx-brush';
const store0 = () => { try { return globalThis.localStorage || null; } catch { return null; } };
const read = (store, key, none) => { try { return JSON.parse(store?.getItem(key) || 'null') ?? none; } catch { return none; } };
/** Whether it was kept: in a private window or with the storage full it is not. */
const write = (store, key, v) => { if (!store) return false; try { store.setItem(key, JSON.stringify(v)); return true; } catch { return false; } };
export const listOwnBrushes = (store = store0()) => { const l = read(store, KEY, []); return Array.isArray(l) ? l.filter(b => b && typeof b.name === 'string').map(b => ({ ...cleanBrush(b), id: b.id, name: b.name, own: true })) : []; };
const ownId = (name) => `own-${name.trim().slice(0, 40).trim().toLowerCase()}`;
/** The own brush that saving under this name would replace, or null. */
export const ownBrushNamed = (name, store = store0()) => listOwnBrushes(store).find(b => b.id === ownId(name)) || null;
/** Keep a brush under a name; null when there is no name or it could not be stored. */
export const saveOwnBrush = (name, brush, store = store0()) => {
  const clean = name.trim().slice(0, 40).trim(); if (!clean) return null;
  const made = { ...cleanBrush(brush), id: ownId(clean), name: clean, about: '', own: true };
  return write(store, KEY, [...listOwnBrushes(store).filter(b => b.id !== made.id), made]) ? made : null;
};
/** Take an own brush away; gives the ones that are left. */
export const removeOwnBrush = (id, store = store0()) => { write(store, KEY, listOwnBrushes(store).filter(b => b.id !== id)); return listOwnBrushes(store); };
/** The brush used last, kept between visits: { brush, size (share of the em) }. */
export const lastBrush = (store = store0()) => { const v = read(store, LAST, null); return v?.brush ? { brush: { ...cleanBrush(v.brush), name: brushNow(v.brush.name || '') }, size: Number(v.size) || null } : null; };
export const keepBrush = (brush, size, store = store0()) => write(store, LAST, { brush, size });

/**
 * The brush and size a tab paints with: its own, or the ones used last. A font may have a brush to begin
 * with (`startBrush`): `now` comes before the one used last, until a brush is chosen by hand;
 * `fallback` only stands in where nothing was ever chosen.
 */
let used; // read once
let first = null; let usual = null;
export const startBrush = (now = null, fallback = null) => { first = now || null; usual = fallback || null; };
export const brushOf = (tab, upm) => {
  if (used === undefined) used = lastBrush();
  return { brush: tab.brushTip || first || used?.brush || usual || BRUSHES[0], size: tab.brush ?? Math.round(upm * (used?.size || 0.08)) };
};
export const rememberBrush = (brush, size, upm) => { first = null; used = { brush, size: size / upm }; keepBrush(brush, size / upm); };

/**
 * How one's own stylus presses. Pens and hands differ: what is a light touch on one tablet is half
 * the range on another. Kept in the browser: { lo, hi } the lightest and hardest of a trial, and
 * `bend`, which puts the usual touch in the middle.
 */
const FEEL = 'gsx-pen-feel'; let feel; // read once
export const penFeel = () => { if (feel === undefined) feel = read(store0(), FEEL, null); return feel; };
export const setPenFeel = (v, store = store0()) => { feel = v; if (v) write(store, FEEL, v); else { try { store?.removeItem(FEEL); } catch { /* private mode */ } } return v; };
/** From the pressures of a trial (light, usual and hard strokes); null when they say nothing. */
export const measureFeel = (list) => {
  const l = list.filter(v => v > 0 && v <= 1).sort((a, b) => a - b); if (l.length < 20) return null;
  const at = (q) => l[Math.round(q * (l.length - 1))]; const lo = at(0.04); const hi = at(0.97); if (hi - lo < 0.05) return null;
  const mid = Math.max(0.1, Math.min(0.9, (at(0.5) - lo) / (hi - lo)));
  return { lo: Math.round(lo * 1000) / 1000, hi: Math.round(hi * 1000) / 1000, bend: Math.round((Math.log(0.5) / Math.log(mid)) * 1000) / 1000 };
};
export const feltPress = (p, f = penFeel()) => (!f || !(f.hi > f.lo) ? p : Math.max(0.01, Math.min(1, Math.max(0, (p - f.lo) / (f.hi - f.lo)) ** (f.bend || 1))));

/** Whether a pen says the same pressure all the time: it has none to give, and the brush does better with the pace and the way of the hand. */
export const deadPress = (pts) => { const p = pts.map(q => q.p).filter(v => v != null); return p.length >= 12 && p.length === pts.length && Math.max(...p) - Math.min(...p) < 0.004; };
/** The places of a hand without what its pen said of pressure. */
export const pressless = (pts) => pts.map((q) => { const o = { ...q }; delete o.p; return o; });
// a pen that knows how its barrel is turned: most say 0 all the time, so the first other value tells it from them
let barrel = false;
// where the barrel stood when such a pen first touched the page: there the nib lies at the angle it is set to, however the pen is held
let barrelZero = null;
export const forgetBarrel = () => { barrel = false; barrelZero = null; };
/** Whether a pen that tells how its barrel is turned has been seen. */
export const knowsBarrel = () => barrel;
/** What a pointer event says about the hand: pressure and lean of a stylus, and the time. A mouse and most fingers say nothing of pressure. `angle`: what the nib in hand is set to. */
export const handOf = (e, angle = 45) => {
  const out = { t: e.timeStamp || 0 };
  const p = e.pressure; if (e.pointerType === 'pen' || (e.pointerType === 'touch' && p > 0 && p < 1 && p !== 0.5)) out.p = feltPress(p);
  if (e.pointerType === 'pen' && (e.tiltX || e.tiltY)) {
    // the flat tip lies across the way the pen leans
    const lean = (Math.atan2(-Math.tan((e.tiltY * Math.PI) / 180), Math.tan((e.tiltX * Math.PI) / 180)) * 180) / Math.PI;
    out.turn = lean + 90;
  }
  if (e.pointerType === 'pen' && e.twist) barrel = true;
  // turned in the fingers, the flat tip turns with the barrel: that is what such a pen is for, and it goes before the lean
  if (barrel && e.pointerType === 'pen' && e.twist !== undefined) {
    if (barrelZero === null && (e.type === 'pointerdown' || e.buttons > 0)) barrelZero = e.twist;
    out.twist = e.twist; out.turn = ((angle - (e.twist - (barrelZero ?? e.twist)) + 900) % 360) - 180;
  }
  return out;
};

// --- from a line to the places the tip touches ------------------------------------------------------

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
const lengthsOf = (pts) => { const s = [0]; for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + dist(pts[i], pts[i - 1])); return s; };

/** Values given at places along one line, read at shares of its length, evened out over `reach` (a share). */
const readAlong = (raw, pick) => {
  const s = lengthsOf(raw); const total = s[s.length - 1] || 1; const v = raw.map(pick);
  const even = v.map((_, i) => { let sum = 0; let n = 0; for (let j = Math.max(0, i - 3); j <= Math.min(v.length - 1, i + 3); j++) { const w = 4 - Math.abs(i - j); sum += v[j] * w; n += w; } return sum / n; });
  let k = 0;
  return (share) => { const at = share * total; if (at < s[k]) k = 0; while (k < s.length - 2 && s[k + 1] < at) k++; const d = s[k + 1] - s[k]; return raw.length < 2 ? even[0] : lerp(even[k], even[k + 1], d > 0 ? clamp((at - s[k]) / d) : 0); };
};
/** Smooth noise, −1…1, the same every time for the same place and seed. */
const noise = (x, seed) => { const h = (n) => { const v = Math.sin(n * 127.1 + seed * 311.7) * 43758.5453; return (v - Math.floor(v)) * 2 - 1; }; const i = Math.floor(x); const f = x - i; return lerp(h(i), h(i + 1), f * f * (3 - 2 * f)); };

/**
 * The stops of a brush along a line: where the tip is, how long and wide and how it is turned.
 * @param points  the line to paint: { x, y }
 * @param raw  the hand's own line, with what the stylus said: { x, y, p (0–1, or null), t (ms), turn (degrees) }
 */
export const brushStops = (points, size, brush, { raw = points, steadyBy = 0 } = {}) => {
  if (isNewBrush(brush)) return nibStops(points, size, readBrush(brush), { raw, steadyBy }); // brush engine 2: the stops carry the nib's own polygons
  const b = cleanBrush(brush); const thin = b.thin / 100;
  const given = points.filter((p, i) => i === 0 || dist(p, points[i - 1]) > 1e-6);
  if (!given.length || size <= 0) return [];
  let line = steadyBy && given.length > 2 ? steady(given, steadyBy) : given;
  const s0 = lengthsOf(line); const total = s0[s0.length - 1];
  const felt = raw.some(q => q.p != null); const last = raw[raw.length - 1];
  const press = felt ? readAlong(raw, q => q.p ?? 0.5) : null;
  const shape = (v) => clamp(v) ** (2 ** (b.feel / 50)); // soft: a light touch goes a long way
  const least = b.least / 100;
  const sized = (share) => (b.pressure && press ? lerp(1, lerp(least, 1.12, shape(press(share))), b.pressure / 100) : 1);
  if (total < Math.max(1, size * 0.04)) return [{ x: given[0].x, y: given[0].y, a: (size / 2) * sized(1), b: (size / 2) * sized(1) * thin, turn: b.turn === 'pen' ? last?.turn ?? b.angle : b.angle }];
  const step = Math.max(2, Math.min(size * 0.12, total / 6));
  const n = Math.max(6, Math.ceil(total / step));
  // where the line really bends stays a stop, so its corners are kept
  const shares = new Set(Array.from({ length: n + 1 }, (_, i) => i / n));
  for (let i = 1; i < line.length - 1; i++) { const p = line[i - 1]; const q = line[i]; const r = line[i + 1]; const c = ((q.x - p.x) * (r.x - q.x) + (q.y - p.y) * (r.y - q.y)) / (dist(p, q) * dist(q, r) || 1); if (c < 0.9) shares.add(s0[i] / total); }
  let k = 0; const at = (share) => { const d = share * total; if (d < s0[k]) k = 0; while (k < line.length - 2 && s0[k + 1] < d) k++; const t = clamp((d - s0[k]) / (s0[k + 1] - s0[k] || 1)); return { x: lerp(line[k].x, line[k + 1].x, t), y: lerp(line[k].y, line[k + 1].y, t) }; };
  const list = [...shares].sort((x, y) => x - y);
  let pace = null; let usual = 1;
  if (b.speed && raw.length > 3 && last.t > raw[0].t) {
    const v = raw.map((q, i) => { const o = raw[Math.max(0, i - 1)]; const p = raw[Math.max(1, i)]; const dt = i ? q.t - o.t : p.t - q.t; return dist(i ? o : q, i ? q : p) / Math.max(1, dt); });
    usual = usualPace(raw) || 1;
    const m = new Map(raw.map((q, i) => [q, v[i]])); pace = readAlong(raw, q => m.get(q));
  }
  let near = null; // a flat tip is the same after half a turn: no jumps from 179° to −179°
  const leans = b.turn === 'pen' && raw.some(q => q.turn != null) ? new Map(raw.map((q) => { let v = q.turn ?? near ?? b.angle; if (near !== null) v += Math.round((near - v) / 180) * 180; near = v; return [q, v]; })) : null;
  const penTurn = leans ? readAlong(raw, q => leans.get(q)) : null;
  const inL = (b.start / 100) * size * 4; const outL = (b.end / 100) * size * 4; const squeeze = Math.min(1, (total * 0.9) / Math.max(1, inL + outL));
  const taper = (d, L) => (L * squeeze < 1 ? 1 : lerp(0.05, 1, Math.sin((clamp(d / (L * squeeze)) * Math.PI) / 2)));
  const seed = Math.round(given[0].x * 7 + given[0].y * 13) % 997; const rough = b.rough / 100;
  let way = null;
  const sizes = list.map((share) => {
    const p = at(share); const e = Math.min(0.5, (size * 0.12) / total); const u = at(Math.max(0, share - e)); const w = at(Math.min(1, share + e));
    const L = dist(u, w); const d = L > 1e-6 ? { x: (w.x - u.x) / L, y: (w.y - u.y) / L } : way || { x: 1, y: 0 }; way = d;
    let q = sized(share) * Math.min(taper(share * total, inL), taper((1 - share) * total, outL));
    if (b.swell) { const down = clamp(-d.y); q *= lerp(1 - b.swell / 100, 1, down * down * (3 - 2 * down)); }
    if (pace) q *= clamp(1 - (b.speed / 100) * 0.55 * (pace(share) / usual - 0.8), 0.3, 1.15);
    const turn = b.turn === 'line' ? (Math.atan2(d.y, d.x) * 180) / Math.PI + b.angle : penTurn ? penTurn(share) : b.angle;
    return { x: p.x, y: p.y, d, q, turn, share };
  });
  // a tip grows and shrinks gradually
  const w = Math.max(1, Math.round((size * 0.35) / (total / n)));
  const calm = sizes.map((_, i) => { let sum = 0; let m = 0; const k = Math.min(w, i, sizes.length - 1 - i); for (let j = i - k; j <= i + k; j++) { const c = k + 1 - Math.abs(i - j); sum += sizes[j].q * c; m += c; } return sum / m; });
  return sizes.map(({ x, y, d, turn, share }, i) => {
    let q = calm[i];
    if (rough) { const j = (share * total) / (size * 0.16); q *= 1 + rough * 0.16 * noise(j, seed); const o = rough * size * 0.055 * noise(j * 1.7, seed + 9); x -= d.y * o; y += d.x * o; }
    const half = Math.max(1.5, (size / 2) * q);
    return { x, y, a: half, b: Math.max(1.5, half * thin), turn };
  });
};

// --- the shape of the tip, and what it covers ----------------------------------------------------------

/** The tip at a stop, as a polygon. */
const tipAt = (s, edge) => {
  const c = Math.cos((s.turn * Math.PI) / 180); const n = Math.sin((s.turn * Math.PI) / 180); const pts = [];
  const put = (x, y) => pts.push({ x: s.x + c * x - n * y, y: s.y + n * x + c * y });
  if (edge < 3) { put(-s.a, -s.b); put(s.a, -s.b); put(s.a, s.b); put(-s.a, s.b); return pts; }
  // corners cut by quarter ovals: `edge` of each half side
  const k = edge / 100; const rx = Math.max(s.b, s.a * k) * k; const ry = s.b * k; const m = 5;
  const qx = Math.min(s.a, rx);
  [[1, -1, -90], [1, 1, 0], [-1, 1, 90], [-1, -1, 180]].forEach(([sx, sy, from]) => { for (let i = 0; i <= m; i++) { const t = ((from + (90 * i) / m) * Math.PI) / 180; put(sx * (s.a - qx) + qx * Math.cos(t), sy * (s.b - ry) + ry * Math.sin(t)); } });
  return pts;
};
/** The hull of points (counter-clockwise). */
const hull = (pts) => {
  const p = [...pts].sort((a, b) => a.x - b.x || a.y - b.y); const half = (l) => { const o = []; l.forEach((q) => { while (o.length > 1 && (o[o.length - 1].x - o[o.length - 2].x) * (q.y - o[o.length - 2].y) - (o[o.length - 1].y - o[o.length - 2].y) * (q.x - o[o.length - 2].x) <= 0) o.pop(); o.push(q); }); o.pop(); return o; };
  return [...half(p), ...half(p.reverse())];
};
/** What a brush covers, as overlapping pieces. */
const pieces = (stops, edge) => { const tips = stops.map(s => tipAt(s, edge)); return tips.length === 1 ? [hull(tips[0])] : tips.slice(1).map((t, i) => hull([...tips[i], ...t])); };

/** What the tip covers between each stop and the next: polygons that overlap ([{ x, y }]), for a preview painted piece by piece. */
export const coverOf = (stops, brush) => (isNewBrush(brush) ? stopSteps(stops).flat() : pieces(stops, cleanBrush(brush).edge));
/** The same, kept apart: for each stop but the last the polygons from it to the next (for one stop alone: one list). */
export const coverSteps = (stops, brush) => (isNewBrush(brush) ? stopSteps(stops) : pieces(stops, cleanBrush(brush).edge).map(c => [c]));
/** An SVG path of the stroke while it is being painted (non-zero fill): quick, not yet an outline. */
export const brushPreview = (points, size, brush, { raw, steadyBy = 0, x = 0, y = 0, scale = 1, flip = true, shapeOf = null, nibs = null } = {}) => {
  const b = cleanBrush(brush);
  if (isNewBrush(b)) return hullPath(strokePolys(points, size, readBrush(brush), { raw: raw || points, steadyBy, nibs }), x, y, scale, flip); // brush engine 2: the outline it will have
  if (b.motif) return contoursToPath(patternAlong(steadyBy && points.length > 2 ? steady(points, steadyBy) : points, size, b, { shapeOf }).map(c => c.map(p => ({ ...p, x: x + p.x * scale, y: y + p.y * scale * (flip ? -1 : 1) }))), 1);
  return pieces(brushStops(points, size, b, { raw, steadyBy }), b.edge).map(c => `M${c.map(p => `${(x + p.x * scale).toFixed(1)} ${(y + p.y * scale * (flip ? -1 : 1)).toFixed(1)}`).join('L')}Z`).join('');
};

/** Pieces (lists of contours) as one outline: neighbours first, then their neighbours, for many at once are hard on the joiner. */
const joinPieces = (list) => {
  const inSome = (n, by) => Array.from({ length: Math.ceil(n.length / by) }, (_, i) => n.slice(i * by, (i + 1) * by));
  let layer = inSome(list, 8).map(some => removeOverlaps(some.flat()));
  const meet = (a, b) => a && b && a.xMin <= b.xMax && b.xMin <= a.xMax && a.yMin <= b.yMax && b.yMin <= a.yMax;
  while (layer.length > 1) {
    layer = inSome(layer, 4).map((some) => {
      // each is clean already: a contour that reaches none of the others stays as it is
      const boxes = some.map(boundsOfContours); const free = []; const busy = [];
      some.forEach((cs, i) => cs.forEach((c) => { const b = boundsOfContours([c]); (boxes.some((o, k) => k !== i && meet(b, o)) ? busy : free).push(c); }));
      return [...free, ...removeOverlaps(busy)];
    });
  }
  return layer[0] || [];
};
// the joiner rounds to whole units each time: pieces are joined at a larger scale, so no notches are left
const FINER = 16;
/** Long sides one unit off level or upright are made so. */
const level = (c) => {
  const out = c.map(p => ({ ...p }));
  out.forEach((p, i) => { const q = out[(i + 1) % out.length]; if (!p.on || !q.on) return; const dx = Math.abs(p.x - q.x); const dy = Math.abs(p.y - q.y); if (dy === 1 && dx > 60) q.y = p.y; else if (dx === 1 && dy > 60) q.x = p.x; });
  return out;
};
/** A brush stroke as the first engine paints it (tips joined by the path joiner). PathKit must have loaded. */
export const paintStrokeOld = (points, size, brush, { raw, steadyBy = 0, tolerance = 1.5, shapeOf = null } = {}) => {
  const b = cleanBrush(brush);
  if (b.motif) {
    const { repeats, rails } = patternPieces(steadyBy && points.length > 2 ? steady(points, steadyBy) : points, size, b, { shapeOf }); const joined = joinPieces(repeats);
    return rails.length ? removeOverlaps([...joined, ...rails]) : joined;
  }
  if (isPlain(b)) return brushStroke(points, size, { cap: b.cap, nib: b.thin < 99.5 ? { angle: b.angle, contrast: b.thin / 100 } : null, steadyBy, tolerance });
  const list = pieces(brushStops(points, size, b, { raw, steadyBy }), b.edge).map(c => [c.map(p => ({ x: Math.round(p.x * FINER), y: Math.round(p.y * FINER), on: true }))]);
  if (!list.length) return [];
  return refit(joinPieces(list).map(c => c.map(p => ({ ...p, x: p.x / FINER, y: p.y / FINER }))), tolerance, { always: true }).map(level);
};

// --- brush engine 2 -------------------------------------------------------------------------------
// The outline is walked along the pen's line (strokeOutline.js) and not joined from many tips: fewer
// points, corners where the nib has them. Where a stroke runs over itself the engine hands back the
// tips' hulls, and those are joined as before.

export { BRUSH_GROUPS, BRUSH_SET, brushById, isNewBrush, nibDot, readBrush };

function hullPath(hulls, x, y, scale, flip) { return hulls.map(c => `M${c.map(p => `${(x + p.x * scale).toFixed(1)} ${(y + p.y * scale * (flip ? -1 : 1)).toFixed(1)}`).join('L')}Z`).join(''); }
const joinHulls = (hulls, tolerance) => {
  const list = hulls.map(c => [c.map(p => ({ x: Math.round(p.x * FINER), y: Math.round(p.y * FINER), on: true }))]); if (!list.length) return [];
  return refit(joinPieces(list).map(c => c.map(p => ({ ...p, x: p.x / FINER, y: p.y / FINER }))), tolerance, { always: true }).map(level);
};

/** A stroke with its inside cut out. Where the wall is a unit thin or less the joiner may lose a side of it: then the inside is laid on it turned round. */
const without = (cs, inside) => {
  const ink = (l) => l.reduce((sum, c) => sum + signedArea(c), 0); const got = combine(cs, inside, 'difference');
  const off = (cut) => Math.abs(ink(got) - ink(cs) + ink(cut)) > Math.abs(ink(cs)) * 0.02;
  return off(inside) && off(combine(cs, inside, 'intersect')) ? [...cs, ...inside.map(reverseContour)] : got; // (some of the inside may lie off the stroke)
};

/**
 * A brush stroke by the second engine, whatever the brush (one of the first engine is read into the
 * new form). `nibs`: the nib set by hand at places along the line (strokeWidths.js). PathKit is
 * needed only where the stroke runs over itself or the nib is split.
 */
export const paintStrokeNew = (points, size, brush, { raw, steadyBy = 0, tolerance = 1.5, nibs = null } = {}) => {
  const b = isNewBrush(brush) ? brush : cleanBrush(brush); const rec = isNewBrush(b) ? readBrush(b) : readBrush(b, b);
  const { parts, overlap } = paintNib(points, size, rec, { raw: raw || points, steadyBy, tolerance, nibs });
  const whole = (p) => p.contours || joinHulls(p.hulls, tolerance); const out = parts.flatMap(p => (p.less ? without(whole(p), whole(p.less)) : whole(p)));
  const made = overlap && out.length > 1 ? removeOverlaps(out) : out; return rec.worn ? inkEdge(made, wornAs(rec, points, size)) : made;
};

/**
 * Which brushes of the first engine the second one paints: those it was measured on to give the same
 * area with fewer points (tests/brush2-old.test.js). The others stay with the first engine.
 */
export const paintsNew = (b) => isNewBrush(b) || (!b.motif && NEW_FOR_OLD(b));
const NEW_FOR_OLD = () => false;

/** A brush stroke as a clean outline with few points. PathKit must have loaded. */
export const paintStroke = (points, size, brush, opts = {}) => {
  const b = cleanBrush(brush);
  if (b.arc && !isNewBrush(b) && isPlain(b) && !b.motif && !opts.nibs?.length) { const arc = arcOf(points.map(p => [p.x, p.y])); const band = arc && arcBand(arc, size, b.cap); if (band) return band; } // (a line or an arc of the tool of that name: true circles)
  return paintsNew(b) ? paintStrokeNew(points, size, b, opts) : paintStrokeOld(points, size, b, opts);
};

// --- the stroke while it is drawn (studio/draft.js) ---

/**
 * What a brush paints along a line as polygons for a non-zero fill: for a brush of engine 2 the
 * outline it will have (no path joiner is needed), for one of the first engine the tip's pieces.
 */
export const strokeCover = (points, size, brush, { raw = points, steadyBy = 0 } = {}) => (isNewBrush(brush) ? strokePolys(points, size, readBrush(brush), { raw, steadyBy }) : coverOf(brushStops(points, size, brush, { raw, steadyBy }), brush));

/**
 * What painting a stroke piece by piece must know of a brush: `pieces`, whether what lies further back
 * than its ends reach stays as it is while the stroke grows; `inL`, `outL`: how long its ends are and
 * `reach`: how far a change of the hand is felt along the line (units); `later`: the brush for a
 * piece that is not the line's beginning; `brush`: the brush, clean.
 */
export const growthOf = (brush, size) => {
  if (isNewBrush(brush)) {
    const rec = readBrush(brush); const long = (e) => (['taper', 'point', 'hook', 'blob', 'flare'].includes(e.kind) ? (e.length || 0) * size : 0) + (e.out || 0) * size;
    return { pieces: growsByPieces(rec), inL: long(rec.ends.entry), outL: long(rec.ends.exit), reach: nibReach(rec) * size, later: { ...rec, ends: { ...rec.ends, entry: { kind: 'nib' } } }, brush: rec };
  }
  const b = cleanBrush(brush);
  return { pieces: !b.motif && !b.rough && !b.speed, inL: (b.start / 100) * size * 4, outL: (b.end / 100) * size * 4, reach: 0, later: { ...b, start: 0 }, brush: b };
};

/** The tip alone, as the ring at the pointer shows it: polygons round (0, 0). `turn`: where a stylus leans. */
export const tipRing = (brush, size, turn) => {
  if (isNewBrush(brush)) return nibRing(readBrush(brush), size, turn ?? null);
  const one = { ...brush, pressure: 0, start: 0, end: 0, motif: undefined };
  return [coverOf(brushStops([{ x: 0, y: 0 }], size, one, { raw: [{ x: 0, y: 0, turn }] }), one)[0] || []];
};
