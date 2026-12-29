// Files and projects, third round: where a rename, a version, a side bearing or another app meets designs, layers, parts and conjuncts.
import { beforeAll, describe, it, expect } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { compileProject, openProject } from '../src/fontlab/engine/project.js';
import { createFont } from '../src/fontlab/engine/newFont.js';
import { SCRIPT_BY_ID } from '../src/fontlab/engine/scripts.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { addParts, clearGlyphs, putGlyph, renameGlyph, renameLetter, setOutline, setSpacing } from '../src/fontlab/engine/edits.js';
import { keepVersion, restoreVersion, versionDrawing, versionShown } from '../src/fontlab/engine/versions.js';
import { designedBase, dropDesign, useDesign as putDesign, withDesigns } from '../src/fontlab/engine/designs.js';
import { addPiece, partPiece } from '../src/fontlab/engine/live.js';
import { layerWork, layersOf, onGlyph, putLayers } from '../src/fontlab/engine/layers.js';
import { setEffects } from '../src/fontlab/engine/layerEffects.js';
import { conjunctGlyph, makeConjuncts } from '../src/fontlab/engine/conjunctBuilder.js';
import { projectToUfo, ufoToProject } from '../src/fontlab/engine/ufo.js';
import { cycleRule, edgeRule, makeForms, makeWordForms } from '../src/fontlab/engine/variants.js';
import { addMaster, nameNow, setMasterGlyph } from '../src/fontlab/engine/masters.js';
import { listParts, placePart, saveCurrentPart } from '../src/fontlab/engine/partsLibrary.js';
import { svgToContours } from '../src/fontlab/engine/svgImport.js';
import VersionsPanel from '../src/studio/VersionsPanel.jsx';

const parseCff = (b) => opentype.parse(b); const deps = { createFont, opentype, parseCff };
const box = (x0, y0, x1, y1) => [[x0, y0], [x0, y1], [x1, y1], [x1, y0]].map(([x, y]) => ({ x, y, on: true }));
const font = () => openProject(makeTestFontBuffer(), { parseCff });
/** A font of these characters, a box for each but the invisible ones. */
const boxes = async (text) => { const cps = [...new Set([...text].map(c => c.codePointAt(0)))]; const p = await createFont({ family: 'T', upm: 1000, metrics: { ...SCRIPT_BY_ID.Latn.metrics }, cps, opentype, parseCff }); return { ...p, glyphs: p.glyphs.map((g, i) => (!i || !g.unicodes.length || /\p{Cf}|\s/u.test(String.fromCodePoint(g.unicodes[0])) ? g : { ...g, contours: [box(50, 0, 450, 500)], advance: 500 })) }; };
const at = (p, c) => p.glyphs.findIndex(g => !g.removed && g.unicodes.includes(c.codePointAt(0)));
const named = (p, n) => p.glyphs.findIndex(g => !g.removed && g.name === n);
const step = (p, fn) => followAll(p, fn(p));
beforeAll(() => loadPathOps());

describe('a glyph gets another name', () => {
  it('also in the layers that rest under a design, and in those of a version', async () => {
    let p = await boxes('abc'); const [a, b] = [at(p, 'a'), at(p, 'b')]; const old = p.glyphs[b].name;
    p = addPiece(p, a, partPiece(p, old, { x: 600, y: 0 })); p = onGlyph(p, a, g => ({ ...g, meta: { ...g.meta, layers: [{ id: 'l1', kind: 'ink', n: 2 }] } })); p = onGlyph(p, a, g => setEffects(g, 'l1', { round: 20 }));
    p = putDesign(p, 'slant', { angle: 10 }).project; p = keepVersion(p, a, 'v').project; const text = (q) => JSON.stringify(q.glyphs[a].meta);
    expect(JSON.stringify(p.glyphs[a].meta.designed.layers)).toContain(`"part":"${old}"`);
    const q = renameGlyph(p, b, 'bee'); expect(text(q)).not.toContain(`"part":"${old}"`); expect(text(q).match(/"part":"bee"/g)).toHaveLength(2);
    expect(q.glyphs[at(q, 'c')]).toBe(p.glyphs[at(p, 'c')]); // (one that does not name it stays the very same)
  });
  it('takes along its forms in turn, those of a word’s end, and a second drawing that was only begun', async () => {
    let p = await boxes('ab'); const a = at(p, 'a'); p = makeForms(p, [a]).project; p = makeWordForms(p, [a], 'end').project; p = putGlyph(p, { name: `${p.glyphs[at(p, 'b')].name}.var1` }).project;
    const q = renameLetter(renameLetter(p, a, 'aa'), at(p, 'b'), 'bee');
    ['aa.var1', 'aa.var2', 'aa.end', 'bee.var1'].forEach(n => expect(named(q, n), n).toBeGreaterThan(0));
    expect(cycleRule(q).sets).toEqual([['aa', 'aa.var1', 'aa.var2']]); expect(edgeRule(q, 'end').pairs).toEqual([['aa', 'aa.end']]);
    expect(makeForms(q, [a]).made).toBe(0); // the forms are found, none is made beside them
  });
});

