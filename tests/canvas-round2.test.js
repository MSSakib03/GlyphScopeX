import { describe, it, expect } from 'vitest';
import { layersOf, addLayer, lockShapes, lockedShapes, hideShapes, hiddenShapes, shownContours, pickable, moveLayer, duplicateLayer, followLayersIn } from '../src/fontlab/engine/layers';
import { outOfReach } from '../src/studio/layerEdit';
import { AUTO_ALL, MAX_AUTO, MAX_VERSIONS, keepAuto, keepVersion, renameVersion, restoreVersion, versionsOf } from '../src/fontlab/engine/versions';
import { relatedGlyphs, relatedTo } from '../src/fontlab/engine/relatedLetters';
import { chosenOpacity, pictureShown } from '../src/studio/imageLayer';

const box = (x, w = 50) => [[x, 0], [x + w, 0], [x + w, w], [x, w]].map(([a, b]) => ({ x: a, y: b, on: true }));
const glyph = (cs, o = {}) => ({ name: 'n', unicodes: [110], advance: 500, contours: cs, ...o });
const three = () => glyph([box(0), box(100), box(200)]);
const project = (...gs) => ({ upm: 1000, glyphs: gs, raw: {}, design: {} });

describe('a shape locked by itself', () => {
  it('is seen and not taken hold of', () => { const g = lockShapes(three(), layersOf(three()).find(l => l.kind === 'ink').id, [1]); expect(lockedShapes(g)).toEqual([1]); expect(shownContours(g)).toEqual([0, 1, 2]); expect(pickable(g)).toEqual([0, 2]); expect([...outOfReach(g)]).toEqual([g.contours[1]]); });
  it('is told apart from a hidden one, and both can be undone', () => { const id = 'i1'; let g = hideShapes(lockShapes(three(), id, [1]), id, [2]); expect(pickable(g)).toEqual([0]); expect(outOfReach(g).size).toBe(2); g = lockShapes(g, id, null, false); expect(lockedShapes(g)).toEqual([]); expect(hiddenShapes(g)).toEqual([2]); expect(hideShapes(g, id, null, false).meta).toBeUndefined(); });
  it('stays locked when another layer goes under it, and its copy is locked as well', () => { let g = lockShapes(three(), 'i1', [1]); g = addLayer(g, { kind: 'ink', contours: [box(400)] }); g = moveLayer(g, layersOf(g).at(-1).id, 0); expect(lockedShapes(g).map(i => g.contours[i][0].x)).toEqual([100]); const d = duplicateLayer(g, 'i1'); expect(lockedShapes(d).map(i => d.contours[i][0].x)).toEqual([100, 100]); });
  it('is found again after an edit that knows no layers', () => { const was = lockShapes(three(), 'i1', [1]); const now = { ...was, contours: [was.contours[2], was.contours[1], box(700)] }; const g = followLayersIn(was, now).glyph; expect(lockedShapes(g)).toEqual([1]); });
});

describe('versions kept by themselves', () => {
  const at = (n) => glyph([box(n)]); const step = (p, was, now, t) => keepAuto({ ...p, glyphs: [{ ...now, meta: p.glyphs[0].meta }] }, 0, was, { now: t });
  it('the state one went on from, few of them, and never one that was kept under a name', () => {
    let p = keepVersion(project(at(0)), 0, 'Mine', { now: 1 }).project; for (let k = 1; k < 8; k++) p = step(p, at(k), at(k + 1), 1000 * k);
    const l = versionsOf(p.glyphs[0]); expect(l.filter(v => v.auto)).toHaveLength(MAX_AUTO); expect(l.filter(v => !v.auto).map(v => v.name)).toEqual(['Mine']); expect(l[0].contours[0][0].x).toBe(7); expect(restoreVersion(p, 0, l[0].id).glyphs[0].contours[0][0].x).toBe(7);
  });
  it('nothing for a letter that was empty, or is as it was, or is kept already', () => { const p = project(at(1)); expect(keepAuto(p, 0, glyph([]))).toBe(p); expect(keepAuto(p, 0, at(1))).toBe(p); const q = step(p, at(5), at(6), 5); expect(step(q, at(5), at(7), 6).glyphs[0].meta.versions).toHaveLength(1); });
  it('a very large drawing is not kept, and all together stay within a limit', () => {
    const big = (n, x) => glyph(Array.from({ length: n }, (_, i) => box(i * 7 + x, 31 + (i % 9)))); const p0 = project(big(1200, 1)); expect(keepAuto(p0, 0, big(1200, 0))).toBe(p0);
    let p = project(...Array.from({ length: 80 }, () => big(300, 1))); for (let i = 0; i < 80; i++) p = keepAuto(p, i, big(300, 0), { now: i + 1 }); const size = p.glyphs.reduce((s, g) => s + (g.meta?.versions ? JSON.stringify(g.meta.versions).length : 0), 0);
    expect(size).toBeLessThan(AUTO_ALL * 1.02); expect(p.glyphs[0].meta?.versions).toBeUndefined(); expect(p.glyphs[79].meta.versions).toHaveLength(1);
  });
  it('named, it is kept as any other; the named ones keep their number', () => { let p = step(project(at(1)), at(1), at(2), 5); p = renameVersion(p, 0, versionsOf(p.glyphs[0])[0].id, 'Good'); expect(versionsOf(p.glyphs[0])[0]).toMatchObject({ name: 'Good', auto: false }); for (let k = 0; k < 14; k++) p = keepVersion({ ...p, glyphs: [{ ...at(50 + k), meta: p.glyphs[0].meta }] }, 0, `v ${k}`, { now: 100 + k }).project; expect(p.glyphs[0].meta.versions).toHaveLength(MAX_VERSIONS); });
});

describe('related letters', () => {
  const L = (ch, cs = [box(0)]) => ({ name: ch, unicodes: [ch.codePointAt(0)], advance: 500, contours: cs });
  it('those of the table that are drawn, the nearest first', () => { const p = project(L('h', []), L('m'), L('n'), L('b'), L('x')); expect(relatedGlyphs(p, 0).map(x => x.ch)).toEqual(['n', 'm', 'b']); expect(relatedGlyphs(project(L('ক', []), L('ব')), 0).map(x => x.ch)).toEqual(['ব']); });
  it('a letter with a dot of its own, written either way', () => { const p = project({ ...L('\u09AF'), contours: [] }, { ...L('\u09DF'), name: 'yya' }); expect(relatedGlyphs(p, 0)).toHaveLength(1); expect(relatedTo('\u09DF')[0]).toBe('\u09AF'); });
  it('an accented letter has its bare one, an alternate its own letter; Arabic letters the shape they share', () => {
    expect(relatedGlyphs(project(L('é', []), L('o'), L('e')), 0)[0].ch).toBe('e'); expect(relatedGlyphs(project({ name: 'a.alt', unicodes: [], advance: 1, contours: [] }, { ...L('a'), name: 'a' }), 0)[0].ch).toBe('a'); expect(relatedGlyphs(project(L('ب', []), L('ت'), L('ح')), 0).map(x => x.ch)).toEqual(['ت']); });
});

it('a picture is strong over an empty letter and pale under ink, unless a strength was chosen', () => { expect([pictureShown({ opacity: 0.5 }, true), pictureShown({}, false), pictureShown({ opacity: 0.8 }, false), pictureShown({ opacity: chosenOpacity(0.5) }, true)]).toEqual([1, 0.35, 0.8, 0.51]); });
