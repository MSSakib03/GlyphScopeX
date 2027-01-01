// Kerning down the line in a variable font: where it varies from style to style, the column of the Studio has it too.
import { beforeAll, describe, expect, it } from 'vitest';
import * as opentype from 'opentype.js';
import { METRIC_PRESETS, createFont } from '../src/fontlab/engine/newFont.js';
import { compileProject } from '../src/fontlab/engine/project.js';
import { addMaster, buildFromMasters } from '../src/fontlab/engine/masters.js';
import { setUpDownPair } from '../src/fontlab/engine/vertical.js';
import { getHarfBuzz, layoutColumn } from '../src/utils/hb.js';

const parseCff = (b) => opentype.parse(b); const box = [[100, 0], [500, 0], [500, 500], [100, 500]].map(([x, y]) => ({ x, y, on: true }));
let hb; let font;
beforeAll(async () => {
  hb = await getHarfBuzz(); const p = await createFont({ family: 'F', upm: 1000, metrics: METRIC_PRESETS.latin, cps: [0x4E00, 0x53E3], opentype, parseCff });
  font = { ...p, glyphs: p.glyphs.map((g, i) => (i && g.unicodes.length ? { ...g, advance: 1000, contours: [box] } : g)) };
});

describe('a variable font', () => {
  it('stands in a column with the kerning its default style has', () => {
    const [a, b] = [0x4E00, 0x53E3].map(c => font.glyphs.find(g => g.unicodes.includes(c)).name); const height = (p) => Math.round(layoutColumn(hb, compileProject(p), '一口', { fontSize: 1000 }).height);
    const light = setUpDownPair(font, a, b, -100); const two = (source) => buildFromMasters(addMaster(light, { name: 'Bold', location: { wght: 700 }, source, axis: { tag: 'wght', default: 400 } }).project).project;
    expect(height(light)).toBe(1900); expect(height(two(light))).toBe(1900); expect(height(two(setUpDownPair(font, a, b, -240)))).toBe(1900);
  });
});
