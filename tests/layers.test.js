import { describe, it, expect } from 'vitest';
import {
  layersOf, activeRun, inkOf, layerAt, canDrawOn, shownContours, pickable, newLayers, onGlyph,
  addLayer, removeLayer, setLayer, renameLayer, moveLayer, duplicateLayer, setContoursOfLayer, copyLayerFromMaster,
  exportContours, forExport, layersNeedShapes, mergeLayers, flattenLayers, sendToSketch, useAsInk, copyLayerTo,
  followLayersIn, followLayers, layersLost, layersOfStep, layerOfStep, restoreLayer, SKETCH_OPACITY,
} from '../src/fontlab/engine/layers.js';
import { mendLayers, packContour } from '../src/fontlab/engine/source.js';
import { placedPiece, livePieces } from '../src/fontlab/engine/live.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { setOutline } from '../src/fontlab/engine/edits.js';

const box = (x, y, w = 100, h = 100) => [{ x, y, on: true }, { x: x + w, y, on: true }, { x: x + w, y: y + h, on: true }, { x, y: y + h, on: true }];
const shift = (c, dx) => c.map(p => ({ ...p, x: p.x + dx }));
const B = [0, 1, 2, 3, 4, 5].map(i => box(i * 200, 0, 100 + i, 100)); // each its own form
const glyph = (contours = [], meta) => ({ name: 'a', unicodes: [97], advance: 600, contours, components: [], ...(meta && { meta }) });
const BOLD = 7; // a master's contours are the main one's, 7 units to the right
const two = (g) => ({ ...g, meta: { ...g.meta, masters: { Bold: { contours: g.contours.map(c => shift(c, BOLD)), advance: 700 } } } });
const project = (...glyphs) => ({ upm: 1000, glyphs, design: { axes: [{ tag: 'wght', name: 'Weight', min: 400, default: 400, max: 700 }], masters: [{ name: 'Bold', location: { wght: 700 } }] } });
const ids = (g) => layersOf(g).map(l => l.id);
const runs = (g) => layersOf(g).filter(l => l.kind === 'ink').map(l => [l.id, l.n]);
const xs = (g) => g.contours.map(c => c[0].x);
/** Three ink layers: i1 holds contours 0–1, i2 holds 2, i3 holds 3–4. */
const three = (also = g => g) => { let g = glyph(B.slice(0, 2)); g = addLayer(g, { name: 'Bowl', contours: [B[2]] }); return also(addLayer(g, { name: 'Tail', contours: [B[3], B[4]] })); };
/** Whether the other master still has the main one's contours, in the same order (a new one may be a plain copy). */
const fits = (g, { copies = false } = {}) => {
  const there = g.meta.masters.Bold.contours;
  return there.length === g.contours.length && g.contours.every((c, i) => c.every((p, k) => there[i][k].y === p.y && (there[i][k].x === p.x + BOLD || (copies && there[i][k].x === p.x))));
};
const recipe = (id, contours) => placedPiece({ id, kind: 'part', part: 'x', x: 0, y: 0, w: 1, h: 1 }, contours);
const join = (cs) => (cs.length > 1 ? [cs[0]] : cs); // stands for Remove overlap: one contour is left
const subtract = (a, b) => a.slice(0, Math.max(0, a.length - b.length)); // stands for a cut: as many go as the cut has
const intersect = (a, b) => a.slice(0, Math.min(a.length, b.length));

describe('layers: reading', () => {
  it('makes up one ink layer for a glyph that has none', () => {
    const g = glyph(B.slice(0, 3));
    expect(layersOf(g)).toEqual([
      { id: 'g', kind: 'guides', name: 'Guides', hide: false, lock: false },
      { id: 'i1', kind: 'ink', hid: [], fix: [], name: 'Drawing', n: 3, start: 0, end: 3, hide: false, lock: false, out: true, mode: 'add', tint: null, strokes: false },
    ]);
    expect(layersOf(g)).toBe(layersOf(g)); // kept for the glyph
    expect(layersOf(null)).toEqual([]); expect(layersOf(glyph())[1].n).toBe(0);
  });

  it('reads the background as the first sketch and the picture as the first picture', () => {
    const image = { src: 'data:image/png;base64,AA', x: 10, y: 700, w: 400, h: 500, opacity: 0.3, hidden: true };
    const g = glyph([B[0]], { background: [B[5]], image });
    const [photo, sketch, guides, ink] = layersOf(g);
    expect(photo).toEqual({ id: 'p1', kind: 'picture', name: 'Photo', src: image.src, x: 10, y: 700, w: 400, h: 500, opacity: 0.3, hide: true, lock: false });
    expect(sketch).toMatchObject({ id: 's1', kind: 'sketch', name: 'Sketch', open: [], live: [], opacity: SKETCH_OPACITY, hide: false, lock: false });
    expect(sketch.contours).toBe(g.meta.background);
    expect([guides.kind, ink.kind, ink.n]).toEqual(['guides', 'ink', 1]);
  });

  it('tells runs, the contours of a layer and the layer of a contour', () => {
    const g = three();
    expect(runs(g)).toEqual([['i1', 2], ['i2', 1], ['i3', 2]]);
    expect(activeRun(g, 'i2')).toEqual({ start: 2, end: 3 }); expect(activeRun(g, 'g')).toBe(null); expect(activeRun(g, 'nope')).toBe(null);
    expect(inkOf(g, 'i3')).toEqual([B[3], B[4]]); expect(inkOf(g, 'g')).toEqual([]);
    expect(layerAt(g, 0).id).toBe('i1'); expect(layerAt(g, 2).id).toBe('i2'); expect(layerAt(g, 4).id).toBe('i3'); expect(layerAt(g, 5)).toBe(null);
    const s = addLayer(g, { kind: 'sketch', contours: [B[5]] }); expect(inkOf(s, 's1')).toEqual([B[5]]);
  });

  it('tells what can be seen, picked and drawn on', () => {
    let g = three(); g = setLayer(g, 'i2', { hide: true }); g = setLayer(g, 'i3', { lock: true });
    expect(shownContours(g)).toEqual([0, 1, 3, 4]); expect(pickable(g)).toEqual([0, 1]);
    const [, a, b, c] = layersOf(g);
    expect([canDrawOn(a), canDrawOn(b), canDrawOn(c), canDrawOn(layersOf(g)[0]), canDrawOn(null)]).toEqual([true, false, false, false, false]);
  });
});

