import { describe, expect, it } from 'vitest';
import { closeLines, closeSketch, linesOf } from '../src/fontlab/engine/closeLines.js';
import { addLayer, layersOf } from '../src/fontlab/engine/layers.js';

const L = l => l.map(([x, y, smooth]) => ({ x, y, on: true, ...(smooth && { smooth: true }) }));
describe('open lines closed at once (P49)', () => {
  it('closes each, and leaves what cannot be a shape', () => {
    const shut = L([[0, 0], [0, 9], [9, 9]]); const r = closeLines([L([[0, 0], [100, 0], [100, 100]]), shut, L([[300, 0], [400, 0]]), L([[500, 0], [500, 90], [560, 60], [508, 4]])], [0, 2, 3]);
    expect(r).toMatchObject({ made: 2, left: 1, open: [3] }); expect(r.contours[0]).toBe(shut); expect(r.contours[2]).toHaveLength(3); expect(r.contours[2][0]).toEqual({ x: 504, y: 2, on: true });
  });
  it('makes one shape of an outline drawn in several goes, whichever way each was drawn', () => {
    const r = closeLines([L([[0, 0], [0, 100], [2, 200]]), L([[200, 0], [100, 0], [4, 4]]), L([[0, 204], [200, 200], [202, 6]])], [0, 1, 2]); expect(r).toMatchObject({ made: 1, left: 0, open: [] }); expect(r.contours).toHaveLength(1); expect(r.contours[0]).toHaveLength(6);
  });
  it('counts straight strokes of the pencil as lines, whatever they are kept as', () => {
    const g = addLayer({ contours: [], components: [] }, { kind: 'sketch', contours: [L([[0, 0], [0, 100]]), L([[4, 104], [90, 100]]), L([[92, 98], [3, 2]])] }); const s = layersOf(g).find(l => l.kind === 'sketch'); expect(s.open).toEqual([]); expect(linesOf(s)).toHaveLength(3); const q = layersOf(closeSketch(g, s.id)).find(l => l.kind === 'sketch'); expect(q.contours).toHaveLength(1); expect(q.contours[0]).toHaveLength(3); expect(linesOf(q)).toEqual([]);
  });
  it('works on the sketch of a letter and touches nothing else', () => {
    const g0 = { contours: [L([[0, 0], [0, 50], [50, 50]])], components: [] }; const g = addLayer(g0, { kind: 'sketch', contours: [L([[0, 0], [100, 0], [100, 100]])], open: [0] }); const s = layersOf(g).find(l => l.kind === 'sketch'); expect(s.open).toEqual([0]);
    const q = closeSketch(g, s.id); expect(layersOf(q).find(l => l.kind === 'sketch').open).toEqual([]); expect(q.contours).toBe(g.contours); expect(closeSketch(q, s.id)).toBe(q);
  });
});
