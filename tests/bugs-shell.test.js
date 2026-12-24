import { describe, it, expect, vi } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject, compileProject, resolveContours } from '../src/fontlab/engine/project.js';
import { addGlyph, setOutline } from '../src/fontlab/engine/edits.js';
import { addMaster, masterAsProject } from '../src/fontlab/engine/masters.js';
import { setMeta } from '../src/fontlab/engine/source.js';
import { namesFrom } from '../src/fontlab/labUtils.js';
import { getPref, setPref } from '../src/fontlab/labPrefs.js';
import { changedElsewhere } from '../src/fontlab/projectStore.js';
import { pressed, commandForKey, showKeys, copyGlyphs, pasteGlyphs, pasteContours, deleteGlyphs, builtFrom, editMaster, conjunctLine } from '../src/studio/commands.js';
import { createTrail } from '../src/studio/trail.js';
import { writeGsx, readGsx, readGsxFile } from '../src/studio/gsxFile.js';
import { saveWait, withStep, undoStep, redoStep, jumpTo } from '../src/studio/useProjectDoc.js';

vi.mock('file-saver', () => ({ saveAs: () => {} }));
const parseCff = (b) => opentype.parse(b);
const open = () => openProject(makeTestFontBuffer(), { parseCff });
const gid = (p, n) => p.glyphs.findIndex(g => g.name === n);
const sq = (x, y, s) => [{ x, y, on: true }, { x, y: y + s, on: true }, { x: x + s, y: y + s, on: true }, { x: x + s, y, on: true }];
const part = (glyph, dx = 0) => ({ glyph, dx, dy: 0, a: 1, b: 0, c: 0, d: 1, flags: 4, match: null });
const key = (k, more = {}) => ({ key: k, code: '', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target: null, ...more });
/** The test font with a letter `two` built from two copies of A. */
const withParts = async () => { const p = await open(); const A = gid(p, 'A'); const q = addGlyph(p, { name: 'two', advance: 1200, components: [part(A), part(A, 600)] }); return { p: q, A, two: q.glyphs.length - 1, B: gid(p, 'B') }; };

describe('Studio shortcuts', () => {
  const cmds = [{ id: 'copy', keys: 'Ctrl+C' }, { id: 'undo', keys: 'Ctrl+Z' }, { id: 'all', keys: 'Ctrl+A' }, { id: 'delete', keys: ['Delete', 'Backspace'] }, { id: 'duplicate', keys: 'Ctrl+D' }, { id: 'export', keys: 'Ctrl+E' }, { id: 'brush', keys: 'B' }];
  it('leave copy, paste and undo to the text field one types in', () => {
    const target = { tagName: 'INPUT' };
    ['c', 'z', 'a', 'd'].forEach(k => { expect(commandForKey(cmds, key(k, { ctrlKey: true, target }))).toBe(null); expect(commandForKey(cmds, key(k, { ctrlKey: true }))).not.toBe(null); });
    expect(commandForKey(cmds, key('Delete', { target }))).toBe(null);
    expect(commandForKey(cmds, key('e', { ctrlKey: true, target })).id).toBe('export');
  });
  it('work with Option on a Mac, on a Bangla layout and with the plus key', () => {
    expect(pressed(key('¡', { altKey: true, code: 'Digit1' }), 'Alt+1')).toBe(true);
    expect(pressed(key('“', { altKey: true, code: 'BracketLeft' }), 'Alt+[')).toBe(true);
    expect(pressed(key('‘', { altKey: true, code: 'BracketRight' }), 'Alt+]')).toBe(true);
    expect(pressed(key('২', { code: 'Digit2' }), '2')).toBe(true);
    expect(pressed(key('+', { ctrlKey: true }), 'Ctrl++')).toBe(true);
    expect(showKeys('Ctrl++')).toMatch(/\+$/);
    expect(pressed(key('ö', { code: 'BracketLeft' }), '[')).toBe(false); // a letter typed there is a letter
  });
});

