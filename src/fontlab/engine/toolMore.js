// What the smaller tools can do beyond their plain use: the Knife with a gap, with several cuts and with one side kept;
// copies all round for the Rotate tool; ready bends for the Mesh; lines held level or upright for the Measure tool.

import { piecesOf, split } from './curveMath';
import { lineHits, wholeShapes } from './contourOps';
import { inkSpans, setStemWidth, stemAt } from './stems';
import { boundsOfKeys, movingSet, transformPoints } from '../editorOps';
import { makeMatrix } from './outline';
import { knifeCut } from './drawTools';
import { erase } from './eraser';
import { stripBand } from './rubTips';

const R = (v) => Math.round(v) + 0;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// ── Knife ────────────────────────────────────────────────────────────────────────────────────────────

/** [value, on the button, what it does] */
export const KNIFE_KEEPS = [
  ['both', 'Both sides', 'The pieces on both sides of the cut stay'],
  ['above', 'Above or left', 'Only what lies above the cut stays, or left of it when the cut is upright'],
  ['below', 'Below or right', 'Only what lies below the cut stays, or right of it when the cut is upright'],
];

/** The lines a cut from a to b makes: `count` of them side by side, `apart` units from one to the next, the drawn one in the middle. */
export const cutLines = (a, b, { count = 1, apart = 40 } = {}) => {
  const L = Math.hypot(b.x - a.x, b.y - a.y); const n = clamp(Math.round(count) || 1, 1, 12); if (!L || n === 1) return [{ a, b }];
  const nx = -(b.y - a.y) / L; const ny = (b.x - a.x) / L;
  return Array.from({ length: n }, (_, i) => { const d = (i - (n - 1) / 2) * apart; return { a: { x: a.x + nx * d, y: a.y + ny * d }, b: { x: b.x + nx * d, y: b.y + ny * d } }; });
};

/** How far a place lies above the line a→b, or left of it when the line is steeper than 60°. */
const aboveOf = (a, b) => {
  const dx = b.x - a.x; const dy = b.y - a.y; const L = Math.hypot(dx, dy) || 1; let nx = -dy / L; let ny = dx / L;
  const steep = Math.abs(dx) < Math.abs(dy) * 0.577;
  if (steep ? nx > 0 : ny < 0) { nx = -nx; ny = -ny; }
  return (p) => (p.x - a.x) * nx + (p.y - a.y) * ny;
};

/**
 * The Knife with its settings. `gap`: so many units of ink go along each cut (0: only cut); `count`, `apart`: several cuts
 * side by side; `keep`: 'above' or 'below' takes the pieces of the other side away. Shapes that are not cut stay as they
 * are, whatever side they lie on. Needs PathKit. Returns the same contours when nothing is cut.
 */
export const knifeMore = (contours, a, b, { gap = 0, count = 1, apart = 40, keep = 'both' } = {}) => {
  const lines = cutLines(a, b, { count, apart }); let out = contours;
  lines.forEach((l) => { out = gap > 0 ? erase(out, [l.a, l.b], gap, { band: stripBand(l.a, l.b, gap) }).contours : knifeCut(out, l.a, l.b); });
  if (out === contours || keep === 'both') return out;
  const had = new Set(contours); const side = aboveOf(a, b); // a piece lies where its ink does: how far that is from the line, over all of it (the middle of its box lies on the line itself when a corner is cut off)
  const lies = (c) => { let area = 0; let sum = 0; c.forEach((p, i) => { const q = c[(i + 1) % c.length]; const x = p.x * q.y - q.x * p.y; area += x; sum += x * side({ x: p.x + q.x, y: p.y + q.y }) + 2 * x * side({ x: 0, y: 0 }); }); return Math.abs(area) > 1e-6 ? sum / area : c.reduce((s, p) => s + side(p), 0); };
  // a hole of a shape that was cut goes with the piece round it, also where the cut did not reach the hole
  const there = new Set(out); const cut = new Set(wholeShapes(contours, contours.map((_, i) => i)).filter(l => l.some(i => !there.has(contours[i]))).flatMap(l => l.map(i => contours[i])));
  const left = out.filter((c) => !c.length || (had.has(c) && !cut.has(c)) || (lies(c) > 0) === (keep === 'above'));
  return left.length ? left : out;
};

