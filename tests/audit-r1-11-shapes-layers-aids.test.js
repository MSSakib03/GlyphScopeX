// Shapes, layers and drawing aids: faults found in the deep audit, each told by what the user saw.
import { describe, it, expect } from 'vitest';
import { addLayer, copyLayerTo, forExport, hiddenShapes, hideShapes, layersOf, lockShapes, onGlyph, restoreLayer, setContoursOfLayer } from '../src/fontlab/engine/layers.js';
import { layerOps } from '../src/fontlab/engine/layerOps.js';
import { changePieces, drawPiece, followLive, livePieces, placedPiece, strokePiece } from '../src/fontlab/engine/live.js';
import { setOutline } from '../src/fontlab/engine/edits.js';
import { knifeCut } from '../src/fontlab/engine/drawTools.js';
import { knifeMore } from '../src/fontlab/engine/toolMore.js';
import { alignChosen, distributeShapes } from '../src/fontlab/engine/canvasOps.js';
import { penAdd, penClose, penPull, penStart } from '../src/fontlab/engine/penTool.js';
import { pusher } from '../src/fontlab/engine/pushShape.js';
import { brickFrom } from '../src/fontlab/engine/bricks.js';
import { toSegments } from '../src/fontlab/engine/contourOps.js';
import { exactBounds, reverseContour, signedArea } from '../src/fontlab/engine/outline.js';
import { shapeContours } from '../src/fontlab/engine/liveShapes.js';
import { fixJoins } from '../src/fontlab/engine/joins.js';
import { between } from '../src/fontlab/engine/twice.js';
import { combineContours, loadPathOps, pathOpsReady } from '../src/fontlab/engine/pathops.js';
import { boolPick, liveShapesOf } from '../src/studio/shapeLive.js';

const box = (x, y, w = 100, h = 100) => [{ x, y, on: true }, { x, y: y + h, on: true }, { x: x + w, y: y + h, on: true }, { x: x + w, y, on: true }];
const glyph = (contours, meta, name = 'a') => ({ name, unicodes: [], advance: 600, contours, components: [], ...(meta && { meta }) });
const project = (...glyphs) => ({ upm: 1000, glyphs, design: { axes: [{ tag: 'wght', name: 'Weight', min: 400, default: 400, max: 700 }], masters: [{ name: 'Bold', location: { wght: 700 } }] } });
const all = (cs) => new Set(cs.flatMap((c, i) => c.map((_, k) => `${i}:${k}`)));
const area = (cs) => cs.reduce((s, c) => s + Math.abs(signedArea(c)), 0);
const lefts = (cs) => cs.map(c => Math.min(...c.map(p => p.x)));

// (first: the shape tools have not loaded yet)
it('a letter that a joined stroke takes its pattern from can be changed before the shape tools have loaded', () => {
  expect(pathOpsReady()).toBe(false);
  const s = (id, x) => ({ ...strokePiece({ line: [{ x, y: 0 }, { x, y: 500 }], size: 60, brush: { kind: 'pattern', motif: 'glyph:m' } }), id }); const drawn = [box(0, 0)];
  const p = project(glyph(drawn, { live: [placedPiece({ id: 'j', kind: 'join', items: [s('s1', 0), s('s2', 100)] }, drawn)] }), glyph([box(0, 0, 20, 20)], null, 'm'));
  const next = setOutline(p, 1, { contours: [box(0, 0, 30, 30)] }); expect(followLive(p, next).glyphs[0].contours).toBe(drawn);
});

