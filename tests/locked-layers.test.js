// What is locked stays as it is drawn, whatever changes the letter; and a sketch is never written over.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { addLayer, layersOf, lockShapes, setLayer } from '../src/fontlab/engine/layers.js';
import { keepLocked, lockBroken, lockedWords } from '../src/fontlab/engine/lockedLayers.js';
import { setSpacing, setOutline, transformGlyphs } from '../src/fontlab/engine/edits.js';
import { correctDirections, reverseContour } from '../src/fontlab/engine/outline.js';
import { outlineBehind } from '../src/studio/layerEdit.js';

const box = (x, y, w = 100, h = 100) => [{ x, y, on: true }, { x: x + w, y, on: true }, { x: x + w, y: y + h, on: true }, { x, y: y + h, on: true }];
const letter = (name, cp, contours) => ({ name, unicodes: [cp], advance: 600, contours, components: [] });
const two = (name = 'a', cp = 97) => addLayer(letter(name, cp, [box(50, 0)]), { name: 'Top', contours: [box(300, 200, 120)] });
const project = (...glyphs) => ({ upm: 1000, glyphs, design: { axes: [], masters: [] } });
const grow = (p, gid) => transformGlyphs(p, [gid], () => ({ sx: 120, sy: 120, ox: 0, oy: 0 }), { keepSidebearings: false });

describe('a locked layer', () => {
  const g = setLayer(two(), 'i1', { lock: true });
  it('gives the letter back when it was changed, and leaves the others changed', () => {
    const p = project(g, two('b', 98)); const next = grow(grow(p, 0), 1); expect(next.glyphs[0]).not.toBe(g);
    const got = keepLocked(p, next); expect(got.kept).toEqual([{ gid: 0, shape: false }]); expect(got.project.glyphs[0]).toBe(g); expect(got.project.glyphs[1]).toBe(next.glyphs[1]);
    expect(lockedWords(got.kept, p, false)).toBe('1 letter has a locked layer and stayed as it was: a.');
  });
  it('gives the very project back when nothing else was changed', () => { const p = project(g); expect(keepLocked(p, grow(p, 0)).project).toBe(p); });
  it('is not touched by a change of the layer beside it', () => {
    const p = project(g); const next = setOutline(p, 0, { contours: [g.contours[0], box(300, 250, 120)] }); expect(keepLocked(p, next)).toEqual({ project: next, kept: [] });
  });
  it('goes along with a side bearing, and never up or down', () => {
    const p = project(g); const moved = setSpacing(p, 0, { lsb: 90, rsb: 40 }); expect(moved.glyphs[0].contours[0][0].x).toBe(90); expect(keepLocked(p, moved).project).toBe(moved);
    const up = { ...p, glyphs: [{ ...g, contours: g.contours.map(c => c.map(q => ({ ...q, y: q.y + 5 }))) }] }; expect(keepLocked(p, up).project).toBe(p);
  });
  it('is noticed when it is turned round, joined away or taken out with its layer', () => {
    const back = { ...g, contours: [reverseContour(g.contours[0]), g.contours[1]] }; expect(lockBroken(g, back)).toBeTruthy(); expect(correctDirections(back.contours)).not.toBe(back.contours);
    expect(lockBroken(g, two('a', 97))).toBe(null); // (only unlocked)
    expect(lockBroken(g, letter('a', 97, [g.contours[1]]))).toBeTruthy(); expect(lockBroken(g, { ...g, removed: true })).toBe(null);
  });
  it('is kept in every master', () => {
    const m = { ...g, meta: { ...g.meta, masters: { Bold: { contours: g.contours.map(c => c.map(q => ({ ...q, x: q.x * 1.1 }))), advance: 660 } } } };
    const other = { ...m, meta: { ...m.meta, masters: { Bold: { ...m.meta.masters.Bold, contours: m.meta.masters.Bold.contours.map(c => c.map(q => ({ ...q, y: q.y * 2 }))) } } } };
    expect(lockBroken(m, other)).toBeTruthy(); expect(lockBroken(m, { ...m, meta: { ...m.meta, masters: {} } })).toBe(null);
  });
  it('counts a shape locked by itself, and a sketch', () => {
    const one = lockShapes(two(), 'i1', [0], true); const p = project(one); expect(keepLocked(p, grow(p, 0)).kept).toEqual([{ gid: 0, shape: true }]); expect(lockedWords([{ gid: 0, shape: true }], p)).toMatch(/^A shape of this letter is locked/);
    const s = addLayer(letter('c', 99, [box(0, 0)]), { kind: 'sketch', contours: [box(5, 5)], lock: true }); const id = layersOf(s).find(l => l.kind === 'sketch').id; expect(lockBroken(s, setLayer(s, id, { opacity: 0.8 }))).toBe(null); expect(lockBroken(s, letter('c', 99, s.contours))).toBeTruthy();
  });
});

