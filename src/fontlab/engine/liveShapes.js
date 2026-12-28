// Shapes that stay shapes: a rectangle, an ellipse, a ring, a polygon and a star are kept as a RECIPE,
// { kind, x, y, w, h, r, tension, thickness, turn, sides, inner }, and the contour is made from it. Change a number
// of the recipe (the corner radius, the thickness of the ring) and make the contour again: nothing has to be redrawn.
// Once its points are moved by hand the contour is an ordinary one (`isShape` tells).
//
//   x, y        the lower left corner of the shape's box, before it is turned
//   w, h        the box's width and height
//   r           corner radius (rect, polygon, star); 0 is sharp
//   tension     how long the handles of a round part are, as a share of the way to the corner: 0.5523 a circle,
//               towards 1 squarer (rect corners, ellipse, ring)
//   thickness   how thick a ring is
//   turn        degrees, anticlockwise, about the middle of the box
//   sides       corners of a polygon, tips of a star
//   inner       how far in a star's inner corners lie, as a share of the way out (0…1); of an arrow and a cross: how
//               thick the shaft or the arms are, as a share of the height or of the shorter side
//
// Also here: what a shape should snap to. The stem widths the font already uses (`stemsUsed`), and how far a round
// shape goes past a line it stands on (`overshootFor`, `snapShape`).

import { cutAtExtremes, flatten, fromPieces, piecesOf } from './curveMath';
import { rapidRound } from './penOps';

const R = (v) => Math.round(v) + 0; // (never -0)
const CIRCLE = 0.5523;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const num = (v, d) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : d);

export const SHAPE_KINDS = ['rect', 'ellipse', 'ring', 'polygon', 'star', 'half', 'drop', 'arrow', 'cross'];
/** The shapes drawn from corner to corner of their box with the Polygon tool. */
export const BOXED = ['half', 'drop', 'arrow', 'cross'];

/** A recipe with every number it needs, each within what the shape can take (a box drawn backwards is turned round). */
export const shapeRecipe = (given = {}) => {
  const kind = SHAPE_KINDS.includes(given.kind) ? given.kind : 'rect';
  let x = num(given.x, 0); let y = num(given.y, 0); let w = num(given.w, 100); let h = num(given.h, 100);
  if (w < 0) { x += w; w = -w; } if (h < 0) { y += h; h = -h; }
  const least = Math.min(w, h); const out = { kind, x, y, w, h };
  if (['rect', 'polygon', 'star', 'arrow', 'cross'].includes(kind)) out.r = clamp(num(given.r, 0), 0, least / 2);
  if (['rect', 'ellipse', 'ring', 'half'].includes(kind)) out.tension = clamp(num(given.tension, CIRCLE), 0.3, 1);
  if (kind === 'ring') out.thickness = clamp(num(given.thickness, least / 5), Math.min(1, least / 4), Math.max(Math.min(1, least / 4), least / 2 - 1));
  if (kind === 'polygon' || kind === 'star') out.sides = clamp(Math.round(num(given.sides, kind === 'star' ? 5 : 6)), 3, 64);
  if (kind === 'star') out.inner = clamp(num(given.inner, 0.5), 0.05, 0.95);
  if (kind === 'arrow' || kind === 'cross') out.inner = clamp(num(given.inner, 0.3), 0.05, 0.95);
  out.turn = ((num(given.turn, 0) % 360) + 360) % 360;
  return out;
};

