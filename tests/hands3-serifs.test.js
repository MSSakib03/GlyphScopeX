// Serifs: capitals get head serifs on both sides, small letters to the left only; the letter's width grows with the
// serifs, so its two sides stay what they were.
import { beforeAll, describe, expect, it } from 'vitest';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { boundsOfContours } from '../src/fontlab/engine/outline.js';
import { inkSpans } from '../src/fontlab/engine/stems.js';
import { DESIGN_BY_ID, defaultsOf, dropDesign, roomFor, useDesign } from '../src/fontlab/engine/designs.js';
import { shapeEnds } from '../src/fontlab/engine/designOps.js';
import { FONTS } from './designs-hand.js';

beforeAll(async () => { await loadPathOps(); });
const sides = (g) => { const b = boundsOfContours(g.contours); return [Math.round(b.xMin), Math.round(g.advance - b.xMax)]; };
const at = (p, ch) => p.glyphs.findIndex(g => g.unicodes?.includes(ch.codePointAt(0)));
// the first stretch of ink on a level line just under the top of a stem
const headSpan = (g, y) => inkSpans(g.contours, 'x', y)[0];

describe('serifs', () => {
  it('by default go by the letter: both sides at the head of a capital, to the left only on a small letter', () => {
    expect(defaultsOf(DESIGN_BY_ID.serifs).side).toBe('auto');
    const p = FONTS.Latn(); const H = at(p, 'H'); const i = at(p, 'i');
    // how far the ink at the head of the first stem reaches out past the stem itself, to the left and to the right
    const reach = (g, yHead, yStem) => { const head = headSpan(g, yHead); const stem = headSpan(g, yStem); return [Math.round(stem[0] - head[0]), Math.round(head[1] - stem[1])]; };
    expect(reach(p.glyphs[H], 690, 600).every(v => v <= 0)).toBe(true); // as drawn: a round end, narrower than the stem
    const on = useDesign(p, 'serifs', {}).project;
    const h = reach(on.glyphs[H], 690, 600); expect(h[0]).toBeGreaterThan(15); expect(h[1]).toBeGreaterThan(15); expect(Math.abs(h[0] - h[1])).toBeLessThanOrEqual(6);
    const small = reach(on.glyphs[i], 490, 300); expect(small[0]).toBeGreaterThan(15); expect(small[1]).toBeLessThanOrEqual(2);
    // asked for, a capital can still have them to the left only, and a small letter on both sides
    const left = reach(useDesign(p, 'serifs', { side: 'left' }).project.glyphs[H], 690, 600); expect(left[0]).toBeGreaterThan(15); expect(left[1]).toBeLessThanOrEqual(2);
    const both = reach(useDesign(p, 'serifs', { side: 'both' }).project.glyphs[i], 490, 300); expect(both[0]).toBeGreaterThan(15); expect(both[1]).toBeGreaterThan(15);
  });
  it('stand on the baseline and end at the height of the capitals, though a round pen runs past both by its roundness', () => {
    const p = FONTS.Latn(); const on = useDesign(p, 'serifs', {}).project; const box = (q, ch) => boundsOfContours(q.glyphs[at(q, ch)].contours);
    expect([box(p, 'H').yMin, box(p, 'H').yMax]).toEqual([-40, 740]); expect([box(on, 'H').yMin, box(on, 'H').yMax]).toEqual([0, 700]);
    ['n', 'i'].forEach((ch) => { expect(box(p, ch).yMin).toBe(-40); expect(box(on, ch).yMin, ch).toBe(0); });
    expect(box(on, 'p').yMin).toBe(-240); expect(box(on, 'o').yMin).toBe(-40); // far under the line, or round: as drawn
    const flat = useDesign(p, 'ends', { shape: 'flat' }).project; expect(box(flat, 'n').yMin).toBe(0); expect(box(useDesign(p, 'ends', { shape: 'round' }).project, 'n').yMin).toBe(-40);
  });
  it('a foot cut flat stays where it was put', () => {
    const stem = (y) => [[[100, y], [180, y], [180, 500], [100, 500]].map(([x, yy]) => ({ x, y: yy, on: true }))]; const foot = (y) => boundsOfContours(shapeEnds(stem(y), { shape: 'slab', where: ['down'], stand: { foot: 0 } })).yMin;
    expect(foot(-10)).toBe(-10); expect(foot(12)).toBe(12);
  });
  it('do not eat the side bearings: the ink grows, the width grows with it, the sides stay', () => {
    const p = FONTS.Latn(); const on = useDesign(p, 'serifs', {}).project;
    ['H', 'n', 'i'].forEach((ch) => {
      const g0 = p.glyphs[at(p, ch)]; const g1 = on.glyphs[at(p, ch)]; const b0 = boundsOfContours(g0.contours); const b1 = boundsOfContours(g1.contours);
      expect(b1.xMax - b1.xMin, ch).toBeGreaterThan(b0.xMax - b0.xMin + 20);
      expect(sides(g1), ch).toEqual(sides(g0));
      expect(g1.advance - g0.advance, ch).toBe(Math.round((b1.xMax - b1.xMin) - (b0.xMax - b0.xMin)));
    });
    // a letter with nothing to put a serif on keeps its width
    expect(on.glyphs[at(p, 'o')].advance).toBe(p.glyphs[at(p, 'o')].advance);
    // taken back, every letter has its own width and place again
    const off = dropDesign(on, 'serifs').project; ['H', 'n', 'i', 'o'].forEach((ch) => { expect(off.glyphs[at(p, ch)].advance).toBe(p.glyphs[at(p, ch)].advance); expect(off.glyphs[at(p, ch)].contours).toEqual(p.glyphs[at(p, ch)].contours); });
  });
  it('room is made only for what grew', () => {
    const sq = (x0, x1) => [[{ x: x0, y: 0, on: true }, { x: x1, y: 0, on: true }, { x: x1, y: 100, on: true }, { x: x0, y: 100, on: true }]];
    expect(roomFor(sq(50, 150), sq(50, 150))).toEqual(sq(50, 150));
    expect(roomFor(sq(50, 150), sq(20, 190))).toEqual({ contours: sq(50, 220), grew: 70 });
    expect(roomFor(sq(50, 150), sq(60, 140))).toEqual(sq(60, 140));
  });
});

describe('the Designs page', () => {
  it('says when designs are on but change no letter, and that round stroke ends leave nothing for serifs', async () => {
    const React = (await import('react')).default; const { renderToString } = await import('react-dom/server'); const DesignsPage = (await import('../src/studio/DesignsPage.jsx')).default;
    const show = (p) => renderToString(React.createElement(DesignsPage, { project: p, apply: () => {}, ready: true, pages: [], onPage: () => {} })).replace(/<!-- -->/g, '');
    const p = FONTS.Latn(); const noted = (designs) => ({ ...p, design: { ...(p.design || {}), settings: { ...(p.design?.settings || {}), designs } } });
    expect(show(noted({ dots: {} }))).toContain('1 design on · no letter is changed by them yet');
    const both = show(noted({ serifs: {}, ends: { shape: 'round' } })); expect(both).toContain('data-ends-serifs'); expect(both).toContain('2 designs on');
    expect(show(noted({ serifs: {}, ends: { shape: 'flat' } }))).not.toContain('data-ends-serifs');
    const on = useDesign(p, 'serifs', {}).project; expect(show(on)).toMatch(/1 design on · \d+ letters changed by them/);
  });
});