describe('layers: add, remove, set, order, copy', () => {
  it('adds ink on top, a sketch and a picture below, and says which layer is new', () => {
    const g0 = glyph([B[0]]);
    const g1 = addLayer(g0, { contours: [B[1]] });
    expect(ids(g1)).toEqual(['g', 'i1', 'i2']); expect(newLayers(g0, g1)).toEqual(['i2']); expect(layersOf(g1)[2].name).toBe('Drawing 2');
    expect(g1.contours).toEqual([B[0], B[1]]); expect(g1.edited).toBe(true); expect(g0.contours).toEqual([B[0]]); // the old glyph is as it was
    const g2 = addLayer(g1, { kind: 'sketch', contours: [B[5]], open: [0], opacity: 0.2, tint: 'rose' });
    const g3 = addLayer(g2, { kind: 'picture', src: 'data:x', x: 0, y: 500, w: 300, h: 300 });
    const g4 = addLayer(g3, { kind: 'sketch', name: 'Second idea' });
    expect(ids(g4)).toEqual(['p1', 's1', 's2', 'g', 'i1', 'i2']);
    expect(layersOf(g4)[1]).toMatchObject({ open: [0], opacity: 0.2, tint: 'rose' });
    expect(g4.meta.background).toEqual([B[5]]); expect(g4.meta.image).toEqual({ src: 'data:x', x: 0, y: 500, w: 300, h: 300 });
    // the first sketch and the first picture are only in the old fields
    expect(g4.meta.layers.map(l => Object.keys(l).join())).toEqual(['id,kind,name', 'id,kind,name,open,opacity,tint', 'id,kind,name,contours', 'id,kind', 'id,kind,name,n', 'id,kind,name,n']);
    expect(g4.contours).toBe(g1.contours);
    // where it is asked to go
    expect(ids(addLayer(g1, { name: 'Under' }, { above: 'g' }))).toEqual(['g', 'i3', 'i1', 'i2']);
    expect(ids(addLayer(g1, { kind: 'sketch', id: 'mine' }, { at: 3 }))).toEqual(['g', 'i1', 'i2', 'mine']);
    expect(addLayer(g1, { kind: 'guides' })).toBe(g1); expect(addLayer(g1, { kind: 'picture', x: 0, y: 0, w: 10, h: 10 })).toBe(g1); expect(addLayer(g1, { kind: 'picture', src: 'data:x', x: 0, y: 0, w: 0, h: 10 })).toBe(g1);
  });

  it('puts new ink between the runs, and keeps recipes given with it', () => {
    const g = addLayer(three(), { contours: [B[5]], live: [recipe('r1', [B[5]])] }, { above: 'i1' });
    expect(runs(g)).toEqual([['i1', 2], ['i4', 1], ['i2', 1], ['i3', 2]]); expect(xs(g)).toEqual([0, 200, 1000, 400, 600, 800]);
    expect(livePieces(g).map(x => x.idx)).toEqual([[2]]);
  });

  it('removes a layer with what is drawn in it; the last ink layer is emptied and stays', () => {
    let g = three(); g = { ...g, meta: { ...g.meta, live: [recipe('r1', [B[2]]), recipe('r2', [B[4]])] } };
    const g1 = removeLayer(g, 'i2');
    expect(runs(g1)).toEqual([['i1', 2], ['i3', 2]]); expect(xs(g1)).toEqual([0, 200, 600, 800]); expect(g1.meta.live.map(it => it.id)).toEqual(['r2']);
    const g2 = removeLayer(removeLayer(g1, 'i1'), 'i3');
    expect(runs(g2)).toEqual([['i3', 0]]); expect(g2.contours).toEqual([]); expect(g2.meta.live).toBeUndefined();
    expect(removeLayer(g, 'g')).toBe(g); expect(removeLayer(g, 'nope')).toBe(g);
    const s = addLayer(glyph([B[0]]), { kind: 'sketch', contours: [B[1]] }); expect(removeLayer(s, 's1').meta).toBeUndefined();
  });

  it('a glyph that is back to one plain layer has no layer records', () => {
    const g = glyph([B[0]], { note: 'x' });
    const back = removeLayer(addLayer(g, { name: 'More' }), 'i2');
    expect(back.meta).toEqual({ note: 'x' }); expect(back.contours).toBe(g.contours);
    expect(setLayer(g, 'i1', { hide: false })).toBe(g); expect(moveLayer(g, 'i1', 1)).toBe(g);
    expect(setLayer(setLayer(g, 'i1', { lock: true }), 'i1', { lock: false }).meta).toEqual({ note: 'x' });
  });

  it('sets name, hide, lock, opacity, tint, out and mode, and nothing else', () => {
    let g = three();
    g = setLayer(g, 'i2', { name: '  Bowl 2 ', hide: 1, lock: true, out: false, mode: 'cut', tint: 'amber', strokes: true, n: 99, kind: 'sketch', opacity: 0.1 });
    expect(layersOf(g)[2]).toEqual({ id: 'i2', kind: 'ink', hid: [], fix: [], name: 'Bowl 2', n: 1, start: 2, end: 3, hide: true, lock: true, out: false, mode: 'cut', tint: 'amber', strokes: true });
    expect(g.meta.layers[2]).toEqual({ id: 'i2', kind: 'ink', name: 'Bowl 2', n: 1, hide: true, lock: true, out: false, mode: 'cut', tint: 'amber', strokes: true });
    g = setLayer(g, 'i2', { mode: 'nonsense', out: true, tint: '', name: '' });
    expect(layersOf(g)[2]).toMatchObject({ name: 'Bowl 2', out: true, mode: 'add', tint: null });
    expect(layersOf(renameLayer(g, 'i1', 'Stem'))[1].name).toBe('Stem');
    g = setLayer(g, 'g', { hide: true, lock: true, name: 'no' }); expect(layersOf(g)[0]).toEqual({ id: 'g', kind: 'guides', name: 'Guides', hide: true, lock: true });
    expect(setLayer(g, 'nope', { hide: true })).toBe(g); expect(setLayer(g, 'i1', null)).toBe(g);
    let s = addLayer(glyph(), { kind: 'sketch' }); s = setLayer(s, 's1', { opacity: 7, tint: 'sky', mode: 'cut' });
    expect(layersOf(s)[0]).toMatchObject({ opacity: 1, tint: 'sky' }); expect(layersOf(s)[0].mode).toBeUndefined();
  });

  it('keeps the first picture in the old field, whatever is set', () => {
    const image = { src: 'data:a', x: 1, y: 2, w: 30, h: 40 };
    let g = glyph([B[0]], { image });
    expect(setLayer(g, 'p1', { opacity: 0.5 })).toBe(g); // as it is shown already
    g = setLayer(g, 'p1', { hide: true, lock: true, opacity: 0.25, x: 11, name: 'Scan' });
    expect(g.meta.image).toEqual({ src: 'data:a', x: 11, y: 2, w: 30, h: 40, opacity: 0.25, hidden: true, locked: true });
    expect(g.meta.layers[0]).toEqual({ id: 'p1', kind: 'picture', name: 'Scan' });
    // a second one keeps its own record; the one that comes first in the list is the old field's
    g = addLayer(g, { kind: 'picture', pic: 'abc123', x: 5, y: 6, w: 70, h: 80, name: 'Second' });
    expect(g.meta.layers[1]).toEqual({ id: 'p2', kind: 'picture', name: 'Second', pic: 'abc123', x: 5, y: 6, w: 70, h: 80 });
    g = moveLayer(g, 'p2', 0);
    expect(g.meta.image).toEqual({ pic: 'abc123', x: 5, y: 6, w: 70, h: 80 });
    expect(g.meta.layers.slice(0, 2)).toEqual([{ id: 'p2', kind: 'picture', name: 'Second' }, { id: 'p1', kind: 'picture', name: 'Scan', src: 'data:a', x: 11, y: 2, w: 30, h: 40, opacity: 0.25, hide: true, lock: true }]);
    // a path that does not know layers takes the picture away: the next one is the first now
    const gone = { ...g, meta: { ...g.meta, image: undefined } };
    expect(layersOf(gone).filter(l => l.kind === 'picture').map(l => [l.id, l.src])).toEqual([['p1', 'data:a']]);
    expect(setLayer(g, 'p2', { pic: null })).toBe(g); // a picture is of something
  });

  it('reorders: ink layers take their contours along, and the first sketch is the background', () => {
    const g = moveLayer(three(), 'i3', 1);
    expect(ids(g)).toEqual(['g', 'i3', 'i1', 'i2']); expect(runs(g)).toEqual([['i3', 2], ['i1', 2], ['i2', 1]]); expect(xs(g)).toEqual([600, 800, 0, 200, 400]);
    expect(g.vars).toBe(null); expect(moveLayer(g, 'i3', 1)).toBe(g); expect(moveLayer(g, 'nope', 0)).toBe(g); expect(ids(moveLayer(g, 'i3', 99))).toEqual(['g', 'i1', 'i2', 'i3']);
    let s = addLayer(addLayer(glyph(), { kind: 'sketch', contours: [B[0]] }), { kind: 'sketch', contours: [B[1]] });
    expect(s.meta.background).toEqual([B[0]]); expect(s.meta.layers[1].contours).toEqual([packContour(B[1])]);
    s = moveLayer(s, 's2', 0);
    expect(s.meta.background).toEqual([B[1]]); expect(s.meta.layers.slice(0, 2).map(l => [l.id, l.contours])).toEqual([['s2', undefined], ['s1', [packContour(B[0])]]]);
    expect(layersOf(s).slice(0, 2).map(l => l.contours)).toEqual([[B[1]], [B[0]]]);
  });

  it('duplicates a layer: contours and recipes of its own', () => {
    let g = three(); g = { ...g, meta: { ...g.meta, live: [recipe('r1', [B[2]])] } };
    const d = duplicateLayer(g, 'i2');
    expect(runs(d)).toEqual([['i1', 2], ['i2', 1], ['i4', 1], ['i3', 2]]); expect(layersOf(d)[3].name).toBe('Bowl copy');
    expect(d.contours[3]).toEqual(B[2]); expect(d.contours[3]).not.toBe(d.contours[2]);
    expect(d.meta.live).toHaveLength(2); expect(new Set(d.meta.live.map(it => it.id)).size).toBe(2); expect(livePieces(d).map(x => x.idx)).toEqual([[2], [3]]);
    let s = addLayer(glyph(), { kind: 'sketch', contours: [B[0]], live: [recipe('r2', [B[0]])], open: [0] }); s = duplicateLayer(s, 's1');
    const [a, b] = layersOf(s); expect(b).toMatchObject({ id: 's2', name: 'Sketch copy', open: [0] }); expect(b.contours).toEqual(a.contours); expect(b.contours[0]).not.toBe(a.contours[0]); expect(b.live[0].id).not.toBe('r2');
    const p = duplicateLayer(glyph([], { image: { src: 'data:a', x: 0, y: 0, w: 1, h: 1 } }), 'p1'); expect(layersOf(p).slice(0, 2).map(l => l.src)).toEqual(['data:a', 'data:a']);
    expect(duplicateLayer(g, 'g')).toBe(g);
  });
});