describe('the outline copied to the background', () => {
  const g = letter('a', 97, [box(50, 0)]); const sketches = (x) => layersOf(x).filter(l => l.kind === 'sketch');
  it('goes into an empty sketch, and beside one that holds a drawing', () => {
    const first = outlineBehind(g, g.contours); expect(sketches(first.glyph).map(l => l.contours.length)).toEqual([1]); expect(first.name).toBe('Sketch');
    const drawn = addLayer(g, { kind: 'sketch', contours: [box(1, 2), box(3, 4)] }); const second = outlineBehind(drawn, g.contours); expect(sketches(second.glyph).map(l => l.contours.length)).toEqual([2, 1]); expect(sketches(second.glyph)[0].contours).toBe(sketches(drawn)[0].contours); expect(second.name).toBe('Sketch 2');
    expect(outlineBehind(second.glyph, g.contours)).toMatchObject({ glyph: second.glyph, had: true, name: 'Sketch 2' });
    const empty = addLayer(g, { kind: 'sketch' }); expect(sketches(outlineBehind(empty, g.contours).glyph)).toHaveLength(1);
  });
});

// the one place all changes go through
const h = vi.hoisted(() => ({ cells: [], at: 0, effects: [], said: [] }));
vi.mock('react', async (load) => { const real = await load(); const cell = (make) => { const i = h.at++; if (!(i in h.cells)) h.cells[i] = make(); return i; };
  return { ...real, startTransition: f => f(), useState: (v) => { const i = cell(() => (typeof v === 'function' ? v() : v)); return [h.cells[i], (n) => { h.cells[i] = typeof n === 'function' ? n(h.cells[i]) : n; }]; }, useRef: (v) => { const i = cell(() => ({ current: v })); return h.cells[i]; }, useCallback: f => f, useMemo: f => f(), useEffect: (f) => { h.effects.push(f); } }; });
vi.mock('react-hot-toast', () => ({ default: Object.assign((m) => { h.said.push(m); }, { error(m) { h.said.push(m); }, success() {} }) }));
vi.mock('../src/fontlab/projectStore', () => ({ listProjects: async () => [], loadProject: async () => null, saveProject: async r => r, deleteProject: async () => {}, renameProject: async () => {}, keepLabSession() {}, takeLabSession: () => null }));
const { default: useProjectDoc } = await import('../src/studio/useProjectDoc.js');
describe('a change to the project', () => {
  beforeEach(() => { vi.useFakeTimers(); h.cells = []; h.said.length = 0; vi.stubGlobal('window', { addEventListener() {}, removeEventListener() {} }); vi.stubGlobal('document', { addEventListener() {}, removeEventListener() {} }); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
  it('leaves a locked layer alone, makes no step of it and says why', () => {
    const render = () => { h.at = 0; h.effects = []; return useProjectDoc(); }; const p = project(setLayer(two(), 'i1', { lock: true }));
    const api = render(); api.docRef.current = { id: 'x', project: p, past: [], future: [] }; api.selectionRef.current = { current: 0, points: [] };
    expect(api.apply(q => grow(q, 0), 'Scaled')).toBe(false); vi.advanceTimersByTime(100); expect(api.docRef.current.project).toBe(p); expect(h.said).toEqual(['A layer of this letter is locked, so nothing changed. Unlock it in Layers.']);
    expect(api.apply(q => grow(q, 0), 'Another font', { over: true })).toBe(true);
  });
});
