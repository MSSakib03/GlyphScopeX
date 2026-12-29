// Shapes, layers and drawing aids: faults found in the second round of the deep audit, each told by what the user saw.
import { beforeAll, describe, expect, it } from 'vitest';
import { addLayer, copyLayerTo, layersOf, lockShapes, onGlyph, restoreLayer, setLayer } from '../src/fontlab/engine/layers.js';
import { keepLocked, lockBroken } from '../src/fontlab/engine/lockedLayers.js';
import { soon } from '../src/studio/afterChange.js';
import { decompose, setOutline, setSpacing } from '../src/fontlab/engine/edits.js';
import { knifeMore } from '../src/fontlab/engine/toolMore.js';
import { combineContours, loadPathOps } from '../src/fontlab/engine/pathops.js';
import { holds, wholeShapes } from '../src/fontlab/engine/contourOps.js';
import { alignChosen, shapeAt } from '../src/fontlab/engine/canvasOps.js';
import { shapeContours } from '../src/fontlab/engine/liveShapes.js';
import { asLines, pointInPolygon, reverseContour, signedArea } from '../src/fontlab/engine/outline.js';
import { newRuler, packRuler, readRulers } from '../src/fontlab/engine/rulers.js';
import { addKnot, drawPiece, placedPiece, strokePiece } from '../src/fontlab/engine/live.js';
import { rebuildEarly } from '../src/studio/commands.js';

const box = (x, y, w = 100, h = 100) => [{ x, y, on: true }, { x, y: y + h, on: true }, { x: x + w, y: y + h, on: true }, { x: x + w, y, on: true }];
const hole = (...a) => reverseContour(box(...a));
const glyph = (contours, meta, name = 'a', components = []) => ({ name, unicodes: [], advance: 600, contours, components, ...(meta && { meta }) });
const project = (...glyphs) => ({ upm: 1000, glyphs, design: { axes: [{ tag: 'wght', name: 'Weight', min: 400, default: 400, max: 700 }], masters: [{ name: 'Bold', location: { wght: 700 } }] } });
/** Whether a place is inked (contours may lie over each other). */
const inked = (cs, x, y) => cs.reduce((n, c) => n + (pointInPolygon(x, y, asLines(c)) ? Math.sign(signedArea(c)) : 0), 0) !== 0;
beforeAll(async () => { await loadPathOps(); });

describe('the Knife with a gap and one side kept', () => {
  const B = [box(0, 0, 300, 700), hole(100, 100, 100, 150), hole(100, 450, 100, 150)];
  it('the counter of the half that goes goes with it, and is not left as ink', () => {
    const up = knifeMore(B, { x: -50, y: 350 }, { x: 350, y: 350 }, { gap: 20, keep: 'above' }); expect(up).toHaveLength(2); expect(inked(up, 150, 175)).toBe(false); expect(inked(up, 50, 500)).toBe(true); expect(inked(up, 150, 500)).toBe(false);
    const low = knifeMore(B, { x: -50, y: 350 }, { x: 350, y: 350 }, { gap: 20, keep: 'below' }); expect(low).toHaveLength(2); expect(inked(low, 150, 500)).toBe(false); expect(inked(low, 150, 175)).toBe(false); expect(inked(low, 50, 175)).toBe(true);
  });
  it('a shape the cut does not reach stays, also where it lies over one that is cut', () => {
    const other = box(250, 0, 200, 100); const up = knifeMore([...B, other], { x: -50, y: 350 }, { x: 350, y: 350 }, { gap: 20, keep: 'above' }); expect(up).toContain(other);
  });
});

