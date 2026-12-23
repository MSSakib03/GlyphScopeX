import { describe, it, expect, beforeAll } from 'vitest';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { exactBounds } from '../src/fontlab/engine/outline.js';
import { inkSpans } from '../src/fontlab/engine/stems.js';
import { setOutline } from '../src/fontlab/engine/edits.js';
import { BRUSHES, PATTERNS, brushPreview, paintStroke } from '../src/fontlab/engine/brushes.js';
import { addPiece, bendStroke, addKnot, changePieces, drawPiece, followLive, livePieces, partPiece, removePiece, setEnds, stretchKeep, strokeKnots, strokePiece } from '../src/fontlab/engine/live.js';
import { ENDS, findEnds, putEnds } from '../src/fontlab/engine/stemEnds.js';

const P = (x, y) => ({ x, y, on: true });
const box = (x0, y0, x1, y1) => [P(x0, y0), P(x0, y1), P(x1, y1), P(x1, y0)];
const font = (...glyphs) => ({ upm: 1000, os2: {}, hhea: {}, rules: [], raw: {}, glyphs: glyphs.map((contours, i) => ({ name: `g${i}`, unicodes: [], advance: 600, contours, components: [] })) });
const wave = Array.from({ length: 60 }, (_, i) => ({ x: 50 + i * 8, y: 300 + 120 * Math.sin(i / 9), p: 0.3 + i / 100, t: i * 9 }));
const move = (c, dx, dy) => c.map(p => ({ ...p, x: p.x + dx, y: p.y + dy }));
const size = (cs) => { const b = exactBounds(cs); return [b.xMax - b.xMin, b.yMax - b.yMin]; };

