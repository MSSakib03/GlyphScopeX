// Letters built from cells, as one lays bricks or fills squared paper (D104, C24).
//
// The recipe of such a letter is kept beside its outline (`meta.cells`):
//   { size, x, y, gap, list: [[column, row, brick, turn], …] }
//   size   the side of a cell, in units;  x, y: where cell 0, 0 begins;  gap: how much smaller than its cell a brick is laid
//   brick  one of BRICKS, or the name of one of the font's own (`settings.bricks`);  turn: quarter turns to the left
// It is alive as long as the outline it made stands in the letter as it was made (moved as a whole counts as that). What
// is painted then changes the recipe, and the outline is made anew. Once a point of it was moved by hand it is an
// ordinary outline, and the next brick begins a new recipe.
//
// Whole sides that two bricks share are left out, so bricks laid side by side are one shape without a seam. That is
// counted on the squares themselves and needs no shape tools.

import { toSegments } from './contourOps';
import { exactBounds } from './outline';

const K = 0.5522847498; const r = Math.round;
const on = (x, y, smooth) => ({ x, y, on: true, ...(smooth && { smooth: true }) }); const off = (x, y) => ({ x, y, on: false, cubic: true });
// in a cell of 1 × 1, clockwise from the lower left
const SHAPES = {
  square: [on(0, 0), on(0, 1), on(1, 1), on(1, 0)],
  dot: [on(0, 0.5, 1), off(0, 0.5 + K / 2), off(0.5 - K / 2, 1), on(0.5, 1, 1), off(0.5 + K / 2, 1), off(1, 0.5 + K / 2), on(1, 0.5, 1), off(1, 0.5 - K / 2), off(0.5 + K / 2, 0), on(0.5, 0, 1), off(0.5 - K / 2, 0), off(0, 0.5 - K / 2)],
  soft: (() => { const q = 0.28; const k = q * (1 - K); return [on(0, q, 1), on(0, 1 - q, 1), off(0, 1 - k), off(k, 1), on(q, 1, 1), on(1 - q, 1, 1), off(1 - k, 1), off(1, 1 - k), on(1, 1 - q, 1), on(1, q, 1), off(1, k), off(1 - k, 0), on(1 - q, 0, 1), on(q, 0, 1), off(k, 0), off(0, k)]; })(),
  quarter: [on(0, 0), on(0, 1), off(K, 1), off(1, K), on(1, 0)],
  hollow: [on(0, 0), on(0, 1), off(0, 1 - K), off(1 - K, 0), on(1, 0)],
  half: [on(0, 0), on(0, 1), on(1, 0)],
  diamond: [on(0, 0.5), on(0.5, 1), on(1, 0.5), on(0.5, 0)],
};
/** The bricks there are, in the order they are shown. `turns`: whether it looks otherwise when it is turned. */
export const BRICKS = [
  { id: 'square', name: 'Square' }, { id: 'dot', name: 'Dot' }, { id: 'soft', name: 'Rounded square' }, { id: 'quarter', name: 'Quarter circle', turns: true },
  { id: 'hollow', name: 'Hollow corner', turns: true }, { id: 'half', name: 'Slope', turns: true }, { id: 'diamond', name: 'Diamond' },
];
const MOST = 6000; // cells of one letter
const turned = (p, n) => { let { x, y } = p; for (let i = 0; i < n; i++) [x, y] = [1 - y, x]; return { ...p, x, y }; };