describe('layers: the contours of a layer', () => {
  it('changes one run and keeps every other', () => {
    const g = three(); const moved = shift(B[2], 30);
    const g1 = setContoursOfLayer(g, 'i2', [moved]);
    expect(runs(g1)).toEqual(runs(g)); expect(g1.contours).toEqual([B[0], B[1], moved, B[3], B[4]]); expect(g1.contours[0]).toBe(B[0]);
    const g2 = setContoursOfLayer(g1, 'i2', [moved, B[5]]); // one more
    expect(runs(g2)).toEqual([['i1', 2], ['i2', 2], ['i3', 2]]); expect(xs(g2)).toEqual([0, 200, 430, 1000, 600, 800]);
    const g3 = setContoursOfLayer(g2, 'i1', []); // all erased
    expect(runs(g3)).toEqual([['i1', 0], ['i2', 2], ['i3', 2]]); expect(xs(g3)).toEqual([430, 1000, 600, 800]);
    expect(setContoursOfLayer(g, 'i2', [B[2]])).toBe(g); expect(setContoursOfLayer(g, 'i2', [B[2].map(p => ({ ...p }))])).toBe(g);
    expect(setContoursOfLayer(g, 'g', [B[5]])).toBe(g); expect(setContoursOfLayer(g, 'i2', null)).toBe(g);
  });

  it('keeps the variation data of an edit in place, and lets it go when the list changes', () => {
    const g = { ...three(), vars: { some: 'deltas' } };
    expect(setContoursOfLayer(g, 'i2', [shift(B[2], 5)]).vars).toBe(g.vars);
    expect(setContoursOfLayer(g, 'i2', [B[2], B[5]]).vars).toBe(null);
    expect(setContoursOfLayer(g, 'i2', [[...B[2], { x: 1, y: 1, on: true }]]).vars).toBe(null);
  });

  it('draws in a sketch: open lines stay open', () => {
    const line = [{ x: 0, y: 0, on: true }, { x: 50, y: 80, on: true }];
    let g = addLayer(addLayer(glyph([B[0]]), { kind: 'sketch' }), { kind: 'sketch' });
    g = setContoursOfLayer(g, 's2', [B[1], line], { open: [1] });
    expect(layersOf(g)[1]).toMatchObject({ contours: [B[1], line], open: [1] }); expect(g.contours).toEqual([B[0]]);
    g = setContoursOfLayer(g, 's2', [line, B[2], B[1]]); // the same line, wherever it is now
    expect(layersOf(g)[1].open).toEqual([0]);
    g = setContoursOfLayer(g, 's1', [B[3]]); expect(g.meta.background).toEqual([B[3]]);
  });

  it('with another master in view the edit is made there, and a new or erased contour in every master', () => {
    const g = three(two); const there = g.meta.masters.Bold.contours;
    expect(inkOf(g, 'i3', { master: 'Bold' })).toEqual([there[3], there[4]]); expect(inkOf(g, 'i3', { master: 'Light' })).toEqual([B[3], B[4]]);
    const wider = shift(there[2], 40);
    const g1 = setContoursOfLayer(g, 'i2', [wider], { master: 'Bold' });
    expect(g1.contours).toBe(g.contours); expect(g1.meta.masters.Bold.contours[2]).toBe(wider); expect(g1.meta.masters.Bold.contours[3]).toBe(there[3]);
    const g2 = setContoursOfLayer(g1, 'i2', [wider, B[5]], { master: 'Bold' });
    expect(runs(g2)).toEqual([['i1', 2], ['i2', 2], ['i3', 2]]); expect(g2.meta.masters.Bold.contours[3]).toBe(B[5]); expect(g2.contours[3]).toEqual(B[5]); expect(g2.contours[3]).not.toBe(B[5]);
    const g3 = setContoursOfLayer(g2, 'i3', [g2.meta.masters.Bold.contours[5]], { master: 'Bold' });
    expect(xs(g3)).toEqual([0, 200, 400, 1000, 800]); expect(g3.meta.masters.Bold.contours).toHaveLength(5);
    // a master that does not fit the main one is one layer
    const odd = { ...g, meta: { ...g.meta, masters: { Bold: { contours: [B[5]], advance: 700 } } } };
    const parts = { ...g, meta: { ...g.meta, masters: { Bold: { contours: [], advance: 700, parts: [{ dx: 0, dy: 0 }] } } } };
    expect(setContoursOfLayer(parts, 'i2', [B[4]], { master: 'Bold' })).toBe(parts);
    expect(inkOf(odd, 'i2', { master: 'Bold' })).toEqual([B[5]]);
    const o1 = setContoursOfLayer(odd, 'i2', [B[4]], { master: 'Bold' });
    expect(o1.meta.masters.Bold.contours).toEqual([B[4]]); expect(o1.contours).toBe(odd.contours); expect(o1.meta.layers).toBe(odd.meta.layers);
  });

  it('copies a layer from one master to another', () => {
    const p = project(three(two)); const there = p.glyphs[0].meta.masters.Bold.contours;
    const q = copyLayerFromMaster(p, 0, 'i3', 'Bold');
    expect(q.glyphs[0].contours.slice(3)).toEqual(there.slice(3)); expect(q.glyphs[0].contours.slice(0, 3)).toEqual(B.slice(0, 3)); expect(q.glyphs[0].meta.masters).toBe(p.glyphs[0].meta.masters);
    const r = copyLayerFromMaster(p, 0, 'i1', null, { to: 'Bold' });
    expect(r.glyphs[0].meta.masters.Bold.contours.slice(0, 2)).toEqual(B.slice(0, 2)); expect(r.glyphs[0].meta.masters.Bold.contours[2]).toBe(there[2]); expect(r.glyphs[0].contours).toBe(p.glyphs[0].contours);
    expect(copyLayerFromMaster(p, 0, 'i1', 'Regular')).toBe(p); expect(copyLayerFromMaster(p, 0, 'i1', 'Light')).toBe(p); expect(copyLayerFromMaster(p, 0, 'g', 'Bold')).toBe(p); expect(copyLayerFromMaster(p, 9, 'i1', 'Bold')).toBe(p);
  });
});

