// The last touches of a font, as changes of an outline: ink traps, joins made lighter, knots made smaller, the headline thinner,
// and the three teeth of sin one below the other. Each looks at the ink itself, so any script can have them.

import { dense, fit, inkArea, joined, moveHeights, softenCorners, whole } from './designOps';
import { thicknessMap } from './stems';
import { lineHits } from './contourOps';

const median = (l) => { const s = l.slice().sort((a, b) => a - b); return s.length ? s[s.length >> 1] : 0; };
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
/** How far the ink goes from a point in a direction, up to `most`. */
const inkBehind = (cs, q, d, most) => { const hits = lineHits(cs, { x: q.x + d.x * 2, y: q.y + d.y * 2 }, { x: q.x + d.x * most, y: q.y + d.y * most }).map(h => Math.hypot(h.x - q.x, h.y - q.y)).filter(v => v > 3); return hits.length ? Math.min(...hits) : most; };
/** The corners of the ink that turn inwards, the crotches where two strokes meet: [{ c, i, a, b, n }]: `n` points into the ink. */
const crotches = (cs, least = 28) => {
  const area = (c) => c.reduce((s, q, i) => { const w = c[(i + 1) % c.length]; return s + q.x * w.y - w.x * q.y; }, 0); const way = Math.sign(cs.reduce((s, c) => s + area(c), 0)) || 1; const out = [];
  cs.forEach((c, ci) => c.forEach((q, i) => {
    if (!q.on || c.length < 3) return; const p = c[(i - 1 + c.length) % c.length]; const w = c[(i + 1) % c.length]; const A = dist(p, q); const B = dist(q, w); if (A < 4 || B < 4) return; const a = { x: (p.x - q.x) / A, y: (p.y - q.y) / A }; const b = { x: (w.x - q.x) / B, y: (w.y - q.y) / B };
    const cross = -a.x * b.y + a.y * b.x; const turn = Math.atan2(cross, -(a.x * b.x + a.y * b.y)) * (180 / Math.PI); if (turn * way > -least) return; const s = { x: a.x + b.x, y: a.y + b.y }; const m = Math.hypot(s.x, s.y); if (m < 0.05) return; out.push({ c: ci, i, a, b, A, B, n: { x: -s.x / m, y: -s.y / m }, turn: Math.abs(turn) });
  })); return out;
};
/**
 * A notch cut into the ink at every crotch. `soft`: a wide, shallow, curved one, which only makes the strokes lighter as they
 * meet; without it the narrow, deep one of small print (an ink trap). Never deeper than 40% of the ink behind it. `keep`: the
 * font's headline: it is one line through a word, and nothing is cut out of it.
 */
export const notches = (cs, { depth = 30, width = 24, soft = false, keep = null } = {}) => {
  if (depth <= 0) return cs; const base = whole(joined(cs)); const at = crotches(base).filter(x => !keep || base[x.c][x.i].y < keep.lo - keep.thick * 0.5 || base[x.c][x.i].y > keep.hi + keep.thick * 0.5); if (!at.length) return cs; const by = new Map(at.map(x => [`${x.c}:${x.i}`, x])); let any = false;
  const out = base.map((c, ci) => c.flatMap((q, i) => {
    const x = by.get(`${ci}:${i}`); if (!x) return [q]; const d = Math.min(depth, inkBehind(base, q, x.n, depth * 6) * 0.4); if (d < 2) return [q]; any = true; const wa = Math.min(width, x.A * 0.45); const wb = Math.min(width, x.B * 0.45); const P = { x: q.x + x.a.x * wa, y: q.y + x.a.y * wa, on: true }; const S = { x: q.x + x.b.x * wb, y: q.y + x.b.y * wb, on: true }; const T = { x: q.x + x.n.x * d, y: q.y + x.n.y * d, on: true };
    if (!soft) return [P, T, S]; const h = (o, k) => ({ x: q.x + o.x * k, y: q.y + o.y * k, on: false, cubic: true }); return [P, h(x.a, wa * 0.5), { x: T.x + x.a.x * wa * 0.2, y: T.y + x.a.y * wa * 0.2, on: false, cubic: true }, T, { x: T.x + x.b.x * wb * 0.2, y: T.y + x.b.y * wb * 0.2, on: false, cubic: true }, h(x.b, wb * 0.5), S];
  })); return any ? whole(out) : cs;
};
/** The places where the ink is a clot: far thicker than the strokes around, and round. [{ x, y, r }] */
export const clots = (cs, upm = 1000) => {
  const { rays } = thicknessMap(joined(cs), Math.max(8, upm / 90)); if (rays.length < 12) return []; const usual = median(rays.map(q => q.w)); const thick = rays.filter(q => q.w > usual * 1.45 && q.w < usual * 3.2).map(q => ({ x: q.x + (q.nx * q.w) / 2, y: q.y + (q.ny * q.w) / 2, w: q.w })); const out = [];
  thick.forEach((q) => { const g = out.find(o => Math.hypot(o.x - q.x, o.y - q.y) < usual * 1.2); if (g) { g.x = (g.x * g.n + q.x) / (g.n + 1); g.y = (g.y * g.n + q.y) / (g.n + 1); g.r = Math.max(g.r, q.w / 2); g.n++; } else out.push({ x: q.x, y: q.y, r: q.w / 2, n: 1 }); });
  return out.filter(o => o.n >= 5 && o.r < usual * 1.6).map(({ x, y, r }) => ({ x, y, r })); // (seen from several sides: a knot, not a place where a stroke is broad)
};
/** Knots drawn in towards their middles by up to `amount` per cent; what lies further off stays where it is. */
export const shrinkKnots = (cs, { amount = 15, upm = 1000, keep = null } = {}) => {
  if (amount <= 0) return cs; const near = keep ? keep.lo - keep.thick * 0.3 : Infinity; const at = clots(cs, upm).filter(k => k.y < near); if (!at.length) return cs; const lines = dense(joined(cs), 5); let any = false;
  const made = lines.map(l => l.map((q) => { let { x, y } = q; if (y >= near) return q; at.forEach((k) => { const d = Math.hypot(q.x - k.x, q.y - k.y); const far = k.r * 1.9; if (d >= far) return; const w = d <= k.r * 1.1 ? 1 : 1 - (d - k.r * 1.1) / (far - k.r * 1.1); const s = (amount / 100) * w * w * (3 - 2 * w); x += (k.x - q.x) * s; y += (k.y - q.y) * s; any = true; }); return { ...q, x, y }; }));
  return any ? fit(made, 1) : cs;
};
/** The headline thinner from below by `amount` per cent, by the font's own line: the same for every letter. */
export const thinHeadline = (cs, band, has, { amount = 20 } = {}) => (!band || !has || amount <= 0 ? cs : moveHeights(cs, [[band.lo - band.thick * 1.6, band.lo - band.thick * 1.6], [band.lo, band.lo + (band.thick * amount) / 100], [band.hi, band.hi]]));
/**
 * The finish pass: each touch by its own amount, 0 leaves it out. Points that stick out sharply are blunted; soft corners are left.
 */