// ── Measure ──────────────────────────────────────────────────────────────────────────────────────────

export const LINE_WAYS = [
  ['free', 'Any way', 'The line goes where you drag; Shift holds it to steps of 45°'],
  ['level', 'Level', 'The line stays level: the thickness of upright stems, the width of counters'],
  ['upright', 'Upright', 'The line stays upright: the thickness of bars, heights'],
];
/** The end of a line from a to b, held to its way. */
export const heldWay = (a, b, way) => (way === 'level' ? { x: b.x, y: a.y } : way === 'upright' ? { x: a.x, y: b.y } : b);

/** What a line crosses, from its beginning: [{ w, ink }], the ink and the white between, in units; the white before the first ink and after the last is left out. */
export const crossedBy = (contours, a, b) => {
  const L = Math.hypot(b.x - a.x, b.y - a.y); if (L < 1) return [];
  const hits = lineHits(contours, a, b).sort((p, q) => p.t - q.t); const out = []; let wind = 0;
  hits.forEach((h, i) => { wind += h.turn; const next = hits[i + 1]; if (!next) return; const w = (next.t - h.t) * L; const ink = wind !== 0; if (w < 0.5) return; const last = out[out.length - 1]; if (last && last.ink === ink) last.w += w; else out.push({ w, ink }); });
  while (out.length && !out[out.length - 1].ink) out.pop(); while (out.length && !out[0].ink) out.shift();
  return out.map(x => ({ ...x, w: Math.round(x.w * 10) / 10 }));
};

// ── Stem ─────────────────────────────────────────────────────────────────────────────────────────────

/** Which side of a stem stays when it gets another thickness. */
export const STEM_FROM = [
  ['centre', 'Both sides', 'Both sides of the stroke move by half'],
  ['lo', 'Left or foot stays', 'The left side of a stem stays, or the lower side of a bar'],
  ['hi', 'Right or top stays', 'The right side of a stem stays, or the upper side of a bar'],
];
/** Every stem of the letter that runs the way of `stem` and is up to a third thicker or thinner gets `width`. Returns { contours, n }: how many changed. */
export const evenStems = (contours, stem, width, from = 'centre') => {
  const X = stem.axis; const Y = X === 'x' ? 'y' : 'x'; const pts = contours.flat(); let lo = Infinity; let hi = -Infinity; pts.forEach((p) => { lo = Math.min(lo, p[Y]); hi = Math.max(hi, p[Y]); });
  let out = contours; const done = new Set(); let n = 0;
  for (let k = 1; k < 16; k++) {
    const at = lo + ((hi - lo) * k) / 16 + 0.37;
    inkSpans(out, X, at).forEach(([a, b]) => {
      const mid = (a + b) / 2; const st = X === 'x' ? stemAt(out, mid, at) : stemAt(out, at, mid); if (!st || st.axis !== X || Math.abs(st.width - stem.width) > stem.width / 3) return;
      const id = [...st.loKeys, ...st.hiKeys]; if (id.some(q => done.has(q))) return; id.forEach(q => done.add(q));
      const next = setStemWidth(out, st, width, from); if (next !== out) { out = next; n++; }
    });
  }
  return { contours: out, n };
};

// ── Rapid pen ────────────────────────────────────────────────────────────────────────────────────────

