import { describe, it, expect } from 'vitest';
import { calmEnds, endTurn } from '../src/fontlab/engine/strokeEnds.js';
import { fitSkeleton, paintNib } from '../src/fontlab/engine/strokeOutline.js';
import { brushById, readBrush } from '../src/fontlab/engine/brushSet.js';
import { exactBounds } from '../src/fontlab/engine/outline.js';

// The stroke-start fix (D23): the hook or swelling of the first and last samples of a hand's stroke.

const REACH = 12;
// a repeatable hand
const rnd = (seed) => { let v = seed >>> 0; return () => { v = (Math.imul(v, 1664525) + 1013904223) >>> 0; return v / 4294967296; }; };
const shaky = (pts, amp, seed = 7) => { const f = rnd(seed); return pts.map(p => ({ ...p, x: p.x + (f() - 0.5) * 2 * amp, y: p.y + (f() - 0.5) * 2 * amp })); };
const timed = (pts) => pts.map((p, i) => ({ ...p, t: i * 8, p: 0.3 + 0.4 * Math.min(1, i / 10) }));
const level = (from, to, step = 4, y = 0) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => ({ x: from + i * step, y }));
const arc = (R, deg, step = 4) => { const n = Math.ceil((R * deg * Math.PI) / 180 / step); return Array.from({ length: n + 1 }, (_, i) => { const a = Math.PI / 2 - ((deg * Math.PI) / 180) * (i / n); return { x: R * Math.cos(a), y: R * Math.sin(a) - R }; }); };
// the pen lands, skids up and back, and only then sets off to the right
const HOOK = [{ x: 7, y: 9 }, { x: 2, y: 8 }, { x: -2, y: 4 }, { x: 0, y: 0 }];
const hooked = timed([...HOOK, ...level(4, 320)]);
const paint = (line) => paintNib(line, 40, readBrush(brushById('round')), { raw: line }).parts.flatMap(p => p.contours || []);

