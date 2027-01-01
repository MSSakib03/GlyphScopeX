// Sixth round of the deep audit: "Make the joins meet" and "Bend the ends so the letters step down" in a font with a design on. They bent
// what the letters show, so the design stayed in every joined letter for good.
import { it, expect, beforeAll } from 'vitest';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { inkOff } from '../src/fontlab/engine/conjunctBuilder.js';
import { cascade, checkJoins, fixJoins } from '../src/fontlab/engine/joins.js';
import { designedCount, dropDesign, useDesign as putDesign } from '../src/fontlab/engine/designs.js';

beforeAll(async () => { await loadPathOps(); });
const step = (p, fn) => followAll(p, fn(p)); const put = (p, id) => step(p, x => putDesign(x, id, {}).project); const drop = (p, id) => step(p, x => dropDesign(x, id).project);
const P = (x, y) => ({ x, y, on: true }); const bar = (y, h = 80, w = 500) => [[P(-5, y), P(-5, y + h), P(w / 2, y + h), P(w + 5, y + h), P(w + 5, y), P(w / 2, y)]];
const font = () => {
  const glyphs = [{ name: '.notdef', unicodes: [], advance: 500, contours: [], components: [] }]; const rules = [];
  [['beh', 0x628, 0], ['seen', 0x633, 0], ['meem', 0x645, 60]].forEach(([n, cp, dy]) => {
    glyphs.push({ name: n, unicodes: [cp], advance: 500, contours: bar(0), components: [] });
    ['init', 'medi', 'fina'].forEach((f) => { glyphs.push({ name: `${n}.${f}`, unicodes: [], advance: 500, contours: bar(f === 'medi' ? dy : 0), components: [] }); rules.push({ kind: 'sub', feature: f, input: [n], output: `${n}.${f}` }); });
  });
  return { upm: 1000, names: [], raw: {}, anchors: [], rules, glyphs, originalGlyphCount: glyphs.length, os2: {}, hhea: { ascent: 850, descent: -300 }, design: { settings: {} } };
};
const TOOLS = { 'the joins made to meet': p => fixJoins(p, 'joined').project, 'the letters that step down': p => cascade(p, 40).project };
for (const [name, tool] of Object.entries(TOOLS)) it(`${name}: the design is on what was made, and comes off again`, () => {
  for (const id of ['hollow', 'shadow']) {
    const p0 = font(); const want = step(p0, tool); const on = put(p0, id); expect(designedCount(on).stale).toBe(0); const q = step(on, tool); const off = drop(q, id);
    expect(want.glyphs.some((g, i) => g.contours !== p0.glyphs[i].contours)).toBe(true); expect(designedCount(q)).toEqual(designedCount(on));
    want.glyphs.forEach((g, i) => { if (g.contours.length) expect([g.name, off.glyphs[i].advance, inkOff(off.glyphs[i].contours, g.contours) < 0.003]).toEqual([g.name, g.advance, true]); });
  }
});
it('and the joins do meet under the design', () => { const q = step(put(font(), 'hollow'), p => fixJoins(p, 'joined').project); expect(checkJoins(drop(q, 'hollow'), 'joined').rows.filter(x => x.kind !== 'angle')).toEqual([]); });
