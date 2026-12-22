import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { createFont } from '../src/fontlab/engine/newFont.js';
import { setOutline } from '../src/fontlab/engine/edits.js';
import { resolveContours } from '../src/fontlab/engine/project.js';
import { kernFor } from '../src/fontlab/engine/kerning.js';
import { autoKernValues, applyAutoKern } from '../src/fontlab/engine/autoKern.js';

const rect = (x0, y0, x1, y1) => [{ x: x0, y: y0, on: true }, { x: x0, y: y1, on: true }, { x: x1, y: y1, on: true }, { x: x1, y: y0, on: true }];
const tri = (pts) => pts.map(([x, y]) => ({ x, y, on: true }));

const font = async () => {
  let p = await createFont({ family: 'Kern', upm: 1000, metrics: { ascender: 800, descender: -200, lineGap: 0, xHeight: 500, capHeight: 700, winAscent: 800, winDescent: 200 }, cps: [...'HAVT'].map(c => c.codePointAt(0)), opentype, parseCff: (x) => opentype.parse(x) });
  const at = (ch) => p.glyphs.findIndex(g => g.unicodes.includes(ch.codePointAt(0)));
  const draw = (ch, contours, advance) => { const i = at(ch); p = setOutline(p, i, { contours }); p.glyphs[i] = { ...p.glyphs[i], advance }; };
  draw('H', [rect(60, 0, 140, 700), rect(460, 0, 540, 700), rect(140, 320, 460, 380)], 600);
  draw('A', [tri([[20, 0], [300, 700], [580, 0]])], 600);
  draw('V', [tri([[20, 700], [580, 700], [300, 0]])], 600);
  draw('T', [rect(20, 620, 580, 700), rect(260, 0, 340, 620)], 600);
  return { p, at };
};

describe('kerning from the shapes', () => {
  it('pulls diagonals together and leaves straight pairs alone', async () => {
    const { p, at } = await font();
    const opts = { resolve: resolveContours, bottom: -200, top: 800, reference: [at('H'), at('H')] };
    const vals = autoKernValues(p, [[at('A'), at('V')], [at('H'), at('H')], [at('T'), at('A')], [at('V'), at('A')]], opts);
    const v = (a, b) => vals.find(x => x.left === at(a) && x.right === at(b))?.value ?? 0;
    expect(v('A', 'V')).toBeLessThan(-50);
    expect(v('V', 'A')).toBeLessThan(-50);
    expect(v('T', 'A')).toBeLessThan(0);
    expect(v('H', 'H')).toBe(0);
    const q = applyAutoKern(p, vals);
    expect(kernFor(q, p.glyphs[at('A')].name, p.glyphs[at('V')].name).value).toBe(v('A', 'V'));
  });
  it('reads a right-to-left pair from right to left', async () => {
    const { p, at } = await font();
    const ltr = autoKernValues(p, [[at('A'), at('V')]], { resolve: resolveContours, bottom: -200, top: 800, target: 120 });
    const rtl = autoKernValues(p, [[at('V'), at('A')]], { resolve: resolveContours, bottom: -200, top: 800, target: 120, rtl: () => true });
    expect(rtl[0].value).toBe(ltr[0].value);
  });
});