/** The corners between two straight sides made round by `radius`; no arc takes more than half a side. */
export const roundedCorners = (c, radius) => {
  if (!(radius > 0) || c.length < 3) return c; const n = c.length; const share = (o) => (4 / 3) * Math.tan((Math.PI - o) / 4) * Math.tan(o / 2);
  return c.flatMap((p, i) => {
    const a = c[(i + n - 1) % n]; const b = c[(i + 1) % n]; if (!p.on || p.smooth || !a.on || !b.on) return [p];
    const la = Math.hypot(a.x - p.x, a.y - p.y); const lb = Math.hypot(b.x - p.x, b.y - p.y); if (!la || !lb) return [p];
    const ua = [(a.x - p.x) / la, (a.y - p.y) / la]; const ub = [(b.x - p.x) / lb, (b.y - p.y) / lb]; const open = Math.acos(clamp(ua[0] * ub[0] + ua[1] * ub[1], -1, 1)); if (open < 0.02 || open > Math.PI - 0.02) return [p];
    const d = Math.min(radius / Math.tan(open / 2), la / 2, lb / 2); const k = d * (1 - share(open)); const at = (u, v) => ({ x: R(p.x + u[0] * v), y: R(p.y + u[1] * v) });
    return [{ ...at(ua, d), on: true, smooth: true }, { ...at(ua, k), on: false, cubic: true }, { ...at(ub, k), on: false, cubic: true }, { ...at(ub, d), on: true, smooth: true }];
  });
};

/** Where the Rotate and the Scale tool turn and size about: the middle, unless another place was chosen. */
export const aboutOf = (tab) => tab?.turnAt || 'mc';

// ── Rotate ───────────────────────────────────────────────────────────────────────────────────────────

/**
 * Copies of the chosen shapes all round a place: `count` in all, the first one where it is, evenly over the whole turn.
 * For an asterisk, a flower, a star of drops. Only whole shapes are copied.
 */
export const copiesRound = (contours, picked, { count = 6, x = 0, y = 0 } = {}) => {
  const n = clamp(Math.round(count) || 0, 2, 72); const chosen = picked.filter(i => contours[i]?.length); if (!chosen.length) return contours;
  const src = chosen.map(i => contours[i]); const all = new Set(src.flatMap((c, i) => c.map((_, j) => `${i}:${j}`)));
  return [...contours, ...Array.from({ length: n - 1 }, (_, k) => transformPoints(src, all, makeMatrix({ rotate: ((k + 1) * 360) / n, ox: x, oy: y }))).flat()];
};

// ── Mesh: ready bends ────────────────────────────────────────────────────────────────────────────────

/** [value, on the button, what it does, the way it goes the other way round] */
export const BENDS = [
  ['arch', 'Arch', 'The middle goes up and the sides stay, as in a headline over a door'],
  ['wave', 'Wave', 'One side goes up and the other down, as a flag in the wind'],
  ['bulge', 'Bulge', 'The middle grows; below 0 it is pinched'],
  ['top', 'Wider top', 'The top grows and the foot stays; below 0 it narrows'],
  ['foot', 'Wider foot', 'The foot grows and the top stays; below 0 it narrows'],
  ['bow', 'Bow', 'The middle leans to the right and top and foot stay; below 0 to the left'],
];
// (u, v: the place in the box, 0…1; k: −1…1; returned in shares of the box's height (dy) and width (dx))
const FIELDS = {
  arch: (u, v, k) => [0, k * 0.5 * (1 - (2 * u - 1) ** 2)],
  wave: (u, v, k) => [0, k * 0.25 * Math.sin(u * Math.PI * 2)],
  bulge: (u, v, k) => [k * 0.6 * (u - 0.5) * (1 - (2 * v - 1) ** 2), k * 0.6 * (v - 0.5) * (1 - (2 * u - 1) ** 2)],
  top: (u, v, k) => [k * 0.8 * (u - 0.5) * v, 0],
  foot: (u, v, k) => [k * 0.8 * (u - 0.5) * (1 - v), 0],
  bow: (u, v, k) => [k * 0.4 * (1 - (2 * v - 1) ** 2), 0],
};

/**
 * The chosen points (all without `keys`) bent as a whole in `box` { x0, y0, x1, y1 }: `kind` of BENDS, `amount` −100…100.
 * A curve keeps its smooth points smooth; a straight side becomes a curve where the bend bends it, and gets a point more
 * where one curve cannot follow. A straight side that stays straight stays a line.
 */