describe('live pieces', () => {
  beforeAll(() => loadPathOps());
  const stroke = (more = {}) => strokePiece({ line: wave, size: 60, brush: BRUSHES[2], steadyBy: 6, ...more });

  it('a stroke can be painted again wider, or with another brush, after it was moved', () => {
    let p = addPiece(font([]), 0, stroke());
    expect(livePieces(p.glyphs[0])).toHaveLength(1);
    p = setOutline(p, 0, { contours: p.glyphs[0].contours.map(c => move(c, 40, -30)) });
    expect(livePieces(p.glyphs[0])[0]).toMatchObject({ dx: 40, dy: -30 });
    const before = exactBounds(p.glyphs[0].contours);
    const q = changePieces(p, [0], it => ({ ...it, size: 120 }));
    const after = exactBounds(q.glyphs[0].contours);
    expect((after.xMin + after.xMax) / 2).toBeCloseTo((before.xMin + before.xMax) / 2, -1);
    expect(after.yMax).toBeGreaterThan(before.yMax);
    expect(livePieces(q.glyphs[0])[0].item.size).toBe(120);
  });
  it('is painted again just as it was, and a contour changed by hand is let go', () => {
    const it0 = stroke(); const p = addPiece(font([box(0, 0, 9, 9)]), 0, it0);
    expect(drawPiece(p, livePieces(p.glyphs[0])[0].item)).toEqual(p.glyphs[0].contours.slice(1));
    const q = setOutline(p, 0, { contours: p.glyphs[0].contours.map((c, i) => (i ? c.map((pt, k) => (k ? pt : { ...pt, x: pt.x + 5 })) : c)) });
    expect(livePieces(q.glyphs[0])).toHaveLength(0);
    expect(removePiece(p, 0, livePieces(p.glyphs[0])[0].item.id).glyphs[0].contours).toHaveLength(1);
  });
  it('bends at a knot and leaves its ends; a straight stroke can be given one', () => {
    const it0 = stroke(); const knots = strokeKnots(it0); expect(knots.length).toBeGreaterThan(3); expect(knots.length).toBeLessThan(14);
    const b = bendStroke(it0, knots, 2, 0, 80);
    expect(b.line[0]).toEqual(it0.line[0]); expect(b.line[knots[2].i][1]).toBeCloseTo(it0.line[knots[2].i][1] + 80, 0);
    const s = addKnot(strokePiece({ line: [P(0, 0), P(400, 0)], size: 50, brush: BRUSHES[0] }), 200, 90);
    // the new place lies on the line, so the stroke looks as before until it is moved
    expect(s.line).toHaveLength(3); expect(size(drawPiece(font(), s))[1]).toBe(50);
    expect(strokeKnots(s)).toHaveLength(3); expect(size(drawPiece(font(), bendStroke(s, strokeKnots(s), 1, 0, 90)))[1]).toBeGreaterThan(120);
  });
  it('every pattern follows the line, and one can be a glyph', () => {
    PATTERNS.forEach((b) => {
      const out = paintStroke(wave, 60, b); expect(out.length, b.id).toBeGreaterThan(0);
      expect(size(out)[0], b.id).toBeGreaterThan(420); expect(out.flat().every(p => Number.isFinite(p.x) && Number.isFinite(p.y)), b.id).toBe(true);
      expect(brushPreview(wave, 60, b)).toMatch(/^M/);
    });
    const own = { ...PATTERNS[0], motif: 'glyph:g0' };
    let p = addPiece(font([box(0, 0, 100, 100)], []), 1, stroke({ brush: own })); const n = p.glyphs[1].contours.length; expect(n).toBeGreaterThan(5);
    const changed = setOutline(p, 0, { contours: [box(0, 0, 100, 100), box(0, 200, 100, 300)] });
    p = followLive(p, changed); expect(p.glyphs[1].contours.length).toBeGreaterThan(n);
  });
  it('finds the ends of stems and puts serifs on them inside the height of the letter', () => {
    const I = [box(200, 0, 300, 700)]; expect(findEnds(I, { widest: 160 })).toEqual([[0, 1], [0, 3]]);
    ENDS.forEach((e) => { const c = putEnds(I[0], [{ i: 1, end: e.id }, { i: 3, end: e.id }]); const b = exactBounds([c]); expect([b.yMin, b.yMax], e.id).toEqual([0, 700]); });
    let p = setEnds(font(I), 0, findEnds(I), { end: 'slab' }); expect(size(p.glyphs[0].contours)[0]).toBe(200);
    // changed everywhere, one more changed, then taken off
    p = changePieces(p, [0], it => ({ ...it, ends: it.ends.map(x => ({ ...x, size: 200 })) })); expect(size(p.glyphs[0].contours)[0]).toBe(300);
    const { item } = livePieces(p.glyphs[0])[0];
    p = setEnds(p, 0, item.ends.map(x => [0, x.i, true]), { end: null }); expect(p.glyphs[0].contours).toEqual(I); expect(p.glyphs[0].meta?.live).toBeUndefined();
  });
  it('an end drawn as a glyph is fitted to the stem, and follows its glyph', () => {
    const flat = [P(0, 0), P(-50, 40), P(-50, 80), P(150, 80), P(150, 40), P(100, 0)];
    const I = [box(200, 0, 280, 700)]; let p = setEnds(font([flat], I), 1, [[0, 1]], { end: 'glyph:g0' });
    const b = exactBounds(p.glyphs[1].contours); expect(b).toMatchObject({ xMin: 160, xMax: 320, yMin: 0, yMax: 700 });
    p = followLive(p, setOutline(p, 0, { contours: [flat.map(q => (q.x === 150 ? { ...q, x: 200 } : q))] }));
    expect(exactBounds(p.glyphs[1].contours).xMax).toBe(360);
  });
  it('a part grows without its stems growing', () => {
    const O = [box(0, 0, 400, 500), box(80, 60, 320, 440).reverse()]; const w = stretchKeep(O, 600, 500);
    expect(inkSpans(w, 'x', 250).map(([a, b]) => Math.round(b - a))).toEqual([80, 80]); expect(size(w)).toEqual([600, 500]);
    let p = font(O, []); p = addPiece(p, 1, partPiece(p, 'g0', { x: 50, w: 500 })); expect(size(p.glyphs[1].contours)[0]).toBe(500);
    p = followLive(p, setOutline(p, 0, { contours: [O[0]] })); expect(p.glyphs[1].contours).toHaveLength(1);
  });
});
