import { describe, it, expect, beforeAll } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject, compileProject, resolveContours, glyphBounds } from '../src/fontlab/engine/project.js';
import { setOutline } from '../src/fontlab/engine/edits.js';
import { addMaster, masterAsProject } from '../src/fontlab/engine/masters.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { loadPathOps, pathOpsReady } from '../src/fontlab/engine/pathops.js';
import { layersOf, addLayer, setLayer, moveLayer, mergeLayers, onGlyph, layersNeedShapes, layerOfStep, restoreLayer, layersLost } from '../src/fontlab/engine/layers.js';
import { layerOps, shippedContours, forFont, readyForFont } from '../src/fontlab/engine/layerOps.js';
import {
  defaultLayer, layerInHand, pictureInHand, whyNot, oneLayer, ownOf, pickSet, shownSet, only, heldKeys, keysIn, spreadOutline, closedAmong,
  editLayer, editLayers, outlineEdit, runInHand, viewOf, glyphsNamed,
} from '../src/studio/layerEdit.js';
import { drawnIn, drawnShape, penLeft, copiedFor } from '../src/studio/commands.js';
import { glyphPath } from '../src/fontlab/labUtils.js';

const box = (x, y, w = 100, h = 100) => [{ x, y, on: true }, { x: x + w, y, on: true }, { x: x + w, y: y + h, on: true }, { x, y: y + h, on: true }];
const B = [0, 1, 2, 3, 4, 5].map(i => box(i * 200, 0, 100 + i, 100)); // each its own form
const glyph = (contours = [], meta) => ({ name: 'a', unicodes: [97], advance: 600, contours, components: [], ...(meta && { meta }) });
const proj = (...glyphs) => ({ upm: 1000, glyphs });
/** Three ink layers, bottom first: Drawing holds contours 0–1, Bowl holds 2, Tail holds 3–4. */
const three = () => { let g = glyph(B.slice(0, 2)); g = addLayer(g, { name: 'Bowl', contours: [B[2]] }); return addLayer(g, { name: 'Tail', contours: [B[3], B[4]] }); };
const id = (g, name) => layersOf(g).find(l => l.name === name).id;
const runs = (g) => layersOf(g).filter(l => l.kind === 'ink').map(l => [l.name, l.n]);
const xs = (cs) => cs.map(c => c[0].x);
const parseCff = (b) => opentype.parse(b); const font = () => openProject(makeTestFontBuffer(), { parseCff });

