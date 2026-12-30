// Fourth round of the deep audit: layers merged down, and a long walk through everything that can be done with layers.
import { describe, it, expect, beforeAll } from 'vitest';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { inkOff } from '../src/fontlab/engine/conjunctBuilder.js';
import { addLayer, copyLayerFromMaster, duplicateLayer, hideShapes, inkOf, layersOf, lockShapes, mergeLayers, moveLayer, removeLayer, sendToSketch, setContoursOfLayer, setLayer, useAsInk as sketchToInk } from '../src/fontlab/engine/layers.js';
import { layerOps, shippedContours } from '../src/fontlab/engine/layerOps.js';
import { mergeNote } from '../src/studio/layerEdit.js';

beforeAll(async () => { await loadPathOps(); });
const box = (x0, y0, x1, y1) => [[x0, y0], [x0, y1], [x1, y1], [x1, y0]].map(([x, y]) => ({ x, y, on: true }));
const letter = (...layers) => { let g = { name: 'a', unicodes: [97], advance: 600, contours: [box(0, 0, 100, 400)], components: [] }; layers.forEach(([contours, patch]) => { g = addLayer(g, { kind: 'ink', contours }); g = setLayer(g, inks(g).at(-1).id, patch || {}); }); return g; };
const inks = (g) => layersOf(g).filter(l => l.kind === 'ink');
const down = (g) => { const [b, l] = inks(g).slice(-2); return mergeLayers(g, l.id, b.id, layerOps()); };

describe('a layer merged into the one below it', () => {
  const told = (g) => { const [b, l] = inks(g).slice(-2); const q = down(g); expect(inks(q)).toHaveLength(inks(g).length - 1); const a = shippedContours(g); const z = shippedContours(q); const same = !a.length && !z.length ? true : a.length && z.length ? inkOff(a, z) < 0.001 : false; const note = mergeNote(g, l, b, q); expect([same, note === null]).toEqual([same, same]); return note; };
  it('goes on as it was in the font, and nothing is said', () => {
    expect(told(letter([[box(200, 0, 300, 400)]]))).toBe(null); expect(told(letter([[box(0, 100, 100, 200)], { mode: 'cut' }]))).toBe(null); expect(told(letter([[box(0, 100, 50, 200)], { mode: 'keep' }]))).toBe(null);
    expect(told(letter([[box(200, 0, 300, 400)]], [[box(200, 100, 300, 200)], { mode: 'cut' }]))).toBe(null); // (nothing further down was cut)
    expect(told(letter([[box(200, 0, 300, 400)], { out: false }], [[box(400, 0, 500, 400)], { out: false }]))).toBe(null);
  });
  it('says so when the one below is left out of the font, or it was left out itself', () => {
    expect(told(letter([[box(200, 0, 300, 400)], { out: false }], [[box(400, 0, 500, 400)]]))).toMatch(/left out now too/); expect(told(letter([[box(200, 0, 300, 400)], { out: false }]))).toMatch(/part of the letter now/); expect(told(letter([[box(0, 100, 100, 200)], { mode: 'cut', out: false }]))).toMatch(/has changed the letter/);
  });
  it('says so when it cut, or kept, what lies further down', () => {
    expect(told(letter([[box(200, 0, 300, 400)]], [[box(0, 100, 300, 200)], { mode: 'cut' }]))).toMatch(/whole again/); expect(told(letter([[box(200, 0, 300, 400)]], [[box(0, 100, 300, 200)], { mode: 'keep' }]))).toMatch(/whole again/);
  });
});