const ellipse = (cx, cy, rx, ry, t) => {
  const P = (x, y) => ({ x, y, on: true, smooth: true }); const C = (x, y) => ({ x, y, on: false, cubic: true });
  // from the top, clockwise, as outer contours run
  return [
    P(cx, cy + ry), C(cx + rx * t, cy + ry), C(cx + rx, cy + ry * t),
    P(cx + rx, cy), C(cx + rx, cy - ry * t), C(cx + rx * t, cy - ry),
    P(cx, cy - ry), C(cx - rx * t, cy - ry), C(cx - rx, cy - ry * t),
    P(cx - rx, cy), C(cx - rx, cy + ry * t), C(cx - rx * t, cy + ry),
  ];
};
/** The upper half of an ellipse, on its flat side. */
const halfRound = (s) => {
  const t = s.tension; const cx = s.x + s.w / 2; const rx = s.w / 2; const top = s.y + s.h; const C = (x, y) => ({ x, y, on: false, cubic: true });
  return [{ x: s.x, y: s.y, on: true }, C(s.x, s.y + s.h * t), C(cx - rx * t, top), { x: cx, y: top, on: true, smooth: true }, C(cx + rx * t, top), C(s.x + s.w, s.y + s.h * t), { x: s.x + s.w, y: s.y, on: true }];
};
/** A drop with its tip at the top and its round end below. */
const drop = (s) => {
  const cx = s.x + s.w / 2; const rx = s.w / 2; const ry = Math.min(rx, s.h * 0.45); const mid = s.y + ry; const up = s.h - ry; const t = CIRCLE; const C = (x, y) => ({ x, y, on: false, cubic: true }); const P = (x, y) => ({ x, y, on: true, smooth: true });
  return [{ x: cx, y: s.y + s.h, on: true }, C(cx + rx * 0.2, s.y + s.h - up * 0.4), C(s.x + s.w, mid + up * 0.42), P(s.x + s.w, mid), C(s.x + s.w, mid - ry * t), C(cx + rx * t, s.y), P(cx, s.y), C(cx - rx * t, s.y), C(s.x, mid - ry * t), P(s.x, mid), C(s.x, mid + up * 0.42), C(cx - rx * 0.2, s.y + s.h - up * 0.4)];
};
/** The corners of an arrow to the right, and of an upright cross: clockwise. */
const boxedCorners = (s) => {
  const cx = s.x + s.w / 2; const cy = s.y + s.h / 2; const x1 = s.x + s.w; const y1 = s.y + s.h; const at = ([x, y]) => ({ x, y });
  if (s.kind === 'arrow') { const k = (s.h * s.inner) / 2; const hx = x1 - Math.min(s.w, s.h) * 0.6; return [[s.x, cy - k], [s.x, cy + k], [hx, cy + k], [hx, y1], [x1, cy], [hx, s.y], [hx, cy - k]].map(at); }
  const k = (Math.min(s.w, s.h) * s.inner) / 2;
  return [[cx - k, s.y], [cx - k, cy - k], [s.x, cy - k], [s.x, cy + k], [cx - k, cy + k], [cx - k, y1], [cx + k, y1], [cx + k, cy + k], [x1, cy + k], [x1, cy - k], [cx + k, cy - k], [cx + k, s.y]].map(at);
};
/** The same contour run the other way, begun at the same point. */
const backwards = (c) => [c[0], ...c.slice(1).reverse()];
/** The corners of a polygon or star in a box: the first at the top, clockwise. */
const cornersOf = (s) => {
  const count = s.kind === 'star' ? s.sides * 2 : s.sides; const cx = s.x + s.w / 2; const cy = s.y + s.h / 2; const out = [];
  for (let i = 0; i < count; i++) {
    const k = s.kind === 'star' && i % 2 ? s.inner : 1; const a = Math.PI / 2 - (i * 2 * Math.PI) / count;
    out.push({ x: cx + (s.w / 2) * k * Math.cos(a), y: cy + (s.h / 2) * k * Math.sin(a) });
  }
  return out;
};
const turned = (p, c, deg) => {
  if (!deg) return p;
  const a = (deg * Math.PI) / 180; const cs = Math.cos(a); const sn = Math.sin(a); const dx = p.x - c.x; const dy = p.y - c.y;
  return { ...p, x: c.x + dx * cs - dy * sn, y: c.y + dx * sn + dy * cs };
};

