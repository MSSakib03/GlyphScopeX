import { describe, it, expect, beforeAll } from 'vitest';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { brushById, cleanRecord, readBrush } from '../src/fontlab/engine/brushSet.js';
import { joinNibs, thinAtJoins, nibAt } from '../src/fontlab/engine/strokeWidths.js';
import { addPiece, changePieces, drawPiece, joinedNibs, livePieces, rejoin, strokePiece, strokesAround } from '../src/fontlab/engine/live.js';
import { strokeArgs } from '../src/fontlab/engine/shapeWorker.js';
import { JOBS } from '../src/fontlab/engine/shapeJobs.js';
import { inkIn, pointsInBox } from './extras-ink.js';

// Joins thinned by themselves (D70): a brush with `thinJoins` paints a stroke thinner where it meets
// another stroke of the letter, so the join is no clot of ink.

const font = () => ({ upm: 1000, os2: {}, hhea: {}, rules: [], raw: {}, glyphs: [{ name: 'g0', unicodes: [], advance: 600, contours: [], components: [] }] });
const line = (a, b, n = 24) => Array.from({ length: n + 1 }, (_, i) => ({ x: a[0] + ((b[0] - a[0]) * i) / n, y: a[1] + ((b[1] - a[1]) * i) / n, t: i * 9 }));
const pen = (thinJoins) => ({ ...brushById('round'), ...(thinJoins ? { thinJoins } : {}) });
const piece = (pts, thinJoins, size = 80) => strokePiece({ line: pts, size, brush: pen(thinJoins), exact: true });
// a T: the bar, and a stem that begins on the bar's middle line. An X: two strokes that cross in their middles.
const BAR = line([100, 600], [500, 600]); const STEM = line([300, 600], [300, 100]);
const X1 = line([100, 100], [500, 600]); const X2 = line([100, 600], [500, 100]);
const paintAll = (lines, thinJoins) => {
  let p = font(); lines.forEach((l) => { p = addPiece(p, 0, piece(l, thinJoins)); });
  p = rejoin(p, [0]);
  return livePieces(p.glyphs[0]).map(x => x.idx.map(i => p.glyphs[0].contours[i]));
};