describe('going back to a version', () => {
  it('kept with a design that was taken back since gives the drawing: no design is on that could be taken off it', async () => {
    const p = await font(); const A = named(p, 'A'); const on = putDesign(p, 'slant', { angle: 10 }).project; const kept = step(on, q => keepVersion(q, A, 'v').project);
    const back = step(dropDesign(kept, 'slant').project, q => restoreVersion(q, A, 'v1')); expect(back.glyphs[A].contours).toEqual(p.glyphs[A].contours); expect(back.glyphs[A].meta.designed).toBeUndefined();
    const more = putDesign(kept, 'slant', { angle: 20 }).project; const there = step(more, q => restoreVersion(q, A, 'v1')); expect(there.glyphs[A].contours).toEqual(more.glyphs[A].contours); expect(withDesigns(there).changed).toBe(0);
    // with the same design on it is the letter as it stood
    const moved = step(kept, q => setOutline(q, A, { contours: q.glyphs[A].contours.map(c => c.map((pt, i) => (i ? pt : { ...pt, x: pt.x - 30 }))) })); const same = step(moved, q => restoreVersion(q, A, 'v1')); expect(same.glyphs[A].contours).toEqual(kept.glyphs[A].contours); expect(designedBase(same.glyphs[A]).contours).toEqual(p.glyphs[A].contours); expect(versionShown(same.glyphs[A])).toBe('v1');
  });
  const letterOfParts = async () => { const p = await font(); const r = putGlyph(p, { name: 'AV', advance: 0 }); return [addParts(r.project, r.gid, [{ src: p, gid: named(p, 'A') }, { src: p, gid: named(p, 'V') }], { linked: true }).project, r.gid]; };
  it('of a letter made of parts, it is still known after the project was saved and opened', async () => {
    const [p0, gid] = await letterOfParts(); const p = keepVersion(p0, gid, 'one').project; const o = await openProject(compileProject(p, { forStorage: true }), { parseCff });
    expect(versionShown(o.glyphs[gid])).toBe('v1'); expect(keepVersion(o, gid, 'two').why).toBe('same');
  });
  it('whose part was deleted, the others keep their places in the other masters', async () => {
    const [p0, gid] = await letterOfParts(); let p = addMaster(p0, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', default: 400 } }).project;
    p = setMasterGlyph(p, gid, 'Bold', { contours: [], advance: 1300, parts: [{ dx: 0, dy: 0 }, { dx: 700, dy: 5 }] }); p = keepVersion(p, gid, 'v').project; p = clearGlyphs(p, [named(p, 'A')]);
    const g = restoreVersion(p, gid, 'v1').glyphs[gid]; expect(g.components).toHaveLength(1); expect(g.meta.masters.Bold.parts).toEqual([{ dx: 700, dy: 5 }]);
  });
  it('a version made of parts is seen in the panel, and so is what its layers cut out', async () => {
    const [p0, gid] = await letterOfParts(); const p = keepVersion(p0, gid, 'one').project; const shown = versionDrawing(p, gid, 'v1'); expect(shown.contours).toHaveLength(2); expect(shown.advance).toBe(p.glyphs[gid].advance);
    const html = renderToString(<VersionsPanel project={p} current={gid} apply={() => true} />); const list = html.slice(html.indexOf('Kept versions')); expect(list).toMatch(/<path[^>]* d="M/);
    const A = named(p, 'A'); const cut = onGlyph(p, A, g => putLayers({ ...g, contours: [box(0, 0, 400, 400)] }, [{ ...layerWork(g)[0], id: 'i1', kind: 'ink', name: 'x', run: [0] }, { id: 'i2', kind: 'ink', name: 'y', mode: 'cut', run: [{ c: box(100, 100, 300, 300) }] }]));
    expect(versionDrawing(cut, A).contours).toHaveLength(2); expect(new Set(versionDrawing(cut, A).contours.map(c => Math.sign(c.reduce((s, q, i) => { const t = c[(i + 1) % c.length]; return s + q.x * t.y - t.x * q.y; }, 0)))).size).toBe(2);
  });
});

describe('a side bearing', () => {
  it('takes every photo and sketch along that the letter is drawn over, not only the first photo', async () => {
    const p = await font(); const A = named(p, 'A'); const tri = (x) => [{ x, y: 0, on: true }, { x, y: 90, on: true }, { x: x + 90, y: 90, on: true }]; const photo = (id, x) => ({ id, kind: 'picture', name: id, src: 'data:image/png', x, y: 0, w: 9, h: 9 });
    const q = onGlyph(p, A, g => putLayers(g, [photo('p1', 0), photo('p2', 5), { id: 's1', kind: 'sketch', name: 's', contours: [tri(10)] }, { id: 's2', kind: 'sketch', name: 't', contours: [tri(20)] }, ...layerWork(g)]));
    const x = (z) => layersOf(z.glyphs[A]).flatMap(l => (l.kind === 'picture' ? [l.x] : l.kind === 'sketch' ? [l.contours[0][0].x] : [])); expect(x(q)).toEqual([0, 5, 10, 20]);
    const by = 100 - q.glyphs[A].contours[0][0].x; expect(x(step(q, z => setSpacing(z, A, { lsb: 100 })))).toEqual([0, 5, 10, 20].map(v => v + by));
  });
});

describe('a conjunct in a UFO that another app worked on', () => {
  const trip = async (p, edit) => { const { files } = projectToUfo(p); return (await ufoToProject(new Map(files.map(f => [f.path, typeof f.data === 'string' ? new TextEncoder().encode(edit(f.data)) : f.data])), deps)).project; };
  const start = async () => { const p = makeConjuncts(await boxes('ক্ষ'), ['ক্ষ']).project; const gid = conjunctGlyph(p, 'ক্ষ'); return [p, gid, (d, fn) => (d.includes(`<glyph name="${p.glyphs[gid].name}"`) ? fn(d) : d)]; };
  const redraw = (q) => step(q, z => setOutline(z, at(z, 'ক'), { contours: [box(60, 0, 450, 520)] }));
  it('keeps what was drawn there when a letter of it changes', async () => {
    const [p, gid, only] = await start(); const q = await trip(p, d => only(d, x => x.replace(/y="500"/, 'y="640"'))); const drawn = q.glyphs[gid].contours; expect(Math.max(...drawn.flat().map(pt => pt.y))).toBe(640);
    expect(redraw(q).glyphs[gid].contours).toEqual(drawn);
  });
  it('keeps a width it got there', async () => {
    const [p, gid, only] = await start(); const q = await trip(p, d => only(d, x => x.replace(/width="\d+"/, 'width="777"'))); expect(q.glyphs[gid].advance).toBe(777); const r = redraw(q); expect(r.glyphs[gid].advance).toBe(777); expect(r.glyphs[gid].contours).not.toEqual(q.glyphs[gid].contours);
  });
  it('goes on following its letters when nobody touched it', async () => {
    const [p, gid] = await start(); const q = await trip(p, d => d); expect(q.glyphs[gid].meta.conjunct).toEqual(p.glyphs[gid].meta.conjunct); expect(redraw(q).glyphs[gid].contours).toEqual(redraw(p).glyphs[gid].contours);
  });
});

it('the master in view is found again under its new name', () => {
  expect(nameNow(['Bold', 'Wide'], ['Heavy', 'Wide'], 'Bold')).toBe('Heavy'); expect(nameNow(['Bold'], ['Bold'], 'Bold')).toBe('Bold'); expect(nameNow(['Bold', 'Wide'], ['Wide'], 'Bold')).toBe(null); expect(nameNow(['Bold', 'Wide'], ['Wide', 'Thin'], 'Bold')).toBe(null);
});
it('a part of one’s own keeps its smooth points', () => {
  const m = new Map(); const store = { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; saveCurrentPart('arch', [[{ x: 5, y: 5, on: true, smooth: true }, { x: 9, y: 5, on: false, cubic: true }]], 1000, store);
  expect(placePart(listParts(store)[0], 1000)[0]).toEqual([{ x: 0, y: 0, on: true, smooth: true }, { x: 4, y: 0, on: false, cubic: true }]);
});
it('an SVG is read whole with a line break written as a code in its path, or a “>” in a label', () => {
  const read = (body) => svgToContours(`<svg viewBox="0 0 100 100">${body}</svg>`).contours.map(c => c.map(q => `${q.x},${q.y}`).join(' '));
  expect(read('<path d="M10 10&#xA;H50&#10;V50z"/>')).toEqual(['10,10 50,10 50,50']); expect(read('<path label="a>b" d="M10 10H50V50z"/>')).toEqual(['10,10 50,10 50,50']);
});