/** One's own bricks, by name: [{ name, contours in a cell of 1000 × 1000 }]. */
export const ownBricks = (settings) => (Array.isArray(settings?.bricks) ? settings.bricks.filter(b => b && typeof b.name === 'string' && b.name && Array.isArray(b.contours) && b.contours.length && b.contours.every(c => Array.isArray(c) && c.length > 1 && c.every(p => p && Number.isFinite(p.x) && Number.isFinite(p.y)))) : []);
/** A contour with the curves of a TrueType outline (one handle) as the bricks have them (two). */
const twoHandled = (c) => (c.some(p => !p.on && !p.cubic) ? toSegments(c).flatMap(({ kind, P }) => [P[0], ...(kind === 'quad' ? [P[0], P[2]].map(e => off(e.x + ((P[1].x - e.x) * 2) / 3, e.y + ((P[1].y - e.y) * 2) / 3)) : P.slice(1, -1))]) : c);
/** A brick made of shapes: fitted into the cell as large as it goes, in the middle, in its own proportions. Null when there is nothing to make it of. */
export const brickFrom = (contours, name) => {
  const cs = contours.filter(c => c.length > 2).map(twoHandled); const b = exactBounds(cs); if (!b) return null; const { xMin: x0, yMin: y0, xMax: x1, yMax: y1 } = b;
  const side = Math.max(x1 - x0, y1 - y0); if (!(side > 1)) return null; const k = 1000 / side; const dx = (1000 - (x1 - x0) * k) / 2; const dy = (1000 - (y1 - y0) * k) / 2;
  return { name, contours: cs.map(c => c.map(p => ({ x: r((p.x - x0) * k + dx), y: r((p.y - y0) * k + dy), on: !!p.on, ...(p.on ? p.smooth && { smooth: true } : { cubic: true }) }))) };
};
/** The contours of a brick in a cell of 1 × 1; null when there is no such brick (any more). */
export const brickShape = (id, own = []) => { if (SHAPES[id]) return [SHAPES[id]]; const b = own.find(x => x.name === id); return b ? b.contours.map(c => c.map(p => ({ ...p, x: p.x / 1000, y: p.y / 1000 }))) : null; };
const turnsOf = (id, n) => (BRICKS.find(b => b.id === id && !b.turns) ? 0 : ((n % 4) + 4) % 4);

/** A recipe with sound numbers and each cell filled once; null when it is none. */
export const cleanCells = (v) => {
  if (!v || typeof v !== 'object' || !Array.isArray(v.list)) return null; const num = (x, or) => (Number.isFinite(x) ? x : or); const size = Math.max(4, Math.min(2000, r(num(v.size, 80)))); const seen = new Map();
  v.list.slice(0, MOST).forEach((c) => { if (!Array.isArray(c) || !Number.isInteger(c[0]) || !Number.isInteger(c[1]) || typeof c[2] !== 'string') return; seen.set(`${c[0]},${c[1]}`, [c[0], c[1], c[2], turnsOf(c[2], Number.isInteger(c[3]) ? c[3] : 0)]); });
  return { size, x: r(num(v.x, 0)), y: r(num(v.y, 0)), gap: Math.max(0, Math.min(0.6, num(v.gap, 0))), list: [...seen.values()].sort((a, b) => a[1] - b[1] || a[0] - b[0]) };
};
/** The cell a place lies in: [column, row]. */
export const cellAt = (cells, x, y) => [Math.floor((x - cells.x) / cells.size), Math.floor((y - cells.y) / cells.size)];
/** The cells on the way from one to another, each once, without a gap. */
export const cellsBetween = ([x0, y0], [x1, y1]) => { const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1); return Array.from({ length: n + 1 }, (_, i) => [r(x0 + ((x1 - x0) * i) / n), r(y0 + ((y1 - y0) * i) / n)]); };
/** The recipe with these cells filled with a brick, or emptied (`brick` null). The same one when nothing changes. */
export const paintCells = (cells, places, brick, turn = 0) => {
  const at = new Map(cells.list.map(c => [`${c[0]},${c[1]}`, c])); let changed = false; const n = brick ? turnsOf(brick, turn) : 0;
  places.forEach(([x, y]) => { const k = `${x},${y}`; const was = at.get(k); if (!brick) { if (was) { at.delete(k); changed = true; } return; } if (was && was[2] === brick && was[3] === n) return; at.set(k, [x, y, brick, n]); changed = true; });
  return changed ? cleanCells({ ...cells, list: [...at.values()] }) : cells;
};