/**
 * The contours of a recipe: one, or two for a ring (the outer one first, the hole run the other way).
 * @param {object} recipe
 * @param {object} [opts]
 * @param {boolean} [opts.round]     whole units (default true)
 * @param {boolean} [opts.extremes]  a round shape that is turned gets points at its leftmost, rightmost, highest and
 *                                   lowest places (default true)
 * @returns {object[][]}
 */
export const shapeContours = (recipe, { round = true, extremes = true } = {}) => {
  const s = shapeRecipe(recipe); const cx = s.x + s.w / 2; const cy = s.y + s.h / 2; let made;
  if (s.w <= 0 || s.h <= 0) return [];
  if (s.kind === 'ellipse') made = [ellipse(cx, cy, s.w / 2, s.h / 2, s.tension)];
  else if (s.kind === 'half') made = [halfRound(s)];
  else if (s.kind === 'drop') made = [drop(s)];
  else if (s.kind === 'ring') made = [ellipse(cx, cy, s.w / 2, s.h / 2, s.tension), backwards(ellipse(cx, cy, s.w / 2 - s.thickness, s.h / 2 - s.thickness, s.tension))];
  else {
    const pts = s.kind === 'rect' ? [{ x: s.x, y: s.y }, { x: s.x, y: s.y + s.h }, { x: s.x + s.w, y: s.y + s.h }, { x: s.x + s.w, y: s.y }] : BOXED.includes(s.kind) ? boxedCorners(s) : cornersOf(s);
    made = [s.r > 0 ? rapidRound(pts, { radius: s.r, tension: s.kind === 'rect' ? s.tension : null, round: false }) : pts.map(p => ({ x: p.x, y: p.y, on: true }))];
  }
  const c = { x: cx, y: cy };
  return made.filter(Boolean).map((contour) => {
    let out = s.turn ? contour.map(p => turned(p, c, s.turn)) : contour;
    // (turned by a quarter, a round shape still has its points at its extremes)
    if (extremes && s.turn % 90 && out.some(p => !p.on)) out = fromPieces(cutAtExtremes(piecesOf(out, true), 0.02, 0.25), true, false);
    return round ? out.map(p => ({ ...p, x: R(p.x), y: R(p.y) })) : out;
  });
};
/** The outline of a recipe as one contour (a ring's outer one). */
export const shapeContour = (recipe, opts) => shapeContours(recipe, opts)[0] || [];

/** Whether these contours are still what the recipe makes: no point of them has been moved by hand. */
export const isShape = (contours, recipe, opts) => {
  const want = shapeContours(recipe, opts); const have = contours && contours.length && !Array.isArray(contours[0]) ? [contours] : contours || [];
  return have.length === want.length && want.every((c, i) => c.length === have[i].length && c.every((p, j) => { const q = have[i][j]; return q.x === p.x && q.y === p.y && !!q.on === !!p.on && !!q.smooth === !!p.smooth; }));
};

/**
 * The recipe of a shape being dragged out from `a` to `b`.
 * rect, ellipse, ring: the two are opposite corners of the box (`centred`: `a` is its middle; `square`: equal sides).
 * polygon, star: `a` is the middle and `b` a corner, so the drag also turns it (`upright`: the first corner stays on top).
 * @param {string} kind
 * @param {object} [more]  the rest of the recipe: r, tension, thickness, sides, inner
 */