describe('copy, paste and delete', () => {
  it('pastes contours into a glyph built from parts without losing them on saving', async () => {
    const { p, two, A } = await withParts();
    const res = pasteContours(p, two, { contours: [sq(0, 0, 100)], upm: p.upm });
    expect(res.from).toBe(2 * p.glyphs[A].contours.length);
    const back = await openProject(compileProject(res.project, { forStorage: true }), { parseCff });
    expect(back.glyphs[two].contours.length).toBe(res.from + 1);
  });
  it('keeps parts in the same project, and copies outlines into another, scaled to its em', async () => {
    const { p, two, B } = await withParts();
    const clip = copyGlyphs(p, [two], 'one');
    expect(pasteGlyphs(p, [B], clip, { doc: 'one' }).glyphs[B].components.length).toBe(2);
    const other = { ...(await open()), upm: p.upm * 2 };
    const got = pasteGlyphs(other, [B], clip, { doc: 'other' }).glyphs[B];
    expect(got.components).toEqual([]); expect(got.advance).toBe(2400);
    const want = resolveContours(p, two); expect(got.contours.length).toBe(want.length); expect(got.contours[0][1].x).toBe(Math.round(want[0][1].x * 2));
  });
  it('does not make a glyph a part of itself', async () => {
    const { p, two, A } = await withParts();
    const q = pasteGlyphs(p, [A], copyGlyphs(p, [two], 'one'), { doc: 'one' });
    expect(q.glyphs[A].components).toEqual([]); expect(resolveContours(q, A).length).toBeGreaterThan(0);
  });
  it('deleting a letter keeps the shape of those built from it', async () => {
    const { p, two, A } = await withParts(); const before = resolveContours(p, two);
    expect(builtFrom(p, [A])).toEqual([two]);
    const q = deleteGlyphs(p, [A]);
    expect(q.glyphs[A].removed).toBe(true); expect(resolveContours(q, two).length).toBe(before.length);
  });
});

