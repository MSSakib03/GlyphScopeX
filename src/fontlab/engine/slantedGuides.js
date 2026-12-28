// Guides that are neither level nor upright: { through: [x, y], angle, name?, locked? }. The angle is counted from level,
// against the clock: 90 stands upright, 78 leans to the right as a 12° italic does.

const r1 = (v) => Math.round(v * 10) / 10;
const turned = (a) => { const v = ((a % 180) + 180) % 180; return r1(v) === 180 ? 0 : r1(v); };
/** Is it a guide at an angle? */
export const isSlanted = (gd) => Array.isArray(gd?.through) && gd.through.length === 2 && gd.through.every(Number.isFinite) && Number.isFinite(gd.angle);
export const guideThrough = (x, y, angle) => ({ through: [r1(x), r1(y)], angle: turned(angle) });
/** The guide on which two points lie; null when they are one place. */
export const guideOfTwo = (a, b) => (Math.hypot(b.x - a.x, b.y - a.y) < 0.5 ? null : guideThrough(a.x, a.y, Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI));
export const alongOf = (gd) => { const a = gd.angle * Math.PI / 180; return [Math.cos(a), Math.sin(a)]; };
/** The place on the guide nearest to a point: { x, y, d }. */
export const footOn = (gd, p) => { const [dx, dy] = alongOf(gd); const t = (p.x - gd.through[0]) * dx + (p.y - gd.through[1]) * dy; const x = gd.through[0] + t * dx; const y = gd.through[1] + t * dy; return { x, y, d: Math.hypot(p.x - x, p.y - y) }; };
/** The nearest of several within reach: { x, y, d, i } or null. */
export const nearestSlanted = (list, p, reach) => { let best = null; list.forEach((gd, i) => { if (!isSlanted(gd)) return; const f = footOn(gd, p); if (f.d <= reach && (!best || f.d < best.d)) best = { ...f, i }; }); return best; };
/** Turned so that it points at a place; `step` degrees at a time when given. */
export const turnTo = (gd, p, step = 0) => { const a = Math.atan2(p.y - gd.through[1], p.x - gd.through[0]) * 180 / Math.PI; return { ...gd, angle: turned(step ? Math.round(a / step) * step : a) }; };
/** The angle a new one starts with: the font's own slant, or 78 (a usual italic). `italic`: italicAngle of the font, below 0 when it leans right. */
export const startAngle = (italic) => (Math.abs(italic || 0) >= 1 ? turned(90 + italic) : 78);