describe('the first and last samples of a stroke', () => {
  it('a hook at the start is taken out: the stroke leaves the way its body goes', () => {
    expect(endTurn(hooked, REACH)).toBeGreaterThan(90);
    const calm = calmEnds(hooked, REACH);
    expect(endTurn(calm, REACH)).toBeLessThan(6);
    // it begins where the ink began (the skid reached 2 units behind the stroke), on the stroke's own line
    expect(calm[0].x).toBeGreaterThan(-8); expect(calm[0].x).toBeLessThan(2); expect(Math.abs(calm[0].y)).toBeLessThan(1.5);
    // beyond a reach and a half every sample is the very one that was drawn
    const kept = hooked.filter(p => p.x >= REACH * 2.5); expect(calm.slice(-kept.length)).toEqual(kept);
    // the fitted line: one straight piece instead of a curl and a line
    expect(fitSkeleton(hooked).length).toBeGreaterThan(1); expect(fitSkeleton(calm)).toHaveLength(1);
  });

  it('the painted stroke has no blob at its start', () => {
    const before = exactBounds(paint(hooked)); const after = exactBounds(paint(calmEnds(hooked, REACH)));
    // a pen 40 wide on a level line reaches 20 above it; the hook pushed the ink 9 further up
    expect(before.yMax).toBeGreaterThan(26); expect(after.yMax).toBeLessThanOrEqual(21);
    expect(after.yMin).toBeGreaterThanOrEqual(-21); expect(after.xMax).toBe(before.xMax);
    expect(paint(calmEnds(hooked, REACH)).flat().length).toBeLessThan(paint(hooked).flat().length);
  });

  it('a clean start is left exactly as drawn: a straight line, an arc, a shaky hand', () => {
    const line = timed(level(0, 320)); expect(calmEnds(line, REACH)).toBe(line);
    const bow = timed(arc(80, 200)); expect(calmEnds(bow, REACH)).toBe(bow);
    const tight = timed(arc(45, 300)); expect(calmEnds(tight, REACH)).toBe(tight);
    // a shake smaller than the slack is no fault of the end
    const wobbly = timed(shaky(level(0, 320), 0.5)); expect(calmEnds(wobbly, REACH)).toBe(wobbly);
    expect(calmEnds(line, 0)).toBe(line); expect(calmEnds([], REACH)).toEqual([]);
  });

  it('the end of a stroke is calmed like its start, and each can be asked for alone', () => {
    const flick = timed([...level(0, 300), { x: 303, y: 3 }, { x: 304, y: 8 }, { x: 301, y: 12 }]);
    expect(endTurn(flick, REACH, 'end')).toBeGreaterThan(60);
    const both = calmEnds(flick, REACH);
    expect(endTurn(both, REACH, 'end')).toBeLessThan(6); expect(Math.abs(both[both.length - 1].y)).toBeLessThan(1.5);
    expect(calmEnds(flick, REACH, { ends: 'start' })).toBe(flick);
    const twice = timed([...HOOK, ...level(4, 300), { x: 303, y: 3 }, { x: 304, y: 8 }, { x: 301, y: 12 }]);
    const start = calmEnds(twice, REACH, { ends: 'start' });
    expect(endTurn(start, REACH)).toBeLessThan(6); expect(start.slice(-3)).toEqual(twice.slice(-3));
    const all = calmEnds(twice, REACH); expect(endTurn(all, REACH)).toBeLessThan(6); expect(endTurn(all, REACH, 'end')).toBeLessThan(6);
  });

  it('a hook on a curved start follows the curve, not a straight line through it', () => {
    const bow = arc(80, 200); const first = bow[0];
    const line = timed([{ x: first.x + 4, y: first.y + 9 }, { x: first.x - 3, y: first.y + 6 }, { x: first.x - 2, y: first.y + 2 }, ...bow]);
    const calm = calmEnds(line, REACH);
    // every new place lies on the circle (radius 80 round (0, −80)) to within a unit
    calm.slice(0, 8).forEach(p => expect(Math.abs(Math.hypot(p.x, p.y + 80) - 80)).toBeLessThan(1.2));
    expect(endTurn(calm, REACH)).toBeLessThan(25);
  });

  it('what was meant is kept: a short first leg with a real corner, a tick, a dot', () => {
    // a serif: 30 units up, then a sharp turn to the right (the leg is longer than a skid)
    const serif = timed([...Array.from({ length: 9 }, (_, i) => ({ x: 0, y: -30 + i * 4 })).slice(0, 8), ...level(0, 320)]);
    const got = calmEnds(serif, REACH); expect(got.some(p => p.x === 0 && p.y === 0)).toBe(true); expect(got[0]).toEqual(serif[0]);
    const tick = timed(level(0, 60)); tick[1] = { ...tick[1], y: 6 }; expect(calmEnds(tick, REACH)).toBe(tick);
    const dot = timed([{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 2 }]); expect(calmEnds(dot, REACH)).toBe(dot);
  });

  it('shaky bends of every tightness: whatever is done to an end, no place moves much further than the shake itself', () => {
    const toLine = (p, l) => { let d = Infinity; for (let i = 0; i + 1 < l.length; i++) { const a = l[i]; const b = l[i + 1]; const L = (b.x - a.x) ** 2 + (b.y - a.y) ** 2 || 1; const t = Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / L)); d = Math.min(d, Math.hypot(a.x + (b.x - a.x) * t - p.x, a.y + (b.y - a.y) * t - p.y)); } return d; };
    let same = 0;
    [30, 45, 60, 80, 120, 200, 400].forEach((R, k) => [0.3, 0.6].forEach((amp) => {
      const line = timed(shaky(arc(R, Math.min(300, (240 / R) * 57.3)), amp, k + 3)); const calm = calmEnds(line, REACH);
      if (calm === line) same++;
      calm.forEach(p => expect(toLine(p, line)).toBeLessThan(amp * 3 + 0.6));
      expect(Math.hypot(calm[0].x - line[0].x, calm[0].y - line[0].y)).toBeLessThan(REACH * 0.5);
    }));
    // most of them are not touched at all
    expect(same).toBeGreaterThanOrEqual(9);
  });

  it('twenty jittery starts: all leave straight, none loses its ink or its pressure and time', () => {
    const f = rnd(42);
    for (let k = 0; k < 20; k++) {
      // a skid of two to four samples, up to nine units, any way; then the stroke, at some angle, with a little shake
      const n = 2 + Math.floor(f() * 3); const skid = Array.from({ length: n }, () => ({ x: (f() - 0.5) * 18, y: (f() - 0.5) * 18 }));
      const turn = f() * Math.PI * 2; const body = shaky(level(4, 300), 0.4, k + 1).map(p => ({ x: p.x * Math.cos(turn) - p.y * Math.sin(turn), y: p.x * Math.sin(turn) + p.y * Math.cos(turn) }));
      const line = timed([...skid, { x: 0, y: 0 }, ...body]); const calm = calmEnds(line, REACH);
      expect(endTurn(calm, REACH)).toBeLessThan(10);
      expect(Math.hypot(calm[0].x, calm[0].y)).toBeLessThan(REACH + 1);
      calm.forEach((p, i) => { expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true); expect(p.p).toBeGreaterThanOrEqual(0.3); if (i) expect(p.t).toBeGreaterThanOrEqual(calm[i - 1].t); });
      expect(calm[calm.length - 1]).toEqual(line[line.length - 1]);
    }
  });
});