describe('a long walk through the layers of a letter with another master', () => {
  let seed = 11; const rnd = (n) => { seed = (seed * 16807) % 2147483647; return seed % n; };
  const freeze = (x) => { if (x && typeof x === 'object' && !Object.isFrozen(x)) { Object.freeze(x); Object.values(x).forEach(freeze); } return x; };
  it('every layer keeps its own drawing in both masters, and nothing is changed in place', () => {
    for (let round = 0; round < 60; round++) {
      let k = 1; const mark = () => { k += 1; return box(k * 10, 0, k * 10 + 5, 50); }; const heavy = (c) => c.map(q => ({ ...q, y: q.y + 1000 }));
      const first = [mark(), mark()]; let g = { name: 'a', unicodes: [97], advance: 600, contours: first, components: [], meta: { masters: { Bold: { contours: first.map(heavy), advance: 600 } } } };
      // the same kept by hand: layer id → its shapes, each { c, b, hid, fix }
      let model = [{ id: inks(g)[0].id, list: first.map(c => ({ c, b: heavy(c) })) }]; const at = (id) => model.findIndex(l => l.id === id);
      for (let i = 0; i < 40; i++) {
        freeze(g); const list = inks(g); const l = list[rnd(list.length)]; const m = model[at(l.id)]; const what = rnd(11); let q = g;
        if (what === 0) { const c = mark(); q = addLayer(g, { kind: 'ink', contours: [c] }); model.push({ id: inks(q).at(-1).id, list: [{ c, b: c }] }); }
        else if (what === 1) { q = removeLayer(g, l.id); if (model.length === 1) m.list = []; else model = model.filter(x => x !== m); }
        else if (what === 2) { q = duplicateLayer(g, l.id); const id = inks(q).find(x => at(x.id) < 0).id; model.splice(at(l.id) + 1, 0, { id, list: m.list.map(x => ({ ...x })) }); }
        else if (what === 3) { const all = layersOf(g); q = moveLayer(g, l.id, rnd(all.length)); model = inks(q).map(x => model[at(x.id)]); }
        else if (what === 4) { const c = mark(); q = setContoursOfLayer(g, l.id, [...inkOf(g, l.id), c]); m.list.push({ c, b: c }); }
        else if (what === 5) { const b = mark(); q = setContoursOfLayer(g, l.id, [...inkOf(g, l.id, { master: 'Bold' }), b], { master: 'Bold' }); m.list.push({ c: b, b }); }
        else if (what === 6 && m.list.length) { const j = rnd(m.list.length); q = setContoursOfLayer(g, l.id, inkOf(g, l.id).filter((_, z) => z !== j)); m.list.splice(j, 1); }
        else if (what === 7 && m.list.length) { const j = rnd(m.list.length); const b = heavy(m.list[j].b); q = setContoursOfLayer(g, l.id, inkOf(g, l.id, { master: 'Bold' }).map((c, z) => (z === j ? b : c)), { master: 'Bold' }); m.list[j] = { ...m.list[j], b }; }
        else if (what === 8 && m.list.length) { const j = rnd(m.list.length); const on = !!rnd(2); const key = rnd(2) ? 'hid' : 'fix'; q = (key === 'hid' ? hideShapes : lockShapes)(g, l.id, [j], on); m.list[j] = { ...m.list[j], [key]: on }; }
        else if (what === 9) { q = copyLayerFromMaster({ upm: 1000, glyphs: [g] }, 0, l.id, 'Bold').glyphs[0]; m.list = m.list.map(x => ({ ...x, c: x.b })); }
        else if (what === 10 && model.length > 1 && m.list.length) { const s = sendToSketch(g, l.id); const id = layersOf(s).find(x => x.kind === 'sketch').id; q = sketchToInk(s, id); const back = inks(q).find(x => at(x.id) < 0) || inks(q).find(x => x.id === l.id); model = inks(q).map(x => (x.id === back.id ? { id: back.id, list: m.list.map(y => ({ c: y.c, b: y.c })) } : model[at(x.id)])); }
        g = q; const say = [round, i, what]; const now = inks(g);
        expect([say, now.map(x => x.id)]).toEqual([say, model.map(x => x.id)]);
        now.forEach((x, z) => { expect([say, inkOf(g, x.id)]).toEqual([say, model[z].list.map(y => y.c)]); expect([say, inkOf(g, x.id, { master: 'Bold' })]).toEqual([say, model[z].list.map(y => y.b)]); expect([say, x.hid, x.fix]).toEqual([say, ...['hid', 'fix'].map(key => model[z].list.flatMap((y, j) => (y[key] ? [j] : [])))]); });
        expect(g.contours).toHaveLength(now.reduce((n, x) => n + x.n, 0)); expect(g.meta.masters.Bold.contours).toHaveLength(g.contours.length);
      }
    }
  });
});
