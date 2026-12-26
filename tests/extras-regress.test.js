import { describe, it, expect, beforeAll } from 'vitest';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { steady } from '../src/fontlab/engine/curveFit.js';
import { BRUSHES, paintStroke } from '../src/fontlab/engine/brushes.js';
import { brushById } from '../src/fontlab/engine/brushSet.js';
import { fitFreehand } from '../src/fontlab/engine/drawTools.js';
import { addPiece, livePieces, strokePiece } from '../src/fontlab/engine/live.js';
import { asLines } from '../src/fontlab/engine/outline.js';
import { windsAt } from './extras-ink.js';

// Two things seen go wrong once and kept from coming back (V13p):
//   a small circle drawn closed must stay closed at every Steady level;
//   a third stroke laid over two others must leave those two as they are and be a whole stroke itself.

const font = () => ({ upm: 1000, os2: {}, hhea: {}, rules: [], raw: {}, glyphs: [{ name: 'g0', unicodes: [], advance: 600, contours: [], components: [] }] });
// a circle as a hand closes it: a little shaky, and running a few degrees past where it began
const handCircle = (R, cx = 300, cy = 300, past = 12) => {
  const n = Math.max(24, Math.round((2 * Math.PI * R) / 6)); const end = (360 + past) / 360;
  return Array.from({ length: Math.ceil(n * end) + 1 }, (_, i) => { const a = Math.PI / 2 - (i / n) * 2 * Math.PI; const rr = R + Math.sin(i * 12.9898) * R * 0.02; return { x: cx + rr * Math.cos(a), y: cy + rr * Math.sin(a), t: i * 9 }; });
};
/** Whether ink goes all the way round a place that is itself bare: looked at along 24 rays. */
const ringRound = (cs, cx, cy, far) => {
  const lines = cs.map(c => asLines(c)); if (windsAt(lines, cx, cy)) return false;
  for (let k = 0; k < 24; k++) { const a = (k / 24) * 2 * Math.PI; let hit = false; for (let d = 2; d <= far && !hit; d += 2) hit = !!windsAt(lines, cx + d * Math.cos(a), cy + d * Math.sin(a)); if (!hit) return false; }
  return true;
};

describe('kept from coming back', () => {
  beforeAll(() => loadPathOps());

  it('Steady never moves the two ends of a line, at any level', () => {
    const line = handCircle(60); const gap = Math.hypot(line[0].x - line[line.length - 1].x, line[0].y - line[line.length - 1].y);
    for (let level = 0; level <= 10; level++) [0.3, 0.6, 1.2, 3].forEach((zoom) => {
      const out = steady(line, (level * 6) / zoom); const a = out[0]; const z = out[out.length - 1];
      expect([a.x, a.y, z.x, z.y]).toEqual([line[0].x, line[0].y, line[line.length - 1].x, line[line.length - 1].y]);
      expect(Math.hypot(a.x - z.x, a.y - z.y)).toBeCloseTo(gap, 9);
    });
  });

  it('a small closed circle stays closed at every Steady level: the brush', () => {
    // (the app steadies by level × 6 ÷ zoom; a small circle on a phone is 60 units across at twice life size, on a desk 120 at 0.6)
    [[30, 14, 2], [60, 24, 0.6], [60, 24, 1.2], [90, 40, 0.6]].forEach(([R, size, zoom]) => {
      for (let level = 0; level <= 10; level++) {
        [brushById('round'), brushById('bangla-reed'), BRUSHES[0]].forEach((brush) => {
          const cs = paintStroke(handCircle(R), size, brush, { steadyBy: (level * 6) / zoom, tolerance: 1.2 });
          expect(cs.length, `R ${R}, Steady ${level}, zoom ${zoom}, ${brush.id}`).toBeGreaterThan(0);
          expect(ringRound(cs, 300, 300, R * 1.6), `R ${R}, Steady ${level}, zoom ${zoom}, ${brush.id}: the ring is broken or its middle is filled`).toBe(true);
        });
      }
    });
  });

  it('the pencil has no Steady but a smoothness, and its circle holds its middle at every level of that', () => {
    // (the app fits with a tolerance of max(2, level ÷ zoom))
    for (let level = 0; level <= 10; level++) [0.3, 0.6, 1.2, 2].forEach((zoom) => {
      const c = fitFreehand(handCircle(zoom > 1.5 ? 30 : 60).map(p => ({ x: p.x, y: p.y })), { tolerance: Math.max(2, level / zoom) });
      expect(c, `smoothness ${level}, zoom ${zoom}`).toBeTruthy(); expect(c.filter(p => p.on).length).toBeGreaterThanOrEqual(3);
      expect(windsAt([asLines(c)], 300, 300), `smoothness ${level}, zoom ${zoom}`).not.toBe(0);
    });
  });

  it('a third stroke over two others keeps the first two and is a whole stroke itself', () => {
    const line = (a, b) => Array.from({ length: 31 }, (_, i) => ({ x: a[0] + ((b[0] - a[0]) * i) / 30, y: a[1] + ((b[1] - a[1]) * i) / 30 + Math.sin(i * 0.9) * 2, t: i * 9 }));
    const strokes = [line([100, 300], [500, 300]), line([300, 100], [300, 500]), line([120, 120], [480, 480])];
    [brushById('round'), brushById('bangla-reed'), BRUSHES[2]].forEach((brush) => {
      let p = font(); const after = [];
      strokes.forEach((l) => { p = addPiece(p, 0, strokePiece({ line: l, size: 60, brush, steadyBy: 6 })); after.push(p.glyphs[0].contours); });
      // the first two outlines are the very ones they were, in their places
      expect(after[2].slice(0, after[1].length)).toEqual(after[1]); expect(after[1].slice(0, after[0].length)).toEqual(after[0]);
      const pieces = livePieces(p.glyphs[0]); expect(pieces).toHaveLength(3);
      // the third is a stroke: as long as its line, not a stub of four points
      const third = pieces[2].idx.map(i => p.glyphs[0].contours[i]); const xs = third.flat().map(q => q.x); const ys = third.flat().map(q => q.y);
      expect(third.flat().filter(q => q.on).length).toBeGreaterThan(4);
      expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(340); expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(340);
      // and each stroke still covers its own middle
      [[150, 300], [300, 150], [200, 200]].forEach(([x, y], k) => expect(windsAt(pieces[k].idx.map(i => asLines(p.glyphs[0].contours[i])), x, y)).not.toBe(0));
    });
  });
});
