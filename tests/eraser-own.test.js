import { describe, it, expect, beforeAll } from 'vitest';
import { loadPathOps, removeOverlaps } from '../src/fontlab/engine/pathops.js';
import { erase } from '../src/fontlab/engine/eraser.js';
import { BRUSHES, paintStroke } from '../src/fontlab/engine/brushes.js';
import { asNumbers } from '../src/fontlab/engine/outline.js';

const box = (x0, y0, x1, y1) => [{ x: x0, y: y0, on: true }, { x: x0, y: y1, on: true }, { x: x1, y: y1, on: true }, { x: x1, y: y0, on: true }];
const along = (f, n = 90) => Array.from({ length: n }, (_, i) => f(i / (n - 1)));
// one stroke that crosses itself once: two arms at the right, a loop at the left
const LOOP = along((t) => { const u = 1 - t; const B = (a, b, c, e) => u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * e; return { x: B(420, -330, -330, 420), y: B(420, -420, 820, -20) }; });
const EIGHT = along(t => ({ x: 200 + 160 * Math.sin(4 * Math.PI * t), y: 200 + 250 * Math.cos(2 * Math.PI * t) }));
const inked = (cs, p) => cs.reduce((k, c) => { const v = asNumbers(c); let yes = false; for (let i = 0, j = v.length - 2; i < v.length; j = i, i += 2) if ((v[i + 1] > p.y) !== (v[j + 1] > p.y) && p.x < ((v[j] - v[i]) * (p.y - v[i + 1])) / (v[j + 1] - v[i + 1]) + v[i]) yes = !yes; return k + (yes ? 1 : 0); }, 0) % 2 === 1;
const rub = (cs, p) => erase(cs, [p], 16, { mode: 'to-crossing' });

describe('The Eraser up to the crossing, where one stroke crosses itself', () => {
  beforeAll(async () => { await loadPathOps(); });

  it.each(BRUSHES.map(b => b.id))('%s: only the piece between crossings goes, the rest stays', (id) => {
    const cs = paintStroke(LOOP, 50, BRUSHES.find(b => b.id === id), { steadyBy: 0 }); const [arm, loop, other] = [LOOP[8], LOOP[45], LOOP[81]];
    for (const p of [arm, loop, other]) expect(inked(cs, p)).toBe(true);
    const a = rub(cs, arm); expect([arm, loop, other].map(p => inked(a.contours, p))).toEqual([false, true, true]);
    const o = rub(cs, other); expect([arm, loop, other].map(p => inked(o.contours, p))).toEqual([true, true, false]);
    const l = rub(cs, loop); expect([arm, loop, other].map(p => inked(l.contours, p))).toEqual([true, false, true]);
    // nothing but its own points, apart from the few at the cut
    const old = new Set(cs.flat()); expect(a.contours.flat().filter(p => p.on && !old.has(p)).length).toBeLessThanOrEqual(4);
  });
  it('a broad pen crossing at a narrow angle, where the sides run on without a corner: the same', () => {
    const line = along((t) => { const u = 1 - t; const B = (a, b, c, e) => u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * e; return { x: B(420, -200, -200, 420), y: B(420, -150, 550, -20) }; });
    const cs = paintStroke(line, 50, BRUSHES.find(b => b.id === 'broad'), { steadyBy: 0 }); const spots = [line[8], line[45], line[81]];
    spots.forEach((p, k) => expect(spots.map(q => inked(rub(cs, p).contours, q))).toEqual([0, 1, 2].map(i => i !== k)));
  });
  it('of an 8 one bowl goes and the other stays', () => {
    const cs = paintStroke(EIGHT, 40, BRUSHES[0], { steadyBy: 0 }); const got = rub(cs, EIGHT[60]).contours;
    expect(inked(got, EIGHT[60])).toBe(false); expect(inked(got, EIGHT[12])).toBe(true); expect(got).toHaveLength(2);
  });
  it('of a cross that is one outline only the arm goes; its middle alone takes nothing', () => {
    const t = removeOverlaps([box(0, 180, 400, 220), box(180, 0, 220, 400)]);
    const left = rub(t, { x: 30, y: 200 }).contours; expect(left).toHaveLength(1); expect(left[0]).toHaveLength(8);
    expect(Math.min(...left[0].map(p => p.x))).toBe(180);
    expect(rub(t, { x: 200, y: 200 }).changed).toBe(false);
  });
});
