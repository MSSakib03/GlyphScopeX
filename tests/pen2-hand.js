// Lines as a hand draws them, the same every time: for the Pencil's tests (no randomness, so the numbers hold).
const noise = (i, a) => a * Math.sin(i * 12.9898) * Math.cos(i * 4.1);
/** Places `count` evenly along a path given as f(s) with s in 0…length, pushed off sideways by a slow wobble and a little shake. */
export const byHand = (at, length, count = 300, { wobble = 2.5, shake = 0.4, closed = false } = {}) => Array.from({ length: count }, (_, i) => {
  const s = (length * i) / (closed ? count : count - 1); const p = at(s); const q = at(Math.min(length, s + 1)); const b = at(Math.max(0, s - 1));
  const tx = q.x - b.x; const ty = q.y - b.y; const l = Math.hypot(tx, ty) || 1; const off = wobble * (Math.sin(s / 45) * 0.62 + Math.sin(s / 17 + 1) * 0.38) + noise(i, shake);
  return { x: p.x - (ty / l) * off + noise(i + 7, shake), y: p.y + (tx / l) * off };
});
const arc = (cx, cy, r, from, sweep) => ({ length: Math.abs(sweep) * r, at: (s) => { const a = from + Math.sign(sweep) * s / r; return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) }; } });
const seg = (a, b) => ({ length: Math.hypot(b.x - a.x, b.y - a.y), at: (s) => { const L = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { x: a.x + (b.x - a.x) * s / L, y: a.y + (b.y - a.y) * s / L }; } });
const chain = (parts) => { const length = parts.reduce((s, p) => s + p.length, 0); return { length, at: (s) => { let rest = Math.max(0, Math.min(length, s)); for (const p of parts) { if (rest <= p.length) return p.at(rest); rest -= p.length; } const z = parts[parts.length - 1]; return z.at(z.length); } }; };
const D = Math.PI / 180;
/** The middle line of an S: two bowls of radius `r`. */
export const sPath = (r = 150, cx = 300, cy = 350) => chain([arc(cx, cy + r, r, 30 * D, 240 * D), arc(cx, cy - r, r, 90 * D, -240 * D)]);
/** The outline of an S of that middle line, `w` thick, gone round once. */
export const sOutline = (r = 150, w = 70, cx = 300, cy = 350) => {
  const h = w / 2;
  return chain([
    arc(cx, cy + r, r + h, 30 * D, 240 * D), arc(cx, cy - r, r - h, 90 * D, -240 * D),
    seg({ x: cx + (r - h) * Math.cos(-150 * D), y: cy - r + (r - h) * Math.sin(-150 * D) }, { x: cx + (r + h) * Math.cos(-150 * D), y: cy - r + (r + h) * Math.sin(-150 * D) }),
    arc(cx, cy - r, r + h, -150 * D, 240 * D), arc(cx, cy + r, r - h, 270 * D, -240 * D),
    seg({ x: cx + (r - h) * Math.cos(30 * D), y: cy + r + (r - h) * Math.sin(30 * D) }, { x: cx + (r + h) * Math.cos(30 * D), y: cy + r + (r + h) * Math.sin(30 * D) }),
  ]);
};
export const circlePath = (r = 200, cx = 0, cy = 0, from = 90 * D, sweep = -360 * D) => arc(cx, cy, r, from, sweep);
export const arcPath = arc; export const linePath = seg; export const pathOf = chain;