describe('the layer in hand', () => {
  it('is the top drawing layer that can be drawn on, and the chosen one while it is there', () => {
    const g = three();
    expect(defaultLayer(g).name).toBe('Tail'); expect(layerInHand(g).name).toBe('Tail'); expect(layerInHand(g, id(g, 'Bowl')).name).toBe('Bowl');
    expect(layerInHand(g, 'nothing').name).toBe('Tail'); // (after an undo took the chosen layer away)
    const locked = setLayer(g, id(g, 'Tail'), { lock: true }); expect(defaultLayer(locked).name).toBe('Bowl');
    const none = ['Tail', 'Bowl', 'Drawing'].reduce((x, name) => setLayer(x, id(x, name), { hide: true }), g); expect(defaultLayer(none).name).toBe('Tail');
    expect(layerInHand(null)).toBe(null);
  });
  it('can be a sketch, never a picture or the guides', () => {
    let g = addLayer(three(), { kind: 'sketch', contours: [B[5]] }); g = addLayer(g, { kind: 'picture', src: 'data:image/png;base64,AA', x: 0, y: 700, w: 500, h: 700 });
    const sketch = layersOf(g).find(l => l.kind === 'sketch'); const picture = layersOf(g).find(l => l.kind === 'picture');
    expect(layerInHand(g, sketch.id).kind).toBe('sketch'); expect(layerInHand(g, picture.id).kind).toBe('ink'); expect(layerInHand(g, 'g').kind).toBe('ink');
    expect(pictureInHand(g).id).toBe(picture.id); expect(pictureInHand(three())).toBe(null);
  });
  it('the picture in hand is the chosen one, else the top one that is shown', () => {
    const pic = (x) => ({ kind: 'picture', src: 'data:image/png;base64,AA', x, y: 700, w: 500, h: 700 });
    let g = addLayer(addLayer(glyph(), pic(0)), pic(50)); const [low, high] = layersOf(g).filter(l => l.kind === 'picture');
    expect(pictureInHand(g).id).toBe(high.id); expect(pictureInHand(g, low.id).id).toBe(low.id);
    g = setLayer(g, high.id, { hide: true }); expect(pictureInHand(g).id).toBe(low.id);
  });
  it('says in words why a layer takes no change', () => {
    const g = three(); const [l] = layersOf(g).filter(x => x.name === 'Bowl');
    expect(whyNot(l)).toBe(null); expect(whyNot({ ...l, lock: true })).toBe('This layer is locked.'); expect(whyNot({ ...l, hide: true })).toBe('This layer is hidden.'); expect(whyNot({ ...l, hide: true, lock: true })).toBe('This layer is locked.');
  });
  it('knows a letter of one layer, whose contours are the letter’s own list', () => {
    const plain = glyph(B.slice(0, 2)); const l = layerInHand(plain);
    expect(oneLayer(plain, l)).toBe(true); expect(ownOf(plain, l)).toBe(plain.contours);
    const g = three(); expect(oneLayer(g, layerInHand(g))).toBe(false); expect(ownOf(g, layerInHand(g))).toEqual([B[3], B[4]]); expect(ownOf(g, layerInHand(g))).toBe(ownOf(g, layerInHand(g)));
    expect(runInHand(g, id(g, 'Bowl'))).toEqual({ start: 2, end: 3 });
  });
});

describe('what can be taken hold of', () => {
  it('is everything while nothing is hidden or locked', () => { const g = three(); expect(pickSet(g)).toBe(null); expect(shownSet(g)).toBe(null); expect(only(g.contours, null)).toBe(g.contours); });
  it('leaves out hidden and locked layers, and draws all but the hidden ones', () => {
    let g = three(); g = setLayer(g, id(g, 'Bowl'), { lock: true }); g = setLayer(g, id(g, 'Tail'), { hide: true });
    expect([...pickSet(g)]).toEqual([0, 1]); expect([...shownSet(g)]).toEqual([0, 1, 2]);
    const masked = only(g.contours, pickSet(g)); expect(masked.map(c => c.length)).toEqual([4, 4, 0, 0, 0]); // (the numbers of the contours stay)
    expect([...keysIn(g.contours, pickSet(g))]).toEqual(['0:0', '0:1', '0:2', '0:3', '1:0', '1:1', '1:2', '1:3']);
    // points that were held in a layer now hidden or locked are let go; a selection with nothing to drop stays the same object
    const sel = new Set(['0:1', '2:0', '4:3']); expect([...heldKeys(sel, pickSet(g))]).toEqual(['0:1']);
    const mine = new Set(['1:2']); expect(heldKeys(mine, pickSet(g))).toBe(mine); expect(heldKeys(sel, null)).toBe(sel);
    expect(keysIn(g.contours, null).size).toBe(20);
  });
});

