import { describe, it, expect } from 'vitest';
import { layersOf, addLayer, hideShapes, hiddenShapes, shownContours, pickable, setContoursOfLayer, moveLayer, duplicateLayer, mergeLayers, flattenLayers, exportContours, onGlyph, layerOfStep, followLayers } from '../src/fontlab/engine/layers.js';
import { mendLayers } from '../src/fontlab/engine/source.js';
import { setOutline, transformGlyphs } from '../src/fontlab/engine/edits.js';
import { inSight, outOfSight, pastHidden, shownSet, pickSet, keysIn } from '../src/studio/layerEdit.js';

// Shapes of a drawing layer hidden one by one: out of sight and out of reach of the tools, still in the font.

const box = (x, w = 100) => [{ x, y: 0, on: true }, { x: x + w, y: 0, on: true }, { x: x + w, y: 100, on: true }, { x, y: 100, on: true }];
const B = [0, 1, 2, 3, 4].map(i => box(i * 200, 100 + i));
const glyph = (contours) => ({ name: 'a', unicodes: [97], advance: 600, contours, components: [] });
const ink = (g) => layersOf(g).filter(l => l.kind === 'ink');
const hid = (g) => hiddenShapes(g).map(i => g.contours[i][0].x);
const one = () => hideShapes(glyph(B.slice(0, 3)), 'i1', [1]);

describe('shapes hidden one by one', () => {
  it('a hidden shape is neither shown nor held, and stays in the font', () => {
    const g = one(); expect(ink(g)[0].hid).toEqual([1]); expect(shownContours(g)).toEqual([0, 2]); expect(pickable(g)).toEqual([0, 2]);
    expect(exportContours(g)).toBe(g.contours); expect([...shownSet(g)]).toEqual([0, 2]); expect([...keysIn(g.contours, pickSet(g))].every(k => !k.startsWith('1:'))).toBe(true);
  });
  it('shown again, the letter is saved as if nothing had been', () => {
    const was = glyph(B.slice(0, 3)); const back = hideShapes(hideShapes(was, 'i1', [1]), 'i1', [1], false); expect(back.meta).toBeUndefined(); expect(back.contours).toBe(was.contours);
    expect(hiddenShapes(hideShapes(hideShapes(was, 'i1', null), 'i1', null, false))).toEqual([]); expect(hideShapes(was, 'i1', null).meta.layers.find(l => l.kind === 'ink').hid).toEqual([0, 1, 2]);
  });
  it('it is followed when shapes are ordered anew, added, removed or changed in the layer', () => {
    const g = one(); const set = (cs) => setContoursOfLayer(g, 'i1', cs); const [a, b, c] = g.contours;
    expect(hid(set([b, a, c]))).toEqual([200]); expect(ink(set([b, a, c]))[0].hid).toEqual([0]);
    expect(ink(set([b, c]))[0].hid).toEqual([0]); expect(ink(set([a, c]))[0].hid).toEqual([]); expect(ink(set([a, b, c, B[4]]))[0].hid).toEqual([1]);
    expect(ink(set([a, box(210, 90), c]))[0].hid).toEqual([1]);
  });
  it('it goes along with its layer: moved, copied; and is seen again in a layer made one with another', () => {
    let g = addLayer(glyph(B.slice(0, 2)), { name: 'Top', contours: [B[2], B[3]] }); const top = ink(g)[1].id; g = hideShapes(g, top, [1]); expect(hid(g)).toEqual([600]);
    expect(hid(moveLayer(g, top, 0))).toEqual([600]); expect(hid(duplicateLayer(g, top))).toEqual([600, 600]); expect(hid(mergeLayers(g, 'i1', top))).toEqual([600]); expect(hid(flattenLayers(g))).toEqual([600]);
  });
  it('an edit that knows no layers keeps it hidden: by itself, or by its place', () => {
    const p = { upm: 1000, glyphs: [one()] }; const [a, b, c] = p.glyphs[0].contours;
    const go = (contours) => followLayers(p, setOutline(p, 0, { contours })).glyphs[0];
    expect(ink(go([c, b, a]))[0].hid).toEqual([1]); expect(ink(go([b, a, c]))[0].hid).toEqual([0]); expect(ink(go([a, c]))[0].hid).toEqual([]); expect(ink(go([a, B[4], b, c]))[0].hid).toEqual([2]);
    expect(ink(followLayers(p, transformGlyphs(p, [0], () => ({ dx: 50 }))).glyphs[0])[0].hid).toEqual([1]);
  });
  it('the tools are given only what can be seen, and the hidden shapes come back untouched', () => {
    const g = one(); const hidden = outOfSight(g); const [a, b, c] = g.contours; expect(outOfSight(glyph(B))).toBeNull(); expect(inSight(g.contours, hidden)).toEqual([a, c]); expect(inSight(B, null)).toBe(B);
    let given = null; const erase = (cs, open) => { given = cs; return { contours: [cs[0]], open, changed: true }; };
    expect(pastHidden(erase, hidden, true)(g.contours, []).contours).toEqual([a, b]); expect(given).toEqual([a, c]);
    expect(pastHidden(cs => [...cs, B[4]], hidden)(g.contours)).toEqual([a, c, B[4], b]); expect(pastHidden(cs => cs, hidden)(g.contours)).toBe(g.contours); expect(pastHidden(() => null, hidden, true)(g.contours, [])).toBeNull();
    const p = { upm: 1000, glyphs: [g] }; const q = onGlyph(p, 0, x => setContoursOfLayer(x, 'i1', pastHidden(cs => [...cs, B[4]], hidden)(x.contours))); expect(hid(q.glyphs[0])).toEqual([200]);
  });
  it('the history names the layer, and a damaged list of numbers does no harm', () => {
    const p = { glyphs: [glyph(B.slice(0, 3))] }; expect(layerOfStep(p, { glyphs: [one()] }, 0)).toBe('i1');
    const bad = { ...glyph(B.slice(0, 2)), meta: { layers: [{ id: 'i1', kind: 'ink', name: 'Drawing', n: 2, hid: [7, -1, 'x', 1, 1] }] } }; expect(ink(bad)[0].hid).toEqual([1]); expect(mendLayers(bad.meta.layers, 2)).toBe(bad.meta.layers);
    expect(ink({ ...bad, meta: { layers: [{ ...bad.meta.layers[0], hid: 'all' }] } })[0].hid).toEqual([]);
  });
});
