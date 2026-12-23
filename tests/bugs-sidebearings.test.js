// Side bearings go by the ink, everywhere the same, not by the handles that stand outside it
import { beforeAll, describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { createFont } from '../src/fontlab/engine/newFont.js';
import { setOutline, setSpacing } from '../src/fontlab/engine/edits.js';
import { inkBounds } from '../src/fontlab/engine/project.js';

const on = (x, y) => ({ x, y, on: true }); const off = (x, y) => ({ x, y, on: false, cubic: true });
describe('side bearings of a curve whose handles stand outside the ink', () => {
  let p; let gid;
  beforeAll(async () => {
    const p0 = await createFont({ family: 'T', cps: [97], opentype, metrics: { ascender: 800, descender: -200, lineGap: 0, xHeight: 500, capHeight: 700 } });
    gid = p0.glyphs.findIndex(g => g.unicodes.includes(97));
    p = setOutline(p0, gid, { contours: [[on(100, 0), off(33, 101), off(33, 299), on(100, 400), on(303, 400), on(303, 0)]] });
  });
  const sides = (q) => { const b = inkBounds(q, gid); return [Math.round(b.xMin) + 0, Math.round(q.glyphs[gid].advance - b.xMax) + 0]; };
  it('read as they were typed', () => {
    for (const [l, r] of [[40, 30], [0, 0], [-25, 11], [51, -7]]) expect(sides(setSpacing(p, gid, { lsb: l, rsb: r }))).toEqual([l, r]);
  });
  it('change nothing when the same value is typed again', () => {
    const q = setSpacing(p, gid, { lsb: 40, rsb: 30 }); const again = setSpacing(q, gid, { lsb: 40, rsb: 30 });
    expect(again.glyphs[gid].contours).toEqual(q.glyphs[gid].contours);
    expect(again.glyphs[gid].advance).toBe(q.glyphs[gid].advance);
  });
});
