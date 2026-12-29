import { describe, it, expect } from 'vitest';
import { foldsBetween, matchContours, matchMasters, sameStarts } from '../src/fontlab/engine/matchmaker.js';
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

  it('begins a contour where the same points lie, and tells what would fold up on the way', () => {
    // a slanted bar (an acute) that starts at its other end in the bold: halfway there would be nothing
    const thin = [on(100, 600), on(200, 750), on(260, 750), on(140, 600)]; const thick = [on(80, 600), on(180, 760), on(300, 760), on(170, 600)]; const turned = [...thick.slice(2), ...thick.slice(0, 2)];
    expect(foldsBetween([thin], [turned])).toBe(true); expect(sameStarts([thin], [turned])).toEqual([thick]); expect(foldsBetween([thin], [thick])).toBe(false); expect(sameStarts([thin], [thick])).toBeNull();
    // drawn the other way round
    const back = [thick[0], thick[3], thick[2], thick[1]]; expect(foldsBetween([thin], sameStarts([thin], [back]))).toBe(false);
    // the inside of a ring has the same middle as its outside: told by its size
    const ring = (o, i) => [square(300 - o, 300 - o, o * 2), square(300 - i, 300 - i, i * 2).reverse()]; const bold = ring(320, 120); expect(matchContours(ring(300, 200), bold).changed).toBe(false); expect(matchContours(ring(300, 200), [bold[1], bold[0]]).contours.map(c => Math.abs(signedArea(c)))).toEqual([640 * 640, 240 * 240]);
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