export const shapeFromDrag = (kind, a, b, { square = false, centred = false, upright = false, ...more } = {}) => {
  if (kind === 'polygon' || kind === 'star') {
    const rad = Math.hypot(b.x - a.x, b.y - a.y);
    const turn = upright ? 0 : (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI - 90;
    return shapeRecipe({ ...more, kind, x: a.x - rad, y: a.y - rad, w: rad * 2, h: rad * 2, turn });
  }
  let dx = b.x - a.x; let dy = b.y - a.y;
  if (square) { const side = Math.max(Math.abs(dx), Math.abs(dy)); dx = (dx < 0 ? -1 : 1) * side; dy = (dy < 0 ? -1 : 1) * side; }
  return shapeRecipe(centred ? { ...more, kind, x: a.x - Math.abs(dx), y: a.y - Math.abs(dy), w: Math.abs(dx) * 2, h: Math.abs(dy) * 2 } : { ...more, kind, x: a.x, y: a.y, w: dx, h: dy });
};

const middle = (s) => ({ x: s.x + s.w / 2, y: s.y + s.h / 2 });
/**
 * The places to pull a shape by, in the glyph's units (turned as the shape is): [{ id, x, y }].
 * 'size' the upper right corner of its box; 'radius' the corner radius; 'thickness' of a ring; 'inner' of a star;
 * 'turn' above the top, `reach` units away (give the handle's reach on screen in units; no 'turn' without it).
 */
export const shapeHandles = (recipe, { reach = 0 } = {}) => {
  const s = shapeRecipe(recipe); const c = middle(s); const top = s.y + s.h; const out = [{ id: 'size', x: s.x + s.w, y: top }];
  if (s.kind === 'rect') out.push({ id: 'radius', x: s.x + s.r, y: top });
  if (s.kind === 'polygon' || s.kind === 'star') out.push({ id: 'radius', x: c.x, y: top - s.r });
  if (s.kind === 'ring') out.push({ id: 'thickness', x: c.x, y: top - s.thickness });
  if (s.kind === 'arrow') out.push({ id: 'inner', x: s.x, y: c.y + (s.h * s.inner) / 2 });
  if (s.kind === 'cross') out.push({ id: 'inner', x: c.x + (Math.min(s.w, s.h) * s.inner) / 2, y: s.y });
  if (s.kind === 'star') { const a = Math.PI / 2 - Math.PI / s.sides; out.push({ id: 'inner', x: c.x + (s.w / 2) * s.inner * Math.cos(a), y: c.y + (s.h / 2) * s.inner * Math.sin(a) }); }
  if (reach > 0) out.push({ id: 'turn', x: c.x, y: top + reach });
  return out.map(p => turned(p, c, s.turn));
};
/**
 * The recipe after one of its handles is pulled to `to`. 'size' keeps the opposite corner where it is, also when the
 * shape is turned (`square`: equal sides); 'turn' goes in steps of `step` degrees when given.
 */
export const moveShapeHandle = (recipe, id, to, { square = false, step = 0 } = {}) => {
  const s = shapeRecipe(recipe); const c = middle(s); const p = turned(to, c, -s.turn); const least = Math.min(s.w, s.h);
  if (id === 'radius') return shapeRecipe({ ...s, r: s.kind === 'rect' ? p.x - s.x : s.y + s.h - p.y });
  if (id === 'thickness') return shapeRecipe({ ...s, thickness: clamp(s.y + s.h - p.y, 1, Math.max(1, least / 2 - 1)) });
  if (id === 'inner' && s.kind === 'arrow') return shapeRecipe({ ...s, inner: (Math.abs(p.y - c.y) * 2) / s.h });
  if (id === 'inner' && s.kind === 'cross') return shapeRecipe({ ...s, inner: (Math.abs(p.x - c.x) * 2) / least });
  if (id === 'inner') return shapeRecipe({ ...s, inner: Math.hypot((p.x - c.x) / (s.w / 2 || 1), (p.y - c.y) / (s.h / 2 || 1)) });
  if (id === 'turn') { const a = (Math.atan2(to.y - c.y, to.x - c.x) * 180) / Math.PI - 90; return shapeRecipe({ ...s, turn: step > 0 ? Math.round(a / step) * step : a }); }
  if (id !== 'size') return s;
  let w = Math.max(1, p.x - s.x); let h = Math.max(1, p.y - s.y);
  if (square) w = h = Math.max(w, h);
  const next = shapeRecipe({ ...s, w, h });
  if (!s.turn) return next;
  // the lower left corner stays where it was on the page
  const was = turned({ x: s.x, y: s.y }, c, s.turn); const now = turned({ x: next.x, y: next.y }, middle(next), s.turn);
  return { ...next, x: next.x + was.x - now.x, y: next.y + was.y - now.y };
};

// ── what a shape snaps to ──────────────────────────────────────────────────────────────────────────────────────────

const measured = new WeakMap(); // a glyph's contours → the widths of its straight stems
/** How many times the outline winds round a place (0: outside the ink). `lines`: flat [x0, y0, x1, y1, …]. */
const winding = (lines, px, py) => {
  let n = 0;
  for (let i = 0; i < lines.length; i += 4) {
    const y0 = lines[i + 1]; const y1 = lines[i + 3];
    if ((y0 <= py) === (y1 <= py)) continue;
    if (lines[i] + ((py - y0) / (y1 - y0)) * (lines[i + 2] - lines[i]) > px) n += y1 > y0 ? 1 : -1;
  }
  return n;
};
/** The widths of the straight stems of one glyph, measured across: upright stems (`swap` false) or level bars (true). */
const acrossOf = (contours, upm, swap) => {
  const lines = []; const edges = []; const X = swap ? 'y' : 'x'; const Y = swap ? 'x' : 'y';
  contours.forEach((c) => {
    if (!c || c.length < 3) return;
    const pieces = piecesOf(c, true); const f = flatten(pieces, 8); const n = f.xs.length; const xs = swap ? f.ys : f.xs; const ys = swap ? f.xs : f.ys;
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; lines.push(xs[i], ys[i], xs[j], ys[j]); }
    pieces.forEach((s) => {
      if (!s.line) return;
      const a = s.P[0]; const b = s.P[1]; const run = Math.abs(b[Y] - a[Y]);
      // straight and (nearly) upright, and long enough to be the side of a stem
      if (run >= upm * 0.08 && Math.abs(b[X] - a[X]) <= Math.max(1, run * 0.02)) edges.push({ at: (a[X] + b[X]) / 2, lo: Math.min(a[Y], b[Y]), hi: Math.max(a[Y], b[Y]) });
    });
  });
  edges.sort((a, b) => a.at - b.at);
  const out = new Set();
  edges.forEach((a, i) => {
    // the nearest side to the right that runs beside this one, with ink between the two
    for (let j = i + 1; j < edges.length; j++) {
      const b = edges[j]; const w = b.at - a.at; const lo = Math.max(a.lo, b.lo); const hi = Math.min(a.hi, b.hi);
      if (w > upm * 0.3) break;
      if (hi - lo < Math.max(upm * 0.05, Math.min(a.hi - a.lo, b.hi - b.lo) * 0.5)) continue;
      if (w >= upm * 0.012 && winding(lines, a.at + w / 2, (lo + hi) / 2 + 0.37)) out.add(R(w));
      break;
    }
  });
  return out;
};
const stemsOfGlyph = (contours, upm) => {
  let m = measured.get(contours);
  if (!m) { m = { x: acrossOf(contours, upm, false), y: acrossOf(contours, upm, true) }; measured.set(contours, m); }
  return m;
};

