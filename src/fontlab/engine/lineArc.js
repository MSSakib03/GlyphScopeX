// A straight line and an arc as things one drags (D171): from one end to the other, and for an arc how far its middle
// stands off the straight way. Both become live strokes (live.js), so they can be bent, widened or painted with another
// brush afterwards.

const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
/** How far a place lies off the way from a to b, to the left of it (negative: to the right). */
export const bowAt = (a, b, p) => { const l = Math.hypot(b.x - a.x, b.y - a.y); return l < 1e-6 ? 0 : ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / l; };
/** The bow no arc goes beyond: three quarters of a circle and a little more. */
export const cleanBow = (a, b, bow) => { const most = Math.hypot(b.x - a.x, b.y - a.y) * 1.4; const v = Number(bow) || 0; return Math.max(-most, Math.min(most, v)); };
/** The bow of a quarter and of a half circle between two places. */
export const quarterBow = (a, b) => Math.hypot(b.x - a.x, b.y - a.y) * (Math.SQRT2 - 1) / 2;
export const halfBow = (a, b) => Math.hypot(b.x - a.x, b.y - a.y) / 2;
/** The middle of the arc: where its third handle stands. */
export const bowPoint = (a, b, bow) => { const l = Math.hypot(b.x - a.x, b.y - a.y) || 1; const m = mid(a, b); return { x: m.x - ((b.y - a.y) / l) * bow, y: m.y + ((b.x - a.x) / l) * bow }; };

