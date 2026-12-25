// The five lines the brush engine is tried on: a stem, a bar, an S, a circle and the shaky bowl of ব.
// Font units, y up. Each point has a time; `pressed` adds a stylus's pressure.

const wob = (i, k, amp) => Math.sin(i * 12.9898 + k) * amp;
const timed = (pts) => pts.map((p, i) => ({ ...p, t: i * 9 }));

export const stem = timed(Array.from({ length: 31 }, (_, i) => ({ x: 300, y: 700 - i * 20 })));
export const bar = timed(Array.from({ length: 31 }, (_, i) => ({ x: 100 + i * 20, y: 400 })));
export const ess = timed(Array.from({ length: 140 }, (_, i) => { const t = i / 139; return { x: 110 + 480 * (0.5 + 0.45 * Math.sin(t * Math.PI * 2.2)) + wob(i, 1, 1), y: 110 + 580 * (1 - t) + wob(i, 2.3, 1) }; }));
export const circle = timed(Array.from({ length: 81 }, (_, i) => { const a = Math.PI / 2 - (i / 80) * Math.PI * 2; return i === 80 ? { x: 400, y: 620 } : { x: 400 + 220 * Math.cos(a), y: 400 + 220 * Math.sin(a) }; }));
// ব: down and left from under the headline to a point, back along the bottom, up into the stem
const bowlPath = [[560, 640], [470, 560], [330, 440], [190, 330], [330, 260], [470, 215], [560, 250], [585, 380]];
export const bowl = timed((() => {
  const out = [];
  for (let k = 0; k + 1 < bowlPath.length; k++) { const [ax, ay] = bowlPath[k]; const [bx, by] = bowlPath[k + 1]; const n = Math.max(4, Math.round(Math.hypot(bx - ax, by - ay) / 12)); for (let j = k ? 1 : 0; j <= n; j++) { const i = out.length; out.push({ x: ax + ((bx - ax) * j) / n + wob(i, 4.1, 3), y: ay + ((by - ay) * j) / n + wob(i, 7.7, 3) }); } }
  return out;
})());
export const LINES = { stem, bar, ess, circle, bowl };
/** How much each line is steadied before it is painted, as the app would. */
export const STEADY = { stem: 0, bar: 0, ess: 14, circle: 0, bowl: 16 };
export const pressed = (line) => line.map((p, i) => ({ ...p, p: 0.2 + 0.7 * Math.sin((i / (line.length - 1)) * Math.PI) }));

// --- measuring what was painted ---
import { asLines, signedArea } from '../src/fontlab/engine/outline.js';
/** The area of contours with their curves followed (holes count against it). */
export const inkArea = (cs) => Math.abs(cs.reduce((s, c) => s + signedArea(asLines(c)), 0));
export const pointsIn = (cs) => cs.reduce((s, c) => s + c.length, 0);
