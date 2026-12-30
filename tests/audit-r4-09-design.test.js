// Fourth round of the deep audit: headline styles on letters drawn in layers, and with the designs that hollow a letter or put something beside it.
import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'fs';
import { FONTS } from './designs-hand.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { headedBase, drawnOf, headlineTrial, setHeadline } from '../src/fontlab/engine/headStyle.js';
import { addLayer, layersOf, setLayer } from '../src/fontlab/engine/layers.js';
import { shippedContours } from '../src/fontlab/engine/layerOps.js';
import { addMaster, sameShape } from '../src/fontlab/engine/masters.js';
import { replaceGlyphs, setSpacing } from '../src/fontlab/engine/edits.js';
import { inkOff, makeConjuncts } from '../src/fontlab/engine/conjunctBuilder.js';
import { dropDesign, useDesign as putDesign } from '../src/fontlab/engine/designs.js';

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

describe('a headline style, and a conjunct, with a design that hollows a letter or puts something beside it', () => {
  const bare = (g) => ({ ...g, meta: undefined });
  const font = (bold) => { let p = { names: [], raw: {}, ...FONTS.Beng() }; p = { ...p, glyphs: [...p.glyphs.slice(0, 4), { name: 'uni09CD', unicodes: [0x9CD], advance: 0, contours: [], components: [] }] }; if (bold) p = addMaster(p, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }).project; return step(p, x => makeConjuncts(x, ['ন্ব', 'ক্ত']).project); };
  const put = (p, id) => step(p, x => putDesign(x, id, {}).project); const drop = (p, id) => step(p, x => dropDesign(x, id).project);
  /** The letters as they are, as if they had been drawn so. */
  const flat = (p) => ({ ...p, glyphs: p.glyphs.map(bare) });
  const all = (a, b, most) => a.glyphs.forEach((g, i) => { if (g.contours.length) expect([g.name, inkOff(g.contours, b.glyphs[i].contours) < most, inkOff(g.contours, b.glyphs[i].contours)]).toEqual([g.name, true, expect.any(Number)]); });
  for (const id of ['hollow', 'inline', 'shadow']) {
    it(`${id}: a conjunct is built from the letters and then gets the design, as they did`, () => { const p = font(); all(put(p, id), put(flat(p), id), 0.02); });
    for (const how of ['none', 'double', 'wavy', 'broken', 'weight']) it(`${id}: ${how} is put on the letter, and the design on that, whichever came first`, () => {
      const p = font(); const want = put(flat(style(p, how)), id); const one = style(put(p, id), how); const two = put(style(p, how), id); all(one, want, 0.03); all(two, one, 0.001);
      const trial = headlineTrial(drawnOf(put(p, id))); drawnOf(put(p, id)).glyphs.forEach((g, i) => { if (g.contours.length && !g.meta.conjunct) expect(inkOff(trial(g, { style: how, amount: 40 }), one.glyphs[i].contours)).toBeLessThan(0.001); });
      // either goes, and the other is as it was
      all(style(one, 'plain'), put(p, id), 0.001); all(drop(one, id), style(p, how), 0.001);
    });
  }
  // The conjunct named here stops varying: with the points of the main master it would lie 13 to 14 units off at some place (more than 10 is seen), so it keeps what the design draws there and the page counts it (audit-r4-09-varying).
  it('in every master, and they go on fitting each other but for those that cannot', () => {
    const p = step(font(true), x => ({ ...x, glyphs: x.glyphs.map(g => (g.meta?.masters?.Bold && !g.meta.conjunct ? { ...g, meta: { ...g.meta, masters: { Bold: { ...g.meta.masters.Bold, contours: g.contours.map(c => c.map(q => ({ ...q, y: Math.round(q.y * 1.1) }))) } } } } : g)) }));
    const there = (q) => ({ ...q, glyphs: q.glyphs.map(g => (g.meta?.masters?.Bold ? { ...bare(g), contours: g.meta.masters.Bold.contours, advance: g.meta.masters.Bold.advance } : bare(g))) });
    for (const id of ['hollow', 'shadow']) for (const how of ['plain', 'double', 'none']) {
      const q = style(put(p, id), how); const want = put(there(style(p, how)), id);
      const stop = q.glyphs.filter(g => g.contours.length && !sameShape(g.contours, g.meta.masters.Bold.contours)).map(g => g.name); expect([id, how, stop]).toEqual([id, how, id === 'shadow' ? [] : ['uni09A8_uni09AC']]);
      all(there(q), want, 0.06);
    }
  });
  it('a letter that is drawn on by hand stays as it was drawn', () => {
    const p = style(put(font(), 'hollow'), 'double'); const g = p.glyphs[1]; const more = box(200, 100, 260, 160); const q = onA(p, 1, x => ({ ...x, contours: [...x.contours, more] })); expect(q.glyphs[1].contours).toEqual([...g.contours, more]);
    const r = step(q, x => setSpacing(x, 1, { lsb: 100 })); expect(inkOff(r.glyphs[1].contours.map(c => c.map(pt => ({ ...pt }))), q.glyphs[1].contours.map(c => c.map(pt => ({ ...pt, x: pt.x + r.glyphs[1].contours[0][0].x - q.glyphs[1].contours[0][0].x }))))).toBeLessThan(0.001);
  });
  it('a project saved when the style was put on the hollow letter opens as it was, and is made anew when one asks for it', () => {
    const saved = JSON.parse(fs.readFileSync(new URL('./hollow-headline.json', import.meta.url), 'utf8'));
    Object.entries(saved).forEach(([id, p]) => {
      const looks = (q) => q.glyphs.map(g => [g.contours, g.advance, g.meta?.masters]);
      // something else is changed: no letter moves
      const more = step(p, x => ({ ...x, glyphs: [...x.glyphs, { name: 'uni09B2', unicodes: [0x9B2], advance: 500, contours: [box(100, 0, 200, 500)], components: [], edited: true }] })); expect(looks({ glyphs: more.glyphs.slice(0, p.glyphs.length) })).toEqual(looks(p));
      const wide = step(p, x => setSpacing(x, 1, { rsb: 90 })); expect(looks({ glyphs: wide.glyphs.slice(2, 4) })).toEqual(looks({ glyphs: p.glyphs.slice(2, 4) }));
      // both go: the letters as they were drawn. Put on again: as in a new project
      const plain = drop(style(p, 'plain'), id); const fresh = font(); [1, 2].forEach(i => expect(inkOff(plain.glyphs[i].contours, fresh.glyphs[i].contours)).toBeLessThan(0.001));
      const again = style(style(p, 'plain'), 'double'); const want = put(flat(style(fresh, 'double')), id); [1, 2].forEach(i => expect(inkOff(again.glyphs[i].contours, want.glyphs[i].contours)).toBeLessThan(0.03));
      // (a letter with another width gets its line again, as it always did: by now the whole line)
      expect(inkOff(wide.glyphs[1].contours, again.glyphs[1].contours)).toBeLessThan(0.05);
    });
  });
});
