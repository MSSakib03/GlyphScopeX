import { describe, it, expect, beforeAll } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject } from '../src/fontlab/engine/project.js';
import { setOutline } from '../src/fontlab/engine/edits.js';
import { setMeta } from '../src/fontlab/engine/source.js';
import { reverseContour, signedArea } from '../src/fontlab/engine/outline.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { newPart } from '../src/fontlab/engine/conjunctBuilder.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { asInk, drawnShape, penLeft, rebuildEarly } from '../src/studio/commands.js';

const box = (x, y, w, h) => [{ x, y, on: true }, { x, y: y + h, on: true }, { x: x + w, y: y + h, on: true }, { x: x + w, y, on: true }]; // clockwise
const both = (c) => [c, reverseContour(c)];
const way = (cs, i) => Math.sign(signedArea(asInk(cs, i)[i]));

describe('a shape drawn by hand, whichever way round the hand went', () => {
  const big = box(0, 0, 400, 400);
  it('is a hole in the middle of ink', () => {
    both(box(100, 100, 100, 100)).forEach((c) => { const r = drawnShape([big, c], 1); expect(r.hole).toBe(true); expect(signedArea(r.contours[1])).toBeGreaterThan(0); });
    both(box(0, 100, 100, 100)).forEach(c => expect(drawnShape([big, c], 1).hole).toBe(true)); // touching the edge
    both(box(100, 100, 100, 100)).forEach(c => expect(way([reverseContour(big), c], 1)).toBe(-1)); // in a shape that goes the other way
  });
  it('is ink on its own, in a counter, round a counter and reaching out', () => {
    const ring = [big, reverseContour(box(150, 150, 100, 100))];
    both(box(500, 0, 50, 50)).forEach(c => expect(way([big, c], 1)).toBe(-1));
    both(box(180, 180, 40, 40)).forEach(c => expect(way([...ring, c], 2)).toBe(-1));
    both(box(100, 100, 200, 200)).forEach(c => expect(way([...ring, c], 2)).toBe(-1));
    both(box(350, 100, 200, 50)).forEach(c => expect(way([big, c], 1)).toBe(-1));
  });
  it('the pen leaves no stray points behind', () => {
    const cs = [big, big.slice(0, 2)]; expect(penLeft(cs, 1).contours).toEqual([big]); expect(penLeft(cs, 7).contours).toBe(cs);
    expect(signedArea(penLeft([big, reverseContour(box(300, 0, 300, 100))], 1).contours[1])).toBeLessThan(0);
  });
});

describe('conjuncts built before the shape tools came', () => {
  beforeAll(() => loadPathOps());
  it('are built again and stay live; the others are left alone', async () => {
    let p = await openProject(makeTestFontBuffer(), { parseCff: (b) => opentype.parse(b) });
    const [a, c1, c2] = [1, 2, 3]; p = setOutline(p, a, { contours: [box(50, 0, 300, 500)], components: [] });
    const conj = () => ({ text: 'x', preset: 'stack', auto: false, live: true, join: true, parts: [newPart(p.glyphs[a].name), newPart(p.glyphs[a].name)] });
    p = setOutline(setOutline(p, c1, { contours: [box(0, 0, 9, 9)], components: [] }), c2, { contours: [box(0, 0, 9, 9)], components: [] });
    const at = setMeta(setMeta(p, [c1], { conjunct: conj() }), [c2], { conjunct: conj() });
    const early = { ...at, glyphs: at.glyphs.map((g, i) => (i === c1 ? { ...g, contours: [box(0, 0, 300, 500), box(0, 0, 300, 500)] } : i === c2 ? { ...g, contours: [box(20, 0, 9, 9)] } : g)) };
    const made = followAll(early, rebuildEarly(early, at)); const m = made.glyphs[c1].meta.conjunct;
    expect(made.glyphs[c1].contours.length).toBe(1); expect(m.live).toBe(true); expect(m.lsb).toBeUndefined(); expect(m.rsb).toBeUndefined();
    expect(made.glyphs[c2]).toBe(early.glyphs[c2]); expect(rebuildEarly(at, at)).toBe(at);
  });
});