describe('layers: together', () => {
  it('what goes into the font is the outline itself, unless a layer is cut out, kept or left out', () => {
    const g = three();
    expect(exportContours(g)).toBe(g.contours); expect(exportContours(glyph([B[0]]))).toEqual([B[0]]);
    expect(exportContours(setLayer(g, 'i2', { hide: true, lock: true }))).toBe(g.contours); // hidden is not left out
    expect(exportContours(setLayer(g, 'i2', { out: false }))).toEqual([B[0], B[1], B[3], B[4]]);
    const cut = setLayer(g, 'i2', { mode: 'cut' });
    expect(exportContours(cut, { subtract })).toEqual([B[0], B[3], B[4]]); expect(exportContours(cut)).toEqual([B[0], B[1], B[3], B[4]]); // no function: the layer is left out
    const keep = setLayer(g, 'i3', { mode: 'keep' });
    expect(exportContours(keep, { intersect })).toEqual([B[0], B[1]]); expect(exportContours(keep)).toEqual([B[0], B[1], B[2]]);
    expect(exportContours(setLayer(g, 'i1', { mode: 'cut' }), { subtract })).toEqual([B[2], B[3], B[4]]); // nothing below to cut from
  });

  it('gives the project as the font is made from it', () => {
    const plain = project(three(two)); expect(forExport(plain, { subtract })).toBe(plain); expect(layersNeedShapes(plain)).toBe(false);
    expect(layersNeedShapes(project(setLayer(three(), 'i2', { mode: 'cut' })))).toBe(true); expect(layersNeedShapes(project(setLayer(three(), 'i2', { mode: 'cut', out: false })))).toBe(false);
    const p = project(setLayer(three(two), 'i2', { out: false }), glyph([B[0]]));
    const q = forExport(p);
    expect(xs(q.glyphs[0])).toEqual([0, 200, 600, 800]); expect(q.glyphs[0].meta.layers).toBeUndefined(); expect(q.glyphs[0].meta.masters.Bold.contours.map(c => c[0].x)).toEqual([7, 207, 607, 807]);
    expect(q.glyphs[1]).toBe(p.glyphs[1]); expect(p.glyphs[0].contours).toHaveLength(5);
  });

  it('merges two ink layers, with or without removing overlaps', () => {
    const g = three();
    const m = mergeLayers(g, 'i3', 'i1'); // in the lower one's place, whichever is named first
    expect(runs(m)).toEqual([['i1', 4], ['i2', 1]]); expect(xs(m)).toEqual([0, 200, 600, 800, 400]); expect(layersOf(m)[1].name).toBe('Drawing');
    const j = mergeLayers(g, 'i1', 'i2', { join });
    expect(runs(j)).toEqual([['i1', 1], ['i3', 2]]); expect(xs(j)).toEqual([0, 600, 800]);
    const cut = setLayer(g, 'i2', { mode: 'cut' });
    expect(mergeLayers(cut, 'i1', 'i2')).toBe(cut); // a cut cannot be put in without the function for it
    expect(xs(mergeLayers(cut, 'i1', 'i2', { subtract }))).toEqual([0, 600, 800]);
    expect(xs(mergeLayers(setLayer(g, 'i2', { mode: 'keep' }), 'i1', 'i2', { intersect }))).toEqual([0, 600, 800]);
    expect(mergeLayers(g, 'i1', 'i1')).toBe(g); expect(mergeLayers(g, 'i1', 'g')).toBe(g); expect(mergeLayers(g, 'i1', 'nope')).toBe(g);
  });

  it('merges a sketch into ink (open lines stay behind) and two sketches into one', () => {
    const line = [{ x: 0, y: 0, on: true }, { x: 9, y: 9, on: true }];
    let g = addLayer(three(), { kind: 'sketch', contours: [B[5], line], open: [1], live: [recipe('r1', [B[5]])] });
    const m = mergeLayers(g, 's1', 'i2');
    expect(runs(m)).toEqual([['i1', 2], ['i2', 2], ['i3', 2]]); expect(xs(m)).toEqual([0, 200, 400, 1000, 600, 800]);
    expect(layersOf(m)[0]).toMatchObject({ id: 's1', contours: [line], open: [0], live: [] }); expect(m.meta.live.map(it => it.id)).toEqual(['r1']);
    const whole = mergeLayers(addLayer(three(), { kind: 'sketch', contours: [B[5]] }), 'i1', 's1', { join });
    expect(ids(whole)).toEqual(['g', 'i1', 'i2', 'i3']); expect(runs(whole)[0]).toEqual(['i1', 1]); expect(whole.meta.background).toBeUndefined();
    g = addLayer(g, { kind: 'sketch', contours: [line, B[4]], open: [0] });
    const s = mergeLayers(g, 's2', 's1');
    expect(layersOf(s)[0]).toMatchObject({ id: 's1', contours: [B[5], line, line, B[4]], open: [1, 2] }); expect(ids(s)).toEqual(['s1', 'g', 'i1', 'i2', 'i3']);
    expect(mergeLayers(addLayer(three(), { kind: 'sketch', contours: [line], open: [0] }), 's1', 'i1')).toEqual(addLayer(three(), { kind: 'sketch', contours: [line], open: [0] })); // nothing closed to move
  });

  it('flattens the ink that goes into the font to one layer', () => {
    const g = three();
    const f = flattenLayers(g);
    expect(runs(f)).toEqual([['i1', 5]]); expect(f.contours).toBe(g.contours); expect(f.meta).toBeUndefined();
    expect(xs(flattenLayers(g, { join }))).toEqual([0]);
    const cut = setLayer(g, 'i2', { mode: 'cut' });
    expect(flattenLayers(cut)).toBe(cut); expect(xs(flattenLayers(cut, { subtract }))).toEqual([0, 600, 800]);
    const out = flattenLayers(setLayer(setLayer(g, 'i2', { out: false }), 'i1', { hide: true, lock: true }));
    expect(runs(out)).toEqual([['i1', 4], ['i2', 1]]); expect(xs(out)).toEqual([0, 200, 600, 800, 400]); expect(layersOf(out)[1]).toMatchObject({ hide: false, lock: false }); expect(layersOf(out)[2].out).toBe(false);
    expect(flattenLayers(glyph([B[0]]))).toEqual(glyph([B[0]]));
  });

  it('sends ink to a sketch and back, and copies the outline to the background as before', () => {
    let g = three(); g = { ...g, meta: { ...g.meta, live: [recipe('r1', [B[2]])] } };
    const s = sendToSketch(g, 'i2');
    expect(ids(s)).toEqual(['g', 'i1', 's1', 'i3']); expect(xs(s)).toEqual([0, 200, 600, 800]); expect(s.meta.background).toEqual([B[2]]); expect(layersOf(s)[2]).toMatchObject({ name: 'Bowl', live: [{ id: 'r1' }] }); expect(s.meta.live).toBeUndefined();
    const back = useAsInk(s, 's1');
    expect(ids(back)).toEqual(['g', 'i1', 'i2', 'i3']); expect(runs(back)).toEqual(runs(g)); expect(back.contours).toEqual(g.contours); expect(back.meta.live.map(it => it.id)).toEqual(['r1']); expect(back.meta.background).toBeUndefined();
    // "Copy outline to the background": the ink stays
    const one = glyph([B[0], B[1]]); const c = sendToSketch(one, 'i1', { copy: true });
    expect(c.contours).toBe(one.contours); expect(c.meta.background).toEqual([B[0], B[1]]); expect(ids(c)).toEqual(['s1', 'g', 'i1']); expect(layersOf(c)[0].name).toBe('Sketch');
    // the only ink layer is emptied, not taken away
    const all = sendToSketch(one, 'i1'); expect(ids(all)).toEqual(['s1', 'g', 'i1']); expect(all.contours).toEqual([]); expect(all.meta.background).toEqual([B[0], B[1]]);
    expect(sendToSketch(g, 's1')).toBe(g); expect(sendToSketch(g, 'g')).toBe(g);
  });

  it('uses a sketch as ink: closed contours only, on top when copied', () => {
    const line = [{ x: 0, y: 0, on: true }, { x: 9, y: 9, on: true }];
    const g = addLayer(glyph([B[0]]), { kind: 'sketch', name: 'Idea', contours: [line, B[1]], open: [0], live: [recipe('r1', [B[1]])] });
    const u = useAsInk(g, 's1');
    expect(ids(u)).toEqual(['s1', 'i2', 'g', 'i1']); expect(u.contours).toEqual([B[1], B[0]]); expect(layersOf(u)[0]).toMatchObject({ contours: [line], open: [0], live: [] }); expect(layersOf(u)[1].name).toBe('Idea');
    const c = useAsInk(g, 's1', { copy: true });
    expect(ids(c)).toEqual(['s1', 'g', 'i1', 'i2']); expect(c.contours).toEqual([B[0], B[1]]); expect(c.contours[1]).not.toBe(layersOf(c)[0].contours[1]); expect(layersOf(c)[0].contours).toHaveLength(2);
    expect(c.meta.live).toHaveLength(1); expect(c.meta.live[0].id).not.toBe('r1');
    const lines = addLayer(glyph(), { kind: 'sketch', contours: [line], open: [0] }); expect(useAsInk(lines, 's1')).toBe(lines); expect(useAsInk(g, 'i1')).toBe(g);
  });

  it('copies or moves a layer to other glyphs', () => {
    let a = three(); a = { ...a, meta: { ...a.meta, live: [recipe('r1', [B[2]])] } };
    const p = project(a, glyph([B[5]]), { ...glyph(), removed: true }, glyph());
    const q = copyLayerTo(p, 0, 'i2', [0, 1, 2, 3, 3, 9]);
    expect(q.glyphs[0]).toBe(a); expect(q.glyphs[2]).toBe(p.glyphs[2]);
    expect(runs(q.glyphs[1])).toEqual([['i1', 1], ['i2', 1]]); expect(q.glyphs[1].contours).toEqual([B[5], B[2]]); expect(q.glyphs[1].contours[1]).not.toBe(B[2]); expect(layersOf(q.glyphs[1])[2].name).toBe('Bowl');
    expect(q.glyphs[1].meta.live[0].id).not.toBe('r1'); expect(livePieces(q.glyphs[1]).map(x => x.idx)).toEqual([[1]]);
    expect(runs(q.glyphs[3])).toEqual([['i1', 0], ['i2', 1]]);
    const m = copyLayerTo(p, 0, 'i2', [1], { move: true });
    expect(runs(m.glyphs[0])).toEqual([['i1', 2], ['i3', 2]]); expect(m.glyphs[0].meta.live).toBeUndefined(); expect(m.glyphs[1].contours).toHaveLength(2);
    expect(copyLayerTo(p, 0, 'i2', [0], { move: true })).toBe(p); expect(copyLayerTo(p, 0, 'g', [1])).toBe(p);
    // a sketch with its lines, a picture by reference
    const image = { src: 'data:big', x: 0, y: 0, w: 5, h: 5 };
    const s = project(addLayer(glyph([], { image }), { kind: 'sketch', contours: [B[0]], open: [0], tint: 'rose' }), glyph([B[1]]));
    const t = copyLayerTo(copyLayerTo(s, 0, 's1', [1]), 0, 'p1', [1]);
    expect(t.glyphs[1].meta.background).toEqual([B[0]]); expect(t.glyphs[1].meta.background[0]).not.toBe(B[0]); expect(layersOf(t.glyphs[1])[1]).toMatchObject({ open: [0], tint: 'rose' });
    expect(t.glyphs[1].meta.image).toEqual(image); expect(t.glyphs[1].contours).toBe(s.glyphs[1].contours);
  });
});