describe('an outline taken apart into its layers', () => {
  it('leaves a layer alone when nothing of it changed', () => { const g = three(); expect(spreadOutline(g, g.contours, g.contours.slice()).size).toBe(0); });
  it('gives a changed contour to the layer it stood in', () => {
    const g = three(); const moved = B[2].map(p => ({ ...p, y: p.y + 5 }));
    const lists = spreadOutline(g, g.contours, g.contours.map((c, i) => (i === 2 ? moved : c)));
    expect([...lists.keys()]).toEqual([id(g, 'Bowl')]); expect(lists.get(id(g, 'Bowl'))).toEqual([moved]);
  });
  it('takes a deleted contour out of its own layer only', () => {
    const g = three(); const lists = spreadOutline(g, g.contours, g.contours.filter((_, i) => i !== 3));
    expect([...lists.keys()]).toEqual([id(g, 'Tail')]); expect(lists.get(id(g, 'Tail'))).toEqual([B[4]]);
  });
  it('puts a new contour into the layer in hand, wherever it stands in the list', () => {
    const g = three(); const lists = spreadOutline(g, g.contours, [...g.contours, B[5]], id(g, 'Bowl'));
    expect([...lists.keys()]).toEqual([id(g, 'Bowl')]); expect(lists.get(id(g, 'Bowl'))).toEqual([B[2], B[5]]);
    expect([...spreadOutline(g, g.contours, [...g.contours, B[5]]).keys()]).toEqual([id(g, 'Tail')]); // (no layer in hand: the top one)
  });
  it('gives what stands where contours went to their layer: two joined into one', () => {
    const g = three(); const joined = box(0, 0, 300, 100);
    const lists = spreadOutline(g, g.contours, [joined, B[2], B[3], B[4]], id(g, 'Tail'));
    expect([...lists.keys()]).toEqual([id(g, 'Drawing')]); expect(lists.get(id(g, 'Drawing'))).toEqual([joined]);
  });
  it('keeps contours that changed places in their layers', () => {
    const g = three(); const lists = spreadOutline(g, g.contours, [B[1], B[0], B[2], B[4], B[3]]);
    expect(lists.get(id(g, 'Drawing'))).toEqual([B[1], B[0]]); expect(lists.get(id(g, 'Tail'))).toEqual([B[4], B[3]]); expect(lists.has(id(g, 'Bowl'))).toBe(false);
  });
  it('finds the first of the changed layers that is closed', () => {
    let g = three(); g = setLayer(g, id(g, 'Bowl'), { lock: true });
    expect(closedAmong(g, [id(g, 'Tail')])).toBe(null); expect(closedAmong(g, [id(g, 'Tail'), id(g, 'Bowl')]).name).toBe('Bowl');
  });
});