export const bendShape = (contours, keys, box, kind, amount) => {
  const field = FIELDS[kind]; const k = clamp(Number(amount) || 0, -100, 100) / 100; const w = box.x1 - box.x0; const h = box.y1 - box.y0;
  if (!field || !k || !(w > 0) || !(h > 0)) return contours;
  const at = (p) => { const [dx, dy] = field((p.x - box.x0) / w, (p.y - box.y0) / h, k); return { x: p.x + dx * w, y: p.y + dy * h }; };
  // a handle goes with the bend at its point, so both sides of a smooth point keep one direction
  const handle = (p, q) => { const e = 1e-3; const o = at(p); const X = at({ x: p.x + e, y: p.y }); const Y = at({ x: p.x, y: p.y + e }); const dx = q.x - p.x; const dy = q.y - p.y; return { x: o.x + ((X.x - o.x) / e) * dx + ((Y.x - o.x) / e) * dy, y: o.y + ((X.y - o.y) / e) * dx + ((Y.y - o.y) / e) * dy }; };
  const fine = Math.max(1.5, Math.hypot(w, h) / 350); // how far a bent curve may lie from the true bend
  const on = (P, t) => { const u = 1 - t; const f = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]; return { x: P.reduce((s, p, i) => s + f[i] * p.x, 0), y: P.reduce((s, p, i) => s + f[i] * p.y, 0) }; };
  const bent = (P, depth) => {
    const Q = [at(P[0]), handle(P[0], P[1]), handle(P[3], P[2]), at(P[3])];
    const off = [0.25, 0.5, 0.75].reduce((m, t) => { const a = on(Q, t); const b = at(on(P, t)); return Math.max(m, Math.hypot(a.x - b.x, a.y - b.y)); }, 0);
    if (off <= fine || depth >= 3) return [Q];
    return split(P, 0.5).flatMap(half => bent(half, depth + 1));
  };
  return contours.map((c, ci) => {
    const mine = (i) => !keys || keys.has(`${ci}:${i}`);
    if (c.length < 2 || !c.some((_, i) => mine(i))) return c;
    if (!c.every((p, i) => !p.on || mine(i))) return c.map((p, i) => { if (!mine(i)) return p; const q = at(p); return { ...p, x: R(q.x), y: R(q.y) }; }); // (a part of a shape: its points only move)
    const out = [];
    piecesOf(c, true).forEach((s) => {
      const from = s.P[0]; const to = s.P[s.P.length - 1]; const start = at(from); const node = { ...from, x: R(start.x), y: R(start.y), on: true }; delete node.cubic; out.push(node);
      const P = s.line ? [from, { x: from.x + (to.x - from.x) / 3, y: from.y + (to.y - from.y) / 3 }, { x: from.x + ((to.x - from.x) * 2) / 3, y: from.y + ((to.y - from.y) * 2) / 3 }, to] : s.P;
      if (s.line) { const end = at(to); const flat = [0.25, 0.5, 0.75].every((t) => { const q = at({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t }); const L = Math.hypot(end.x - start.x, end.y - start.y) || 1; return Math.abs(((end.x - start.x) * (q.y - start.y) - (end.y - start.y) * (q.x - start.x)) / L) < 0.75; }); if (flat) return; }
      bent(P, 0).forEach((Q, i) => { if (i) out.push({ x: R(Q[0].x), y: R(Q[0].y), on: true, smooth: true }); out.push({ x: R(Q[1].x), y: R(Q[1].y), on: false, cubic: true }, { x: R(Q[2].x), y: R(Q[2].y), on: false, cubic: true }); });
    });
    return out;
  });
};

/** The box of the chosen points (all without a choice), as the Mesh takes it. */
export const bendBox = (contours, keys = null) => { const b = boundsOfKeys(contours, keys || new Set(contours.flatMap((c, i) => c.map((_, j) => `${i}:${j}`)))); return b && b.xMax > b.xMin && b.yMax > b.yMin ? { x0: b.xMin, y0: b.yMin, x1: b.xMax, y1: b.yMax } : null; };
export const bendKeys = (contours, sel) => (sel?.size > 1 ? movingSet(contours, sel) : null);
