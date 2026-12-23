import { describe, it, expect, beforeAll } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject } from '../src/fontlab/engine/project.js';
import { addGlyph, setOutline, setSpacing } from '../src/fontlab/engine/edits.js';
import { setMeta } from '../src/fontlab/engine/source.js';
import { signedArea, reverseContour } from '../src/fontlab/engine/outline.js';
import { addMaster, glyphMasterStatus, masterAsProject } from '../src/fontlab/engine/masters.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { asInk, commandForKey, copyGlyphs, editMaster, fieldTakes, joinInMasters, keyText, pasteGlyphs, pickAgain, sameOutline, searchCommands, typingIn } from '../src/studio/commands.js';
import { createTrail } from '../src/studio/trail.js';

const box = (x, y, w, h) => [{ x, y, on: true }, { x, y: y + h, on: true }, { x: x + w, y: y + h, on: true }, { x: x + w, y, on: true }]; // clockwise
const part = (glyph, dx = 0) => ({ glyph, a: 1, b: 0, c: 0, d: 1, dx, dy: 0 });
const font = () => openProject(makeTestFontBuffer(), { parseCff: (b) => opentype.parse(b) });
const withBold = (p) => addMaster(p, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', default: 400 } }).project;

describe('the browser’s own Back', () => {
  const fake = () => {
    const all = [{ state: null }]; let i = 0; const on = new Set();
    const history = { get state() { return all[i].state; }, pushState: (s) => { all.length = i + 1; all.push({ state: s }); i++; }, replaceState: (s) => { all[i] = { state: s }; }, go: (n) => { const to = i + n; if (to < 0 || to >= all.length) return; i = to; on.forEach(f => f({ state: all[i].state })); } };
    return { history, sessionStorage: { setItem() {}, getItem: () => null }, addEventListener: (_, f) => on.add(f), removeEventListener: (_, f) => on.delete(f) };
  };
  it('passes no place over after a dialog was closed by its button', () => {
    const w = fake(); const t = createTrail(w); let now = null; const visit = (k) => { now = k; t.record({ key: k, label: k }); }; t.start(p => visit(p.key));
    ['home', 'a', 'b'].forEach(visit); t.open(() => {})(); visit('c');
    const seen = [-1, -1, -1, 1, 1, 1].map((d) => { w.history.go(d); return now; });
    expect(seen).toEqual(['b', 'a', 'home', 'a', 'b', 'c']);
  });
});

describe('keys and search', () => {
  const key = (k, type, tag = 'INPUT') => ({ key: k, code: `Key${k.toUpperCase()}`, ctrlKey: true, metaKey: false, altKey: false, shiftKey: false, target: { tagName: tag, type } });
  const undo = [{ id: 'undo', keys: 'Ctrl+Z' }];
  it('a slider or a box to tick holds no text', () => {
    ['range', 'checkbox', 'radio', 'color'].forEach((t) => { expect(typingIn(key('z', t))).toBe(false); expect(commandForKey(undo, key('z', t))?.id).toBe('undo'); });
    ['text', 'search', 'number', undefined].forEach((t) => { expect(typingIn(key('z', t))).toBe(true); expect(commandForKey(undo, key('z', t))).toBe(null); });
    expect(fieldTakes({ key: 'ArrowLeft', target: { tagName: 'INPUT', type: 'range' } })).toBe(true); expect(fieldTakes({ key: '[', target: { tagName: 'INPUT', type: 'range' } })).toBe(false);
  });
  it('puts the command whose name was typed first', () => {
    const cmds = [{ id: 'save', label: 'Download the project (.gsx)', hint: 'open it elsewhere' }, { id: 'directions', label: 'Correct contour directions' }, { id: 'inflections', label: 'Add points at inflections' }, { id: 'caps', label: 'Generate small caps', hint: 'Scaled copies' }, { id: 'pen', label: 'Pen' }, { id: 'scale', label: 'Scale' }, { id: 'hand', label: 'Move the view (or hold Space)', names: ['Hand'] }, { id: 'x', label: 'Handles by hand' }, { id: 'show-d', label: 'Contour directions' }, { id: 'show-i', label: 'Inflections' }];
    const first = (q) => searchCommands(cmds, q)[0].id;
    expect(['pen', 'scale', 'hand', 'contour directions', 'inflections'].map(first)).toEqual(['pen', 'scale', 'hand', 'show-d', 'show-i']);
    expect(searchCommands(cmds, '').map(c => c.id)).toEqual(cmds.map(c => c.id));
  });
  it('names the keys of a Mac on a Mac', () => {
    expect(keyText('Shift / Ctrl-click, Ctrl+Z, Ctrl 100, Alt-click', true)).toBe('Shift / ⌘-click, ⌘Z, ⌘ 100, ⌥-click'); expect(keyText('Ctrl+Z', false)).toBe('Ctrl+Z');
  });
});

describe('contours', () => {
  it('the same points stay selected when contours are sorted, turned or gain points', () => {
    const [A, B] = [box(0, 0, 10, 10), box(50, 0, 10, 10)]; const sel = new Set(['0:0', '0:1']);
    expect(pickAgain([A, B], [B, A], sel)).toEqual(new Set(['1:0', '1:1']));
    expect(pickAgain([A, B], [reverseContour(A), B], sel)).toEqual(new Set(['0:0', '0:3']));
    expect(pickAgain([A, B], [[{ x: 5, y: 0, on: true }, ...A], B], sel)).toEqual(new Set(['0:1', '0:2']));
    // a neighbour with a corner in the same place is not picked with it
    const C = box(10, 0, 10, 10); expect(pickAgain([A, C], [C, A], new Set(['0:3']))).toEqual(new Set(['1:3']));
  });
  it('knows an outline that did not change', () => { const A = [box(0, 0, 9, 9)]; expect(sameOutline(A, A.map(c => c.map(p => ({ ...p, smooth: undefined }))))).toBe(true); expect(sameOutline(A, [box(0, 0, 9, 8)])).toBe(false); });
  it('a shape drawn anticlockwise is ink, one inside ink is a hole', () => {
    const stem = box(0, 0, 100, 500); const turned = (c) => reverseContour(c);
    expect(signedArea(asInk([stem, turned(box(-50, 200, 300, 60))], 1)[1])).toBeLessThan(0);
    expect(signedArea(asInk([turned(stem)], 0)[0])).toBeLessThan(0);
    const hole = [stem, turned(box(20, 100, 40, 40))]; expect(asInk(hole, 1)).toBe(hole);
    // in the ink of two shapes together
    const two = [box(0, 0, 100, 100), box(80, 0, 100, 100), turned(box(60, 40, 60, 20))]; expect(asInk(two, 2)).toBe(two);
  });
});

describe('a font with a second master', () => {
  beforeAll(() => loadPathOps());
  it('overlaps go in every master, or in none when the results would not fit', async () => {
    const p0 = await font(); const id = 2; const boxes = [box(0, 0, 100, 500), box(50, 200, 200, 80)];
    let p = withBold(setOutline(p0, id, { contours: boxes, components: [] })); const res = joinInMasters(p, [id]);
    expect(res.changed).toEqual([id]); expect(glyphMasterStatus(res.project, id)).toEqual({ Bold: 'same' }); expect(res.project.glyphs[id].contours.length).toBe(1);
    // the bar does not reach the stem in Bold
    p = editMaster(p, 'Bold', m => setOutline(m, id, { contours: [boxes[0], box(150, 200, 200, 80)] })).project;
    expect(joinInMasters(p, [id])).toEqual({ project: p, changed: [], left: [id] });
  });
  it('a pasted glyph brings its masters, and one from elsewhere takes the old ones away', async () => {
    let p = await font(); p = setOutline(p, 1, { contours: [box(0, 0, 10, 10)], components: [] }); p = setOutline(p, 2, { contours: [box(0, 0, 99, 99)], components: [] }); p = withBold(p);
    p = editMaster(p, 'Bold', m => setSpacing(setOutline(m, 1, { contours: [box(0, 0, 30, 30)] }), 1, { advance: 777 })).project;
    const q = pasteGlyphs(p, [2], copyGlyphs(p, [1], 'd'), { doc: 'd' }); const bold = masterAsProject(q, 'Bold').glyphs[2];
    expect(bold.contours).toEqual([box(0, 0, 30, 30)]); expect(bold.advance).toBe(777); expect(glyphMasterStatus(q, 2)).toEqual({ Bold: 'same' });
    expect(glyphMasterStatus(pasteGlyphs(p, [2], copyGlyphs(p, [1], 'other'), { doc: 'd' }), 2)).toEqual({ Bold: 'none' });
  });
  it('a new picture is kept when it is traced on the other master', async () => {
    const p = withBold(await font()); const image = { src: 'data:a', x: 0, y: 0, w: 5, h: 5 };
    const traced = (from) => editMaster(from, 'Bold', m => setMeta(setOutline(m, 1, { contours: [box(0, 0, 5, 5)] }), [1], { image })).project;
    expect(traced(p).glyphs[1].meta.image).toEqual(image);
    const had = setMeta(p, [1], { image: { ...image, x: 40 } }); expect(traced(had).glyphs[1].meta.image.x).toBe(40); // moved along with the outline: that is this master's
  });
  it('spacing a letter there takes the glyphs built on it along', async () => {
    let p = await font(); p = setOutline(p, 1, { contours: [box(10, 0, 50, 50)], components: [] }); p = setSpacing(p, 1, { advance: 300 });
    p = addGlyph(p, { name: 'form', advance: 300, components: [part(1)] }); const form = p.glyphs.length - 1; p = withBold(p);
    const { project: q, left } = editMaster(p, 'Bold', m => setSpacing(m, 1, { advance: 400 }));
    expect(left).toEqual([]); expect(masterAsProject(q, 'Bold').glyphs[form].advance).toBe(400); expect(q.glyphs[form].advance).toBe(300);
  });
});
