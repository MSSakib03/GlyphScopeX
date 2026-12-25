import { describe, it, expect, beforeAll } from 'vitest';
import { loadPathOps, combine, eraseAlong, removeOverlaps } from '../src/fontlab/engine/pathops.js';
import { erase, erasePatch, applyErasePatch, eraseAsk, placeErasePatch, eraserBand, eraserScope, eraserCounts, eraserReady, eraserTolerance } from '../src/fontlab/engine/eraser.js';
import { BRUSHES, paintStroke } from '../src/fontlab/engine/brushes.js';
import { asNumbers, correctDirections, wrongDirection } from '../src/fontlab/engine/outline.js';

// TrueType direction: outer clockwise (y up)
const box = (x0, y0, x1, y1) => [{ x: x0, y: y0, on: true }, { x: x0, y: y1, on: true }, { x: x1, y: y1, on: true }, { x: x1, y: y0, on: true }];
const circle = (cx, cy, r) => { const k = Math.round(r * 0.5523); const P = (x, y, on) => (on ? { x: cx + x, y: cy + y, on: true, smooth: true } : { x: cx + x, y: cy + y, on: false, cubic: true }); return [P(0, r, 1), P(k, r), P(r, k), P(r, 0, 1), P(r, -k), P(k, -r), P(0, -r, 1), P(-k, -r), P(-r, -k), P(-r, 0, 1), P(-r, k), P(-k, r)]; };
/** A hand's line from a to b in n places, straying `wobble` units to the sides. */
const sweep = (a, b, n = 40, wobble = 0) => Array.from({ length: n }, (_, i) => { const t = i / (n - 1); const dx = b.x - a.x; const dy = b.y - a.y; const L = Math.hypot(dx, dy); const w = wobble * Math.sin(t * 17); return { x: a.x + dx * t - (dy / L) * w, y: a.y + dy * t + (dx / L) * w }; });
const sLine = (x, y, w, h, n = 80) => Array.from({ length: n }, (_, i) => { const t = i / (n - 1); return { x: x + w * (0.5 + 0.45 * Math.sin(t * Math.PI * 2 + Math.PI / 2 + 0.6)), y: y + h * (1 - t) }; });
const xy = (c) => c.map(p => [p.x, p.y]);
const counts = (cs) => cs.map(c => c.length);
const area = (cs) => cs.reduce((s, c) => { const v = asNumbers(c); let a = 0; for (let i = 0; i < v.length; i += 2) { const j = (i + 2) % v.length; a += v[i] * v[j + 1] - v[j] * v[i + 1]; } return s + a / 2; }, 0);
/** What a clean result never has: two points on one another, a contour of no size. */
const flaws = (cs, open = []) => {
  const out = [];
  cs.forEach((c, ci) => {
    c.forEach((p, i) => { const q = c[(i + 1) % c.length]; if (p !== q && p.on && q.on && p.x === q.x && p.y === q.y && (!open.includes(ci) || i + 1 < c.length)) out.push(`contour ${ci}: two points at ${p.x},${p.y}`); });
    if (!open.includes(ci) && Math.abs(area([c])) < 16) out.push(`contour ${ci}: a sliver`);
    if (c.some(p => !Number.isFinite(p.x) || !Number.isFinite(p.y))) out.push(`contour ${ci}: not a number`);
  });
  return out;
};
const best = (fn, n = 5) => { let least = Infinity; let got; for (let i = 0; i < n; i++) { const t = performance.now(); got = fn(); least = Math.min(least, performance.now() - t); } return [least, got]; };

