// Fourth round of the deep audit: headline styles on letters drawn in layers, and with the designs that hollow a letter or put something beside it.
import { describe, it, expect, beforeAll } from 'vitest';
import { FONTS } from './designs-hand.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { headedBase, drawnOf, setHeadline } from '../src/fontlab/engine/headStyle.js';
import { addLayer, layersOf, setLayer } from '../src/fontlab/engine/layers.js';
import { shippedContours } from '../src/fontlab/engine/layerOps.js';
import { addMaster } from '../src/fontlab/engine/masters.js';
import { replaceGlyphs, setSpacing } from '../src/fontlab/engine/edits.js';
import { inkOff, makeConjuncts } from '../src/fontlab/engine/conjunctBuilder.js';

beforeAll(async () => { await loadPathOps(); });
const box = (x0, y0, x1, y1) => [[x0, y0], [x0, y1], [x1, y1], [x1, y0]].map(([x, y]) => ({ x, y, on: true }));
const step = (p, fn) => followAll(p, fn(p));
const style = (p, how, amount = 40) => step(p, x => setHeadline(x, { style: how, amount }).project);
const onA = (p, gid, fn) => step(p, x => replaceGlyphs(x, new Map([[gid, fn(x.glyphs[gid])]])));
const top = (g) => layersOf(g).filter(l => l.kind === 'ink').at(-1).id;
const inks = (g) => layersOf(g).filter(l => l.kind === 'ink');

describe('a layer drawn while a headline style is on, then cut out or left out', () => {
  const HALANT = 0x9CD;
  const font = (bold) => { let p = { names: [], raw: {}, ...FONTS.Beng() }; p = { ...p, glyphs: [...p.glyphs, { name: 'uni09CD', unicodes: [HALANT], advance: 0, contours: [], components: [] }] }; if (bold) p = addMaster(p, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }).project; return step(p, x => makeConjuncts(x, ['ন্ব']).project); };
  const conj = (p) => p.glyphs.findIndex(g => g.meta?.conjunct);
  const hole = box(150, 505, 260, 700); // (over the headline and above it)
  const low = box(445, 100, 480, 200); // (in the stem)
  for (const how of ['double', 'none', 'wavy', 'broken', 'weight']) for (const patch of [{ mode: 'cut' }, { out: false }]) for (const [where, shape] of [['stem', low], ['line', hole]]) it(`${how}, ${JSON.stringify(patch)}, in the ${where}`, () => {
    for (const bold of [false, true]) {
      const p = font(bold); const c = conj(p); expect(c).toBeGreaterThan(0);
      // (where the style makes one shape of both, the letter shows one layer, and has its two again without the style)
      const added = onA(style(p, how), 1, g => addLayer(g, { kind: 'ink', contours: [shape] })); if (inks(added.glyphs[1]).length < 2) { expect(where).toBe('line'); expect(inks(style(added, 'plain').glyphs[1]).map(l => l.n)).toEqual([p.glyphs[1].contours.length, 1]); continue; }
      const work = (q) => { q = onA(q, 1, g => addLayer(g, { kind: 'ink', contours: [shape] })); return onA(q, 1, g => setLayer(g, top(g), patch)); };
      const plain = work(p); const first = style(plain, how); const last = work(style(p, how));
      const same = (a, b, i, most = 0.02) => expect(inkOff(shippedContours(a.glyphs[i]), shippedContours(b.glyphs[i]))).toBeLessThan(most);
      same(drawnOf(last), plain, 1, 0.004); same(last, first, c); same(last, first, 1);
      const back = style(last, 'plain'); same(back, plain, 1, 0.004); same(back, plain, c, 0.004); expect(inks(back.glyphs[1]).map(l => [l.n, l.mode, l.out])).toEqual(inks(plain.glyphs[1]).map(l => [l.n, l.mode, l.out]));
      // it goes on so: the letter moves, is drawn on, and the layer is ink again
      const move = (q) => step(q, x => setSpacing(x, 1, { lsb: 60 })); same(move(last), move(first), c); same(move(last), move(first), 1);
      const more = (q) => onA(q, 1, g => (inks(g).length > 1 ? { ...g, contours: [...g.contours.slice(0, inks(g)[0].n), box(200, 50, 300, 90), ...g.contours.slice(inks(g)[0].n)], meta: { ...g.meta, layers: g.meta.layers.map(l => (l.id === inks(g)[0].id ? { ...l, n: l.n + 1 } : l)), ...(g.meta.masters && { masters: Object.fromEntries(Object.entries(g.meta.masters).map(([n, m]) => [n, { ...m, contours: [...m.contours.slice(0, inks(g)[0].n), box(200, 50, 300, 90), ...m.contours.slice(inks(g)[0].n)] }])) }) } } : g));
      if (inks(last.glyphs[1]).length > 1) { same(more(last), style(more(plain), how), 1); same(more(last), style(more(plain), how), c); }
      if (inks(last.glyphs[1]).length < 2) continue; const ink = (q) => onA(q, 1, g => setLayer(g, top(g), { mode: 'add', out: true })); same(ink(last), style(ink(plain), how), c); expect(headedBase(ink(last).glyphs[1])).toBeTruthy();
      if (bold) { const b = (q, i) => drawnOf(q).glyphs[i].meta.masters.Bold.contours.length; expect(b(last, 1)).toBe(b(plain, 1)); }
    }
  });
});
