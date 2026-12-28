import { beforeAll, describe, expect, it } from 'vitest';
import opentype from 'opentype.js';
import { openProject } from '../src/fontlab/engine/project.js';
import { makeTestFontBuffer } from './fixture.js';
import { setOutline } from '../src/fontlab/engine/edits.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { boundsOfContours } from '../src/fontlab/engine/outline.js';
import { roundOff } from '../src/fontlab/engine/roundOff.js';
import { JOBS } from '../src/fontlab/engine/shapeJobs.js';
import { anyEffect, effectLists, effectView, keepEffects, knowEffects, setEffects } from '../src/fontlab/engine/layerEffects.js';
import { addLayer, duplicateLayer, layersOf, mergeLayers, onGlyph } from '../src/fontlab/engine/layers.js';
import { livePieces, addPiece } from '../src/fontlab/engine/live.js';
import { asleepCount } from '../src/fontlab/engine/asleep.js';
import { mendLayers } from '../src/fontlab/engine/source.js';

const box = (x, y, w, h) => [{ x, y, on: true }, { x, y: y + h, on: true }, { x: x + w, y: y + h, on: true }, { x: x + w, y, on: true }];
const width = (g) => { const b = boundsOfContours(g.contours); return b.xMax - b.xMin; };
let p0; const gid = 1;
beforeAll(async () => { await loadPathOps(); p0 = await openProject(makeTestFontBuffer(), { parseCff: b => opentype.parse(b) }); p0 = setOutline(p0, gid, { contours: [box(100, 0, 100, 700)] }); });
const step = (p, fn) => followAll(p, fn(p)); const fx = (p, s) => step(p, q => onGlyph(q, gid, g => setEffects(g, 'i1', s))); const ink = p => layersOf(p.glyphs[gid]).find(l => l.kind === 'ink');