describe('which hole belongs to which shape', () => {
  const ring = [box(0, 0, 500, 500), hole(150, 150, 200, 200)]; const bar = box(-50, 140, 480, 220); // (a bar over the whole counter, as in θ)
  it('a hole belongs to the contour it was drawn for, not to a smaller one that lies over it', () => {
    expect(wholeShapes([...ring, bar], [0, 1, 2])).toEqual([[0, 1], [2]]); expect(wholeShapes([bar, ...ring], [0, 1, 2])).toEqual([[0], [1, 2]]);
    const eye = [...ring, box(200, 200, 100, 100), hole(230, 230, 40, 40)]; expect(wholeShapes(eye, [0, 1, 2, 3])).toEqual([[0, 1], [2, 3]]); expect(wholeShapes(eye.slice().reverse(), [0, 1, 2, 3])).toEqual([[0, 1], [2, 3]]);
  });
  it('a click on such a bar takes the bar alone', () => { expect(shapeAt([...ring, bar], 50, 250)).toEqual([2]); expect(shapeAt([...ring, bar], 50, 50)).toEqual([0, 1]); });
  it('"Cut the front shape out" cuts with the whole bar', () => { const next = combineContours([...ring, bar], [0, 1, 2], 'difference'); expect(inked(next, 50, 250)).toBe(false); expect(inked(next, 250, 250)).toBe(false); expect(inked(next, 250, 50)).toBe(true); });
  it('aligning the letter and the bar leaves the counter in the letter', () => {
    const cs = [...ring, bar]; const next = alignChosen(project(glyph(cs)), glyph(cs), cs, new Set(cs.flatMap((c, i) => c.map((_, k) => `${i}:${k}`))), 'left').run(cs);
    expect(next[1][0].x - next[0][0].x).toBe(150); expect(next[2][0].x).toBe(-50);
  });
  it('"Keep what is common" with a part of an o does not fill its counter', () => {
    const o = shapeContours({ kind: 'ring', x: 0, y: 0, w: 500, h: 500, thickness: 60 }); const next = combineContours([...o, box(-50, 200, 80, 100)], [0, 2], 'intersect');
    expect(inked(next, 250, 250)).toBe(false); expect(inked(next, 15, 250)).toBe(true);
  });
  it('an outer contour joined with a shape in its counter, the counter not chosen: the shape is still there', () => { const next = combineContours([...ring, box(-50, 200, 300, 60)], [0, 2], 'union'); expect(inked(next, 200, 230)).toBe(true); expect(inked(next, 300, 300)).toBe(false); });
  it('a place on the level of a narrow tip is told right', () => {
    // (the line to the right runs through the tip, where it goes in and out within half a unit)
    const c = [{ x: 0, y: 0, on: true }, { x: 0, y: 200, on: true }, { x: 100, y: 200, on: true }, { x: 100, y: 101, on: true }, { x: 300, y: 100, on: true }, { x: 100, y: 99, on: true }, { x: 100, y: 0, on: true }];
    for (let y = 99; y <= 101; y++) { expect(holds(c, 50, y)).toBe(true); expect(holds(c, -50, y)).toBe(false); }
    const spike = [{ x: 0, y: 0, on: true }, { x: 50, y: 300, on: true }, { x: 100, y: 0, on: true }]; expect(holds(spike, -20, 299)).toBe(false);
  });
});

describe('locked shapes and layers', () => {
  const base = project(glyph([box(0, 0), box(200, 0), box(400, 0)])); const one = onGlyph(base, 0, g => lockShapes(g, 'i1', [1]));
  const layered = { ...base, glyphs: [setLayer(addLayer(base.glyphs[0], { contours: [box(600, 0)] }), 'i2', { lock: true })] };
  const move = (p, which, dx) => setOutline(p, 0, { contours: p.glyphs[0].contours.map((c, i) => c.map(q => ({ ...q, x: q.x + (which.includes(i) ? dx : 0) }))) });
  it('a locked shape that a script moves to the side by itself stays where it was', () => {
    expect(keepLocked(one, move(one, [1], 30)).project).toBe(one); expect(keepLocked(layered, move(layered, [3], 30)).project).toBe(layered);
  });
  it('the white beside the letter can still be set, and what is not locked moved', () => {
    [[one, [0]], [layered, [0, 1]]].forEach(([p, free]) => { expect(keepLocked(p, setSpacing(p, 0, { lsb: 50 })).kept).toEqual([]); expect(keepLocked(p, move(p, free, 30)).kept).toEqual([]); });
  });
  it('a side that is held (the padlock) moves the letter back after a drag, with its locked shape', () => {
    const p = { ...one, raw: {}, rules: [], anchors: [], glyphs: one.glyphs.map(g => ({ ...g, meta: { ...g.meta, hold: 'l' } })) }; const { project: next, kept } = soon(p, move(p, [0], -30));
    expect(kept).toEqual([]); expect(next.glyphs[0].contours.map(c => c[0].x)).toEqual([0, 230, 430]); expect(lockBroken(p.glyphs[0], next.glyphs[0], { followed: true })).toBe(null);
  });
});

