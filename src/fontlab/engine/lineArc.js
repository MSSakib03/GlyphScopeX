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
