// The drawing window (TextTab.jsx) and what it goes by: faults found in the audit of round 2, area 13.
import { beforeAll, describe, expect, it } from 'vitest';
import { takenUp } from '../src/studio/canvasRules';
import { setSideLink, sidesOf, typedSides } from '../src/studio/sideLinks';
import { spacingPatch } from '../src/studio/glyphStatus';
import { resolveMetrics } from '../src/fontlab/engine/metricsExpr';
import { reverseContour } from '../src/fontlab/engine/outline';
import { penOn } from '../src/fontlab/engine/penTool';
import * as opentype from 'opentype.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont';
import { setOutline, setSpacing } from '../src/fontlab/engine/edits';

const p = (x, y, more) => ({ x, y, on: true, ...more }); const box = (x0, y0, x1, y1) => [p(x0, y0), p(x0, y1), p(x1, y1), p(x1, y0)];
const by = (c, dx, dy) => c.map(q => ({ ...q, x: q.x + dx, y: q.y + dy }));

describe('“Go on with the last shape” of the Pen (canvasRules.js)', () => {
  const c = [p(0, 0), p(0, 300), p(200, 300)]; const pen = { ci: 1, handle: { x: 260, y: 300 }, handles: { 3: { x: 260, y: 300 } } };
  const left = (made) => ({ pen, last: c[2], made, count: 2 }); const other = box(500, 0, 600, 100);
  it('goes on from the point the pen stopped at, whichever way the shape was turned when it was left', () => {
    expect(takenUp([other, c], left(c))).toEqual({ contours: [other, c], pen });
    const turned = reverseContour(c); expect(takenUp([other, turned], left(turned)).contours[1]).toEqual(c);
  });
  it('also when the shape was moved since: from its end and not from its beginning, the handle with it', () => {
    const on = takenUp([other, by(c, 40, -100)], left(c)); expect(on.contours[1]).toEqual(by(c, 40, -100));
    expect(penOn(on.contours, on.pen)).toMatchObject({ ci: 1, n: 3, handle: { x: 300, y: 200 } });
    const turned = reverseContour(c); expect(takenUp([other, by(turned, 40, -100)], left(turned)).contours[1]).toEqual(by(c, 40, -100));
  });
  it('finds the shape when one before it is gone, and never takes another for it', () => {
    expect(takenUp([c], left(c)).pen.ci).toBe(0);
    const three = by(c, 700, 0); expect(takenUp([other, three], { ...left(c), count: 3 })).toBeNull(); // (the pen's shape was deleted, another of three points stands at its number)
    expect(takenUp([other], left(c))).toBeNull(); expect(takenUp([other, [...c, p(9, 9)]], left(c))).toBeNull();
  });
});

describe('A side typed in the bar at the foot (sideLinks.js typedSides)', () => {
  let drawn; let n; let o;
  beforeAll(async () => {
    const base = await createFont({ family: 'T', upm: 1000, metrics: METRIC_PRESETS.latin, cps: [0x6E, 0x6F], opentype, parseCff: (b) => opentype.parse(b) }); [n, o] = [0x6E, 0x6F].map(cp => base.glyphs.findIndex(g => g.unicodes.includes(cp)));
    drawn = setSpacing(setSpacing(setOutline(setOutline(base, n, { contours: [box(0, 0, 300, 500)] }), o, { contours: [box(0, 0, 400, 500)] }), n, { lsb: 60, rsb: 50 }), o, { lsb: 10, rsb: 20 });
  });
  const type = (q, key, v) => { const now = sidesOf(q, o); return typedSides(q, o, spacingPatch(key, v, { lsb: now.lsb, rsb: now.rsb })); };
  it('takes the place of the link: “Update spacing links” does not put the old value back', () => {
    const linked = setSideLink(setSideLink(drawn, o, 'l', 'n'), o, 'r', 'n'); expect(sidesOf(linked, o)).toMatchObject({ lsb: 60, rsb: 50 });
    const typed = type(linked, 'lsb', 33); expect(sidesOf(typed, o)).toMatchObject({ lsb: 33, rsb: 50, links: { l: '', r: 'n' } }); // (the other side goes on following)
    expect(sidesOf(resolveMetrics(typed).project, o)).toMatchObject({ lsb: 33, rsb: 50 });
    expect(sidesOf(type(linked, 'rsb', 7), o)).toMatchObject({ lsb: 60, rsb: 7, links: { l: 'n', r: '' } });
  });
  it('takes a mirrored other side along, and a width typed over a linked one stays', () => {
    expect(sidesOf(type(setSideLink(drawn, o, 'r', '|'), 'lsb', 44), o)).toMatchObject({ lsb: 44, rsb: 44, links: { r: '|' } });
    const wide = type(setSideLink(drawn, o, 'w', 'n'), 'advance', 700); expect(sidesOf(resolveMetrics(wide).project, o)).toMatchObject({ advance: 700, links: { w: '' } });
  });
  it('is as before where nothing is linked, and nothing where the same is typed', () => {
    expect(sidesOf(type(drawn, 'lsb', 33), o)).toMatchObject({ lsb: 33, rsb: 20 }); expect(type(drawn, 'lsb', 10)).toBe(drawn);
  });
});
