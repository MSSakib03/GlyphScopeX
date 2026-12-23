// Soft bends of an outline: every point moves by an amount that depends on where it is, so the
// outline keeps its points and its smoothness.

import { exactBounds } from './outline';

const r = Math.round;
export const smooth = (t) => { const v = Math.max(0, Math.min(1, t)); return v * v * (3 - 2 * v); };
export const warp = (contours, fn) => contours.map(c => c.map((p) => { const [dx, dy] = fn(p.x, p.y); return dx || dy ? { ...p, x: r(p.x + dx), y: r(p.y + dy) } : { ...p }; }));

/** Numbers from a seed, the same every time. */
export const rng = (seed) => { let s = (seed * 2654435761) >>> 0 || 1; return () => { s = Math.imul(s ^ (s >>> 15), 2246822507) >>> 0; s = Math.imul(s ^ (s >>> 13), 3266489909) >>> 0; s = (s ^ (s >>> 16)) >>> 0; return s / 4294967296; }; };
export const seedOf = (text, n = 0) => { let h = 2166136261 ^ n; for (const ch of String(text)) h = Math.imul(h ^ ch.codePointAt(0), 16777619) >>> 0; return h || 1; };

/**
 * The same letter written once more: a little taller here, leaning there. The sides where letters
 * join (x 0 and the width) and the heights in `still` ([lo, hi]) stay where they are.
 * @param amount 0–100; 30 is a calm hand
 */
export const handVary = (contours, advance, { amount = 30, seed = 1, still = [] } = {}) => {
  const b = exactBounds(contours); if (!b) return contours;
  const h = Math.max(1, b.yMax - b.yMin); const w = Math.max(1, b.xMax - b.xMin); const k = (Math.min(h, w * 2) * amount) / 1000;
  const rand = rng(seed); const some = () => rand() * 2 - 1;
  const waves = [0, 1].map(() => Array.from({ length: 3 }, () => ({ a: some(), fx: 0.6 + rand() * 1.3, fy: 0.6 + rand() * 1.3, p: rand() * Math.PI * 2 })));
  const lean = some() * 0.5; const grow = some() * 0.7;
  const side = Math.max(10, advance * 0.14);
  const field = (list, u, v) => list.reduce((s, q) => s + q.a * Math.sin(q.fx * u * Math.PI + q.fy * v * Math.PI + q.p), 0) / 2;
  return warp(contours, (x, y) => {
    const u = (x - b.xMin) / w; const v = (y - b.yMin) / h;
    const fade = advance > 0 ? smooth(x / side) * smooth((advance - x) / side) : 1;
    const calm = still.reduce((s, [lo, hi]) => s * smooth((y < lo ? lo - y : y > hi ? y - hi : 0) / (h * 0.18)), 1);
    return [k * fade * (field(waves[0], u, v) + lean * (v - 0.5) * 2) * (0.35 + 0.65 * calm), k * fade * calm * (field(waves[1], u, v) + grow * v)];
  });
};
