import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { createFont } from '../src/fontlab/engine/newFont.js';
import { setOutline } from '../src/fontlab/engine/edits.js';
import { resolveContours } from '../src/fontlab/engine/project.js';
import { kernGroupOf } from '../src/fontlab/engine/source.js';
import { groupBySides, sideProfile } from '../src/fontlab/engine/kernGroups.js';
import { scriptOf, SCRIPT_BY_ID } from '../src/fontlab/engine/scripts.js';

const parseCff = (x) => opentype.parse(x);
const rect = (x0, y0, x1, y1) => [{ x: x0, y: y0, on: true }, { x: x0, y: y1, on: true }, { x: x1, y: y1, on: true }, { x: x1, y: y0, on: true }];
const opts = { scriptOf, rtl: (id) => SCRIPT_BY_ID[id]?.dir === 'rtl', resolve: resolveContours, bottom: -200, top: 800 };

const font = async () => {
  let p = await createFont({ family: 'Sides', upm: 1000, metrics: { ascender: 800, descender: -200, lineGap: 0, xHeight: 500, capHeight: 700, winAscent: 800, winDescent: 200 }, cps: [...'HINOب'].map(c => c.codePointAt(0)).concat(0x062A), opentype, parseCff });
  const at = (ch) => p.glyphs.findIndex(g => g.unicodes.includes(ch.codePointAt(0)));
  const draw = (ch, contours, advance = 600) => { const i = at(ch); p = setOutline(p, i, { contours }); p.glyphs[i] = { ...p.glyphs[i], advance }; };
  draw('H', [rect(60, 0, 140, 700), rect(460, 0, 540, 700), rect(140, 320, 460, 380)]);
  draw('I', [rect(60, 0, 140, 700)], 200);
  draw('N', [rect(60, 0, 140, 700), rect(460, 0, 540, 700), rect(140, 600, 460, 700)]);
  // round: the ink comes nearer the edge in the middle than at the top and bottom
  draw('O', [[{ x: 300, y: 0, on: true }, { x: 40, y: 350, on: true }, { x: 300, y: 700, on: true }, { x: 560, y: 350, on: true }]]);
  // two Arabic letters with the same body, a dot below or above (a beh and a teh)
  draw('ب', [rect(40, 0, 560, 120), rect(280, -150, 330, -100)]);
  draw('\u062A', [rect(40, 0, 560, 120), rect(250, 200, 360, 250)]);
  return { p, at };
};

describe('kerning groups by the shape of the sides', () => {
  it('measures how far the ink is from each edge', () => {
    const { left, right } = sideProfile([rect(60, 0, 140, 700)], 200, { bottom: 0, top: 800, bands: 8 });
    expect(left.slice(0, 7)).toEqual(new Array(7).fill(60));
    expect(right[0]).toBe(60);
    expect(left[7]).toBe(null);
  });

  it('groups stems with stems, leaves rounds alone, and works in Arabic too', async () => {
    const { p } = await font();
    const { project: q, groups } = groupBySides(p, opts);
    const H = 'H'; const nm = (ch) => p.glyphs.find(g => g.unicodes.includes(ch.codePointAt(0))).name;
    // H, I and N have the same straight left side (the right of a pair: kern2)
    expect(kernGroupOf(q, nm('I'), 'right')).toBe(kernGroupOf(q, nm('H'), 'right'));
    expect(kernGroupOf(q, nm('N'), 'right')).toBe(kernGroupOf(q, nm(H), 'right'));
    expect(kernGroupOf(q, nm('O'), 'right')).toBe('');
    // ب and ت share both sides
    expect(kernGroupOf(q, nm('ب'), 'left')).toBeTruthy();
    expect(kernGroupOf(q, nm('\u062A'), 'left')).toBe(kernGroupOf(q, nm('ب'), 'left'));
    // the Arabic group never takes Latin letters
    expect(kernGroupOf(q, nm('H'), 'left')).not.toBe(kernGroupOf(q, nm('ب'), 'left'));
    expect(groups).toBeGreaterThanOrEqual(3);
  });

  it('keeps a group the designer made', async () => {
    const { p } = await font();
    const { setKernGroup } = await import('../src/fontlab/engine/source.js');
    const nmI = p.glyphs.find(g => g.unicodes.includes(0x49)).name;
    const mine = setKernGroup(p, nmI, 'right', 'mine');
    const { project: q } = groupBySides(mine, opts);
    expect(kernGroupOf(q, nmI, 'right')).toBe('mine');
  });
});
