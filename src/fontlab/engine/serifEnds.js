// Serifs a brush sets by itself (brushSet.js `serif`): a stroke that ends upright, or nearly, gets a foot there, and a head at its top.
// A stroke that ends level (the start of an arch, the tail of a c) has none, and neither has a ring. So an n is two strokes, and stands.
//
//   style   'bracket' curves into the stem, 'slab' a block, 'hair' thin and flat, 'wedge' a triangle, 'tuscan' parts in two as on wood type,
//           'plain' none at all, only the level cut: the ends of a sans, also of its slanted strokes
//   reach   how far it goes past the stem on each side, in stem widths;  thick: how thick it is, in stem widths
//   head    'both' sides (capitals), 'left' (small letters: n, i, l), 'flag' the slanted one of a broad pen, 'none'
//   foot    'both', 'right', 'none'
//   spur    a small point out of both sides of an upright stem, halfway, as wood type has; true or nothing
//   low     the head of small letters when `letter` is on: 'flag' (usual) or 'left', a level one
//   drop    how thick the ball is that a curve hanging over ends in (the ear of an r, the head of an a), in stem widths; 0 for none
//   letter  true: capitals have both sides at the head, small letters the broad pen's flag, and u and d stand on a foot to the right (`serifFor`)
//   bare    [start, end]: which ends stand inside another stroke of the letter and get none (`serifAmong`; never kept with a brush)

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const num = (v, lo, hi, d) => { const n = Number(v); return v != null && Number.isFinite(n) ? clamp(n, lo, hi) : d; };
export const SERIFS = ['bracket', 'slab', 'hair', 'wedge', 'tuscan', 'plain'];
const THICK = { bracket: 0.3, slab: 0.7, hair: 0.1, wedge: 0.5, tuscan: 0.4, plain: 0.1 };
/** A serif with every part there and in range, or null for none. */
export const cleanSerif = (s) => (s && SERIFS.includes(s.style) ? { style: s.style, reach: num(s.reach, 0, 6, 0.55), thick: num(s.thick, 0.03, 3, THICK[s.style]), head: ['both', 'left', 'flag', 'none'].includes(s.head) ? s.head : 'both', foot: ['both', 'right', 'none'].includes(s.foot) ? s.foot : 'both', ...(Number(s.drop) > 0 ? { drop: num(s.drop, 1, 3, 1.5) } : {}), ...(s.letter ? { letter: true } : {}), ...(s.low === 'left' ? { low: 'left' } : {}), ...(s.spur ? { spur: true } : {}), ...(s.bare ? { bare: [!!s.bare[0], !!s.bare[1]] } : {}) } : null);

const STEEP = 0.62; // the way a stroke ends counts as upright from about 38° on
const on = (x, y) => ({ x, y, on: true }); const off = (x, y) => ({ x, y, on: false, cubic: true });
const area = (c) => { let s = 0; c.forEach((p, i) => { const q = c[(i + 1) % c.length]; s += p.x * q.y - q.x * p.y; }); return s; };
const round = (c) => (area(c) > 0 ? [c[0], ...c.slice(1).reverse()] : c); // (clockwise)

/** One side of a serif: from its outer tip on the line of the end to where it meets the stem, `side(y)`: the stem's side `y` units back from the end; `s`: −1 left, 1 right. */
const half = (serif, s, side, w, T, room) => {
  const R = serif.reach * w; const tip = side(0) + s * R;
  if (serif.style === 'slab') return [on(tip, 0), on(tip, T), on(side(T), T)];
  if (serif.style === 'wedge') return [on(tip, 0), on(side(T), T)];
  if (serif.style === 'tuscan') { const up = Math.min(room, w * 0.9); return [on(side(0) - s * w * 0.32, T * 0.42), off(side(0) + s * R * 0.1, T * 0.3), off(tip - s * R * 0.45, T * 0.1), on(tip, -T * 0.1), off(tip + s * R * 0.18, T * 0.5), off(tip - s * R * 0.1, T * 1.1), on(tip - s * R * 0.35, T), off(side(0) + s * R * 0.3, T * 0.95), off(side(up), T + (up - T) * 0.35), on(side(up), up)]; }
  const up = Math.min(room, serif.style === 'hair' ? T + w * 0.12 : Math.max(T * 2.2, w * 0.95)); const meet = side(up);
  if (serif.style === 'hair') return [on(tip, 0), on(tip, T), on(side(T) + s * w * 0.14, T), off(side(T) + s * w * 0.05, T), off(meet, T + w * 0.04), on(meet, up)];
  return [on(tip, 0), on(tip, T * 0.72), off(tip - s * R * 0.55, T * 1.05), off(meet + s * w * 0.03, T + (up - T) * 0.3), on(meet, up)];
};

