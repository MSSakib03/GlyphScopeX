import { describe, it, expect, vi } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject, compileProject } from '../src/fontlab/engine/project.js';
import { createFont } from '../src/fontlab/engine/newFont.js';
import { readSfnt } from '../src/fontlab/engine/sfnt.js';
import { setOutline } from '../src/fontlab/engine/edits.js';
import { setMeta, META_KEYS, packContour } from '../src/fontlab/engine/source.js';
import { readSaved } from '../src/fontlab/engine/savedData.js';
import { projectToUfo, ufoToProject } from '../src/fontlab/engine/ufo.js';
import { addMaster } from '../src/fontlab/engine/masters.js';
import { readGsx, writeGsx } from '../src/studio/gsxFile.js';
import { layersOf, onGlyph, addLayer, removeLayer, setLayer, moveLayer, setContoursOfLayer, exportContours } from '../src/fontlab/engine/layers.js';

const parseCff = (b) => opentype.parse(b);
const open = (buf) => openProject(buf, { parseCff });
const save = (p) => new Uint8Array(compileProject(p, { forStorage: true }));
const gidOf = (p, name) => p.glyphs.findIndex(g => g.name === name);
const kept = (bytes) => { const t = readSfnt(bytes.buffer).tables.get('GSXr'); return JSON.parse(new TextDecoder().decode(t.data ?? t)); };
const enc = new TextEncoder();
const viaUfo = async (p) => (await ufoToProject(new Map(projectToUfo(p).files.map(f => [f.path, typeof f.data === 'string' ? enc.encode(f.data) : f.data])), { createFont, opentype, parseCff })).project;
const viaGsx = (p) => readGsx(new File([writeGsx({ name: 'x', project: p })], 'x.gsx'), { parseCff });
const box = (x, y, w = 100, h = 100) => [{ x, y, on: true }, { x: x + w, y, on: true }, { x: x + w, y: y + h, on: true }, { x, y: y + h, on: true }];
const image = { src: 'data:image/png;base64,iVBORw0KGgo=', x: 20, y: 720, w: 500, h: 640, opacity: 0.4 };
const curve = [{ x: 10.5, y: 0, on: true, smooth: true }, { x: 60, y: 0, on: false, cubic: true }, { x: 90, y: 40, on: false, cubic: true }, { x: 90, y: 80.25, on: true }, { x: 10, y: 80, on: true }];
const line = [{ x: 0, y: 0, on: true }, { x: 300, y: 450, on: true }, { x: 320, y: 700, on: true }];

/** The test font with a letter drawn in layers: three of ink, two sketches, two pictures, the guides locked. */
const layered = async () => {
  let p = await open(makeTestFontBuffer()); const B = gidOf(p, 'B');
  p = setOutline(p, B, { contours: [box(100, 0, 100, 700)] });
  p = setMeta(p, [B], { note: 'in layers' });
  p = onGlyph(p, B, (g) => {
    g = renameLayerTo(g, 'i1', 'Stem');
    g = addLayer(g, { name: 'Bowl', contours: [box(200, 300, 300, 400)] });
    g = addLayer(g, { name: 'Counter', contours: [box(250, 400, 150, 200)], mode: 'cut', tint: 'rose' });
    g = addLayer(g, { name: 'Flourish', contours: [box(500, 0, 80, 80)], out: false, hide: true });
    g = addLayer(g, { kind: 'sketch', name: 'First idea', contours: [curve, line], open: [1], opacity: 0.25 });
    g = addLayer(g, { kind: 'sketch', name: 'Second idea', contours: [line, curve], open: [0], tint: 'amber', lock: true });
    g = addLayer(g, { kind: 'picture', name: 'Scan', ...image });
    g = addLayer(g, { kind: 'picture', name: 'Photo of the sign', pic: 'c0ffee', x: 0, y: 800, w: 700, h: 900, hide: true });
    return setLayer(g, 'g', { lock: true });
  });
  return { p, B };
};
const renameLayerTo = (g, id, name) => setLayer(g, id, { name });
const sameLayers = (q, p, B) => {
  expect(layersOf(q.glyphs[B])).toEqual(layersOf(p.glyphs[B]));
  expect(q.glyphs[B].contours).toEqual(p.glyphs[B].contours);
  expect(q.glyphs[B].meta).toEqual(p.glyphs[B].meta);
};