describe('The Eraser: a clean cut (eraser.js)', () => {
  beforeAll(async () => { await loadPathOps(); });

  it('a straight sweep across a box leaves two boxes of four points, cut straight', () => {
    const b = box(0, 0, 400, 400);
    const got = erase([b], [{ x: -60, y: 200 }, { x: 460, y: 200 }], 40);
    expect(got.changed).toBe(true);
    expect(got.contours.map(xy)).toEqual([[[0, 0], [0, 180], [400, 180], [400, 0]], [[0, 400], [400, 400], [400, 220], [0, 220]]]);
    // the four corners are the box's own points, not copies
    expect(got.contours.flat().filter(p => b.includes(p))).toHaveLength(4);
    expect(wrongDirection(got.contours)).toEqual([]);
    // the same from a line of forty places
    expect(erase([b], sweep({ x: -60, y: 200 }, { x: 460, y: 200 }), 40).contours.map(xy)).toEqual(got.contours.map(xy));
  });

  it('a hand that strays a little still cuts straight: 4 + 4 points where the old eraser left a sawtooth', () => {
    const b = [box(0, 0, 400, 400)]; const hand = sweep({ x: -60, y: 200 }, { x: 460, y: 200 }, 40, 2);
    const got = erase(b, hand, 40);
    expect(counts(got.contours)).toEqual([4, 4]);
    expect(got.contours.every(c => c.every(p => p.on))).toBe(true);
    const old = eraseAlong(b, hand, 40);
    expect(old.reduce((n, c) => n + c.length, 0)).toBeGreaterThan(40); // (what it was: 23 + 27)
    // a slanted one too
    expect(counts(erase(b, sweep({ x: -60, y: 120 }, { x: 460, y: 300 }, 40, 2), 40).contours)).toEqual([4, 4]);
  });

  it('a sweep that wanders is cut with a few curves, not with a point for every move', () => {
    const b = [box(0, 0, 400, 400)]; const hand = sweep({ x: -60, y: 200 }, { x: 460, y: 200 }, 40, 6);
    const got = erase(b, hand, 40); const old = eraseAlong(b, hand, 40);
    expect(got.contours).toHaveLength(2);
    got.contours.forEach(c => expect(c.length).toBeLessThanOrEqual(22));
    expect(got.contours.flat().length).toBeLessThan(old.flat().length / 2);
    expect(Math.abs(area(got.contours) - area(combine(b, eraserBand(hand, 40), 'difference')))).toBeLessThan(100);
    expect(flaws(got.contours)).toEqual([]);
  });

  it('a sweep that stops inside leaves a round end of three points', () => {
    const b = box(0, 0, 400, 400);
    const got = erase([b], [{ x: -60, y: 200 }, { x: 200, y: 200 }], 40);
    expect(got.contours).toHaveLength(1);
    const c = got.contours[0];
    expect(c).toHaveLength(13); // 4 corners, 2 where the cut begins, 3 round the end with their 4 handles (the old eraser: 55)
    expect(xy(c.filter(p => p.on))).toEqual([[0, 0], [0, 180], [200, 180], [220, 200], [200, 220], [0, 220], [0, 400], [400, 400], [400, 0]]);
    expect(c.filter(p => p.smooth).map(p => [p.x, p.y])).toEqual([[200, 180], [220, 200], [200, 220]]);
    expect(c.filter(p => !p.on).every(p => p.cubic)).toBe(true);
  });

  it('a dab in the middle of a shape makes a hole of twelve points and leaves the shape itself alone', () => {
    const b = box(0, 0, 400, 400);
    const got = erase([b], [{ x: 200, y: 200 }], 40);
    expect(got.contours[0]).toBe(b);
    expect(got.contours[1]).toHaveLength(12);
    expect(wrongDirection(got.contours)).toEqual([]);
    expect(Math.round(area(got.contours))).toBeCloseTo(-160000 + Math.PI * 400, -2);
  });

  it('a circle keeps its own points and handles where the eraser did not pass', () => {
    const c = circle(200, 200, 200);
    const got = erase([c], sweep({ x: -60, y: 230 }, { x: 460, y: 180 }, 40, 1), 40);
    expect(counts(got.contours).sort()).toEqual([10, 7]);
    const kept = got.contours.flat().filter(p => c.includes(p));
    // the top, and from the bottom round to the left with the handles between them: the very same points
    // (a handle beside a curve that was cut short is new: the curve is shorter)
    expect(kept).toEqual([c[0], c[6], c[7], c[8], c[9]]);
    expect(got.contours.flat().find(p => p.x === 200 && p.y === 400).smooth).toBe(true);
    // the cut itself is two straight lines: no new handle but where an old curve was cut short
    got.contours.forEach((k) => { const on = k.filter(p => p.on); expect(on.length).toBeLessThanOrEqual(4); });
    expect(Math.abs(area(got.contours) - area(combine([c], eraserBand(sweep({ x: -60, y: 230 }, { x: 460, y: 180 }, 40, 1), 40), 'difference')))).toBeLessThan(100);
    expect(wrongDirection(got.contours)).toEqual([]);
  });

  it('an S of the brush cut across: two parts, no more points than before, old points untouched', () => {
    const s = paintStroke(sLine(0, 0, 400, 700), 60, BRUSHES[0], { steadyBy: 0 });
    expect(s).toHaveLength(1);
    const hand = sweep({ x: 60, y: 300 }, { x: 380, y: 420 }, 30, 2);
    const got = erase(s, hand, 40);
    expect(got.contours).toHaveLength(2);
    expect(got.contours.flat().length).toBeLessThanOrEqual(s[0].length + 12);
    const band = eraserBand(hand, 40);
    // every old point further from the band than a unit is there still, the same point
    const bandLines = band.map(c => asNumbers(c)); const inBand = (p) => bandLines.some((v) => { let inside = false; for (let i = 0, j = v.length - 2; i < v.length; j = i, i += 2) if ((v[i + 1] > p.y) !== (v[j + 1] > p.y) && p.x < ((v[j] - v[i]) * (p.y - v[i + 1])) / (v[j + 1] - v[i + 1]) + v[i]) inside = !inside; return inside; });
    const all = new Set(got.contours.flat()); const nodes = s[0].filter(p => p.on && !inBand(p));
    expect(nodes.filter(p => all.has(p)).length).toBe(nodes.length);
    expect(Math.abs(area(got.contours) - area(combine(s, band, 'difference')))).toBeLessThan(150);
    expect(flaws(got.contours)).toEqual([]);
    expect(wrongDirection(got.contours)).toEqual([]);
  });

  it('a letter with a hole: cut through, opened at one side, and rubbed inside its wall', () => {
    const ring = correctDirections([box(0, 0, 400, 400), box(120, 120, 280, 280)]);
    const through = erase(ring, [{ x: -60, y: 200 }, { x: 460, y: 200 }], 40);
    expect(counts(through.contours)).toEqual([8, 8]); // two U shapes
    expect(Math.round(area(through.contours))).toBe(-(160000 - 25600 - 2 * 120 * 40));
    const side = erase(ring, [{ x: -60, y: 200 }, { x: 200, y: 200 }], 40);
    expect(counts(side.contours)).toEqual([12]); // a C: the hole is part of the outline now
    expect(wrongDirection(side.contours)).toEqual([]);
    const wall = erase(ring, sweep({ x: 60, y: 60 }, { x: 60, y: 340 }, 25, 1), 30);
    expect(wall.contours).toHaveLength(3);
    expect(wall.contours[0]).toBe(ring[0]); expect(wall.contours).toContain(ring[1]); // both old contours as they were, and a second hole
    expect(wrongDirection(wall.contours)).toEqual([]);
    const made = wall.contours.find(c => !ring.includes(c));
    expect(made.length).toBeLessThanOrEqual(14);
    expect(Math.sign(area([made]))).toBe(Math.sign(area([ring[1]]))); // holes stay holes
    [through, side, wall].forEach(r => expect(flaws(r.contours)).toEqual([]));
  });

  it('a contour of curves without written-out points (TrueType) is cut and keeps the rest of them', () => {
    const o = [{ x: 200, y: 400, on: true }, { x: 400, y: 400, on: false }, { x: 400, y: 200, on: false }, { x: 400, y: 0, on: false }, { x: 200, y: 0, on: true }, { x: 0, y: 0, on: false }, { x: 0, y: 200, on: false }, { x: 0, y: 400, on: false }];
    const got = erase([o], [{ x: -60, y: 150 }, { x: 460, y: 260 }], 30);
    expect(got.contours).toHaveLength(2);
    expect(got.contours.flat().some(p => p.cubic)).toBe(false);
    expect(got.contours.flat().filter(p => o.includes(p))).toEqual([o[0], o[1], o[7], o[4], o[5], o[3]]); // top and bottom, and the handles of the corners that were not cut short
    expect(Math.abs(area(got.contours) - area(combine([o], eraserBand([{ x: -60, y: 150 }, { x: 460, y: 260 }], 30), 'difference')))).toBeLessThan(100);
  });

  it('boxes first: what the eraser does not come near is the same object, and nothing touched is the same list', () => {
    const a = box(0, 0, 100, 100); const b = box(300, 0, 400, 100); const c = circle(700, 50, 50); const all = [a, b, c];
    const got = erase(all, [{ x: 350, y: -20 }, { x: 350, y: 120 }], 20);
    expect(got.contours[0]).toBe(a); expect(got.contours[got.contours.length - 1]).toBe(c);
    expect(counts(got.contours)).toEqual([4, 4, 4, 12]); // the cut one's parts stand where it stood
    const far = erase(all, [{ x: 200, y: 300 }, { x: 250, y: 320 }], 30);
    expect(far.changed).toBe(false); expect(far.contours).toBe(all);
    // near a shape's box but not on its ink
    const close = erase([c], [{ x: 742, y: 92 }], 10);
    expect(close.contours[0]).toBe(c); expect(close.changed).toBe(false);
    expect(eraserScope(all, [{ x: 350, y: 50 }], 20)).toEqual([1]);
    expect(eraserScope(all, [{ x: 350, y: 50 }], 0)).toEqual([]);
  });

  it('shapes lying over one another are each cut on their own, not joined', () => {
    const plus = [box(0, 180, 400, 220), box(180, 0, 220, 400)];
    const got = erase(plus, [{ x: 100, y: 150 }, { x: 100, y: 250 }], 20);
    expect(got.contours[got.contours.length - 1]).toBe(plus[1]);
    expect(counts(got.contours)).toEqual([4, 4, 4]);
    expect(Math.round(area(removeOverlaps(got.contours)))).toBe(-(30400 - 800));
  });

  it("mode 'stroke': the whole shape that is touched goes, with its holes; a touch in a hole takes nothing", () => {
    const ring = correctDirections([circle(200, 200, 200), circle(200, 200, 140)]); const bar = box(-50, 180, 450, 220); const all = [...ring, bar];
    const got = erase(all, [{ x: 200, y: 370 }], 20, { mode: 'stroke' });
    expect(got.contours).toEqual([bar]); expect(got.contours[0]).toBe(bar);
    const none = erase(ring, [{ x: 200, y: 200 }], 20, { mode: 'stroke' });
    expect(none.changed).toBe(false); expect(none.contours).toBe(ring);
    const both = erase(all, [{ x: 30, y: 200 }], 20, { mode: 'stroke' });
    expect(both.contours).toEqual([]);
    expect(eraserReady('stroke')).toBe(true);
  });

  it("mode 'to-crossing': an overshoot is trimmed back to the far edge of the stroke it crosses", () => {
    const level = box(0, 180, 400, 220); const upright = box(180, 0, 220, 400);
    const top = erase([level, upright], [{ x: 200, y: 380 }], 20, { mode: 'to-crossing' });
    expect(top.contours[0]).toBe(level);
    expect(xy(top.contours[1])).toEqual([[180, 0], [180, 220], [220, 220], [220, 0]]);
    expect(Math.round(area(removeOverlaps(top.contours)))).toBe(-(30400 - 180 * 40));
    // the touch in the middle, where both lie, trims nothing
    const mid = erase([level, upright], [{ x: 200, y: 200 }], 10, { mode: 'to-crossing' });
    expect(mid.changed).toBe(false);
    // a shape that nothing crosses goes whole
    const lone = erase([box(0, 0, 100, 100), box(300, 300, 400, 400)], [{ x: 50, y: 50 }], 20, { mode: 'to-crossing' });
    expect(lone.contours).toHaveLength(1); expect(xy(lone.contours[0])[0]).toEqual([300, 300]);
  });

  it("mode 'to-crossing' on brush strokes and on a ring: the cut follows the other shape's own edge and points", () => {
    const a = paintStroke(sweep({ x: 0, y: 0 }, { x: 400, y: 400 }, 30), 40, BRUSHES[0], { steadyBy: 0 }); const b = paintStroke(sweep({ x: 0, y: 400 }, { x: 400, y: 0 }, 30), 40, BRUSHES[0], { steadyBy: 0 });
    const got = erase([...a, ...b], [{ x: 380, y: 380 }], 20, { mode: 'to-crossing' });
    expect(got.contours[1]).toBe(b[0]);
    expect(got.contours[0].length).toBeLessThan(a[0].length);
    expect(got.contours[0].filter(p => a[0].includes(p)).length).toBeGreaterThanOrEqual(got.contours[0].length - 2); // two new points, the rest its own
    expect(Math.max(...got.contours[0].map(p => p.x + p.y))).toBeLessThan(460); // nothing of it beyond the crossing
    // a bar through a ring, touched inside the ring: the bar's middle goes, its two ends stay, ending on the ring's inner edge
    const ring = correctDirections([circle(200, 200, 200), circle(200, 200, 140)]); const bar = box(-50, 180, 450, 220);
    const inside = erase([...ring, bar], [{ x: 200, y: 200 }], 20, { mode: 'to-crossing' });
    expect(inside.contours[0]).toBe(ring[0]); expect(inside.contours[1]).toBe(ring[1]);
    expect(inside.contours).toHaveLength(4);
    expect(inside.contours[2].some(p => p.x === 340 && p.y === 200 && p.smooth)).toBe(true); // the ring's own point, on the bar's new end
    expect(Math.abs(area(inside.contours.slice(2)) - area(combine([bar], [ring[1].slice().reverse()], 'difference')))).toBeLessThan(2); // the bar less what lay in the hole, to the unit
    // the ring touched at its top: its upper arc goes, from the bar on one side to the bar on the other
    const arc = erase([...ring, bar], [{ x: 200, y: 370 }], 20, { mode: 'to-crossing' });
    expect(arc.contours).toHaveLength(2); expect(arc.contours[1]).toBe(bar);
    expect(Math.max(...arc.contours[0].map(p => p.y))).toBe(220);
    [got, inside, arc].forEach(r => expect(flaws(r.contours)).toEqual([]));
  });

  it("mode 'to-crossing': a part in the middle of a shape leaves a hole; what is left unseen under a neighbour goes too", () => {
    // a wide shape crossed by a grid of four bars: the cell in the middle shows through, and is rubbed
    const wide = box(0, 0, 400, 400); const bars = [box(100, -50, 140, 450), box(260, -50, 300, 450), box(-50, 100, 450, 140), box(-50, 260, 450, 300)];
    const cell = erase([wide, ...bars], [{ x: 200, y: 200 }], 20, { mode: 'to-crossing' });
    expect(cell.contours[0]).toBe(wide); bars.forEach((b, i) => expect(cell.contours[i + 2]).toBe(b)); // (the hole stands beside its shape)
    expect(cell.contours).toHaveLength(6); expect(xy(cell.contours[1]).sort()).toEqual([[140, 140], [140, 260], [260, 140], [260, 260]].sort());
    expect(wrongDirection([wide, cell.contours[1]])).toEqual([]); // a hole in the wide shape
    // both ends of the upright of a plus trimmed in one go: its middle lies under the bar and shows nowhere, so all of it goes
    const level = box(0, 180, 400, 220); const upright = box(180, 0, 220, 400);
    const ends = erase([level, upright], [[{ x: 200, y: 380 }], [{ x: 200, y: 20 }]], 20, { mode: 'to-crossing' });
    expect(ends.contours).toEqual([level]); expect(ends.contours[0]).toBe(level);
    // all four arms in one rub: each bar's middle is covered by the other's only, so one of the two stays and it shows as before
    const round = erase([level, upright], [{ x: 200, y: 330 }, { x: 330, y: 200 }, { x: 200, y: 70 }, { x: 70, y: 200 }, { x: 200, y: 330 }], 20, { mode: 'to-crossing' });
    expect(round.contours).toHaveLength(1); expect(xy(round.contours[0]).sort()).toEqual([[180, 180], [180, 220], [220, 180], [220, 220]].sort());
    expect(flaws(round.contours)).toEqual([]);
  });

  it("mode 'to-crossing' in a letter of many crossing strokes: what shows is what Skia says, and no stroke is left in bits", () => {
    const letter = []; for (let k = 0; k < 8; k++) letter.push(...paintStroke(sLine(-100 + (k % 4) * 110, (k % 3) * 40 - 60, 300, 420 + k * 9, 50), 26, BRUSHES[0], { steadyBy: 0 }));
    let seed = 11; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }; let changed = 0;
    for (let k = 0; k < 24; k++) {
      const w = [10, 20, 36][k % 3]; const a = { x: -40 + rnd() * 480, y: -40 + rnd() * 480 }; const hand = k % 2 ? [a] : sweep(a, { x: a.x + rnd() * 80 - 40, y: a.y + rnd() * 80 - 40 }, 6);
      const got = erase(letter, hand, w, { mode: 'to-crossing' }); if (got.changed) changed++;
      // by Skia alone: of every stroke, the parts that show and that the tip is on
      const want = letter.flatMap((c, i) => {
        const parts = combine([c], letter.filter((_, n) => n !== i), 'difference');
        const gone = parts.filter(p => erase([p], hand, w, { mode: 'stroke' }).changed);
        return gone.length ? combine([c], gone, 'difference') : [c];
      });
      const shows = area(removeOverlaps(got.contours)); const should = area(removeOverlaps(want));
      expect(Math.abs(shows - should), `case ${k}`).toBeLessThan(Math.max(150, Math.abs(should) * 0.006));
      expect(Math.abs(area(got.contours)), `case ${k}`).toBeLessThan(Math.abs(area(want)) + 150); // ink may go where it shows nowhere, none comes
      expect(flaws(got.contours)).toEqual([]);
    }
    expect(changed).toBeGreaterThan(5);
  });

  it('lines that are not closed (a sketch) are cut into pieces, taken whole, or trimmed at a crossing', () => {
    const l1 = [{ x: 0, y: 0, on: true }, { x: 400, y: 0, on: true }]; const l2 = [{ x: 200, y: -100, on: true }, { x: 200, y: 100, on: true }];
    const l3 = [{ x: 0, y: 100, on: true }, { x: 100, y: 200, on: false, cubic: true }, { x: 300, y: 200, on: false, cubic: true }, { x: 400, y: 100, on: true }];
    const all = [l1, l2, l3]; const open = [0, 1, 2];
    const cut = erase(all, [{ x: 100, y: 0 }], 20, { open });
    expect(cut.contours.map(xy)).toEqual([[[0, 0], [90, 0]], [[110, 0], [400, 0]], xy(l2), xy(l3)]);
    expect(cut.open).toEqual([0, 1, 2, 3]); expect(cut.contours[2]).toBe(l2); expect(cut.contours[0][0]).toBe(l1[0]);
    const curve = erase(all, [{ x: 200, y: 150 }, { x: 200, y: 220 }], 30, { open });
    expect(counts(curve.contours)).toEqual([2, 2, 4, 4]); // the curve in two curves, each with its own end still
    expect(curve.contours[2][0]).toBe(l3[0]); expect(curve.contours[3][3]).toBe(l3[3]);
    expect(erase(all, [{ x: 100, y: 0 }], 20, { open, mode: 'stroke' }).contours).toEqual([l2, l3]);
    const trim = erase(all, [{ x: 100, y: 0 }], 20, { open, mode: 'to-crossing' });
    expect(trim.contours.map(xy)).toEqual([[[200, 0], [400, 0]], xy(l2), xy(l3)]); // from its end to where the upright crosses it
    expect(erase(all, [{ x: 200, y: 175 }], 20, { open, mode: 'to-crossing' }).contours).toEqual([l1, l2]); // nothing crosses it: it goes
    // a line over a shape: the shape gets its hole, the line its gap, and `open` says which is which
    const b = box(100, -50, 300, 50); const mixed = erase([b, l1], [{ x: 200, y: 0 }], 30, { open: [1] });
    expect(counts(mixed.contours)).toEqual([4, 12, 2, 2]); expect(mixed.open).toEqual([2, 3]); expect(mixed.contours[0]).toBe(b);
    // and a line trimmed where it enters a shape
    expect(erase([b, l1], [{ x: 30, y: 0 }], 30, { open: [1], mode: 'to-crossing' }).contours.map(xy)[1]).toEqual([[100, 0], [400, 0]]);
  });

  it('the patch says the same as the result, can be sent as plain data, and keeps old contours as they are', () => {
    const ring = correctDirections([box(0, 0, 400, 400), box(120, 120, 280, 280)]); const other = circle(700, 200, 60); const all = [...ring, other];
    const hand = [{ x: -60, y: 200 }, { x: 200, y: 200 }];
    const patch = JSON.parse(JSON.stringify(erasePatch(all, hand, 40)));
    expect(patch.changed).toBe(true); expect(patch.order).toEqual([-1, 2]);
    const made = applyErasePatch(all, patch);
    expect(made[1]).toBe(other);
    expect(made.map(xy)).toEqual(erase(all, hand, 40).contours.map(xy));
    expect(applyErasePatch(all, erasePatch(all, [{ x: 900, y: 900 }], 40))).toBe(all);
  });

  it('several lines at once (the sides of a mirror) are rubbed one after the other, as one patch', () => {
    const b = box(0, 0, 400, 400); const far = circle(900, 200, 50); const all = [b, far];
    const lines = [[{ x: 100, y: -50 }, { x: 100, y: 450 }], [{ x: 300, y: -50 }, { x: 300, y: 450 }], [{ x: -50, y: 200 }, { x: 450, y: 200 }]];
    const got = erase(all, lines, 40); const one = lines.reduce((cs, l) => erase(cs, l, 40).contours, all);
    expect(got.contours.map(xy)).toEqual(one.map(xy)); expect(counts(got.contours)).toEqual([4, 4, 4, 4, 4, 4, 12]);
    expect(got.contours[6]).toBe(far);
    const patch = erasePatch(all, lines, 40); expect(patch.at).toEqual([0, 0, 0, 0, 0, 0, 1]); expect(patch.order[6]).toBe(1); expect(patch.made).toHaveLength(6);
    expect(eraserScope(all, lines, 40)).toEqual([0]);
    expect(erase(all, [[{ x: 600, y: 600 }], [{ x: 650, y: 600 }]], 40).contours).toBe(all);
  });

  it('a part of the outline can be rubbed on its own and the patch put into the whole (as the worker does)', () => {
    const ring = correctDirections([circle(200, 200, 200), circle(200, 200, 140)]); const bar = box(-50, 180, 450, 220); const line = [{ x: -100, y: 300, on: true }, { x: 500, y: 300, on: true }];
    const far = box(900, 900, 950, 950); const all = [far, ...ring, line, bar, box(1200, 0, 1300, 100)]; const open = [3];
    const hands = [[{ x: 200, y: 200 }], [{ x: 30, y: 200 }], [{ x: 200, y: 370 }], [{ x: -80, y: 300 }], [{ x: 60, y: -30 }, { x: 60, y: 430 }], [[{ x: 60, y: -30 }, { x: 60, y: 430 }], [{ x: 340, y: -30 }, { x: 340, y: 430 }]]];
    for (const mode of ['area', 'stroke', 'to-crossing']) for (const hand of hands) {
      const want = erase(all, hand, 24, { mode, open });
      const { scope, args } = eraseAsk(all, hand, 24, { mode, open });
      expect(scope.includes(0) || scope.includes(5), mode).toBe(false); // what lies far off is not sent
      const patch = JSON.parse(JSON.stringify(erasePatch(args.contours, args.points, args.width, args)));
      const got = placeErasePatch(all, open, patch, scope);
      expect(got.contours.map(xy), mode).toEqual(want.contours.map(xy)); expect(got.open, mode).toEqual(want.open); expect(got.changed).toBe(want.changed);
      want.contours.forEach((c, i) => { if (all.includes(c)) expect(got.contours[i]).toBe(c); });
      if (!want.changed) expect(got.contours).toBe(all);
    }
    // a shape touched at its hole only: its other holes and what crosses it far from there are sent too
    const two = [box(0, 0, 1000, 400), box(50, 50, 150, 150).reverse(), box(800, 50, 900, 150).reverse(), box(600, -100, 640, 500)];
    expect(eraserScope(two, [{ x: 100, y: 45 }], 16, { mode: 'to-crossing' })).toEqual([0, 1, 2, 3]);
    expect(eraserScope(two, [{ x: 100, y: 45 }], 16, { mode: 'stroke' })).toEqual([0, 1, 2, 3]);
    expect(eraserScope(two, [{ x: 100, y: 45 }], 16)).toEqual([0, 1]);
    expect(erase(two, [{ x: 100, y: 45 }], 16, { mode: 'stroke' }).contours).toEqual([two[3]]);
  });

  it('nothing to do is nothing done', () => {
    const b = [box(0, 0, 100, 100)];
    expect(erase(b, [], 40).contours).toBe(b);
    expect(erase(b, [{ x: 50, y: 50 }], 0).contours).toBe(b);
    expect(erase([], [{ x: 50, y: 50 }], 40).contours).toEqual([]);
    expect(erase(b, [{ x: NaN, y: 1 }], 40).contours).toBe(b);
    expect(eraserBand([], 40)).toEqual([]);
    expect(eraserTolerance(40)).toBe(4); expect(eraserTolerance(4)).toBe(1); expect(eraserTolerance(400)).toBe(8);
  });

  it('the band is one contour of few points: fourteen for a straight sweep, twelve for a dab', () => {
    expect(counts(eraserBand([{ x: 0, y: 0 }, { x: 300, y: 0 }], 40))).toEqual([14]);
    expect(counts(eraserBand(sweep({ x: 0, y: 0 }, { x: 300, y: 100 }, 60, 2), 40))).toEqual([14]);
    expect(counts(eraserBand([{ x: 5, y: 5 }], 40))).toEqual([12]);
    const wavy = eraserBand(sweep({ x: 0, y: 0 }, { x: 500, y: 0 }, 120, 12), 40);
    expect(wavy).toHaveLength(1); expect(wavy[0].length).toBeLessThanOrEqual(64); // (the old band of this line: some 250 points)
  });

  it('whatever the hand does, the result is clean and what Skia says it should be', () => {
    let seed = 7; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    const shapes = [[box(0, 0, 400, 400)], [circle(200, 200, 200)], correctDirections([circle(200, 200, 200), circle(200, 200, 120)]), paintStroke(sLine(0, -150, 400, 700), 70, BRUSHES[5], { steadyBy: 0 })];
    const before = { ...eraserCounts }; let cases = 0;
    shapes.forEach((cs) => {
      for (let k = 0; k < 30; k++) {
        const w = [8, 20, 40, 90][k % 4]; const a = { x: -80 + rnd() * 560, y: -80 + rnd() * 560 }; const b = { x: -80 + rnd() * 560, y: -80 + rnd() * 560 }; const amp = rnd() * (k % 5 === 3 ? 60 : 4); const ph = rnd() * 6; const m = 2 + Math.floor(rnd() * 40);
        // straight, wavy, and rubbing to and fro
        const hand = k % 5 === 4 ? Array.from({ length: 80 }, (_, i) => ({ x: a.x + (b.x - a.x) * 0.3 * Math.sin(i / 5 + ph) + i, y: a.y + 40 * Math.cos(i / 3) + i * 0.5 })) : Array.from({ length: m }, (_, i) => { const u = i / (m - 1); return { x: a.x + (b.x - a.x) * u + amp * Math.sin(u * 9 + ph), y: a.y + (b.y - a.y) * u + amp * Math.cos(u * 7 + ph) }; });
        const got = erase(cs, hand, w); const want = combine(cs, eraserBand(hand, w), 'difference'); cases++;
        expect(Math.abs(area(got.contours) - area(want))).toBeLessThan(Math.max(60, Math.abs(area(want)) * 0.004));
        expect(wrongDirection(got.contours)).toEqual([]);
        expect(flaws(got.contours)).toEqual([]);
      }
    });
    // nearly always by the careful way, which keeps the old points; the plain cut is the net under it
    expect(eraserCounts.plain - before.plain).toBeLessThanOrEqual(cases * 0.03);
  });

  it('timing: a letter of thirty crossing strokes (printed; one stroke touched must stay under 30 ms)', () => {
    const letter = []; for (let k = 0; k < 30; k++) letter.push(...paintStroke(sLine(40 + (k % 8) * 45, (k % 5) * 30, 300, 500 + k * 3, 60), 30, BRUSHES[0], { steadyBy: 0 }));
    expect(letter).toHaveLength(30);
    const tip = letter[7].reduce((m, p) => (p.y > m.y ? p : m), letter[7][0]); const dab = [{ x: tip.x, y: tip.y - 6 }];
    const rub = sweep({ x: 0, y: 260 }, { x: 700, y: 300 }, 50, 2); const rows = [];
    const row = (name, hand, w, mode) => { const [ms, got] = best(() => erase(letter, hand, w, { mode })); const [was] = mode === 'area' ? best(() => eraseAlong(letter, hand, w), 3) : [NaN]; rows.push(`${name.padEnd(44)} ${ms.toFixed(1).padStart(7)} ms   old eraser ${Number.isNaN(was) ? '      –' : was.toFixed(1).padStart(7)} ms   ${got.contours.filter(c => letter.includes(c)).length} of 30 contours untouched`); return [ms, got]; };
    const [one, got] = row('one stroke touched at its end, area', dab, 16, 'area');
    row('one stroke touched at its end, stroke', dab, 16, 'stroke');
    const [trim] = row('one stroke touched at its end, to-crossing', dab, 16, 'to-crossing');
    row('a rub across all thirty, area', rub, 30, 'area');
    row('a rub across all thirty, stroke', rub, 30, 'stroke');
    row('a rub across all thirty, to-crossing', rub, 30, 'to-crossing');
    row('nothing touched', [{ x: 3000, y: 3000 }], 30, 'area');
    console.log(`\nThe Eraser on a letter of 30 crossing strokes (${letter.flat().length} points):\n${rows.join('\n')}\n`);
    expect(got.contours.filter(c => letter.includes(c))).toHaveLength(29);
    expect(one).toBeLessThan(30); expect(trim).toBeLessThan(120);
  });
});
