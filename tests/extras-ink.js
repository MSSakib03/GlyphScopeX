// Measuring what strokes cover, for the tests of the drawing engine's extras: ink counted on a grid,
// so that strokes lying over each other count once, as the eye sees them.

import { asLines } from '../src/fontlab/engine/outline.js';

/** How often the contours of one shape wind round a place (0: outside). */
export const windsAt = (lines, x, y) => {
  let w = 0;
  lines.forEach((l) => { for (let i = 0; i < l.length; i++) { const a = l[i]; const b = l[(i + 1) % l.length]; if ((a.y <= y) !== (b.y <= y)) { const t = (y - a.y) / (b.y - a.y); if (a.x + t * (b.x - a.x) > x) w += b.y > a.y ? 1 : -1; } } });
  return w;
};
/** The area that shapes (each a list of contours) cover inside a box, to about `step`² units. */
export const inkIn = (shapes, [x0, y0, x1, y1], step = 2) => {
  const flat = shapes.map(cs => cs.map(c => asLines(c))); let n = 0;
  for (let y = y0 + step / 2; y < y1; y += step) for (let x = x0 + step / 2; x < x1; x += step) if (flat.some(l => windsAt(l, x, y))) n++;
  return n * step * step;
};
/** The points of contours that lie in a box, as text: to see that a part of an outline did not change. */
export const pointsInBox = (cs, [x0, y0, x1, y1]) => cs.flatMap(c => c.filter(p => p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1).map(p => `${p.x},${p.y},${p.on ? 1 : 0}`)).sort().join(' ');