describe('joins thinned by themselves', () => {
  beforeAll(() => loadPathOps());

  it('the brush option is kept in range and absent unless set', () => {
    expect('thinJoins' in cleanRecord(brushById('round'))).toBe(false);
    expect(cleanRecord({ ...brushById('round'), thinJoins: 0.4 }).thinJoins).toBe(0.4);
    expect(cleanRecord({ ...brushById('round'), thinJoins: 7 }).thinJoins).toBe(1);
    expect('thinJoins' in cleanRecord({ ...brushById('round'), thinJoins: -1 })).toBe(false);
    expect(readBrush({ thin: 100, angle: 0, edge: 100, turn: 'stay', pressure: 0, feel: 0, least: 15, speed: 0, swell: 0, start: 0, end: 0, rough: 0, cap: 'round', id: 'x', name: 'x', about: '', thinJoins: 0.5 }).thinJoins).toBe(0.5);
  });

  it('a T: less ink where the stem leaves the bar, the free ends as they were', () => {
    const plain = paintAll([BAR, STEM], 0); const thin = paintAll([BAR, STEM], 0.5);
    // the stretch of the stem just under the bar
    const join = [240, 480, 360, 560]; const a0 = inkIn(plain, join); const a1 = inkIn(thin, join);
    expect(a0).toBeGreaterThan(80 * 80 * 0.95);
    expect(a1).toBeLessThan(a0 * 0.9); expect(a1).toBeGreaterThan(a0 * 0.5);
    // the bar is not thinned: the stem's end lies in it, not the bar's in the stem
    expect(pointsInBox(thin[0], [0, 500, 700, 700])).toBe(pointsInBox(plain[0], [0, 500, 700, 700]));
    // the stem's free end, and its width a brush size away from the bar's edge
    expect(pointsInBox(thin[1], [200, 40, 400, 300])).toBe(pointsInBox(plain[1], [200, 40, 400, 300]));
    expect(inkIn(thin, [240, 150, 360, 400])).toBe(inkIn(plain, [240, 150, 360, 400]));
  });

  it('an X: less ink at the crossing, by half as much, and all four ends as they were', () => {
    const plain = paintAll([X1, X2], 0); const thin = paintAll([X1, X2], 0.5);
    const mid = [220, 270, 380, 430]; const a0 = inkIn(plain, mid); const a1 = inkIn(thin, mid);
    expect(a1).toBeLessThan(a0 * 0.95); expect(a1).toBeGreaterThan(a0 * 0.7);
    [[40, 40, 220, 220], [380, 480, 560, 660], [40, 480, 220, 660], [380, 40, 560, 220]].forEach((end) => {
      expect(pointsInBox(thin.flat(), end)).toBe(pointsInBox(plain.flat(), end));
      expect(inkIn(thin, end)).toBe(inkIn(plain, end));
    });
    // each stroke is still one whole outline
    thin.forEach(cs => expect(cs).toHaveLength(1));
  });

  it('strokes that touch nothing are painted exactly as without the option', () => {
    const far = line([700, 100], [700, 600]);
    const a = paintAll([BAR, far], 0); const b = paintAll([BAR, far], 0.6);
    expect(b).toEqual(a);
  });

  it('the places: an end in another stroke, a crossing, and what the hand set are kept together', () => {
    const strokes = [{ line: BAR, size: 80 }, { line: STEM, size: 80 }];
    expect(thinAtJoins(strokes, 0.5)[1][0]).toEqual({ at: 0, size: 40 });
    // crossings are looked for only when asked
    const xs = [{ line: X1, size: 80 }, { line: X2, size: 80 }];
    expect(thinAtJoins(xs, 0.5)).toEqual([[], []]);
    const got = thinAtJoins(xs, 0.5, { crossings: true });
    got.forEach((n) => { expect(n).toHaveLength(3); expect(n[1].at).toBeCloseTo(0.5, 2); expect(n[1].size).toBe(60); expect(n[0].size).toBe(80); expect(n[2].size).toBe(80); });
    // a width set by hand further along stays; inside the join it is thinned by the same share
    const hand = [{ at: 0.9, size: 120 }];
    const both = joinNibs([{ line: STEM, size: 80, nibs: hand }, { line: BAR, size: 80 }], 0, 0.5);
    expect(nibAt(both, 0.9, { size: 80 }).size).toBeCloseTo(120, 6); expect(nibAt(both, 0, { size: 80 }).size).toBeCloseTo(60, 6);
    expect(joinNibs([{ line: STEM, size: 80, nibs: hand }], 0, 0.5)).toEqual(hand);
    expect(joinNibs([{ line: STEM, size: 80 }, { line: BAR, size: 80 }], 0, 0)).toBe(null);
  });

  it('a stroke painted again (wider) keeps its join thinned, and the worker is asked for the same outline', () => {
    let p = font(); [BAR, STEM].forEach((l) => { p = addPiece(p, 0, piece(l, 0.5)); });
    const stemId = livePieces(p.glyphs[0])[1].item.id;
    const q = changePieces(p, [0], it => (it.id === stemId ? { ...it, size: 100 } : it));
    const stem = livePieces(q.glyphs[0]).find(x => x.item.id === stemId); const cs = stem.idx.map(i => q.glyphs[0].contours[i]);
    const whole = drawPiece(q, { ...stem.item, brush: pen(0) });
    expect(inkIn([cs], [230, 480, 370, 560])).toBeLessThan(inkIn([whole], [230, 480, 370, 560]) * 0.9);
    // the job for the worker carries the same places, and gives the same contours
    const around = strokesAround(q.glyphs[0]); const args = strokeArgs(stem.item, null, around);
    expect(args.nibs).toEqual(joinedNibs(stem.item, around)); expect(args.nibs[0].size).toBe(50);
    expect(JOBS.paintStroke.run(args)).toEqual(cs);
    expect('nibs' in strokeArgs({ ...stem.item, brush: pen(0) }, null, around)).toBe(false);
  });
});