/**
 * The feet and heads of a stroke, and the ends the stroke itself is given for them.
 * @param line   the line painted along, [{ x, y }]
 * @param serif  a clean serif
 * @param width  (direction in degrees, at the start?) → how thick the stroke is there, in units
 * @param o      size: the nib's; least: the thinnest a serif may be, in units
 * @returns {{ feet: contours, entry: an end or null, exit: an end or null }}
 */
export const serifsOf = (line, serif, width, { size, least = 2 }) => {
  const n = line.length; const none = { feet: [], entry: null, exit: null }; if (!serif || n < 2) return none;
  let total = 0; for (let i = 1; i < n; i++) total += Math.hypot(line[i].x - line[i - 1].x, line[i].y - line[i - 1].y);
  if (Math.hypot(line[0].x - line[n - 1].x, line[0].y - line[n - 1].y) < size * 0.25 && total > size * 2) return none; // (a ring)
  const end = (list, start) => {
    if (start !== null && serif.bare?.[start ? 0 : 1] && serif.style !== 'plain') return null; const p = list[0]; let k = 1; while (k < n - 1 && Math.hypot(list[k].x - p.x, list[k].y - p.y) < size * 0.6) k++; const q = list[k]; const L = Math.hypot(p.x - q.x, p.y - q.y); if (L < 1e-6) return null;
    const tx = (p.x - q.x) / L; const ty = (p.y - q.y) / L;
    // a stroke that bends into its end is no stem but a curve running out: one that hangs over, or swings back to the left, ends in a drop
    let gone = 0; let b = 1; while (b < n - 1 && gone < size * 1.5) { gone += Math.hypot(list[b].x - list[b - 1].x, list[b].y - list[b - 1].y); b++; } const c0 = list[Math.max(0, b - 3)]; const c1 = list[b]; const cl = Math.hypot(c0.x - c1.x, c0.y - c1.y) || 1; const bent = (tx * (c0.x - c1.x) + ty * (c0.y - c1.y)) / cl < 0.88;
    if (bent || Math.abs(ty) < STEEP) return bent && serif.drop && ((ty < -0.25 && p.y > Math.min(...line.map(q2 => q2.y)) + size * 0.6) || tx < -0.3) ? { end: { kind: 'ball', size: serif.drop } } : null;
    if (serif.style === 'plain') return { end: { kind: 'cut', angle: 0 } };
    const top = ty > 0; const how = !top ? serif.foot : serif.head === 'flag' && Math.abs(tx) > 0.22 ? 'both' : serif.head; if (how === 'none') return null;
    const w = width((Math.atan2(ty, tx) * 180) / Math.PI, start) / Math.abs(ty); const room = Math.max(w * 0.3, total / 2.2);
    const side = (s) => (y) => (s * w) / 2 - (tx / Math.abs(ty)) * y; const T = Math.min(room * 0.5, Math.max(least, serif.thick * w)); const R = serif.reach * w; let c; let angle = 0;
    if (how === 'flag') {
      // the nib set down aslant and drawn into the stem: its upper edge falls to the left
      const slope = 0.3; const up = Math.min(room, w * 1.3); const at = (x) => -x * slope; const tip = side(-1)(0) - R; angle = Math.round((Math.atan(slope) * 180) / Math.PI);
      c = [on(side(1)(0), at(side(1)(0))), on(tip, at(tip)), on(tip, at(tip) + T * 0.75), off(tip + R * 0.6, at(tip) + T * 0.8), off(side(-1)(up), at(side(-1)(0)) + T), on(side(-1)(up), up), on(side(1)(up), up)];
    } else {
      const plain = (s) => [on(side(s)(0), 0), on(side(s)(T), T)]; const l = how === 'right' ? plain(-1) : half(serif, -1, side(-1), w, T, room); const rr = how === 'left' ? plain(1) : half(serif, 1, side(1), w, T, room);
      c = [...l, ...rr.reverse()];
    }
    return { c: round(c.map(o => ({ ...o, x: Math.round(p.x + o.x), y: Math.round(p.y + (top ? -o.y : o.y)) }))), end: { kind: 'cut', angle } };
  };
  const e = end(line, true); const x = end([...line].reverse(), false);
  // a stem drawn in one go with what follows (the n of a quick hand: down, and up again in the same place) stands on a foot where the hand turned
  const turned = []; if (serif.style !== 'plain') for (let i = 2; i < n - 2; i++) {
    const p = line[i]; if (!(p.y <= line[i - 1].y && p.y < line[i + 1].y)) continue; let a = i; while (a > 0 && Math.hypot(line[a].x - p.x, line[a].y - p.y) < size * 0.8) a--; let b = i; while (b < n - 1 && Math.hypot(line[b].x - p.x, line[b].y - p.y) < size * 0.8) b++;
    const up = (q) => (q.y - p.y) / (Math.hypot(q.x - p.x, q.y - p.y) || 1); if (up(line[a]) > 0.95 && up(line[b]) > 0.95 && Math.abs(line[a].x - line[b].x) < size * 0.5) { const f = end(line.slice(0, i + 1).reverse(), null); if (f?.c) turned.push(f.c); }
  }
  // the points halfway up an upright stem
  const spurs = []; if (serif.spur && e?.c && x?.c) { const a = line[0]; const z = line[n - 1]; if (Math.abs(z.x - a.x) < Math.abs(z.y - a.y) * 0.35) { const w = width(90, true); const mx = (a.x + z.x) / 2; const my = (a.y + z.y) / 2; const h = Math.min(w * 0.42, total / 6); const R = w * 0.5 + serif.reach * w * 0.62; spurs.push(round([on(mx - w * 0.4, my - h), off(mx - w * 0.55, my - h * 0.35), off(mx - w * 0.62, my - h * 0.15), on(mx - R, my), off(mx - w * 0.62, my + h * 0.15), off(mx - w * 0.55, my + h * 0.35), on(mx - w * 0.4, my + h), on(mx + w * 0.4, my + h), off(mx + w * 0.55, my + h * 0.35), off(mx + w * 0.62, my + h * 0.15), on(mx + R, my), off(mx + w * 0.62, my - h * 0.15), off(mx + w * 0.55, my - h * 0.35), on(mx + w * 0.4, my - h)].map(q => ({ ...q, x: Math.round(q.x), y: Math.round(q.y) })))); } }
  return { feet: [...[e, x].filter(q => q?.c).map(q => q.c), ...turned, ...spurs], entry: e?.end || null, exit: x?.end || null };
};

