// The Eraser's other tips and ways: a band given as contours, a gap, points, one shape only, softened corners.
import { beforeAll, describe, expect, it } from 'vitest';
import { erase, eraserBand, firstShape } from '../src/fontlab/engine/eraser.js';
import { boxBand, gapBand, leadsOf, pointsUnder, rubBrush, straightTo, stripBand } from '../src/fontlab/engine/rubTips.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { exactBounds, signedArea } from '../src/fontlab/engine/outline.js';
import { eraseStroke } from '../src/fontlab/engine/strokeEdit.js';
import { strokePiece } from '../src/fontlab/engine/live.js';
import { createShapes } from '../src/fontlab/engine/shapeWorker.js';
import { askRub, ledBand, ledPoints, rubOf } from '../src/studio/rubAway.js';
import { ringOf } from './cap-ends.shapes.js';

const box = (x0, y0, x1, y1) => [[x0, y0], [x0, y1], [x1, y1], [x1, y0]].map(([x, y]) => ({ x, y, on: true }));
const area = (cs) => Math.abs(cs.reduce((s, c) => s + signedArea(c), 0));
const STEM = box(100, 0, 180, 700);
beforeAll(() => loadPathOps());

describe('a band of one’s own', () => {
  it('a box cuts a stem off straight, and leaves what it does not meet the same object', () => {
    const dot = box(400, 0, 450, 50); const out = erase([STEM, dot], [], 0, { band: boxBand({ x: 50, y: 500 }, { x: 300, y: 800 }) });
    expect(out.changed).toBe(true); expect(out.contours[1]).toBe(dot); const b = exactBounds([out.contours[0]]); expect([b.yMin, b.yMax]).toEqual([0, 500]); expect(out.contours[0]).toHaveLength(4);
  });
  it('a shape wholly inside goes; whole shapes: those the box touches', () => {
    const dot = box(400, 0, 450, 50); const band = boxBand({ x: 390, y: -10 }, { x: 500, y: 100 }); expect(erase([STEM, dot], [], 0, { band }).contours).toEqual([STEM]);
    expect(erase([STEM, dot], [], 0, { band: boxBand({ x: 160, y: 300 }, { x: 410, y: 320 }), mode: 'stroke' }).contours).toHaveLength(1); expect(erase([STEM, dot], [], 0, { band, mode: 'stroke' }).contours).toEqual([STEM]);
    expect(erase([STEM], [], 0, { band: boxBand({ x: 120, y: 300 }, { x: 140, y: 320 }), mode: 'stroke' }).contours).toEqual([]);
  });
  it('a line that is not closed is cut at the edge of the band', () => {
    const line = [{ x: 0, y: 0, on: true }, { x: 300, y: 0, on: true }]; const out = erase([line], [], 0, { band: boxBand({ x: 100, y: -10 }, { x: 200, y: 10 }), open: [0] });
    expect(out.contours.map(c => [c[0].x, c.at(-1).x])).toEqual([[0, 100], [200, 300]]); expect(out.open).toEqual([0, 1]);
  });
  it('corners the cut made are rounded, the others stay', () => {
    const [c] = erase([STEM], [], 0, { band: boxBand({ x: 50, y: 500 }, { x: 300, y: 800 }), soft: 20 }).contours; const on = c.filter(p => p.on).map(p => `${p.x},${p.y}`); expect(on).toContain('100,0'); expect(on).toContain('180,0'); expect(on).not.toContain('100,500'); expect(on).toContain('100,480'); expect(c.some(p => !p.on)).toBe(true);
  });
});

describe('a gap across a stroke', () => {
  it('upright stem: a level gap of just that width; no ink, no gap', () => {
    const out = erase([STEM], [], 0, { band: gapBand([STEM], { x: 130, y: 300 }, 40) }); expect(out.contours).toHaveLength(2); expect(area(out.contours)).toBe(80 * 660); const ys = out.contours.flatMap(c => c.map(p => p.y)).sort((a, b) => a - b); expect(ys).toEqual([0, 0, 280, 280, 320, 320, 700, 700]);
    expect(gapBand([STEM], { x: 300, y: 300 }, 40)).toBe(null);
  });
  it('a ring is cut through its one side only', () => {
    const ring = ringOf(300, 300, 200, 140); const out = erase(ring, [], 0, { band: gapBand(ring, { x: 470, y: 300 }, 40) }); expect(out.contours).toHaveLength(1); expect(exactBounds(out.contours).xMin).toBe(100);
  });
  it('a live stroke is parted along its line and stays two strokes', () => {
    const it2 = strokePiece({ line: [[100, 100], [100, 600]].map(([x, y]) => ({ x, y })), size: 60, brush: { version: 2, id: 'round', nib: { shape: 'ellipse', thinness: 1 } } }); const got = eraseStroke(it2, [], 40, stripBand({ x: 50, y: 300 }, { x: 150, y: 300 }, 40));
    expect(got).toHaveLength(2); const ends = got.flatMap(g => [g.line[0][1], g.line.at(-1)[1]]).sort((a, b) => a - b); expect(Math.abs(ends[1] - 280)).toBeLessThan(3); expect(Math.abs(ends[2] - 320)).toBeLessThan(3);
  });
});