describe('layers: masters stay with the main one', () => {
  const g0 = three(two);
  const ops = {
    'add ink': g => addLayer(g, { contours: [B[5]] }, { above: 'i1' }),
    'remove': g => removeLayer(g, 'i2'),
    'remove the last': g => removeLayer(removeLayer(removeLayer(g, 'i1'), 'i2'), 'i3'),
    'move': g => moveLayer(g, 'i3', 1),
    'move down': g => moveLayer(g, 'i1', 3),
    'duplicate': g => duplicateLayer(g, 'i3'),
    'merge': g => mergeLayers(g, 'i1', 'i3'),
    'merge and join': g => mergeLayers(g, 'i2', 'i3', { join }),
    'merge a cut': g => mergeLayers(setLayer(g, 'i2', { mode: 'cut' }), 'i2', 'i1', { subtract }),
    'merge a sketch': g => mergeLayers(addLayer(g, { kind: 'sketch', contours: [B[5]] }), 's1', 'i2'),
    'flatten': g => flattenLayers(moveLayer(g, 'i2', 3)),
    'flatten and join': g => flattenLayers(g, { join }),
    'flatten with a cut': g => flattenLayers(setLayer(g, 'i3', { mode: 'cut' }), { subtract }),
    'to sketch': g => sendToSketch(g, 'i1'),
    'to sketch, a copy': g => sendToSketch(g, 'i1', { copy: true }),
    'sketch as ink': g => useAsInk(addLayer(g, { kind: 'sketch', contours: [B[5]] }), 's1'),
    'edit': g => setContoursOfLayer(g, 'i2', [shift(B[2], 3), B[5]]),
    'erase': g => setContoursOfLayer(g, 'i3', [B[4]]),
    'edit in the master': g => setContoursOfLayer(g, 'i1', [g.meta.masters.Bold.contours[1], B[5]], { master: 'Bold' }),
    'set': g => setLayer(g, 'i2', { hide: true, out: false, mode: 'keep' }),
    'follow a sort': g => followLayersIn(g, { ...g, contours: [...g.contours].reverse(), meta: { ...g.meta, masters: { Bold: { ...g.meta.masters.Bold, contours: [...g.meta.masters.Bold.contours].reverse() } } } }).glyph,
  };
  const copies = new Set(['add ink', 'merge a sketch', 'sketch as ink', 'edit', 'edit in the master']);
  Object.entries(ops).forEach(([name, op]) => it(`after: ${name}`, () => {
    const g = op(g0);
    expect(g).not.toBe(g0);
    expect(fits(g, { copies: copies.has(name) })).toBe(true);
    expect(layersOf(g).filter(l => l.kind === 'ink').reduce((s, l) => s + l.n, 0)).toBe(g.contours.length);
    expect(fits(g0)).toBe(true); // and what was is as it was
  }));

  it('moves each master\'s own contours, not copies of the main one\'s', () => {
    const g = moveLayer(g0, 'i3', 1);
    expect(g.meta.masters.Bold.contours.map(c => c[0].x)).toEqual([607, 807, 7, 207, 407]); expect(g.meta.masters.Bold.contours[0]).toBe(g0.meta.masters.Bold.contours[3]); expect(g.meta.masters.Bold.advance).toBe(700);
    expect(duplicateLayer(g0, 'i2').meta.masters.Bold.contours[3]).toEqual(shift(B[2], BOLD));
  });

  it('joins only when every master comes out alike; else the runs are put together as they are', () => {
    const uneven = (cs) => (cs[0][0].x === 0 ? [cs[0]] : cs); // joins in the main master only
    const m = mergeLayers(g0, 'i1', 'i2', { join: uneven });
    expect(runs(m)).toEqual([['i1', 3], ['i3', 2]]); expect(fits(m)).toBe(true);
    const cut = setLayer(g0, 'i2', { mode: 'cut' });
    expect(mergeLayers(cut, 'i1', 'i2', { subtract: (a, b) => (a[0][0].x === 0 ? [] : subtract(a, b)) })).toBe(cut);
    expect(flattenLayers(cut, { subtract: (a, b) => (a[0][0].x === 0 ? [] : subtract(a, b)) })).toBe(cut);
    // a master brought into the main one's order by the function given for it
    const turned = mergeLayers(g0, 'i1', 'i2', { join: cs => (cs[0][0].x === 0 ? [cs[0], cs[2]] : [cs[2], cs[0]]), match: (main, there) => [...there].reverse() });
    expect(fits(turned)).toBe(true); expect(xs(turned)).toEqual([0, 400, 600, 800]);
  });

  it('leaves a master alone that does not fit, or that is made of parts', () => {
    const odd = { ...g0, meta: { ...g0.meta, masters: { Bold: g0.meta.masters.Bold, Thin: { contours: [B[5]], advance: 400 }, Parts: { contours: [], advance: 500, parts: [{ dx: 0, dy: 0 }] } } } };
    const g = moveLayer(odd, 'i3', 1);
    expect(fits(g)).toBe(true); expect(g.meta.masters.Thin).toBe(odd.meta.masters.Thin); expect(g.meta.masters.Parts).toBe(odd.meta.masters.Parts);
  });
});

