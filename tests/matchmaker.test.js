import { describe, it, expect } from 'vitest';
import { matchContours, matchMasters } from '../src/fontlab/engine/matchmaker.js';
import { signedArea } from '../src/fontlab/engine/outline.js';

const on = (x, y) => ({ x, y, on: true });
const off = (x, y) => ({ x, y, on: false });
const square = (x, y, s) => [on(x, y), on(x, y + s), on(x + s, y + s), on(x + s, y)];
const bowl = (x, y, s) => [on(x, y), off(x, y + s), on(x + s, y + s), off(x + 2 * s, y + s), on(x + 2 * s, y)];

describe('matchmaker', () => {
  it('reorders contours, fixes direction and the start point', () => {
    const ref = [square(0, 0, 100), bowl(200, 0, 50)];
    // bold: contours swapped, the square reversed, the bowl starting elsewhere and bigger
    const sq = square(-10, -10, 120); const sqRev = [sq[0], ...sq.slice(1).reverse()];
    const bw = bowl(200, 0, 60); const bwRot = [...bw.slice(2), ...bw.slice(0, 2)];
    const r = matchContours(ref, [bwRot, sqRev]);
    expect(r.changed).toBe(true);
    expect(r.contours[0]).toEqual(sq);
    expect(r.contours[1]).toEqual(bw);
    expect(Math.sign(signedArea(r.contours[0]))).toBe(Math.sign(signedArea(ref[0])));
  });

  it('gives up when the contours can’t be matched without new points', () => {
    expect(matchContours([square(0, 0, 100)], [[on(0, 0), on(0, 100), on(100, 0)]])).toBeNull();
    expect(matchContours([square(0, 0, 100)], [square(0, 0, 100), square(200, 0, 10)])).toBeNull();
  });

  it('fixes the other masters of a family', () => {
    const g = (name, contours) => ({ name, unicodes: [], contours, components: [], advance: 600 });
    const light = { glyphs: [g('a', [square(0, 0, 100), bowl(200, 0, 50)]), g('b', [square(0, 0, 100)])] };
    const bold = { glyphs: [g('a', [bowl(200, 0, 60), square(0, 0, 120)]), g('b', [[on(0, 0), on(0, 100), on(100, 0)]])] };
    const r = matchMasters([light, bold]);
    expect(r.fixed).toEqual(['a']);
    expect(r.left).toEqual(['b']);
    expect(r.projects[0]).toBe(light);
    expect(r.projects[1].glyphs[0].contours[0].length).toBe(4);
  });
});