describe('points, one shape, leads', () => {
  it('points under the tip go, but never so many that the shape is lost', () => {
    const c = [...STEM.slice(0, 2), { x: 140, y: 705, on: true }, ...STEM.slice(2)]; expect([...pointsUnder([c], [{ x: 140, y: 710 }], 20)]).toEqual(['0:2']); expect(pointsUnder([STEM], [{ x: 0, y: 0 }], 4000).size).toBe(0);
  });
  it('only the shape the rub comes upon first', () => {
    const bar = box(0, 300, 500, 360); expect(firstShape([STEM, bar], [{ x: 20, y: 330 }, { x: 140, y: 330 }], 20)).toEqual([1]); expect(firstShape([STEM, bar], [{ x: 140, y: 600 }], 20)).toEqual([0]); expect(firstShape([STEM, bar], [{ x: 900, y: 900 }], 20)).toEqual([]);
  });
  it('a straight rub near level is level; with steps it goes by 15°', () => {
    expect(straightTo({ x: 0, y: 0 }, { x: 100, y: 3 }).y).toBeCloseTo(0); expect(straightTo({ x: 0, y: 0 }, { x: 100, y: 30 })).toEqual({ x: 100, y: 30 }); const q = straightTo({ x: 0, y: 0 }, { x: 100, y: 30 }, true); expect(Math.atan2(q.y, q.x) * 180 / Math.PI).toBeCloseTo(15);
  });
  it('the plain round tip needs no brush; the leads fit the mode', () => { expect(rubBrush({})).toBe(null); expect(rubBrush({ tip: 'square' }).nib.thinness).toBe(1); expect(leadsOf('to-crossing').map(l => l[0])).toEqual(['free', 'line']); expect(leadsOf('gap')).toEqual([]); });
});

describe('on the canvas', () => {
  const shapes = createShapes({ makeWorker: () => null }); const round = { version: 2, id: 'round', nib: { shape: 'ellipse', thinness: 1 } };
  const go = async (tab, pts, cs, more = {}) => { const rub = rubOf(tab, round); const d = { pts, ...more }; const width = 40; const band = ledBand(rub, d, cs, width, null, 1, true); return askRub({ rub, rubbed: [ledPoints(rub, d)], band, width, now: { contours: cs, open: [] }, sketch: false, shapes, shapeOf: () => [], partLines: () => ({ cuts: new Map(), held: new Set() }), loadTools: loadPathOps, had: more.had, key: 1 }); };
  const across = [{ x: 60, y: 300 }, { x: 220, y: 301 }];
  it('a square tip on a straight rub leaves straight cuts', async () => { const { res } = await go({ eraserTip: 'square', eraserLead: 'line' }, across, [STEM]); const out = res.put([STEM], []).contours; expect(out).toHaveLength(2); expect(out.flat().every(p => p.on)).toBe(true); expect(area(out)).toBe(80 * 660); });
  it('what was rubbed out comes back where the eraser goes, and wholly when all of it is gone over', async () => {
    const { res } = await go({}, across, [STEM]); const after = res.put([STEM], []).contours; expect(after).toHaveLength(2); const had = { before: [STEM], after };
    const all = await go({ eraserMode: 'back', eraserLead: 'box' }, [{ x: 0, y: 200 }, { x: 400, y: 400 }], after, { had }); expect(all.res.put(after, []).contours[0]).toBe(STEM);
    const half = await go({ eraserMode: 'back', eraserLead: 'box' }, [{ x: 0, y: 200 }, { x: 140, y: 400 }], after, { had }); const now = half.res.put(after, []).contours; expect(now).toHaveLength(1); expect(area(now)).toBeGreaterThan(area(after)); expect(area(now)).toBeLessThan(80 * 700);
  });
  it('only the first shape is rubbed', async () => { const bar = box(0, 280, 500, 340); const { held, res } = await go({ eraserFirst: true }, [{ x: 140, y: 600 }, { x: 140, y: 200 }], [STEM, bar]); expect(held.has(bar)).toBe(true); expect(res.put([STEM], []).changed).toBe(true); });
  it('nothing on a loop that is no loop', async () => { const { res } = await go({ eraserLead: 'loop' }, [{ x: 1, y: 1 }], [STEM]); expect(res.changed).toBe(false); });
  it('the plain eraser draws its band itself', () => { expect(eraserBand(across, 40)).toHaveLength(1); });
});