describe('layers: changes that come another way', () => {
  const g = three();
  const after = (contours, was = g) => followLayersIn(was, { ...was, contours });

  it('needs nothing when points only moved', () => {
    const now = { ...g, contours: g.contours.map(c => shift(c, 10)) };
    expect(followLayersIn(g, now)).toEqual({ glyph: now, reset: false }); expect(followLayersIn(g, now).glyph).toBe(now);
    const plain = glyph([B[0]]); expect(followLayersIn(plain, { ...plain, contours: [] }).glyph.meta).toBeUndefined();
  });

  it('puts a new contour on top, and one that replaces others where they were', () => {
    expect(runs(after([...g.contours, B[5]]).glyph)).toEqual([['i1', 2], ['i2', 1], ['i3', 2]].map(([id, n]) => [id, id === 'i3' ? n + 1 : n]));
    // pasted at the front: it still belongs on top, so the outline is put in the layers' order
    const front = after([B[5], ...g.contours]).glyph; expect(runs(front)).toEqual([['i1', 2], ['i2', 1], ['i3', 3]]); expect(xs(front)).toEqual([0, 200, 400, 1000, 600, 800]);
    // the Knife: contour 1 became two pieces
    const [l, r] = [box(200, 0, 40, 100), box(250, 0, 51, 100)];
    const cut = after([B[0], l, r, B[2], B[3], B[4]]);
    expect(cut.reset).toBe(false); expect(runs(cut.glyph)).toEqual([['i1', 3], ['i2', 1], ['i3', 2]]);
    // Remove overlap: contours of two layers became one; it goes where it lies on most
    const joined = [{ x: 180, y: 0, on: true }, { x: 500, y: 0, on: true }, { x: 500, y: 100, on: true }, { x: 180, y: 100, on: true }, { x: 150, y: 50, on: true }];
    const one = after([B[0], joined, B[3], B[4]]).glyph; expect(runs(one)).toEqual([['i1', 2], ['i2', 0], ['i3', 2]]);
    // deleted
    expect(runs(after([B[0], B[3], B[4]]).glyph)).toEqual([['i1', 1], ['i2', 0], ['i3', 2]]);
    expect(runs(after([]).glyph)).toEqual([['i1', 0], ['i2', 0], ['i3', 0]]); expect(after([]).reset).toBe(false);
  });

  it('finds contours again that were sorted or made anew', () => {
    const sorted = after([B[4], B[2], B[0], B[3], B[1]]).glyph;
    expect(runs(sorted)).toEqual(runs(g)); expect(xs(sorted)).toEqual([0, 200, 400, 800, 600]); expect(sorted.vars).toBe(null);
    const anew = after([B[4], B[2], B[0], B[3], B[1]].map(c => c.map(p => ({ ...p })))).glyph; expect(xs(anew)).toEqual([0, 200, 400, 800, 600]);
    // moved and one more: found by their form
    const far = after([shift(B[3], 5000), B[5], shift(B[0], -300), B[1], B[2], B[4]]).glyph;
    expect(runs(far)).toEqual([['i1', 2], ['i2', 1], ['i3', 3]]); expect(xs(far)).toEqual([-300, 200, 400, 5600, 1000, 800]);
  });

  it('does not take a shape that moved onto the place of one like it for that one', () => {
    const [l, r] = [box(0, 0), box(100, 0)]; // alike, side by side, each in its own layer
    const pair = addLayer(glyph([l]), { name: 'Right', contours: [r] });
    const moved = followLayersIn(pair, { ...pair, contours: [shift(l, 100), shift(r, 100)] }).glyph;
    expect(xs(moved)).toEqual([100, 200]); expect(runs(moved)).toEqual([['i1', 1], ['i2', 1]]);
    const turned = followLayersIn(pair, { ...pair, contours: [r, l].map(c => c.map(p => ({ ...p }))) }).glyph; // sorted, and made anew
    expect(xs(turned)).toEqual([0, 100]); expect(runs(turned)).toEqual([['i1', 1], ['i2', 1]]);
  });

  it('follows when a layer was renamed or hidden in the same step', () => {
    const now = { ...setLayer(g, 'i2', { name: 'Other', hide: true }), contours: [...g.contours, B[5]] };
    const res = followLayersIn(g, now);
    expect(res.reset).toBe(false); expect(runs(res.glyph)).toEqual([['i1', 2], ['i2', 1], ['i3', 3]]); expect(layersOf(res.glyph)[2]).toMatchObject({ name: 'Other', hide: true });
  });

  it('makes the glyph one layer again when nothing can be found, and says so', () => {
    const fresh = [box(5, 5, 31, 17), box(90, 5, 33, 19)];
    const res = after(fresh);
    expect(res.reset).toBe(true); expect(runs(res.glyph)).toEqual([['i1', 2]]); expect(res.glyph.meta).toBeUndefined(); expect(res.glyph.contours).toBe(fresh);
    // what is not ink stays
    const s = addLayer(setLayer(g, 'i1', { name: 'Stem' }), { kind: 'sketch', contours: [B[5]] });
    const kept = followLayersIn(s, { ...s, contours: fresh });
    expect(kept.reset).toBe(true); expect(ids(kept.glyph)).toEqual(['s1', 'g', 'i1']); expect(layersOf(kept.glyph)[2]).toMatchObject({ name: 'Stem', n: 2 }); expect(kept.glyph.meta.background).toEqual([B[5]]);
    // runs that never added up
    const bad = { ...g, contours: [B[0]], meta: { layers: g.meta.layers.map(l => ({ ...l })) } };
    expect(followLayersIn(null, bad)).toMatchObject({ reset: true }); expect(runs(followLayersIn(null, bad).glyph)).toEqual([['i1', 1]]);
  });

  it('follows in a project, through followAll, and tells which glyphs lost their layers', () => {
    const p = project(g, glyph([B[0]]), three());
    const made = setOutline(setOutline(setOutline(p, 0, { contours: [...g.contours, B[5]] }), 1, { contours: [B[1]] }), 2, { contours: [box(1, 2, 3, 4)] });
    const q = followLayers(p, made);
    expect(runs(q.glyphs[0])).toEqual([['i1', 2], ['i2', 1], ['i3', 3]]); expect(q.glyphs[1]).toBe(made.glyphs[1]); expect(runs(q.glyphs[2])).toEqual([['i1', 1]]);
    expect(layersLost(p, made)).toEqual([2]); expect(layersLost(p, p)).toEqual([]);
    expect(followLayers(p, p)).toBe(p); expect(followLayers(null, made)).toBe(made);
    const all = followAll(p, made);
    expect(runs(all.glyphs[0])).toEqual([['i1', 2], ['i2', 1], ['i3', 3]]); expect(runs(all.glyphs[2])).toEqual([['i1', 1]]);
    // an edit made through the layers is left as it is
    const own = onGlyph(p, 0, x => setContoursOfLayer(x, 'i1', [B[0], B[1], B[5]]));
    expect(followAll(p, own).glyphs[0]).toBe(own.glyphs[0]); expect(onGlyph(p, 9, x => x)).toBe(p); expect(onGlyph(p, 0, x => x)).toBe(p);
  });
});