describe('layers and letters built from parts', () => {
  const part = (glyphNo, dx) => ({ glyph: glyphNo, a: 1, b: 0, c: 0, d: 1, dx, dy: 0, flags: 0 });
  const p0 = project(glyph([box(0, 0)], { masters: { Bold: { contours: [box(3, 0)], advance: 640 } } }), glyph([], { masters: { Bold: { contours: [], advance: 640, parts: [{ dx: 60, dy: 0 }] } } }, 'b', [part(0, 50)]));
  const p = onGlyph(p0, 1, g => addLayer(g, { kind: 'sketch', contours: [box(1, 1)], tint: '#f00' }));
  it('a drawing is not copied into a letter built from parts, where nobody would see it; nor is it taken away', () => {
    expect(copyLayerTo(p0, 0, 'i1', [1], { move: true })).toBe(p0); expect(layersOf(copyLayerTo(p, 1, 's1', [0]).glyphs[0]).some(l => l.kind === 'sketch')).toBe(true);
  });
  it('the drawing layer put back as it was before the parts were taken apart: the parts are there again, and back', () => {
    const drawn = decompose(p, 1); const back = restoreLayer(drawn, p, 1, 'i1').glyphs[1]; expect(back.contours).toEqual([]); expect(back.components).toEqual(p.glyphs[1].components); expect(back.meta).toEqual(p.glyphs[1].meta);
    const again = restoreLayer({ ...drawn, glyphs: [drawn.glyphs[0], back] }, drawn, 1, 'i1').glyphs[1]; expect(again.components).toEqual([]); expect(again.contours).toEqual(drawn.glyphs[1].contours); expect(again.meta.masters).toEqual(drawn.glyphs[1].meta.masters);
  });
  it('beside another layer that is drawn by now, it comes back as the parts looked, in every master', () => {
    const now = onGlyph(decompose(p, 1), 1, g => setOutline({ glyphs: [addLayer(g, { contours: [box(300, 0)] })] }, 0, {}).glyphs[0]); const back = restoreLayer(now, p, 1, 'i1').glyphs[1];
    expect(back.contours.map(c => c[0].x)).toEqual([50, 300]); expect(back.meta.masters.Bold.contours.map(c => c[0].x)).toEqual([63, 300]); expect(back.components).toEqual([]);
  });
});

describe('aids and live strokes', () => {
  it('a ruler can be laid in a letter however many others have one', () => {
    const list = Array.from({ length: 80 }, (_, i) => packRuler({ ...newRuler('straight'), of: `g${i}` })); expect(readRulers(list)).toHaveLength(80);
    expect(readRulers(Array.from({ length: 80 }, () => packRuler({ ...newRuler('straight'), of: 'a' })))).toHaveLength(50); // (one letter has fifty at most)
  });
  it('a place added to a stroke keeps the lean of the pen: from 175° to 5° it is ten degrees', () => {
    const it0 = { id: 's', kind: 'stroke', size: 60, brush: { kind: 'round' }, line: [[0, 0, 0.5, 0, 175], [100, 0, 0.5, 10, 5]] }; const lean = addKnot(it0, 50, 0).line[1][4]; expect(((lean % 180) + 180) % 180).toBe(0);
    expect(addKnot({ ...it0, line: [[0, 0, 0.5, 0, 40], [100, 0, 0.5, 10, 60]] }, 50, 0).line[1][4]).toBe(50);
  });
  it('a stroke with a pattern of a glyph that was changed before the shape tools had loaded is painted anew once they have', () => {
    const motif = glyph([box(0, 0, 20, 20)], null, 'm'); const s = strokePiece({ line: [{ x: 0, y: 0 }, { x: 0, y: 500 }], size: 60, brush: { kind: 'pattern', motif: 'glyph:m' } });
    const bare = project(glyph([]), motif); const made = drawPiece(bare, s); const at = project(glyph(made, { live: [placedPiece(s, made)] }), motif);
    const early = setOutline(at, 1, { contours: [box(0, 0, 60, 20)] }); const now = rebuildEarly(early, at); expect(now.glyphs[0].contours).toEqual(drawPiece(early, s)); expect(now.glyphs[0].contours).not.toEqual(made); expect(rebuildEarly(at, at)).toBe(at);
  });
});