/** The serif for the letter it is drawn in (`letter`): `ch` its character, or nothing where that is not known. */
export const serifFor = (serif, ch) => {
  if (!serif?.letter) return serif; const small = !!ch && ch.toLowerCase() === ch && ch.toUpperCase() !== ch;
  return { ...serif, head: small ? serif.low || 'flag' : 'both', foot: small && /^[uda\u0438\u0446]/u.test(ch.normalize('NFD')) ? 'right' : 'both' };
};

/** How near a place lies to a line, and how far along from the line's nearer end that is. */
const nearTo = (p, l) => {
  let best = Infinity; let at = 0; let gone = 0;
  for (let i = 1; i < l.length; i++) { const [ax, ay] = l[i - 1]; const dx = l[i][0] - ax; const dy = l[i][1] - ay; const L = Math.hypot(dx, dy); const t = L ? clamp(((p[0] - ax) * dx + (p[1] - ay) * dy) / (L * L), 0, 1) : 0; const d = Math.hypot(p[0] - ax - dx * t, p[1] - ay - dy * t); if (d < best - 1e-6) { best = d; at = gone + t * L; } gone += L; }
  return { d: best, in: Math.min(at, gone - at) };
};
/** Which way a line goes out at its beginning: a unit vector. */
const wayOut = (l, size) => { let k = 1; while (k < l.length - 1 && Math.hypot(l[k][0] - l[0][0], l[k][1] - l[0][1]) < size * 0.6) k++; const q = l[Math.min(k, l.length - 1)]; const L = Math.hypot(l[0][0] - q[0], l[0][1] - q[1]) || 1; return [(l[0][0] - q[0]) / L, (l[0][1] - q[1]) / L]; };
/** The brush while a stroke is being drawn: whether it began inside another stroke is known from its first place on. */
export const serifFrom = (brush, size, at, others) => (others.some((o) => { if (!(o.line?.length > 1)) return false; const r = (o.size || size) / 2; const n = nearTo(at, o.line); return n.d <= r * 1.05 && n.in > r * 1.3; }) ? { ...brush, serif: { ...brush.serif, bare: [true, false] } } : brush);
/**
 * The brush a stroke is painted with among the others of its letter: an end that lies inside another stroke (the arch of an n in its
 * stem, the stem of a T under its bar) gets no serif, and neither do two slanted ones that meet in a point (the top of an A).
 * @param item    { id, line: [[x, y, …]], size, brush }
 * @param others  the other strokes, of the same form
 */
export const serifAmong = (item, others) => {
  const { brush, line, size } = item; if (!brush?.serif || !(line?.length > 1)) return brush;
  const bare = [line, [...line].reverse()].map((l) => {
    const way = wayOut(l, size);
    return (others || []).some((o) => {
      if (!o || o.id === item.id || !(o.line?.length > 1)) return false; const r = (o.size || size) / 2; const n = nearTo(l[0], o.line); if (n.d > r * 1.05) return false; if (n.in > r * 1.3) return true;
      const [a, z] = [o.line[0], o.line[o.line.length - 1]]; const ol = Math.hypot(a[0] - l[0][0], a[1] - l[0][1]) <= Math.hypot(z[0] - l[0][0], z[1] - l[0][1]) ? o.line : [...o.line].reverse(); const other = wayOut(ol, size);
      return Math.abs(other[1]) >= STEEP && other[1] * way[1] > 0 && Math.abs(other[0] - way[0]) > 0.3;
    });
  });
  return bare[0] || bare[1] ? { ...brush, serif: { ...brush.serif, bare } } : brush;
};
