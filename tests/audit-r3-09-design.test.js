// Third round of the deep audit: what a tool makes of letters while a design is on is made of the letters as drawn, so the design is in it once,
// goes off again with "As drawn", and the made glyph still counts as made.
import { it, expect, beforeAll } from 'vitest';
import { FONTS } from './designs-hand.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { dropDesign, useDesign as putDesign } from '../src/fontlab/engine/designs.js';
import { exactBounds } from '../src/fontlab/engine/outline.js';
import { makeForms, makeWordForms } from '../src/fontlab/engine/variants.js';
import { cursiveForms } from '../src/fontlab/engine/cursive.js';
import { fiveFromTwo } from '../src/fontlab/engine/twice.js';
import { makeSmallCaps, makeFigures } from '../src/fontlab/engine/generators.js';
import { addInkAxis } from '../src/fontlab/engine/inkAxis.js';
import { startForms } from '../src/fontlab/engine/joining.js';
import { makeKashida } from '../src/fontlab/engine/joins.js';
import { beginLetter } from '../src/fontlab/engine/beginFrom.js';
import { drawnState } from '../src/fontlab/engine/counts.js';
beforeAll(async () => { await loadPathOps(); });
const whole = (p) => ({ names: [], raw: {}, ...p });
const slant = (p, angle) => followAll(p, putDesign(p, 'slant', { angle }).project);
const same = (a, b) => { const out = []; for (let i = 0; i < Math.max(a.glyphs.length, b.glyphs.length); i++) { const x = a.glyphs[i]; const y = b.glyphs[i]; const k = (g) => JSON.stringify([g?.contours.map(c => c.map(q => [q.x, q.y])), g?.advance, Object.entries(g?.meta?.masters || {}).map(([n, m]) => [n, m.contours.map(c => c.map(q => [q.x, q.y])), m.advance])]); if (k(x) !== k(y)) out.push(x?.name || y?.name); } return out; };
const blank = (cp) => ({ name: `u${cp}`, unicodes: [cp], advance: 500, contours: [], components: [] });
const add = (p, ...gs) => ({ ...p, glyphs: [...p.glyphs, ...gs] });
const comp = (name, cp, glyph) => ({ name, unicodes: [cp], advance: 600, contours: [], components: [{ glyph, a: 1, b: 0, c: 0, d: 1, dx: 0, dy: 0 }] });
const T = {
  forms: ['Latn', p => makeForms(p, [1, 2], {}).project], words: ['Latn', p => makeWordForms(p, [1, 6], 'end').project, p => add(p, comp('nn', 0xF1, 1))],
  cursive: ['Latn', p => cursiveForms(p, [1, 2], { height: 60, thick: 60 }).project], caps: ['Latn', p => makeSmallCaps(p).project],
  axis: ['Latn', p => addInkAxis(p, 'flourish').project], start: ['Arab', p => startForms(p, [0x628], { height: 60, thick: 80 }).project, p => add(p)],
  kashida: ['Arab', p => makeKashida(startForms(p, [0x628], { height: 60, thick: 80 }).project).project], begin: ['Latn', p => beginLetter(p, 'h').project, p => add(p, blank(0x68))],
  two: ['Latn', p => fiveFromTwo(p, [1]).project, p => add(p, { ...p.glyphs[1], name: 'uni006E.var1', unicodes: [], meta: undefined, contours: p.glyphs[1].contours.map(c => c.map(q => ({ ...q, x: Math.round(q.x * 1.1) }))) })],
};
for (const [n, [f, tool, prep = p => p]] of Object.entries(T)) it(n, () => {
  const p = prep(whole(FONTS[f]())); const run = (x) => followAll(x, tool(x));
  const late = run(slant(p, 10)); const early = slant(run(p), 10); const drop = (x) => followAll(x, dropDesign(x, 'slant').project);
  expect(same(late, early)).toEqual([]); expect(same(drop(late), run(p))).toEqual([]); expect(same(slant(late, 15), slant(run(p), 15))).toEqual([]);
  expect(late.glyphs.map((g, i) => drawnState(late, i))).toEqual(run(p).glyphs.map((g, i) => drawnState(run(p), i)));
});