/**
 * The stem widths the font already uses, from its straight stems: the distance across from one straight side to the
 * one beside it, with ink between. Most common first.
 * @param {object} project  { upm, glyphs: [{ contours, removed? }] }
 * @param {object} [opts]
 * @param {'x'|'y'} [opts.axis]  'x' (default): upright stems, measured level; 'y': level bars, measured upright
 * @param {number} [opts.most]   how many widths at most (default 5)
 * @param {number} [opts.glyphs] how many glyphs are looked at (default 200); each is measured once and remembered
 *                               with its contours
 * @returns {{ w: number, n: number }[]}  width, and in how many glyphs it was found
 */
export const stemsUsed = (project, { axis = 'x', most = 5, glyphs = 200 } = {}) => {
  const upm = project?.upm || 1000; const count = new Map();
  (project?.glyphs || []).filter(g => g && !g.removed && g.contours?.length).slice(0, glyphs).forEach((g) => {
    stemsOfGlyph(g.contours, upm)[axis === 'y' ? 'y' : 'x'].forEach(w => count.set(w, (count.get(w) || 0) + 1));
  });
  // widths a few units apart are one width: the commonest of them names it
  const near = Math.max(1, upm * 0.006); const out = [];
  [...count].sort((a, b) => b[1] - a[1] || a[0] - b[0]).forEach(([w, n]) => { const hit = out.find(q => Math.abs(q.w - w) <= near); if (hit) hit.n += n; else out.push({ w, n }); });
  return out.sort((a, b) => b.n - a.n || a.w - b.w).slice(0, most);
};
/** The used stem width nearest to `width`, when one lies within `reach`; else the width itself. */
export const snapToStem = (width, stems, reach = 6) => {
  let best = null;
  (stems || []).forEach((q) => { const d = Math.abs(q.w - width); if (d <= reach && (!best || d < Math.abs(best.w - width))) best = q; });
  return best ? best.w : width;
};