/** What a recipe makes: closed contours, outer ones clockwise. */
export const cellContours = (given, own = []) => {
  const cells = cleanCells(given); if (!cells) return []; const { size, x, y, gap } = cells; const loose = []; const sides = new Map(); // a side: from,to → a stretch [points from its beginning up to its end]
  const kept = new Map(); const shapeOf = (id, n) => { const k = `${id}/${n}`; if (!kept.has(k)) kept.set(k, brickShape(id, own)?.map(c => c.map(p => turned(p, n))) || null); return kept.get(k); };
  cells.list.forEach(([cx, cy, id, n]) => {
    const shape = shapeOf(id, n); if (!shape) return; const put = (p) => ({ ...p, x: r(x + (cx + gap / 2 + p.x * (1 - gap)) * size), y: r(y + (cy + gap / 2 + p.y * (1 - gap)) * size) });
    shape.forEach((c) => {
      const pts = c.map(put); const whole = (a, b) => (a.x === b.x) !== (a.y === b.y) && Math.abs(a.x - b.x + a.y - b.y) === size; const n2 = pts.length;
      if (gap || !SHAPES[id] || !pts.some((p, i) => p.on && pts[(i + 1) % n2].on && whole(p, pts[(i + 1) % n2]))) { loose.push(pts); return; }
      // cut into stretches from one point to the next; a stretch that is a whole side meets that of its neighbour
      for (let i = 0; i < n2;) { let j = i + 1; while (!pts[j % n2].on) j++; const run = pts.slice(i, Math.min(j, n2)); const b = pts[j % n2]; const a = run[0]; const back = `${b.x},${b.y}>${a.x},${a.y}`; const key = `${a.x},${a.y}>${b.x},${b.y}`; if (run.length === 1 && sides.has(back) && sides.get(back).run.length === 1) sides.delete(back); else sides.set(run.length === 1 ? key : `${key}#${cx},${cy}`, { run, a, b }); i = j; }
    });
  });
  // the stretches that are left, chained; where two loops meet in one corner, each keeps to its own side
  const from = new Map(); sides.forEach((s) => { const k = `${s.a.x},${s.a.y}`; if (!from.has(k)) from.set(k, []); from.get(k).push(s); }); const out = [];
  const way = (s, end) => { const l = [...s.run, s.b]; const [p, q] = end ? [l[l.length - 2], l[l.length - 1]] : [l[0], l[1]]; return Math.atan2(q.y - p.y, q.x - p.x); };
  sides.forEach((first) => {
    if (first.used) return; const c = []; let s = first;
    while (s && !s.used) { s.used = true; c.push(...s.run); const next = (from.get(`${s.b.x},${s.b.y}`) || []).filter(q => !q.used); const w = way(s, true); const right = (q) => { const d = way(q, false) - w; return ((-d + 3 * Math.PI) % (2 * Math.PI)) - Math.PI; }; next.sort((p, q) => right(q) - right(p)); s = next[0]; }
    if (c.length > 2) out.push(c);
  });
  // points in the middle of a straight edge go
  const tidy = (c) => { const n = c.length; return c.filter((p, i) => { const a = c[(i - 1 + n) % n]; const b = c[(i + 1) % n]; return !(p.on && a.on && b.on && (p.x - a.x) * (b.y - p.y) === (p.y - a.y) * (b.x - p.x) && (p.x - a.x) * (b.x - p.x) + (p.y - a.y) * (b.y - p.y) > 0); }).map((p, i, l) => { if (!p.on || !p.smooth) return p; const a = l[(i - 1 + l.length) % l.length]; const b = l[(i + 1) % l.length]; return a.on && b.on ? { x: p.x, y: p.y, on: true } : p; }); };
  return [...out.map(tidy), ...loose];
};

const key = (c, dx = 0, dy = 0) => c.map(p => `${p.x - dx},${p.y - dy},${p.on ? 1 : 0}`).join(' ');
/** The recipe that is alive in a letter: { cells, idx: the numbers of its contours }, moved with them; null when there is none. */
export const liveCells = (g, own = []) => {
  const cells = cleanCells(g?.meta?.cells); if (!cells?.list.length || !g.contours?.length) return null; const want = cellContours(cells, own); if (!want.length) return null;
  const by = new Map(); g.contours.forEach((c, i) => { const k = `${c.length}`; if (!by.has(k)) by.set(k, []); by.get(k).push(i); });
  const tryAt = (dx, dy) => { const at = new Map(); g.contours.forEach((c, i) => { const k = key(c, dx, dy); if (!at.has(k)) at.set(k, []); at.get(k).push(i); }); const idx = []; for (const c of want) { const l = at.get(key(c)); if (!l?.length) return null; idx.push(l.shift()); } return { cells: dx || dy ? { ...cells, x: cells.x + dx, y: cells.y + dy } : cells, idx }; };
  const still = tryAt(0, 0); if (still) return still;
  for (const i of by.get(`${want[0].length}`) || []) { const c = g.contours[i]; const got = tryAt(c[0].x - want[0][0].x, c[0].y - want[0][0].y); if (got) return got; }
  return null;
};
/** The outline with a recipe in the place of the one that was alive (or beside what is there). @returns {{ contours, cells }} `cells` null when no brick is left */
export const layCells = (contours, live, cells, own = []) => { const gone = new Set(live?.idx || []); const clean = cleanCells(cells); return { contours: [...contours.filter((_, i) => !gone.has(i)), ...cellContours(clean, own)], cells: clean?.list.length ? clean : null }; };