describe('a change made while another master is shown', () => {
  const bold = async () => { const { p, two, A } = await withParts(); const q = addMaster(p, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', default: 400 } }).project; return { p: q, two, A }; };
  it('goes to that master, and what belongs to the whole font is kept', async () => {
    const { p, A } = await bold();
    const { project: q } = editMaster(p, 'Bold', (m) => ({ ...setMeta(setOutline(m, A, { contours: [sq(0, 0, 50)] }), [A], { guides: [{ y: 5 }] }), anchors: [{ id: 'top' }] }));
    expect(q.glyphs[A].contours).toBe(p.glyphs[A].contours);
    expect(masterAsProject(q, 'Bold').glyphs[A].contours).toEqual([sq(0, 0, 50)]);
    expect(q.anchors).toEqual([{ id: 'top' }]); expect(q.glyphs[A].meta.guides).toEqual([{ y: 5 }]);
  });
  it('says which glyphs it left alone because their parts are shared', async () => {
    const { p, two, A } = await bold();
    const res = editMaster(p, 'Bold', (m) => setOutline(m, two, { components: [part(A)] }));
    expect(res).toEqual({ project: p, left: [two] });
  });
});

describe('Back in the Studio with something open', () => {
  const begin = () => {
    const all = [{ state: null }]; let i = 0; const on = new Set();
    const history = { get state() { return all[i].state; }, pushState: (s) => { all.length = i + 1; all.push({ state: s }); i++; }, replaceState: (s) => { all[i] = { state: s }; }, go: (n) => { const to = i + n; if (to < 0 || to >= all.length) return; i = to; on.forEach(f => f({ state: all[i].state })); } };
    const t = createTrail({ history, sessionStorage: { setItem() {}, getItem: () => null }, addEventListener: (_, f) => on.add(f), removeEventListener() {} });
    let now = null; const visit = (k) => { now = k; t.record({ key: k, label: k }); }; t.start((p) => visit(p.key));
    return { t, visit, now: () => now };
  };
  it('goes through the letters visited in it, then closes it', () => {
    const { t, visit, now } = begin(); visit('home'); visit('A'); let shown = true; const shut = t.open(() => { shown = false; shut(); });
    visit('B'); visit('C'); expect(t.labelAt(-1)).toBe('B');
    t.back(); expect([now(), shown]).toEqual(['B', true]);
    t.back(); expect([now(), shown]).toEqual(['A', false]);
    t.back(); expect(now()).toBe('home');
  });
  it('“Where I have been” goes to the place picked', () => {
    const { t, visit, now } = begin(); visit('home'); visit('A'); let shown = true; const shut = t.open(() => { shown = false; shut(); });
    t.jump(0); expect([now(), shown]).toEqual(['home', false]);
  });
});

describe('the steps of a project', () => {
  const start = { project: { a: 0, note: '' }, past: [], future: [] };
  const step = (d, a, label, more) => withStep(d, { ...d.project, a }, (p) => ({ ...p, a }), label, more);
  it('keep what is remembered outside the history', () => {
    const d = step(start, 1, 'one'); const note = (p) => ({ ...p, note: 'hi' });
    const q = withStep(d, note(d.project), note, 'Remembered', { record: false });
    expect(undoStep(q).project).toEqual({ a: 0, note: 'hi' }); expect(redoStep(undoStep(q)).project).toEqual({ a: 1, note: 'hi' });
  });
  it('join a slider’s moves on one glyph only', () => {
    const one = step(start, 1, 'Width', { merge: true, sel: { current: 4 }, now: 1000 });
    expect(step(one, 2, 'Width', { merge: true, sel: { current: 4 }, now: 1100 }).past.length).toBe(1);
    expect(step(one, 2, 'Width', { merge: true, sel: { current: 5 }, now: 1100 }).past.length).toBe(2);
  });
  it('bring back the selection when going back in the history', () => {
    const d = step(step(start, 1, 'one', { sel: { current: 4, points: ['0:1'] } }), 2, 'two');
    expect(jumpTo(d, 0)).toMatchObject({ project: { a: 0 }, restore: { current: 4, points: ['0:1'] } });
  });
});

describe('saving', () => {
  it('waits longer for a big font, but not for ever', () => {
    expect(saveWait(0, 0)).toBe(1200); expect(saveWait(500, 0)).toBe(4000); expect(saveWait(5000, 0)).toBe(10000); expect(saveWait(5000, 29000)).toBe(1000); expect(saveWait(0, 60000)).toBe(0);
  });
  it('knows when another tab wrote the project', () => {
    expect(changedElsewhere(undefined, 0, 'me')).toBe(false);
    expect(changedElsewhere({ updatedAt: 5, savedBy: 'other' }, 5, 'me')).toBe(false); // as it was opened
    expect(changedElsewhere({ updatedAt: 9, savedBy: 'me' }, 5, 'me')).toBe(false);
    expect(changedElsewhere({ updatedAt: 9, savedBy: 'other' }, 5, 'me')).toBe(true);
    expect(changedElsewhere({ updatedAt: 9 }, 5, 'me')).toBe(false); // written before tabs had names
  });
  it('a .gsx file brings back the name and the original font', async () => {
    const original = makeTestFontBuffer(); const project = await open();
    const text = writeGsx({ name: 'My font', sourceName: 'a.ttf', project, original });
    const got = await readGsxFile({ text: async () => text }, { parseCff });
    expect(got).toMatchObject({ name: 'My font', sourceName: 'a.ttf' }); expect(new Uint8Array(got.original)).toEqual(new Uint8Array(original));
    expect((await readGsx({ text: async () => text }, { parseCff })).glyphs.length).toBe(project.glyphs.length);
    await expect(readGsxFile({ text: async () => JSON.stringify({ ...JSON.parse(text), version: 9 }) }, { parseCff })).rejects.toThrow(/newer version/);
    await expect(readGsxFile({ text: async () => text.slice(0, text.length / 2) }, { parseCff })).rejects.toThrow(/damaged/);
    await expect(readGsxFile({ text: async () => JSON.stringify({ ...JSON.parse(text), font: 'AAEC*' }) }, { parseCff })).rejects.toThrow(/damaged/);
    expect((await readGsxFile({ text: async () => JSON.stringify({ ...JSON.parse(text), original: '*' }) }, { parseCff })).lostOriginal).toBe(true);
    await expect(readGsxFile({ text: async () => 'not json' }, { parseCff })).rejects.toThrow(/not a GlyphScopeX/);
  });
});

describe('small things', () => {
  it('one glyph name typed alone is that glyph', async () => {
    const p = addGlyph(await open(), { name: 'a.ss01' });
    expect(namesFrom(p, 'a.ss01')).toEqual({ names: ['a.ss01'], missing: [] });
    expect(namesFrom(p, 'AB').names).toEqual(['A', 'B']);
  });
  it('a text setting comes back as text, and old ones are still read', () => {
    const m = new Map(); vi.stubGlobal('localStorage', { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) });
    setPref('x', '123'); expect(getPref('x')).toBe('123'); m.set('old', 'dark blue'); expect(getPref('old')).toBe('dark blue');
    vi.unstubAllGlobals();
  });
  it('shows a conjunct with the vowel signs of its own script', () => {
    expect(conjunctLine('ক্ষ')).toBe('ক্ষ ক্ষা ক্ষি ক্ষু ক্ষে'); expect(conjunctLine('क्ष')).toBe('क्ष क्षा क्षि क्षु क्षे'); expect(conjunctLine('ក្ក')).toBe('ក្ក');
  });
});
