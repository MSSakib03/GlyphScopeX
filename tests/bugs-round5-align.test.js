// One align rule for the bar over the drawing and the panel beside it; a change that changes nothing is no step
import { describe, it, expect } from 'vitest';
import { alignChosen } from '../src/fontlab/engine/canvasOps.js';
import { setMeta } from '../src/fontlab/engine/source.js';

const box = (x, y, w, h) => [[x, y], [x, y + h], [x + w, y + h], [x + w, y]].map(([a, b]) => ({ x: a, y: b, on: true }));
const all = (cs, ...cis) => new Set(cis.flatMap(ci => cs[ci].map((_, pi) => `${ci}:${pi}`)));
const p = { os2: { sCapHeight: 700 }, hhea: { ascender: 800 } }; const g = { advance: 600 };
const lefts = cs => cs.map(c => Math.min(...c.map(q => q.x))); const wide = cs => cs.map(c => Math.max(...c.map(q => q.x)) - Math.min(...c.map(q => q.x)));

describe('align buttons', () => {
  const cs = [box(100, 0, 50, 700), box(300, 100, 80, 80)];
  it('move one whole shape to the edge of the glyph and keep its form', () => {
    const { run } = alignChosen(p, g, cs, all(cs, 0), 'left');
    expect(lefts(run(cs))).toEqual([0, 300]); expect(wide(run(cs))).toEqual([50, 80]);
  });
  it('line up several whole shapes with each other', () => {
    const { run } = alignChosen(p, g, cs, all(cs, 0, 1), 'left');
    expect(lefts(run(cs))).toEqual([100, 100]); expect(wide(run(cs))).toEqual([50, 80]);
  });
  it('line up points when not the whole shape is chosen, also in two shapes', () => {
    const { label, run } = alignChosen(p, g, cs, new Set(['0:0', '1:0']), 'left');
    expect(label).toBe('Aligned points'); expect(run(cs)[1][0].x).toBe(100); expect(run(cs)[1][1].x).toBe(300);
  });
});

it('setting what is there already gives the same project back', () => {
  const q = { glyphs: [{ name: 'a' }, { name: 'b', meta: { flag: 2 } }] };
  expect(setMeta(q, [0], { flag: undefined })).toBe(q);
  expect(setMeta(q, [1], { flag: 2 })).toBe(q);
  expect(setMeta(q, [0, 1], { flag: 2 }).glyphs[0].meta.flag).toBe(2);
});
