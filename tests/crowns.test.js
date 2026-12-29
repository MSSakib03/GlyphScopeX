import { describe, it, expect, beforeAll } from 'vitest';
import * as opentype from 'opentype.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { setOutline } from '../src/fontlab/engine/edits.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { DESIGN_BY_ID, designGroups, useDesign as putOn } from '../src/fontlab/engine/designs.js';
import { boundsOfContours } from '../src/fontlab/engine/outline.js';

const box = (x0, y0, x1, y1) => [{ x: x0, y: y0, on: true }, { x: x0, y: y1, on: true }, { x: x1, y: y1, on: true }, { x: x1, y: y0, on: true }];
// letters of two uprights under short roof bars, the left one's head apart from the right one's
const draw = (heavy) => [[box(60, 480, 220, 560), box(100, 0, 100 + heavy, 520), box(360, 480, 520, 560), box(400, 0, 400 + heavy, 520), box(100, 0, 400 + heavy, 70)]].flat();
const font = async (heavy = 80) => {
  let p = await createFont({ family: 'S', upm: 1000, metrics: METRIC_PRESETS.latin, cps: [...'שעטנזגצןץאה'].map(c => c.codePointAt(0)), opentype, parseCff: b => opentype.parse(b) });
  p.glyphs.forEach((g, i) => { if (g.unicodes.some(cp => cp >= 0x5D0)) p = setOutline(p, i, { contours: draw(heavy) }); }); return p;
};
const of = (p, c) => p.glyphs.find(g => g.unicodes.includes(c.codePointAt(0)));

describe('Crowns (tagin) of Hebrew letters', () => {
  beforeAll(async () => { await loadPathOps(); });
  it('stand on the left head of the seven letters and their final forms, and on no other', async () => {
    const p = await font(); const { project: q, changed } = putOn(p, 'crowns', { height: 20 }); expect(changed).toBe(9);
    for (const c of 'שעטנזגצןץ') {
      const b = boundsOfContours(of(q, c).contours); expect(b.yMax, c).toBeGreaterThan(600); expect(b.yMin, c).toBe(0);
      const above = of(q, c).contours.flat().filter(pt => pt.y > 570); expect(Math.max(...above.map(pt => pt.x)), c).toBeLessThan(240); // all over the left head
      expect(above.filter(pt => pt.y === b.yMax)).toHaveLength(1); // the middle one is the tallest
    }
    for (const c of 'אה') expect(of(q, c).contours, c).toEqual(of(p, c).contours);
    expect(of(q, 'ש').advance).toBe(of(p, 'ש').advance);
  });
  it('are as high as asked and thicker in a heavier font; the design is offered for Hebrew only', async () => {
    const top = (q) => boundsOfContours(of(q, 'נ').contours).yMax; const p = await font();
    expect(top(putOn(p, 'crowns', { height: 40 }).project)).toBeGreaterThan(top(putOn(p, 'crowns', { height: 10 }).project) + 80);
    const wide = (q) => { const l = of(q, 'נ').contours.flat().filter(pt => pt.y > 575); const m = l.reduce((a, b) => (b.y > a.y ? b : a)); const near = l.filter(pt => pt.y > m.y - 0.2 * (m.y - 560)).map(pt => pt.x); return Math.max(...near) - Math.min(...near); };
    expect(wide(putOn(await font(120), 'crowns', { height: 30 }).project)).toBeGreaterThan(wide(putOn(await font(40), 'crowns', { height: 30 }).project));
    expect(DESIGN_BY_ID.crowns.for.scripts).toEqual(['Hebr']); expect(designGroups(p).flatMap(g => g.designs).map(d => d.id)).toContain('crowns');
  });
});
