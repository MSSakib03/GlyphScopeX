import { describe, it, expect } from 'vitest';
import { restsAt } from '../src/fontlab/engine/assist.js';

// A hand that paints: a place every `every` ms along a wavy line, each with the time of its own event.
const moving = (n, every = 8, from = 0) => Array.from({ length: n }, (_, i) => ({ x: i * 6, y: 40 * Math.sin(i / 9), t: from + i * every }));
// The page looking every 80 ms from `from` to `to`; `had(at)`: how many places it had by then.
const looking = (from, to, had, beat = 80) => { const l = []; for (let at = from; at <= to; at += beat) l.push({ at, n: had(at) }); return l.slice(-12); };

describe('holding still at the end of a line', () => {
  it('is a hold when the hand has rested for half a second and the page has listened meanwhile', () => {
    const pts = moving(60); const end = pts[pts.length - 1].t;
    expect(restsAt(pts, looking(0, end + 400, at => (at >= end ? pts.length : Math.floor(at / 8) + 1)))).toBe(false);
    expect(restsAt(pts, looking(0, end + 640, at => (at >= end ? pts.length : Math.floor(at / 8) + 1)))).toBe(true);
  });
  it('counts a hand that trembles in place as resting', () => {
    const pts = moving(60); const end = pts[pts.length - 1]; const still = [...pts, { x: end.x + 1, y: end.y - 1, t: end.t + 200 }, { x: end.x - 1, y: end.y, t: end.t + 420 }];
    expect(restsAt(still, [{ at: end.t + 440, n: still.length }, { at: end.t + 520, n: still.length }, { at: end.t + 600, n: still.length }, { at: end.t + 680, n: still.length }])).toBe(true);
  });
  it('is no hold on a slow machine that hears of a moving stroke in bursts', () => {
    // the hand never stops; the page is held up for 600 to 900 ms at a time and then gets all the places of that time at once
    const pts = moving(400); const looks = []; let seen = 0;
    for (let at = 0; at < 3200; at += 700 + (looks.length % 3) * 100) {
      seen = Math.min(pts.length, Math.floor((at - 650) / 8) + 1); // what had been handed over when it looked: the newest place is 650 ms old
      if (seen < 3) continue; looks.push({ at, n: seen });
      expect(restsAt(pts.slice(0, seen), looks.slice(-12))).toBe(false);
    }
    expect(looks.length).toBeGreaterThan(2);
  });
  it('is no hold when the looks came on time but a place arrived between them', () => {
    const pts = moving(60); const end = pts[pts.length - 1].t; const more = [...pts, { x: 400, y: 0, t: end + 300 }];
    const looks = [{ at: end + 320, n: 60 }, { at: end + 400, n: 60 }, { at: end + 480, n: 61 }, { at: end + 560, n: 61 }];
    expect(restsAt(more, looks)).toBe(false);
  });
  it('is no hold while the screen is slow and the page is not: the moves wait for a frame', () => {
    const pts = moving(60); const end = pts[pts.length - 1].t; const looks = (f) => [400, 480, 560, 640].map((x, i) => ({ at: end + x, n: 60, f: f(i) }));
    expect(restsAt(pts, looks(() => 7))).toBe(false); expect(restsAt(pts, looks(i => 7 + (i > 2 ? 1 : 0)))).toBe(false); expect(restsAt(pts, looks(i => 7 + i))).toBe(true);
  });
  it('is no hold when one look in the listening time came late', () => {
    const pts = moving(60); const end = pts[pts.length - 1].t; const n = pts.length;
    expect(restsAt(pts, [{ at: end + 100, n }, { at: end + 380, n }, { at: end + 460, n }, { at: end + 540, n }])).toBe(false); // listened for 160 ms only since it was held up
    expect(restsAt(pts, [{ at: end + 100, n }, { at: end + 380, n }, { at: end + 460, n }, { at: end + 540, n }, { at: end + 620, n }])).toBe(true);
  });
  it('is no hold for a dot, for a line of two places, or before the page has looked', () => {
    expect(restsAt([{ x: 0, y: 0, t: 0 }], [{ at: 600, n: 1 }, { at: 680, n: 1 }, { at: 760, n: 1 }, { at: 840, n: 1 }])).toBe(false);
    expect(restsAt(moving(2), [{ at: 600, n: 2 }, { at: 680, n: 2 }, { at: 760, n: 2 }, { at: 840, n: 2 }])).toBe(false);
    expect(restsAt(moving(60), [])).toBe(false);
  });
  it('is a hold for a slow hand that stops, however slowly it drew (150 ms between places)', () => {
    const pts = moving(20, 150); const end = pts[pts.length - 1].t; const n = pts.length;
    expect(restsAt(pts, looking(end - 400, end + 300, at => (at >= end ? n : n - 1)))).toBe(false);
    expect(restsAt(pts, looking(end + 10, end + 570, () => n))).toBe(true);
  });
});