export const finish = (cs, { joins = 0, knots = 0, line = 0, points = 0 }, { band = null, head = null, stem = 80, k = 1, upm = 1000 } = {}) => {
  const lined = !!head?.(cs); const keep = lined ? band : null; let out = cs; if (knots) out = shrinkKnots(out, { amount: knots, upm, keep }); if (joins) out = notches(out, { depth: (stem * joins) / 100, width: stem * 1.1, soft: true, keep }); if (points) out = softenCorners(out, { radius: points * k, which: 'outer', least: 100 }); if (line) out = thinHeadline(out, band, lined, { amount: line }); return inkArea(out) > inkArea(cs) * 0.6 ? out : cs;
};

/** The teeth of a letter such as sin, from the right: the three nearest peaks of its body, with the valleys beside them. */
export const teethOf = (cs) => {
  const body = cs.reduce((m, c) => { const xs = c.map(q => q.x); const w = Math.max(...xs) - Math.min(...xs); return w > (m?.w || 0) ? { c, w, x0: Math.min(...xs), x1: Math.max(...xs) } : m; }, null); if (!body) return null; const n = 90; const top = Array.from({ length: n }, (_, i) => { const x = body.x1 - ((body.x1 - body.x0) * (i + 0.5)) / n; const ys = lineHits([body.c], { x, y: -1e5 }, { x: x + 0.13, y: 1e5 }).map(h => h.y); return { x, y: ys.length ? Math.max(...ys) : -Infinity }; });
  const hi = Math.max(...top.map(q => q.y)); const lo = Math.min(...top.filter(q => Number.isFinite(q.y)).map(q => q.y)); const need = (hi - lo) * 0.12; const peaks = []; let up = top[0]; let low = null;
  for (let i = 1; i < n; i++) { const q = top[i]; if (low === null) { if (q.y > up.y) up = q; else if (up.y - q.y > need) { peaks.push({ top: up, left: q }); low = q; } } else { if (q.y < low.y) { low = q; peaks[peaks.length - 1].left = q; } else if (q.y - low.y > need) { up = q; low = null; } } } if (low === null && up.y - lo > need) peaks.push({ top: up, left: top[n - 1] });
  return peaks.length >= 3 ? peaks.slice(0, 3).map((p, i) => ({ x: p.top.x, y: p.top.y, from: p.left.x, to: i ? peaks[i - 1].left.x : body.x1 + 1, base: Math.max(p.left.y, i ? peaks[i - 1].left.y : -Infinity) })) : null;
};
/** Teeth stepped down from the right: each `amount` per cent of the first one's height lower than the one before it. */
export const stepTeeth = (cs, { amount = 12 } = {}) => {
  const teeth = teethOf(cs); if (!teeth || !amount) return cs; const base = Math.min(...teeth.map(q => q.base)); const h = teeth[0].y - base; if (h <= 0) return cs;
  return whole(cs.map((c) => { const own = c.map((q) => { const t = teeth.find(k => q.x >= k.from && q.x < k.to); if (!t) return q; const i = teeth.indexOf(t); const want = teeth[0].y - (h * amount * i) / 100; const low = t.base; if (q.y <= low || t.y <= low) return q; return { ...q, y: q.y + (want - t.y) * Math.min(1, (q.y - low) / (t.y - low)) }; }); return own; }));
};