describe('corners rounded, also beside curves', () => {
  it('cuts each corner by the radius and leaves the edges as they were', () => {
    const [c] = roundOff([box(0, 0, 200, 300)], 40); expect(c.filter(p => p.on)).toHaveLength(8); expect(boundsOfContours([c])).toMatchObject({ xMin: 0, xMax: 200, yMin: 0, yMax: 300 }); expect(c.filter(p => !p.on).every(p => [p.x, 200 - p.x, p.y, 300 - p.y].filter(v => Math.abs(v - 40 * (1 - 0.5523)) < 1).length === 1)).toBe(true); // (the handles of a circle's arc)
    const half = [{ x: 0, y: 0, on: true }, { x: 0, y: 110, on: false, cubic: true }, { x: 90, y: 200, on: false, cubic: true }, { x: 200, y: 200, on: true }, { x: 200, y: 0, on: true }]; const [d] = roundOff([half], 30); expect(d.filter(p => p.on)).toHaveLength(6); expect(d.filter(p => p.smooth)).toHaveLength(6);
    const o = [{ x: 0, y: 50, on: true, smooth: true }, { x: 0, y: 78, on: false, cubic: true }, { x: 22, y: 100, on: false, cubic: true }, { x: 50, y: 100, on: true, smooth: true }, { x: 100, y: 100, on: false, cubic: true }, { x: 100, y: 0, on: false, cubic: true }, { x: 50, y: 0, on: true, smooth: true }, { x: 22, y: 0, on: false, cubic: true }, { x: 0, y: 22, on: false, cubic: true }]; expect(roundOff([o], 20)[0]).toBe(o);
  });
  it('makes two corners share a short edge', () => { const [c] = roundOff([box(0, 0, 20, 300)], 80); const b = boundsOfContours([c]); expect(b.xMax).toBe(20); expect(c.every(p => p.x >= 0 && p.x <= 20)).toBe(true); });
});
describe('lasting effects on a layer (L25)', () => {
  it('are set anew from the plain shape each time, and leave no trace when taken off', () => {
    const a = fx(p0, { weight: 20 }); expect(width(a.glyphs[gid])).toBe(140); const b = fx(a, { weight: 10, round: 20 }); expect(width(b.glyphs[gid])).toBe(120); const c = fx(b, { slant: 10 }); expect(width(c.glyphs[gid])).toBe(100 + Math.round(700 * Math.tan(Math.PI / 18)));
    const d = fx(c, {}); expect(d.glyphs[gid].contours).toEqual(p0.glyphs[gid].contours); expect(d.glyphs[gid].meta?.layers).toBeUndefined(); expect(fx(b, { weight: 10, round: 20 })).toBe(b);
  });
  it('switched off show the plain shape, and take its changes when they come back', () => {
    const on = fx(p0, { weight: 20 }); const off = fx(on, { weight: 20, off: true }); expect(off.glyphs[gid].contours).toEqual(p0.glyphs[gid].contours); expect(ink(off).fx).toMatchObject({ weight: 20, off: true }); const wide = step(off, p => setOutline(p, gid, { contours: [box(100, 0, 200, 700)] })); expect(ink(wide).fx).toMatchObject({ weight: 20, off: true }); expect(width(fx(wide, { weight: 20 }).glyphs[gid])).toBe(240);
  });
  it('take in what is drawn afterwards, follow a move, and become part of a shape that is changed by hand', () => {
    const on = fx(p0, { weight: 20 }); const cs = on.glyphs[gid].contours; const more = step(on, p => setOutline(p, gid, { contours: [...cs, box(400, 0, 100, 300)] })); expect(boundsOfContours(more.glyphs[gid].contours).xMax).toBe(520); expect(ink(more).fx.from['']).toHaveLength(2); expect(fx(more, {}).glyphs[gid].contours).toHaveLength(2);
    const moved = step(on, p => setOutline(p, gid, { contours: cs.map(c => c.map(q => ({ ...q, x: q.x + 50 }))) })); expect(boundsOfContours(fx(moved, {}).glyphs[gid].contours)).toMatchObject({ xMin: 150, xMax: 250 });
    const bent = step(on, p => setOutline(p, gid, { contours: cs.map(c => c.map((q, i) => (i ? q : { ...q, x: q.x - 30 }))) })); expect(ink(bent).fx).toBeFalsy(); expect(bent.glyphs[gid].contours).not.toEqual(cs); const kept = step(on, p => onGlyph(p, gid, g => keepEffects(g, 'i1'))); expect(kept.glyphs[gid].contours).toEqual(cs); expect(ink(kept).fx).toBeFalsy();
  });
  it('do nothing to other layers; a copy has its own; a merged layer has none', () => {
    let q = step(fx(p0, { weight: 20 }), p => onGlyph(p, gid, g => addLayer(g, { kind: 'ink', contours: [box(500, 0, 50, 50)] }))); expect(ink(q).fx.weight).toBe(20); expect(boundsOfContours(q.glyphs[gid].contours).xMax).toBe(550); const two = step(q, p => onGlyph(p, gid, g => duplicateLayer(g, 'i1'))); expect(layersOf(two.glyphs[gid]).filter(l => anyEffect(l.fx))).toHaveLength(2); q = step(q, p => onGlyph(p, gid, g => mergeLayers(g, 'i1', 'i2'))); expect(ink(q).fx).toBeFalsy();
  });
  it('are refused, and nothing changes, when nothing would be left of the shape', () => { expect(setEffects(setOutline(p0, gid, { contours: [box(0, 0, 30, 30)] }).glyphs[gid], 'i1', { weight: -40 })).toBeNull(); });
  it('let strokes rest: they are strokes again when the effects go, and are not taken for lost ones', () => {
    const drawn = step(setOutline(p0, gid, { contours: [] }), p => addPiece(p, gid, { id: 'k1', kind: 'stroke', line: Array.from({ length: 30 }, (_, i) => [100 + i * 10, 300, 0.5]), brush: { width: 60 } })); expect(livePieces(drawn.glyphs[gid])).toHaveLength(1); const on = fx(drawn, { weight: 15 }); expect(livePieces(on.glyphs[gid])).toHaveLength(0); expect(asleepCount(on.glyphs[gid])).toBe(0); const back = fx(on, { weight: 15, off: true }); expect(livePieces(back.glyphs[gid])).toHaveLength(1); expect(back.glyphs[gid].contours).toEqual(drawn.glyphs[gid].contours);
  });
  it('are read back from a file only when they are whole', () => { const { layers } = fx(p0, { weight: 20 }).glyphs[gid].meta; expect(mendLayers(layers, 1)).toBe(layers); const bad = layers.map(l => (l.fx ? { ...l, fx: { ...l.fx, from: { '': [[1, 2]] } } } : l)); expect(mendLayers(bad, 1).some(l => l.fx)).toBe(false); });
});
describe('while a slider moves', () => {
  it('there is the plain shape to work from, and the job makes what the letter gets', () => {
    const on = fx(p0, { weight: 20, slant: 5 }); const more = onGlyph(on, gid, g => addLayer(g, 'ink')); const view = effectView(on.glyphs[gid], 'i1'); expect(view.plain.map(c => c.map(({ x, y }) => [x, y]))).toEqual(p0.glyphs[gid].contours.map(c => c.map(({ x, y }) => [x, y]))); expect(layersOf(more.glyphs[gid]).length).toBeGreaterThan(1);
    const next = { weight: 8, round: 30, slant: -4 }; const made = JOBS.effects.run({ contours: view.plain, fx: next }); expect(view.of(made)).toEqual(made); expect(boundsOfContours(made)).toEqual(boundsOfContours(fx(on, next).glyphs[gid].contours));
  });
});
describe('in a letter with another master', () => {
  const curved = [{ x: 0, y: 0, on: true }, { x: 0, y: 300, on: true }, { x: 60, y: 380, on: false, cubic: true }, { x: 160, y: 380, on: false, cubic: true }, { x: 200, y: 300, on: true }, { x: 200, y: 0, on: true }];
  it('weight keeps every point, so that the masters go on fitting each other', () => {
    const bold = curved.map(p => ({ ...p, x: p.x * 1.3 })); const g = { ...p0.glyphs[gid], contours: [curved], meta: { masters: { Bold: { contours: [bold], advance: 500 } } } };
    const made = setEffects(g, 'i1', { weight: 12 }); expect(made).toBeTruthy(); expect(made.contours[0]).toHaveLength(6); expect(made.meta.masters.Bold.contours[0]).toHaveLength(6); expect(width(made)).toBeGreaterThan(218); expect(setEffects(g, 'i1', { weight: -12 })).toBeTruthy();
    expect(setEffects({ ...g, contours: [box(0, 0, 40, 300)], meta: { masters: { Bold: { contours: [box(0, 0, 60, 300)], advance: 500 } } } }, 'i1', { weight: -30 })).toBeNull();
  });
});
describe('effects the worker has worked out already', () => {
  it('make the very same letter as when the page does it, and only for the shapes they are of', () => {
    const g = p0.glyphs[gid]; const id = layersOf(g).find(l => l.kind === 'ink').id; const fx = { weight: 0, round: 30, slant: 12 }; const plain = setEffects(g, id, fx); const lists = effectLists(g, id); expect(lists).toHaveLength(1);
    lists.forEach(cs => knowEffects(cs, fx, false, JOBS.effects.run({ contours: cs, fx }))); expect(setEffects(g, id, fx)).toEqual(plain);
    const other = setOutline(p0, gid, { contours: [box(100, 0, 130, 700)] }).glyphs[gid]; const oid = layersOf(other).find(l => l.kind === 'ink').id; const b = boundsOfContours(setEffects(other, oid, { round: 30 }).contours); expect(b.xMax - b.xMin).toBe(130);
    knowEffects(lists[0], { round: 9 }, false, [box(0, 0, 7, 7)]); expect(width(setEffects(g, id, { round: 9 }))).toBe(7); expect(width(setEffects(g, id, { round: 10 }))).toBe(100); // (it is the known one that is taken)
  });
});
