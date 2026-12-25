import { describe, it, expect, beforeAll } from 'vitest';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { brushById, cleanRecord, readBrush } from '../src/fontlab/engine/brushSet.js';
import { BRIDGE_EVERY, BRIDGE_WIDTH, bridgeSpans, growsByPieces, isSimple, paintNib } from '../src/fontlab/engine/strokeOutline.js';
import { paintStroke } from '../src/fontlab/engine/brushes.js';
import { asLines, exactBounds, signedArea } from '../src/fontlab/engine/outline.js';
import { LINES } from './brush2-lines.js';
import { inkIn } from './extras-ink.js';

// The Stencil brush's bridges: gaps cut straight across the stroke at intervals.

const line = (a, b, n = 30) => Array.from({ length: n + 1 }, (_, i) => ({ x: a[0] + ((b[0] - a[0]) * i) / n, y: a[1] + ((b[1] - a[1]) * i) / n }));
const parts = (pts, size, b = brushById('stencil'), more = {}) => paintNib(pts, size, readBrush(b), { raw: pts, ...more }).parts;
const contours = (ps) => ps.flatMap(p => p.contours || []);

describe('stencil bridges', () => {
  beforeAll(() => loadPathOps());

  it('the spans: bridges of one width, pieces that share the rest, ink at both ends', () => {
    const s = bridgeSpans(1000, 100, 3.5, 0.3); expect(s).toHaveLength(3);
    expect(s[0][0]).toBe(0); expect(s[2][1]).toBeCloseTo(1000, 9);
    s.slice(1).forEach((x, i) => expect(x[0] - s[i][1]).toBeCloseTo(30, 9)); s.forEach(x => expect(x[1] - x[0]).toBeCloseTo((1000 - 60) / 3, 9));
    // too short for two fair pieces: whole
    expect(bridgeSpans(200, 100, 3.5, 0.3)).toEqual([[0, 200]]); expect(bridgeSpans(380, 100, 3.5, 0.3)).toEqual([[0, 380]]); expect(bridgeSpans(600, 100, 3.5, 0.3)).toHaveLength(2);
    expect(bridgeSpans(1000, 100, 3.5, 0)).toEqual([[0, 1000]]);
    // a closed line: never fewer than two bridges, and the gaps the same all round, the one over the join included
    const r = bridgeSpans(700, 100, 3.5, 0.3, true); expect(r).toHaveLength(2); r.forEach(x => expect(x[1] - x[0]).toBeCloseTo(320, 9)); expect(r[0][0] + (700 - r[1][1])).toBeCloseTo(30, 9); expect(r[1][0] - r[0][1]).toBeCloseTo(30, 9);
    expect(bridgeSpans(2000, 100, 3.5, 0.3, true)).toHaveLength(5);
  });

  it('a stem: pieces with four corners each, a clean gap of the bridge’s width between them, the stroke’s own length kept', () => {
    const size = 80; const cs = contours(parts(line([300, 0], [300, 700]), size));
    expect(cs).toHaveLength(2); cs.forEach((c) => { expect(c).toHaveLength(4); expect(isSimple(asLines(c))).toBe(true); expect(signedArea(asLines(c))).toBeLessThan(0); });
    const b = exactBounds(cs); expect([b.xMin, b.xMax, b.yMin + 0, b.yMax]).toEqual([260, 340, 0, 700]);
    const ys = cs.map(c => exactBounds([c])).sort((p, q) => p.yMin - q.yMin); const gap = ys[1].yMin - ys[0].yMax;
    expect(Math.abs(gap - size * BRIDGE_WIDTH * 0.5)).toBeLessThanOrEqual(1); expect(Math.abs((ys[0].yMax - ys[0].yMin) - (ys[1].yMax - ys[1].yMin))).toBeLessThanOrEqual(1);
    // no ink in the bridge, full ink beside it
    expect(inkIn([cs], [250, ys[0].yMax + 2, 350, ys[1].yMin - 2], 1)).toBe(0); expect(inkIn([cs], [262, ys[0].yMax - 12, 338, ys[0].yMax - 2], 1)).toBeCloseTo(760, -1);
    // a longer one has more, about one every 3.5 sizes
    expect(contours(parts(line([300, 0], [300, 1500], 60), size))).toHaveLength(Math.round(1500 / size / (BRIDGE_EVERY + 0.3)));
    // a short stroke is whole
    expect(contours(parts(line([300, 0], [300, 250]), size))).toHaveLength(1);
  });

  it('a bowl and a ring: cut across the stroke where it curves, each piece closed and not crossing itself', () => {
    const ring = contours(parts(LINES.circle, 60)); expect(ring.length).toBeGreaterThanOrEqual(2);
    ring.forEach((c) => { expect(isSimple(asLines(c))).toBe(true); expect(signedArea(asLines(c))).toBeLessThan(0); expect(c.every(p => Number.isInteger(p.x) && Number.isInteger(p.y))).toBe(true); });
    // the whole ring's ink less the bridges: within a tenth of what the spans say
    const total = LINES.circle.reduce((s, p, i) => (i ? s + Math.hypot(p.x - LINES.circle[i - 1].x, p.y - LINES.circle[i - 1].y) : 0), 0);
    const ink = ring.reduce((s, c) => s + Math.abs(signedArea(asLines(c))), 0); const want = (total - ring.length * 60 * 0.3) * 60;
    expect(Math.abs(ink / want - 1)).toBeLessThan(0.1);
    const s = contours(parts(LINES.ess, 60, brushById('stencil'), { steadyBy: 14 })); expect(s.length).toBeGreaterThanOrEqual(2); s.forEach(c => expect(isSimple(asLines(c))).toBe(true));
  });

  it('through the usual painter: separate shapes come out, and no bridge is lost to joining', () => {
    const cs = paintStroke(line([100, 300], [700, 300], 40), 80, brushById('stencil')); expect(cs).toHaveLength(2);
    expect(inkIn([cs], [380, 250, 420, 350], 1)).toBeLessThan(40 * 80 - 20 * 80);
  });

  it('is a setting of the brush: none without it, wider and closer when asked, and other ends stay at the stroke’s ends', () => {
    expect(contours(parts(line([300, 0], [300, 700]), 80, { ...brushById('stencil'), bridges: 0 }))).toHaveLength(1);
    expect(contours(parts(line([300, 0], [300, 700]), 80, brushById('technical')))).toHaveLength(1);
    const close = contours(parts(line([300, 0], [300, 700]), 80, { ...brushById('stencil'), bridges: 1, bridgeEvery: 1.5 })); expect(close.length).toBeGreaterThanOrEqual(4);
    const ys = close.map(c => exactBounds([c])).sort((p, q) => p.yMin - q.yMin); expect(Math.abs(ys[1].yMin - ys[0].yMax - 48)).toBeLessThanOrEqual(1);
    expect(cleanRecord({ bridges: 0.4, bridgeEvery: 99 }).bridgeEvery).toBe(20); expect('bridgeEvery' in cleanRecord({ bridges: 0.4 })).toBe(false); expect('bridgeEvery' in cleanRecord({ bridgeEvery: 3 })).toBe(false);
    // round ends on a bridged brush: round at the two ends of the stroke, straight at the bridges
    const round = contours(parts(line([100, 300], [700, 300], 40), 80, { ...brushById('round'), bridges: 0.5 })); expect(round).toHaveLength(2);
    const [l, r] = round.map(c => exactBounds([c])).sort((p, q) => p.xMin - q.xMin); expect(l.xMin).toBeLessThan(65); expect(r.xMax).toBeGreaterThan(735);
    expect(inkIn([round], [l.xMax - 4, 262, l.xMax, 338], 0.5)).toBeGreaterThan(4 * 76 * 0.95); // square at the bridge
    // the brush is shown whole while it is drawn, as the other broken lines are
    expect(growsByPieces(readBrush(brushById('stencil')))).toBe(false); expect(growsByPieces(readBrush(brushById('technical')))).toBe(true);
  });

  it('a width set by hand along the stroke is kept across the bridges', () => {
    const cs = contours(parts(line([100, 300], [700, 300], 40), 80, brushById('stencil'), { nibs: [{ at: 0, size: 80 }, { at: 1, size: 160 }] })); expect(cs).toHaveLength(2);
    const [l, r] = cs.map(c => exactBounds([c])).sort((p, q) => p.xMin - q.xMin);
    expect(l.yMax - l.yMin).toBeLessThan(r.yMax - r.yMin); expect(r.yMax - r.yMin).toBeGreaterThan(150); expect(l.yMax - l.yMin).toBeLessThan(125);
  });
});