/** The font's lines a shape can stand on or reach: { baseline, xHeight, capHeight, ascender?, descender?, upm }. Takes a project or plain numbers. */
export const linesOf = (m = {}) => {
  const upm = m.upm || 1000; const out = { baseline: 0, xHeight: R(m.xHeight ?? m.os2?.sxHeight ?? upm * 0.5), capHeight: R(m.capHeight ?? m.os2?.sCapHeight ?? upm * 0.7), upm };
  const asc = m.ascender ?? m.hhea?.ascender; const desc = m.descender ?? m.hhea?.descender;
  if (Number.isFinite(asc)) out.ascender = asc; if (Number.isFinite(desc)) out.descender = desc;
  return out;
};
/**
 * How far a round shape goes past the line it stands on or reaches, so that it looks as tall as a flat one: about
 * 3 % of the x-height, in whole units (at least one).
 * @param {object} metrics  a project, or { xHeight, upm }
 */
export const overshootFor = (metrics) => Math.max(1, Math.round(linesOf(metrics).xHeight * 0.03));

/**
 * A shape whose top or bottom lies near one of the font's lines is put on it. A round one (ellipse, ring), not turned,
 * goes past it by the overshoot: below the line it stands on, above the line it reaches. So a circle drawn roughly
 * between the baseline and the x-height becomes an o of the right height.
 * @param {object} recipe
 * @param {object} metrics  a project, or { xHeight, capHeight, ascender, descender, upm }
 * @param {object} [opts]   reach: how near counts (units, default 2 % of the em); overshoot (default overshootFor)
 * @returns {{ recipe, top: string|null, bottom: string|null, overshoot: number }}  the names of the lines it took
 */
export const snapShape = (recipe, metrics, { reach = null, overshoot = null } = {}) => {
  const s = shapeRecipe(recipe); const lines = linesOf(metrics); const near = reach ?? lines.upm * 0.02;
  const roundKind = (s.kind === 'ellipse' || s.kind === 'ring') && s.turn % 180 === 0; const o = roundKind ? overshoot ?? overshootFor(metrics) : 0;
  const names = ['baseline', 'xHeight', 'capHeight', 'ascender', 'descender'].filter(k => Number.isFinite(lines[k]));
  const nearest = (v) => { let best = null; names.forEach((k) => { const d = Math.abs(lines[k] - v); if (d <= near && (!best || d < Math.abs(lines[best] - v))) best = k; }); return best; };
  const bottom = nearest(s.y); let top = nearest(s.y + s.h);
  if (top && top === bottom) top = null; // (a shape thinner than the reach)
  const y0 = bottom ? lines[bottom] - o : s.y; const y1 = top ? lines[top] + o : s.y + s.h;
  if (!bottom && !top) return { recipe: s, top: null, bottom: null, overshoot: o };
  return { recipe: shapeRecipe({ ...s, y: y0, h: Math.max(1, y1 - y0) }), top, bottom, overshoot: o };
};