describe('layers: history', () => {
  it('tells which layer a step changed', () => {
    const p = project(three());
    const step = (fn) => { const q = onGlyph(p, 0, fn); return [layerOfStep(p, q, 0), layersOfStep(p, q, 0)]; };
    expect(step(x => setContoursOfLayer(x, 'i2', [shift(B[2], 4)]))).toEqual(['i2', ['i2']]);
    expect(step(x => setLayer(x, 'i3', { hide: true }))).toEqual(['i3', ['i3']]);
    expect(step(x => addLayer(x, { kind: 'sketch' }))).toEqual(['s1', ['s1']]);
    expect(step(x => removeLayer(x, 'i1'))).toEqual(['i1', ['i1']]);
    expect(step(x => mergeLayers(x, 'i1', 'i2'))).toEqual([null, ['i1', 'i2']]);
    expect(step(x => moveLayer(x, 'i3', 1))).toEqual([null, ['i3', 'i1', 'i2']]);
    expect(step(x => x)).toEqual([null, []]);
    // a glyph that never had layers: the one it is
    const plain = project(glyph([B[0]])); expect(layerOfStep(plain, setOutline(plain, 0, { contours: [B[1]] }), 0)).toBe('i1');
    // a change in another master is a change of the layer too
    const m = project(three(two)); expect(layerOfStep(m, onGlyph(m, 0, x => setContoursOfLayer(x, 'i3', [B[3], B[5]].map(c => shift(c, BOLD + 1)), { master: 'Bold' })), 0)).toBe('i3');
  });

  it('puts one layer back from an older state, as a new edit', () => {
    const old = project(setLayer(three(two), 'i2', { name: 'Old bowl' }));
    let now = onGlyph(old, 0, x => setContoursOfLayer(x, 'i2', [B[5]]));
    now = onGlyph(now, 0, x => setContoursOfLayer(x, 'i1', [B[0]]));
    now = onGlyph(now, 0, x => setLayer(x, 'i2', { name: 'New bowl', lock: true }));
    const back = restoreLayer(now, old, 0, 'i2');
    expect(xs(back.glyphs[0])).toEqual([0, 400, 600, 800]); expect(layersOf(back.glyphs[0])[2]).toMatchObject({ name: 'Old bowl', lock: false, n: 1 });
    expect(back.glyphs[0].meta.masters.Bold.contours.map(c => c[0].x)).toEqual([7, 407, 607, 807]); // the master's own, as it was
    expect(layerOfStep(now, back, 0)).toBe('i2'); expect(restoreLayer(back, old, 0, 'i2')).toBe(back);
    // a layer that is gone comes back above the one it lay on
    const gone = onGlyph(old, 0, x => removeLayer(x, 'i2'));
    const again = restoreLayer(gone, old, 0, 'i2');
    expect(runs(again.glyphs[0])).toEqual([['i1', 2], ['i2', 1], ['i3', 2]]); expect(again.glyphs[0].contours).toEqual(old.glyphs[0].contours); expect(fits(again.glyphs[0])).toBe(true);
    // a sketch, and what cannot be put back
    const s = onGlyph(old, 0, x => addLayer(x, { kind: 'sketch', contours: [B[5]] })); const cleared = onGlyph(s, 0, x => setContoursOfLayer(x, 's1', []));
    expect(restoreLayer(cleared, s, 0, 's1').glyphs[0].meta.background).toEqual([B[5]]);
    expect(restoreLayer(now, old, 0, 'nope')).toBe(now); expect(restoreLayer(now, old, 5, 'i2')).toBe(now);
  });

  it('brings a layer\'s recipes back with it', () => {
    let g = three(); g = { ...g, meta: { ...g.meta, live: [recipe('r1', [B[2]])] } };
    const old = project(g); const now = onGlyph(old, 0, x => removeLayer(x, 'i2'));
    const back = restoreLayer(now, old, 0, 'i2');
    expect(back.glyphs[0].meta.live.map(it => it.id)).toEqual(['r1']); expect(livePieces(back.glyphs[0]).map(x => x.idx)).toEqual([[2]]);
  });
});