describe('edits of the layer in hand', () => {
  it('a letter that never had layers gets none by being drawn on', () => {
    const p = proj(glyph([B[0]]));
    const q = followAll(p, outlineEdit(p, 0, cs => [...cs, B[1]]));
    expect(q.glyphs[0].contours).toEqual([B[0], B[1]]); expect(q.glyphs[0].meta?.layers).toBe(undefined); expect(runs(q.glyphs[0])).toEqual([['Drawing', 2]]);
    const again = followAll(q, outlineEdit(q, 0, cs => cs.filter((_, i) => i))); expect(again.glyphs[0].meta?.layers).toBe(undefined); expect(again.glyphs[0].contours).toEqual([B[1]]);
    // …also not through the layer functions, when the one layer is the one in hand
    const direct = editLayer(p, 0, 'i1', cs => [...cs, B[1]]); expect(direct.glyphs[0].meta?.layers).toBe(undefined); expect(direct.glyphs[0].contours.length).toBe(2);
  });
  it('a stroke goes into the layer in hand and nowhere else', () => {
    const g = three(); const p = proj(g);
    const q = followAll(p, editLayer(p, 0, id(g, 'Bowl'), cs => [...cs, B[5]]));
    expect(runs(q.glyphs[0])).toEqual([['Drawing', 2], ['Bowl', 2], ['Tail', 2]]); expect(xs(q.glyphs[0].contours)).toEqual([0, 200, 400, 1000, 600, 800]);
    expect(editLayer(p, 0, id(g, 'Bowl'), cs => cs)).toBe(p); expect(editLayer(p, 0, 'nothing', () => [B[5]])).toBe(p);
  });
  it('a locked or a hidden layer takes no edit', () => {
    let g = three(); g = setLayer(g, id(g, 'Bowl'), { lock: true }); g = setLayer(g, id(g, 'Tail'), { hide: true }); const p = proj(g);
    expect(editLayer(p, 0, id(g, 'Bowl'), cs => [...cs, B[5]])).toBe(p); expect(editLayer(p, 0, id(g, 'Tail'), () => [])).toBe(p);
    expect(editLayer(p, 0, id(g, 'Drawing'), cs => [...cs, B[5]])).not.toBe(p);
    // a whole outline that would reach one of them changes nothing, and says which
    let told = null; const all = outlineEdit(p, 0, cs => cs.map(c => c.map(pt => ({ ...pt, x: pt.x + 1 }))), { refused: (l) => { told = l.name; } });
    expect(all).toBe(p); expect(told).toBe('Bowl');
    const own = outlineEdit(p, 0, cs => cs.map((c, i) => (i < 2 ? c.map(pt => ({ ...pt, x: pt.x + 1 })) : c)), { refused: () => { told = 'no'; } }); expect(own).not.toBe(p); expect(told).toBe('Bowl');
    // the same for a letter of one layer
    const one = proj(setLayer(glyph([B[0]]), 'i1', { lock: true })); told = null;
    expect(outlineEdit(one, 0, cs => [...cs, B[1]], { refused: (l) => { told = l.id; } })).toBe(one); expect(told).toBe('i1');
  });
  it('a whole outline changes each layer it reaches, in one step', () => {
    const g = three(); const p = proj(g); const up = (c) => c.map(pt => ({ ...pt, y: pt.y + 9 }));
    const q = followAll(p, outlineEdit(p, 0, cs => cs.map((c, i) => (i === 1 || i === 4 ? up(c) : c)), { hand: id(g, 'Bowl') }));
    expect(runs(q.glyphs[0])).toEqual(runs(g)); expect(q.glyphs[0].contours.map(c => c[0].y)).toEqual([0, 9, 0, 0, 9]);
    expect(outlineEdit(p, 0, cs => cs)).toBe(p); expect(outlineEdit(p, 0, () => null)).toBe(p); expect(outlineEdit(p, 9, () => [])).toBe(p);
    const lists = new Map([[id(g, 'Drawing'), [B[0]]], [id(g, 'Tail'), []]]); expect(runs(editLayers(p, 0, lists).glyphs[0])).toEqual([['Drawing', 1], ['Bowl', 1], ['Tail', 0]]);
  });
  it('a sketch in hand takes what is drawn, and the letter stays as it was', () => {
    const g = addLayer(three(), { kind: 'sketch' }); const sk = layersOf(g).find(l => l.kind === 'sketch'); const p = proj(g);
    const q = followAll(p, editLayer(p, 0, sk.id, cs => [...cs, B[5]]));
    expect(q.glyphs[0].contours).toBe(g.contours); expect(layersOf(q.glyphs[0]).find(l => l.kind === 'sketch').contours).toEqual([B[5]]);
  });
  it('under another master the edit is made there, and a new contour comes to every master', async () => {
    let p = await font(); p = setOutline(p, 1, { contours: [B[0]], components: [] });
    p = addMaster(p, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', default: 400 } }).project;
    p = onGlyph(p, 1, g => addLayer(g, { name: 'Top', contours: [B[1]] }));
    const top = id(p.glyphs[1], 'Top'); const bold = (q) => masterAsProject(q, 'Bold').glyphs[1];
    expect(bold(p).contours.length).toBe(2); expect(viewOf(p, 1, 'Bold').contours.length).toBe(2); expect(viewOf(p, 1).contours).toBe(p.glyphs[1].contours);
    const moved = B[1].map(pt => ({ ...pt, x: pt.x + 30 }));
    const q0 = followAll(p, editLayer(p, 1, top, () => [moved], { master: 'Bold' })); // as many as before: changed where it stood, in Bold only
    expect(xs(bold(q0).contours)).toEqual([0, 230]); expect(xs(q0.glyphs[1].contours)).toEqual([0, 200]);
    const q = followAll(q0, editLayer(q0, 1, top, cs => [...cs, B[2]], { master: 'Bold' }));
    expect(xs(bold(q).contours)).toEqual([0, 230, 400]); expect(xs(q.glyphs[1].contours)).toEqual([0, 200, 400]); // moved in Bold only; the new one is in both
    expect(runs(q.glyphs[1])).toEqual([['Drawing', 1], ['Top', 2]]);
    const r = followAll(q, outlineEdit(q, 1, cs => cs.filter((_, i) => i !== 0), { master: 'Bold', hand: top }));
    expect(xs(bold(r).contours)).toEqual([230, 400]); expect(runs(r.glyphs[1])).toEqual([['Drawing', 0], ['Top', 2]]);
  });
});

describe('shapes that look only at their own layer', () => {
  it('a shape drawn over ink of another layer is ink, not a hole', () => {
    const big = box(0, 0, 600, 600); const small = box(200, 200, 100, 100);
    expect(drawnShape([big, small], 1).hole).toBe(true); // in one layer it cuts a hole
    const res = drawnIn([big, small], 1, { start: 1, end: 2 }); expect(res.hole).toBe(false); expect(res.at).toBe(1); expect(res.contours[0]).toBe(big);
    expect(drawnIn([big, small], 1, { start: 0, end: 2 }).hole).toBe(true); expect(drawnIn([big, small], 1, null).hole).toBe(true);
  });
  it('the pen leaves a shape in its layer, and a point or two go', () => {
    const big = box(0, 0, 600, 600); const small = box(200, 200, 100, 100);
    expect(penLeft([big, small], 1, { start: 1, end: 2 }).label).toBe('Drew with the pen'); expect(penLeft([big, small], 1).label).toBe('Cut a hole');
    expect(penLeft([big, small.slice(0, 2)], 1, { start: 1, end: 2 }).contours).toEqual([big]);
  });
  it('copied contours come in the units of this font', () => { expect(copiedFor({ upm: 2000 }, { contours: [box(0, 0, 100, 100)], upm: 1000 })[0][2]).toMatchObject({ x: 200, y: 200 }); expect(copiedFor({ upm: 1000 }, { contours: [B[1]] })[0][0].x).toBe(200); });
  it('letters are named by their characters, or by name after a slash', () => {
    const p = { glyphs: [{ name: '.notdef', unicodes: [] }, { name: 'a', unicodes: [97] }, { name: 'b', unicodes: [98] }, { name: 'a.alt', unicodes: [] }, { name: 'x', unicodes: [120], removed: true }] };
    expect(glyphsNamed(p, 'ab a')).toEqual([1, 2]); expect(glyphsNamed(p, '/a.alt b /nothing')).toEqual([3, 2]); expect(glyphsNamed(p, 'x?')).toEqual([]);
  });
});

describe('what the layers make of the letter for the font', () => {
  beforeAll(async () => { await loadPathOps(); });
  const cut = () => { const g = addLayer(glyph([box(0, 0, 400, 400)]), { name: 'Notch', contours: [box(100, 100, 100, 100)] }); return setLayer(g, id(g, 'Notch'), { mode: 'cut' }); };
  it('has the shape tools once they have loaded', () => { expect(pathOpsReady()).toBe(true); expect(Object.keys(layerOps()).sort()).toEqual(['intersect', 'join', 'match', 'subtract']); });
  it('a letter without such layers ships its own outline, the very same list', () => { const g = three(); expect(shippedContours(g)).toBe(g.contours); expect(shippedContours(glyph([B[0]]))).toEqual([B[0]]); expect(forFont(proj(g)).glyphs[0]).toBe(g); });
  it('a layer that is cut out is cut out of the font, the bounds and the text line, not of the drawing', () => {
    const g = cut(); const p = proj(g); expect(layersNeedShapes(p)).toBe(true);
    const out = shippedContours(g); expect(out).not.toBe(g.contours); expect(out.length).toBe(2); expect(shippedContours(g)).toBe(out); // (kept by the glyph)
    expect(g.contours.length).toBe(2); expect(resolveContours(p, 0)).toBe(out);
    const made = forFont(p).glyphs[0]; expect(made.meta?.layers).toBe(undefined); expect(made.contours.length).toBe(2);
    expect(glyphPath(p, 0)).toBe(glyphPath(p, 0)); expect(glyphPath(p, 0).match(/M/g).length).toBe(2);
  });
  it('a layer left out of the font is not in its bounds', () => {
    let g = addLayer(glyph([box(0, 0, 100, 100)]), { name: 'Note', contours: [box(500, 500, 100, 100)] }); const p0 = proj(g); expect(glyphBounds(p0, 0).xMax).toBe(600);
    g = setLayer(g, id(g, 'Note'), { out: false }); const p = proj(g);
    expect(layersNeedShapes(p)).toBe(false); expect(glyphBounds(p, 0).xMax).toBe(100); expect(g.contours.length).toBe(2);
  });
  it('the compiled font holds the cut letter, and the saved project every layer', async () => {
    let p = await font(); p = setOutline(p, 1, { contours: [box(0, 0, 400, 400)], components: [] });
    p = onGlyph(p, 1, g => { const x = addLayer(g, { name: 'Notch', contours: [box(100, 100, 100, 100)] }); return setLayer(x, id(x, 'Notch'), { mode: 'cut' }); });
    await readyForFont(p);
    const shipped = await openProject(compileProject(p), { parseCff }); expect(shipped.glyphs[1].contours.length).toBe(2); expect(shipped.glyphs[1].meta?.layers).toBe(undefined);
    const kept = await openProject(compileProject(p, { forStorage: true }), { parseCff }); expect(runs(kept.glyphs[1])).toEqual([['Drawing', 1], ['Notch', 1]]); expect(layersOf(kept.glyphs[1]).find(l => l.name === 'Notch').mode).toBe('cut');
    // left out of the font: the notch is not there at all
    const off = onGlyph(p, 1, g => setLayer(g, id(g, 'Notch'), { mode: 'add', out: false }));
    expect((await openProject(compileProject(off), { parseCff })).glyphs[1].contours.length).toBe(1);
  });
});

describe('layers in the history and after a merge', () => {
  it('a step names the one layer it changed, and that layer alone can be put back', () => {
    const g = three(); const p0 = proj(g);
    const p1 = followAll(p0, editLayer(p0, 0, id(g, 'Bowl'), cs => [...cs, B[5]]));
    const p2 = followAll(p1, editLayer(p1, 0, id(g, 'Tail'), cs => cs.slice(1)));
    expect(layerOfStep(p0, p1, 0)).toBe(id(g, 'Bowl')); expect(layerOfStep(p1, p2, 0)).toBe(id(g, 'Tail'));
    const back = followAll(p2, restoreLayer(p2, p0, 0, id(g, 'Bowl')));
    expect(runs(back.glyphs[0])).toEqual([['Drawing', 2], ['Bowl', 1], ['Tail', 1]]); // the Bowl is as it was; the Tail keeps its later change
  });
  it('an outline replaced as a whole is told, an edit of a layer is not', () => {
    const g = three(); const p = proj(g);
    expect(layersLost(p, editLayer(p, 0, id(g, 'Bowl'), cs => [...cs, B[5]]))).toEqual([]);
    expect(layersLost(p, setOutline(p, 0, { contours: [box(5000, 5000, 3, 3), box(6000, 6000, 4, 4)] }))).toEqual([0]);
  });
  it('merging and moving keep the layer in hand valid, or fall back to the top one', () => {
    const g = three(); const merged = mergeLayers(g, id(g, 'Tail'), id(g, 'Bowl'));
    expect(runs(merged)).toEqual([['Drawing', 2], ['Bowl', 3]]); expect(layerInHand(merged, id(g, 'Tail')).name).toBe('Bowl');
    const moved = moveLayer(g, id(g, 'Tail'), 0); expect(layerInHand(moved, id(g, 'Tail')).name).toBe('Tail'); expect(runInHand(moved, id(g, 'Tail')).start).toBe(0);
  });
});