/** The places along a line (`bow` 0) or an arc of a circle from a to b. */
export const arcPoints = (a, b, bow = 0) => {
  const l = Math.hypot(b.x - a.x, b.y - a.y); const h = Math.abs(bow); if (l < 1e-6) return [{ x: a.x, y: a.y }]; if (h < 0.5) return [{ x: a.x, y: a.y }, { x: b.x, y: b.y }];
  const R = (l * l) / (8 * h) + h / 2; const top = bowPoint(a, b, bow); const k = (R / h); const m = mid(a, b); const c = { x: top.x + (m.x - top.x) * k, y: top.y + (m.y - top.y) * k };
  const from = Math.atan2(a.y - c.y, a.x - c.x); const half = h <= l / 2 ? 2 * Math.asin(Math.min(1, l / (2 * R))) : 2 * Math.PI - 2 * Math.asin(Math.min(1, l / (2 * R))); const sweep = bow > 0 ? -half : half; const n = Math.max(12, Math.min(96, 2 * Math.ceil(Math.abs(sweep) / 0.18)));
  return Array.from({ length: n + 1 }, (_, i) => (i === 0 ? { x: a.x, y: a.y } : i === n ? { x: b.x, y: b.y } : { x: c.x + R * Math.cos(from + (sweep * i) / n), y: c.y + R * Math.sin(from + (sweep * i) / n) }));
};
/** b turned to the nearest 15° as seen from a, as far off as it was. */
export const levelled = (a, b, step = 15) => { const l = Math.hypot(b.x - a.x, b.y - a.y); const w = (Math.round((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI / step) * step * Math.PI) / 180; return { x: a.x + l * Math.cos(w), y: a.y + l * Math.sin(w) }; };
/** A bow near none, a quarter or a half circle is that one. `reach`: how near, in units. */
export const caughtBow = (a, b, bow, reach) => { const s = Math.sign(bow) || 1; const hit = [0, quarterBow(a, b), halfBow(a, b)].find(v => Math.abs(Math.abs(bow) - v) <= reach); return hit === undefined ? bow : hit * s; };

/** Whether the line of a stroke is still a straight line or an arc: { a, b, bow }, or null once a hand has bent it. `line`: [[x, y, …], …]. */
export const arcOf = (line) => {
  if (!Array.isArray(line) || line.length < 2) return null; const P = (q) => ({ x: q[0], y: q[1] }); const a = P(line[0]); const b = P(line[line.length - 1]); const l = Math.hypot(b.x - a.x, b.y - a.y); if (l < 1) return null;
  let bow = 0; let at = null; line.forEach((q) => { const v = bowAt(a, b, P(q)); if (Math.abs(v) > Math.abs(bow)) { bow = v; at = P(q); } });
  const near = Math.max(1, l * 0.004); if (Math.abs(bow) <= near) return { a, b, bow: 0 };
  // the circle through both ends and the place furthest off, then every place must lie on it
  const d = 2 * (a.x * (at.y - b.y) + at.x * (b.y - a.y) + b.x * (a.y - at.y)); if (Math.abs(d) < 1e-6) return null; const sq = (p) => p.x * p.x + p.y * p.y;
  const c = { x: (sq(a) * (at.y - b.y) + sq(at) * (b.y - a.y) + sq(b) * (a.y - at.y)) / d, y: (sq(a) * (b.x - at.x) + sq(at) * (a.x - b.x) + sq(b) * (at.x - a.x)) / d }; const R = Math.hypot(a.x - c.x, a.y - c.y);
  if (!line.every((q) => Math.abs(Math.hypot(q[0] - c.x, q[1] - c.y) - R) <= near)) return null;
  const side = Math.sign(bow); const off = bowAt(a, b, c) * side; return { a, b, bow: side * (R + off) }; // (its top lies as far beyond the middle of the circle as the circle is wide)
};

const on = (x, y, smooth) => ({ x: Math.round(x), y: Math.round(y), on: true, ...(smooth ? { smooth: true } : {}) }); const off = (x, y) => ({ x: Math.round(x), y: Math.round(y), on: false, cubic: true });
/** A piece of a circle as curves, from angle `u` by `sweep`, parted where it is level or upright: its points without the last one. The first is smooth when `from`. */
const round = (c, R, u, sweep, from) => {
  const cuts = [0]; const s = Math.sign(sweep) || 1; const near = 0.06; const q = Math.PI / 2; for (let k = s > 0 ? Math.ceil(u / q) : Math.floor(u / q); (k * q - u) * s < Math.abs(sweep) - near; k += s) if ((k * q - u) * s > near) cuts.push(k * q - u); cuts.push(sweep);
  return cuts.slice(0, -1).flatMap((d, i) => { const a = u + d; const w = cuts[i + 1] - d; const h = (4 / 3) * Math.tan(w / 4) * R; const b = a + w; const P = (t) => [c.x + R * Math.cos(t), c.y + R * Math.sin(t)]; const [ax, ay] = P(a); const [bx, by] = P(b); return [on(ax, ay, i > 0 || from), off(ax - h * Math.sin(a), ay + h * Math.cos(a)), off(bx + h * Math.sin(b), by - h * Math.cos(b))]; });
};
/** The outline of a line or an arc of one width, with exact circles and as few points as they take. `cap`: 'butt', 'square' or 'round'. Null where the width leaves no inner side. */
export const arcBand = ({ a, b, bow }, size, cap = 'butt') => {
  const w = size / 2; const l = Math.hypot(b.x - a.x, b.y - a.y); if (l < 1) return null; const rounded = cap === 'round';
  if (!bow) {
    const dx = (b.x - a.x) / l; const dy = (b.y - a.y) / l; const e = cap === 'square' ? w : 0; const p = (q, k, m) => [q.x + dx * k - dy * m, q.y + dy * k + dx * m]; const t = Math.atan2(dy, dx) + Math.PI / 2;
    return rounded ? [[...round(b, w, t, -Math.PI, true), on(...p(b, 0, -w), true), ...round(a, w, t - Math.PI, -Math.PI, true), on(...p(a, 0, w), true)]] : [[on(...p(a, -e, w)), on(...p(b, e, w)), on(...p(b, e, -w)), on(...p(a, -e, -w))]];
  }
  const h = Math.abs(bow); const R = (l * l) / (8 * h) + h / 2; if (R - w < 2 || cap === 'square') return null; const top = bowPoint(a, b, bow); const k = R / h; const m = mid(a, b); const c = { x: top.x + (m.x - top.x) * k, y: top.y + (m.y - top.y) * k };
  const from = Math.atan2(a.y - c.y, a.x - c.x); const half = 2 * Math.asin(Math.min(1, l / (2 * R))); const sweep = (bow > 0 ? -1 : 1) * (h <= l / 2 ? half : 2 * Math.PI - half); const to = from + sweep; const s = Math.sign(sweep);
  const P = (r2, t) => [c.x + r2 * Math.cos(t), c.y + r2 * Math.sin(t)];
  const out = [...round(c, R + w, from, sweep, rounded), ...(rounded ? round(b, w, to, s * Math.PI, true) : [on(...P(R + w, to))]), ...round(c, R - w, to, -sweep, rounded), ...(rounded ? round(a, w, from + Math.PI, s * Math.PI, true) : [on(...P(R - w, from))])];
  return [bow > 0 ? out : [out[0], ...out.slice(1).reverse()]]; // (outer contours run clockwise)
};