describe('layers: records that are damaged', () => {
  const good = [{ id: 'g', kind: 'guides' }, { id: 'i1', kind: 'ink', name: 'A', n: 2 }, { id: 'i2', kind: 'ink', name: 'B', n: 1, lock: true }];
  it('leaves whole records as they are', () => {
    expect(mendLayers(good, 3)).toBe(good); expect(mendLayers(undefined, 3)).toBeUndefined(); expect(mendLayers('x', 3)).toBeUndefined(); expect(mendLayers([], 0)).toBeUndefined();
  });
  it('rebuilds runs that do not add up as one layer', () => {
    expect(mendLayers(good, 5)).toEqual([{ id: 'g', kind: 'guides' }, { id: 'i1', kind: 'ink', name: 'A', n: 5 }]);
    expect(mendLayers([{ id: 'i1', kind: 'ink', n: -1 }, { id: 'i2', kind: 'ink', n: 4 }], 3)).toEqual([{ id: 'i1', kind: 'ink', n: 3 }]);
    expect(mendLayers([{ id: 'i1', kind: 'ink', n: '3' }], 3)).toEqual([{ id: 'i1', kind: 'ink', n: 3 }]);
    expect(layersOf(glyph(B.slice(0, 3), { layers: [{ id: 'i7', kind: 'ink', name: 'A', n: 1 }, { id: 'i8', kind: 'ink', n: 1 }] })).map(l => [l.id, l.n])).toEqual([['g', undefined], ['i7', 3]]);
  });
  it('leaves out what is no layer and keeps the rest', () => {
    const sketch = { id: 's1', kind: 'sketch', name: 'S', contours: [[0, 0, 1, 5, 5, 1, 0, 5, 1], [1, 2], 'x', [0, 0, 1, NaN, 5, 1]], open: [0], live: 'x' };
    const out = mendLayers([null, 7, { kind: 'paint', id: 'x' }, { id: 'g', kind: 'guides' }, { id: 'g2', kind: 'guides' }, sketch, { id: 's1', kind: 'sketch', open: 'all' }, { kind: 'ink', n: 2 },
      { id: 'p1', kind: 'picture', name: 'P' }, { id: 'p2', kind: 'picture', src: 'data:x', x: 0, y: 0, w: 0, h: 5 }, { id: 'p3', kind: 'picture', pic: 'ab', x: 0, y: 0, w: 5, h: 5 }], 2);
    expect(out).toEqual([{ id: 'g', kind: 'guides' }, { id: 's1', kind: 'sketch', name: 'S', contours: [[0, 0, 1, 5, 5, 1, 0, 5, 1]] }, { id: 's1_', kind: 'sketch' }, { id: 'ix7', kind: 'ink', n: 2 },
      { id: 'p1', kind: 'picture', name: 'P' }, { id: 'p3', kind: 'picture', pic: 'ab', x: 0, y: 0, w: 5, h: 5 }]);
    // and a glyph with such records still gives a full list
    const g = glyph(B.slice(0, 2), { layers: [{ id: 's1', kind: 'sketch' }, { id: 'p1', kind: 'picture' }, 5] });
    expect(layersOf(g).map(l => [l.id, l.kind])).toEqual([['s1', 'sketch'], ['g', 'guides'], ['i1', 'ink']]); expect(layersOf(g)[2].n).toBe(2);
  });
});
