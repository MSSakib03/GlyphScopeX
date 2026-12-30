// Points on the canvas: what Delete takes away.
import { describe, expect, it } from 'vitest';
import { removePoints } from '../src/studio/pointEdits.js';

describe('deleting a control point of a TrueType shape that has no point on its curve', () => {
  const round = [[0, 0], [0, 100], [60, 140], [100, 100], [100, 0]].map(([x, y]) => ({ x, y, on: false })); const other = [[200, 0], [200, 90], [290, 0]].map(([x, y]) => ({ x, y, on: true }));
  it('takes that one away and keeps the shape', () => {
    const res = removePoints([round, other], new Set(['0:2'])); expect(res.contours).toHaveLength(2); expect(res.contours[0].map(p => [p.x, p.y])).toEqual([[0, 0], [0, 100], [100, 100], [100, 0]]); expect(res.contours[1]).toBe(other);
  });
  it('takes the shape away when all of them are chosen', () => { const res = removePoints([round, other], new Set(round.map((_, i) => `0:${i}`))); expect(res.contours).toEqual([other]); expect(res.removed).toBeGreaterThan(0); });
});