describe('layers', () => {
  const two = () => addLayer(glyph([box(0, 0)]), { contours: [box(200, 0), box(400, 0)] });
  it('a layer put back has the shapes hidden and locked that it had then', () => {
    const p = project(two()); const hid = onGlyph(p, 0, g => lockShapes(hideShapes(g, 'i2', [0]), 'i2', [1])); const back = restoreLayer(hid, p, 0, 'i2');
    expect(hiddenShapes(back.glyphs[0])).toEqual([]); expect(layersOf(back.glyphs[0]).at(-1).fix).toEqual([]);
    const again = restoreLayer(back, hid, 0, 'i2'); expect(layersOf(again.glyphs[0]).at(-1)).toMatchObject({ hid: [0], fix: [1] }); expect(restoreLayer(again, hid, 0, 'i2')).toBe(again);
  });
  it('a layer put back is as it was in the other masters too, also when only one of them was changed', () => {
    const g = two(); const p = project({ ...g, meta: { ...g.meta, masters: { Bold: { contours: g.contours.map(c => c.map(q => ({ ...q, x: q.x + 7 }))), advance: 700 } } } });
    const now = onGlyph(p, 0, x => setContoursOfLayer(x, 'i2', [box(1, 1), box(2, 2)], { master: 'Bold' }));
    expect(restoreLayer(now, p, 0, 'i2').glyphs[0].meta.masters.Bold.contours).toEqual(p.glyphs[0].meta.masters.Bold.contours);
  });
  it('a stroke of a layer put back is a stroke again', async () => {
    await loadPathOps(); const it0 = strokePiece({ line: [{ x: 0, y: 0 }, { x: 0, y: 500 }], size: 60, brush: { kind: 'round' } });
    const p0 = project(two()); const made = drawPiece(p0, it0); const p = onGlyph(p0, 0, g => addLayer(g, { contours: made, live: [placedPiece(it0, made)] }));
    const wide = changePieces(p, [0], it => ({ ...it, size: 120 })); const back = restoreLayer(wide, p, 0, 'i3').glyphs[0];
    expect(livePieces(back).map(x => [x.item.id, x.item.size])).toEqual([[it0.id, 60]]); expect(back.meta.live).toHaveLength(1);
  });
  it('a layer copied to another letter keeps its hidden and locked shapes', () => {
    const p = onGlyph(project(two(), glyph([], null, 'b')), 0, g => lockShapes(hideShapes(g, 'i2', [0]), 'i2', [1]));
    expect(layersOf(copyLayerTo(p, 0, 'i2', [1]).glyphs[1]).at(-1)).toMatchObject({ hid: [0], fix: [1] });
  });
  it('what a cut layer leaves begins at the same point in every master, so the styles between are not twisted', async () => {
    await loadPathOps(); let turned = 0;
    for (let k = 0; k < 40; k++) {
      const [y1, y2, d1, d2] = [100 + (k * 37) % 90, 100 + (k * 53) % 90, (k * 7) % 41 - 20, (k * 11) % 41 - 20];
      const g = addLayer(glyph([box(100, 0, 60, 500), box(300, d1, 60, 500)]), { contours: [box(60, y1, 120, 60)], mode: 'cut' });
      const bold = [box(80, 0, 120, 500), box(300, d2, 120, 500), box(40, y2, 180, 50)];
      const made = forExport(project({ ...g, meta: { ...g.meta, masters: { Bold: { contours: bold, advance: 700 } } } }), layerOps()).glyphs[0]; const there = made.meta.masters.Bold.contours;
      expect(there.map(c => c.length)).toEqual(made.contours.map(c => c.length));
      if (made.contours.some((c, i) => c.some((q, j) => Math.hypot(q.x - there[i][j].x, q.y - there[i][j].y) > 160))) turned++;
    }
    expect(turned).toBe(0);
  });
});

describe('knife', () => {
  it('a cut through the bottom of a notch gives the same three pieces whichever way it is drawn', async () => {
    await loadPathOps(); const v = [[[0, 0], [0, 100], [50, 50], [100, 100], [100, 0]].map(([x, y]) => ({ x, y, on: true }))]; const [a, b] = [{ x: 110, y: 50 }, { x: -10, y: 50 }];
    const cut = knifeCut(v, a, b); expect(cut.map(c => Math.abs(signedArea(c))).sort((x, y) => x - y)).toEqual([1250, 1250, 5000]); expect(area(knifeCut(v, b, a))).toBe(area(v));
  });
  it('the side that goes is found by where the ink lies, also when a corner is cut off', async () => {
    await loadPathOps(); const cut = (keep) => knifeMore([box(0, 0)], { x: -20, y: -20 }, { x: 120, y: 120 }, { keep });
    expect(cut('above')).toHaveLength(1); expect(cut('above')[0].some(p => p.x === 0 && p.y === 100)).toBe(true); expect(cut('below')).toHaveLength(1); expect(cut('below')[0].some(p => p.x === 100 && p.y === 0)).toBe(true);
  });
});

describe('shapes with holes', () => {
  const o = [box(100, 0, 300, 300), reverseContour(box(150, 50, 200, 200))]; const p = { os2: { sCapHeight: 700 }, hhea: { ascender: 800 } }; const g = { advance: 600 };
  it('an o is aligned as one shape: its counter stays in its middle', () => {
    const one = alignChosen(p, g, o, all(o), 'left'); expect(one.label).toBe('Aligned to the glyph'); expect(lefts(one.run(o))).toEqual([0, 50]);
    const cs = [...o, box(500, 0, 40, 40)]; expect(lefts(alignChosen(p, g, cs, all(cs), 'right').run(cs))).toEqual([240, 290, 500]);
    // an island in the counter is a shape of its own
    const at = [...o, box(230, 100, 20, 20)]; expect(lefts(alignChosen(p, g, at, all(at), 'left').run(at))).toEqual([100, 150, 100]);
  });
  it('gaps are made equal between shapes, not between a shape and its counter', () => {
    const cs = [...o, box(410, 0, 50, 50), box(700, 0, 50, 50)]; expect(lefts(distributeShapes(cs, all(cs), 'x'))).toEqual([100, 150, 525, 700]); expect(distributeShapes(o, all(o), 'x')).toBe(o);
  });
  it('an o cuts with its ink, not with its counter', async () => {
    await loadPathOps(); const bar = box(0, 120, 600, 60); const next = combineContours([bar, ...o], [0, 1, 2], 'difference');
    expect(lefts(next).sort((x, y) => x - y)).toEqual([0, 150, 400]); expect(area(next)).toBe(36000 - 2 * 50 * 60);
  });
  it('the shape in hand is what cuts, wherever it stands in the list', async () => {
    await loadPathOps(); const cs = [box(0, 0), box(50, 0)]; const next = combineContours(cs, boolPick(cs, 0), 'difference'); expect(next.map(c => exactBounds([c]))).toMatchObject([{ xMin: 100, xMax: 150 }]);
  });
  it('a live ring cuts as a ring', async () => {
    await loadPathOps(); const recipe = { kind: 'ring', x: 100, y: 0, w: 300, h: 300, thickness: 50 }; const cs = [box(0, 120, 600, 60), ...shapeContours(recipe)]; const [ring] = liveShapesOf({ contours: cs, meta: { shapes: [recipe] } });
    expect(boolPick(cs, ring.ci, null, ring.hole)).toEqual([0, 1, 2]); const next = combineContours(cs, boolPick(cs, ring.ci, null, ring.hole), 'difference'); expect(next).toHaveLength(3);
  });
});