describe('layers in files', () => {
  it('saves a project without layers byte for byte as before', async () => {
    let p = await open(makeTestFontBuffer()); const [A, B] = [gidOf(p, 'A'), gidOf(p, 'B')];
    p = setMeta(p, [A], { note: 'apex', background: [box(0, 0)], image });
    const first = save(p); const q = await open(first.buffer);
    expect(save(q)).toEqual(first);
    expect(kept(first).meta).toEqual({ A: { note: 'apex', background: [box(0, 0)], image } }); expect(new TextDecoder().decode(first)).not.toContain('"layers"');
    expect(q.glyphs[A].meta).toEqual(p.glyphs[A].meta); expect(q.glyphs[B].meta).toBeUndefined();
    // asking for the layers writes nothing, and layers that were given and taken away leave nothing behind
    expect(layersOf(q.glyphs[A]).map(l => l.kind)).toEqual(['picture', 'sketch', 'guides', 'ink']); expect(layersOf(q.glyphs[B]).map(l => l.kind)).toEqual(['guides', 'ink']);
    expect(save(q)).toEqual(first);
    const there = onGlyph(onGlyph(q, A, g => addLayer(g, { name: 'More', contours: [box(5, 5)] })), B, g => moveLayer(setLayer(g, 'i1', { lock: true }), 'i1', 0));
    expect(new TextDecoder().decode(save(there))).toContain('"layers"');
    const back = onGlyph(onGlyph(there, A, g => removeLayer(g, 'i2')), B, g => moveLayer(setLayer(g, 'i1', { lock: false }), 'i1', 1));
    expect(kept(save(back)).meta).toEqual(kept(first).meta);
    // the UFO's own key likewise
    const lib = (x) => projectToUfo(x).files.find(f => f.path.endsWith('lib.plist')).data;
    expect(lib(q)).toBe(lib(p)); expect(lib(q)).not.toContain('layers');
  });

  it('saves the same drawing as the same bytes on another day, and dates a font that is downloaded', async () => {
    const clock = vi.spyOn(Date, 'now');
    try {
      clock.mockReturnValue(Date.UTC(2026, 0, 1)); const { p } = await layered(); const first = save(p); const font = new Uint8Array(compileProject(p));
      clock.mockReturnValue(Date.UTC(2026, 5, 1, 12, 34, 56));
      expect(save(p)).toEqual(first); expect(save(await open(first.buffer))).toEqual(first);
      const later = compileProject(p); expect(new Uint8Array(later)).not.toEqual(font);
      expect((await open(later)).head.modified).toBe(Date.UTC(2026, 5, 1, 12, 34, 56));
    } finally { clock.mockRestore(); }
  });

  it('knows the new field', () => { expect(META_KEYS).toContain('layers'); });

  it('keeps layers through the project\'s own table', async () => {
    const { p, B } = await layered();
    expect(layersOf(p.glyphs[B]).map(l => [l.id, l.kind, l.name])).toEqual([
      ['p1', 'picture', 'Scan'], ['p2', 'picture', 'Photo of the sign'], ['s1', 'sketch', 'First idea'], ['s2', 'sketch', 'Second idea'], ['g', 'guides', 'Guides'],
      ['i1', 'ink', 'Stem'], ['i2', 'ink', 'Bowl'], ['i3', 'ink', 'Counter'], ['i4', 'ink', 'Flourish'],
    ]);
    const bytes = save(p); const q = await open(bytes.buffer);
    sameLayers(q, p, B);
    expect(save(q)).toEqual(bytes);
    // sketches are packed as the outline is; the first one is the background
    const m = kept(bytes).meta.B;
    expect(m.layers[3]).toEqual({ id: 's2', kind: 'sketch', name: 'Second idea', contours: [packContour(line), packContour(curve)], open: [0], tint: 'amber', lock: true });
    expect(m.layers[2]).toEqual({ id: 's1', kind: 'sketch', name: 'First idea', open: [1], opacity: 0.25 }); expect(m.background).toEqual([curve, line]);
    expect(m.layers[0]).toEqual({ id: 'p1', kind: 'picture', name: 'Scan' }); expect(m.image).toEqual(image);
    expect(layersOf(q.glyphs[B])[3].contours).toEqual([line, curve]);
    // and none of it is in a font that is downloaded
    expect(readSfnt(compileProject(p)).tables.has('GSXr')).toBe(false);
  });

  it('keeps layers through a .gsx file and a UFO', async () => {
    const { p, B } = await layered();
    sameLayers(await viaGsx(p), p, B);
    const u = await viaUfo(p); const b = gidOf(u, 'B');
    expect(layersOf(u.glyphs[b])).toEqual(layersOf(p.glyphs[B])); expect(u.glyphs[b].contours).toEqual(p.glyphs[B].contours); expect(u.glyphs[b].meta).toEqual(p.glyphs[B].meta);
  });

  it('keeps layers with masters, in every file', async () => {
    let { p, B } = await layered();
    p = addMaster(p, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', default: 400 } }).project;
    p = onGlyph(p, B, g => setContoursOfLayer(g, 'i2', [box(200, 300, 360, 400)], { master: 'Bold' }));
    p = onGlyph(p, B, g => moveLayer(g, 'i2', 8)); // the Bowl on top: the contours go along in both masters
    const main = p.glyphs[B].contours.map(c => c[0].x); const bold = p.glyphs[B].meta.masters.Bold.contours.map(c => [c[0].x, c[1].x - c[0].x]);
    expect(main).toEqual([100, 250, 500, 200]); expect(bold).toEqual([[100, 100], [250, 150], [500, 80], [200, 360]]);
    for (const q of [await open(save(p).buffer), await viaGsx(p), await viaUfo(p)]) {
      const b = gidOf(q, 'B');
      expect(layersOf(q.glyphs[b])).toEqual(layersOf(p.glyphs[B])); expect(q.glyphs[b].contours).toEqual(p.glyphs[B].contours); expect(q.glyphs[b].meta.masters).toEqual(p.glyphs[B].meta.masters);
    }
  });

  it('an older reader, which drops the field, still has the whole outline, the background and the first picture', async () => {
    const { p, B } = await layered();
    const m = kept(save(p)).meta.B; const { layers, ...old } = m; // what a build before layers keeps of it (cleanMeta)
    expect(layers).toHaveLength(9); expect(Object.keys(old).sort()).toEqual(['background', 'image', 'note']);
    const q = await open(save(p).buffer); const g = { ...q.glyphs[B], meta: old };
    expect(g.contours).toEqual(p.glyphs[B].contours); expect(g.contours).toHaveLength(4);
    expect(g.meta.background).toEqual([curve, line]); expect(g.meta.image).toEqual(image);
    // and when that file comes back here, it is one layer with its sketch and its picture
    expect(layersOf(g).map(l => [l.id, l.kind, l.name, l.n])).toEqual([['p1', 'picture', 'Photo', undefined], ['s1', 'sketch', 'Sketch', undefined], ['g', 'guides', 'Guides', undefined], ['i1', 'ink', 'Drawing', 4]]);
    expect(exportContours(g)).toBe(g.contours);
  });

  it('mends layer records that are damaged or make no sense when the file is opened', async () => {
    const { p, B } = await layered(); const A = gidOf(p, 'A');
    const recs = p.glyphs[B].meta.layers;
    // runs that do not add up to the contours there are: one layer again, the rest as it was
    let bad = setMeta(p, [B], { layers: recs.map(l => (l.id === 'i2' ? { ...l, n: 5 } : l)) });
    let q = await open(save(bad).buffer);
    expect(layersOf(q.glyphs[B]).map(l => [l.id, l.n])).toEqual([['p1', undefined], ['p2', undefined], ['s1', undefined], ['s2', undefined], ['g', undefined], ['i1', 4]]);
    expect(q.glyphs[B].meta.layers[5]).toEqual({ id: 'i1', kind: 'ink', name: 'Stem', n: 4 }); expect(q.glyphs[B].contours).toEqual(p.glyphs[B].contours);
    expect(layersOf(q.glyphs[B])[3].contours).toEqual([line, curve]);
    // nonsense
    bad = setMeta(setMeta(p, [B], { layers: [7, { kind: 'ink' }, { id: 's9', kind: 'sketch', contours: [[1, 2], packContour(line)] }, { id: 'p9', kind: 'picture', src: 5 }] }), [A], { layers: { id: 'i1' } });
    q = await open(save(bad).buffer);
    expect(q.glyphs[B].meta.layers).toEqual([{ id: 'ix1', kind: 'ink', n: 4 }, { id: 's9', kind: 'sketch', contours: [packContour(line)] }]);
    expect(layersOf(q.glyphs[B]).map(l => l.id)).toEqual(['p1', 's1', 'g', 'ix1', 's9']); expect(q.glyphs[B].contours).toHaveLength(4);
    expect(q.glyphs[A].meta).toBeUndefined(); expect(layersOf(q.glyphs[A]).map(l => l.kind)).toEqual(['guides', 'ink']);
    // through a UFO the same
    const u = await viaUfo(setMeta(p, [B], { layers: recs.map(l => (l.id === 'i2' ? { ...l, n: 5 } : l)) }));
    expect(layersOf(u.glyphs[gidOf(u, 'B')]).filter(l => l.kind === 'ink').map(l => [l.id, l.n])).toEqual([['i1', 4]]);
  });

  it('keeps a glyph\'s layers in a table that is damaged elsewhere', () => {
    const layers = [{ id: 'g', kind: 'guides' }, { id: 'i1', kind: 'ink', name: 'Stem', n: 1 }, { id: 'i2', kind: 'ink', name: 'Bowl', n: 2 }];
    const saved = { v: 3, rules: [], anchors: [], meta: { a: { note: 'one' }, b: { layers, note: 'two' }, c: { layers: [{ id: 'i1', kind: 'ink', name: 'x', n: 0 }] } } };
    const { data, lost } = readSaved(enc.encode(JSON.stringify(saved).replace('{"note":"one"}', '{"note:"one"}')));
    expect(data.meta).toEqual({ b: saved.meta.b, c: saved.meta.c }); expect(lost).toHaveLength(1);
  });
});
