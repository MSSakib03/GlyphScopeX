// What the Eraser covers when it is more than a round tip on a free line: other tips, a straight rub, a box, a loop, a gap
// straight across a stroke. Each is a "band": closed contours, cut out of the letter by eraser.js (`erasePatch` with `band`).

import { asNumbers } from './outline';
import { inkSpans } from './stems';

const r = Math.round;
const P = (x, y) => ({ x: r(x), y: r(y), on: true });
const far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** How the eraser is led: [id, name, what it does]. */
export const RUB_LEADS = [
  ['free', 'Freehand', 'Rubs where the hand goes. Hold Shift for a straight rub.'],
  ['line', 'Straight', 'A straight rub from where you press to where you let go; near level or upright it is exactly so.'],
  ['box', 'Box', 'Drag a box: what is inside it goes.'],
  ['loop', 'Loop', 'Draw round a part: what is inside goes.'],
];
export const RUB_TIPS = [
  ['round', 'Round', 'A round tip'],
  ['square', 'Square', 'A square tip: level it cuts stems off straight'],
  ['flat', 'Flat', 'A thin edge at an angle, for slanted cuts'],
  ['nib', 'Nib', 'The nib of the brush in hand, at its angle and as wide as the eraser'],
];
/** The ways to lead it that a mode knows. */
export const leadsOf = (mode) => (mode === 'gap' ? [] : mode === 'to-crossing' ? RUB_LEADS.slice(0, 2) : RUB_LEADS);

/** The tip as a brush, or null for the plain round one, which eraser.js draws itself. */
export const rubBrush = ({ tip = 'round', angle = 0, pressure = false, ends = 'round' } = {}) => {
  if (tip === 'round' && !pressure && ends !== 'flat') return null;
  const nib = tip === 'square' ? { shape: 'rect', thinness: 1, round: 0, angle } : tip === 'flat' ? { shape: 'rect', thinness: 0.12, round: 0, angle } : { shape: 'ellipse', thinness: 1, angle: 0 };
  const flat = tip === 'round' && ends === 'flat' ? { entry: { kind: 'flat' }, exit: { kind: 'flat' } } : undefined;
  return { version: 2, id: `rub-${tip}`, name: 'Eraser', nib, moves: pressure ? [{ from: 'pressure', to: 'size', curve: { x0: 0, x1: 1, y0: 0.25, y1: 1.15, ease: 'line' } }] : [], ...(flat && { ends: flat }) };
};

/** The end of a straight rub: level, upright and 45° when it is near them; `steps`: always at 15° steps. */
export const straightTo = (a, b, steps = false) => {
  const L = far(a, b); if (!L) return b; const deg = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI; const unit = steps ? 15 : 45; const near = Math.round(deg / unit) * unit;
  if (!steps && Math.abs(deg - near) > 3) return b; const w = (near * Math.PI) / 180; const D = (b.x - a.x) * Math.cos(w) + (b.y - a.y) * Math.sin(w); return { x: a.x + Math.cos(w) * D, y: a.y + Math.sin(w) * D };
};
/** A box from corner to corner; `even`: a square. Null when it is no box yet. */
export const boxBand = (a, b, even = false) => {
  let w = b.x - a.x; let h = b.y - a.y; if (even) { const m = Math.max(Math.abs(w), Math.abs(h)); w = Math.sign(w || 1) * m; h = Math.sign(h || 1) * m; } if (Math.abs(w) < 1 || Math.abs(h) < 1) return null;
  const x0 = Math.min(a.x, a.x + w); const x1 = Math.max(a.x, a.x + w); const y0 = Math.min(a.y, a.y + h); const y1 = Math.max(a.y, a.y + h); return [[P(x0, y0), P(x0, y1), P(x1, y1), P(x1, y0)]];
};
/** A straight strip `width` wide from a to b, its ends cut square. */
export const stripBand = (a, b, width) => { const L = far(a, b); if (!L) return null; const nx = (-(b.y - a.y) / L) * (width / 2); const ny = ((b.x - a.x) / L) * (width / 2); return [[P(a.x + nx, a.y + ny), P(b.x + nx, b.y + ny), P(b.x - nx, b.y - ny), P(a.x - nx, a.y - ny)]]; };

/** Whether a place lies in the ink of closed contours: a function of x and y. */
export const insideOf = (contours) => {
  const vs = contours.map(asNumbers);
  return (x, y) => { let turns = 0; vs.forEach((v) => { for (let i = 0, j = v.length - 2; i < v.length; j = i, i += 2) { const ax = v[j]; const ay = v[j + 1]; const bx = v[i]; const by = v[i + 1]; if ((ay > y) === (by > y)) continue; if (ax + ((y - ay) * (bx - ax)) / (by - ay) > x) turns += by > ay ? 1 : -1; } }); return turns !== 0; };
};

/**
 * The gap straight across the stroke under a place, `width` wide along the stroke: a stencil's bridge. The way of the stroke is
 * that of the outline nearest to the place; near level and upright the gap is exactly so. Null: there is no ink there.
 */
export const gapBand = (contours, at, width) => {
  if (!inkSpans(contours, 'x', at.y).some(([lo, hi]) => at.x >= lo && at.x <= hi)) return null;
  let best = null;
  contours.forEach((c) => { const v = asNumbers(c); for (let i = 0, j = v.length - 2; i < v.length; j = i, i += 2) { const dx = v[i] - v[j]; const dy = v[i + 1] - v[j + 1]; const L2 = dx * dx + dy * dy; if (!L2) continue; const t = Math.max(0, Math.min(1, ((at.x - v[j]) * dx + (at.y - v[j + 1]) * dy) / L2)); const d = Math.hypot(v[j] + dx * t - at.x, v[j + 1] + dy * t - at.y); if (!best || d < best.d) best = { d, dx: dx / Math.sqrt(L2), dy: dy / Math.sqrt(L2) }; } });
  if (!best) return null; let { dx, dy } = best; if (Math.abs(dx) < 0.07) { dx = 0; dy = 1; } else if (Math.abs(dy) < 0.07) { dx = 1; dy = 0; }
  // from the place across the stroke to both its edges, and a little past them
  const inside = insideOf(contours); const reach = (sign) => { let d = 0; while (d < 4000 && inside(at.x - dy * d * sign, at.y + dx * d * sign)) d += 2; return d + 3; }; const [p, q] = [reach(1), reach(-1)];
  return stripBand({ x: at.x - dy * p, y: at.y + dx * p }, { x: at.x + dy * q, y: at.y - dx * q }, width);
};

/** The points a rub takes out: 'contour:point' of every on-curve point the tip reaches (or that lies in the band). A shape that would be left with fewer than three is left alone. */
export const pointsUnder = (contours, points, width, band = null) => {
  const out = new Set(); const inside = band ? insideOf(band) : null; const R = width / 2;
  const near = (p) => points.some((a, i) => { const b = points[i + 1] || a; const dx = b.x - a.x; const dy = b.y - a.y; const L = dx * dx + dy * dy; const t = L ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L)) : 0; return Math.hypot(a.x + dx * t - p.x, a.y + dy * t - p.y) <= R; });
  contours.forEach((c, ci) => { const hit = c.flatMap((p, i) => (p.on && (inside ? inside(p.x, p.y) : near(p)) ? [i] : [])); if (c.filter(p => p.on).length - hit.length >= 3) hit.forEach(i => out.add(`${ci}:${i}`)); });
  return out;
};