describe('points and curves', () => {
  it('a first point pulled while the shape is closed is smooth where it says so', () => {
    let s = penStart([], { x: 0, y: 0 }); s = penPull(s.contours, s.pen, { at: 0, inIndex: null }, { x: 0, y: 50 }); s = penAdd(s.contours, s.pen, { x: 100, y: 100 }); s = penAdd(s.contours, s.pen, { x: 200, y: 0 });
    const c = penClose(s.contours, s.pen, { x: 80, y: 0 })[0]; expect(c[0].smooth).toBe(true); expect(c[1]).toMatchObject({ x: 50, y: 0, on: false }); expect(c.at(-1)).toMatchObject({ x: -80, y: 0, on: false });
    expect(penClose(s.contours, s.pen)[0][1]).toMatchObject({ x: 0, y: 50 });
  });
  it('a push leaves a contour it did not touch as it is, also one with fractions of a unit', () => {
    const far = box(0, 0).map((p, i) => (i ? p : { ...p, x: 0.5 })); const u = pusher([far, box(1000, 0)], { x: 1000, y: 50 }, { radius: 40 }); u.to(1020, 50); expect(u.done()[0]).toBe(far); expect(u.done()[1]).not.toEqual(box(1000, 0));
  });
  it('a brick made of a TrueType outline keeps its curves', () => {
    const quad = [{ x: 0, y: 0, on: true }, { x: 0, y: 100, on: false }, { x: 100, y: 100, on: true }, { x: 100, y: 0, on: true }]; const [c] = brickFrom([quad], 'Mine').contours;
    expect(toSegments(c).map(s => s.kind)).toEqual(['cubic', 'line', 'line']); expect(c[1]).toMatchObject({ x: 0, y: 667 }); expect(c[2]).toMatchObject({ x: 333, y: 1000 });
    // as large as its ink, not as its points on the curve
    const dot = [[0, 50], [50, 100], [100, 50], [50, 0]].map(([x, y]) => ({ x, y, on: false })); const b = exactBounds(brickFrom([dot], 'Dot').contours); expect(b.xMin).toBeGreaterThanOrEqual(-1); expect(b.xMax).toBeLessThanOrEqual(1001); expect(b.xMax - b.xMin).toBeGreaterThan(990);
  });
  it('an end that stops short of the side is drawn out until its ink reaches it', () => {
    const nose = [{ x: 60, y: 0, on: true }, { x: 0, y: 50, on: false }, { x: 60, y: 100, on: true }, { x: 500, y: 100, on: true }, { x: 500, y: 0, on: true }]; // (the curve goes to 30, its handle to 0)
    const forms = ['b', 'c', 'd'].flatMap(n => [{ ...glyph([box(0, 0, 600)], null, `${n}.medi`) }]); const p = { ...project(glyph([nose], null, 'a.medi'), ...forms), rules: [], raw: {} };
    const { project: q } = fixJoins(p, 'joined', [{ gid: 0, side: 'left', kind: 'gap' }]); expect(exactBounds(q.glyphs[0].contours).xMin).toBeLessThanOrEqual(0);
  });
  it('a form blended from two drawings of strokes has strokes that can be changed', async () => {
    await loadPathOps(); const drawn = (w) => { const s = strokePiece({ line: [{ x: 0, y: 0 }, { x: w, y: 250 }, { x: 0, y: 500 }], size: 60, brush: { kind: 'round' } }); const made = drawPiece(project(), s); return glyph(made, { live: [placedPiece(s, made)] }); };
    const got = between(project(drawn(100), drawn(160)), 0, 1, 0.5); expect(livePieces({ contours: got.contours, meta: { live: got.live } })).toHaveLength(1);
  });
});
