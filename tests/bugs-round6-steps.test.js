// A command that changes nothing gives the same project back, so it is no undo step and Redo stays
import { beforeAll, describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { createFont } from '../src/fontlab/engine/newFont.js';
import { setOutline, setSpacing } from '../src/fontlab/engine/edits.js';
import { placeMarks } from '../src/fontlab/engine/anchors.js';
import { autoSides } from '../src/fontlab/engine/autoSides.js';
import { inkBounds } from '../src/fontlab/engine/project.js';

const on = (x, y) => ({ x, y, on: true }); const off = (x, y) => ({ x, y, on: false, cubic: true });
const box = (x, y, w, h) => [on(x, y), on(x, y + h), on(x + w, y + h), on(x + w, y)];
describe('steps that change nothing', () => {
  let p; let n; let o; let mark;
  beforeAll(async () => {
    p = await createFont({ family: 'T', cps: [0x6E, 0x6F, 0x301], opentype, metrics: { ascender: 800, descender: -200, lineGap: 0, xHeight: 500, capHeight: 700 } });
    [n, o, mark] = [0x6E, 0x6F, 0x301].map(cp => p.glyphs.findIndex(g => g.unicodes.includes(cp)));
    p = setOutline(p, n, { contours: [box(60, 0, 300, 500)] });
    p = setOutline(p, o, { contours: [[on(100, 0), off(33, 101), off(33, 399), on(100, 500), on(303, 500), on(303, 0)]] });
    p = setOutline(p, mark, { contours: [box(0, 560, 80, 100)] });
  });
  it('sides and width that are there already', () => {
    const q = setSpacing(p, o, { lsb: 40, rsb: 30 });
    expect(setSpacing(q, o, { lsb: 40, rsb: 30 })).toBe(q);
    expect(setSpacing(q, o, { advance: q.glyphs[o].advance })).toBe(q);
  });
  it('a letter centred again keeps its width and its place', () => {
    const centre = (q) => { const b = inkBounds(q, o); const w = q.glyphs[o].advance; return setSpacing(q, o, { lsb: Math.round((w - (b.xMax - b.xMin)) / 2), advance: w }); };
    const once = centre(setSpacing(p, o, { lsb: 10, advance: 600 }));
    expect(once.glyphs[o].advance).toBe(600); expect(centre(once)).toBe(once);
  });
  it('marks and spacing worked out twice', () => {
    const m = placeMarks(p, ['Latn']).project; expect(m).not.toBe(p); expect(placeMarks(m, ['Latn']).project).toBe(m);
    const s = autoSides(m, [o]).project; expect(autoSides(s, [o]).project).toBe(s);
  });
});
