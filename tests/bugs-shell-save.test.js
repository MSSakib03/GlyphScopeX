import { describe, it, expect, vi, beforeEach } from 'vitest';

// The hook run without a page: just enough of React's hooks to follow saving, leaving and two tabs.
const h = vi.hoisted(() => ({ cells: [], at: 0, effects: [] }));
vi.mock('react', () => {
  const cell = (make) => { const i = h.at++; if (!(i in h.cells)) h.cells[i] = make(); return h.cells[i]; };
  const same = (a, b) => a && b && a.length === b.length && a.every((x, i) => Object.is(x, b[i]));
  const useRef = (v) => cell(() => ({ current: v }));
  const useState = (v) => { const c = cell(() => { const s = { v: typeof v === 'function' ? v() : v }; s.set = (n) => { s.v = typeof n === 'function' ? n(s.v) : n; }; return s; }); return [c.v, c.set]; };
  const useCallback = (f, deps) => { const c = cell(() => ({})); if (!same(c.deps, deps)) { c.f = f; c.deps = deps; } return c.f; };
  const useEffect = (f, deps) => { const c = cell(() => ({})); if (!same(c.deps, deps)) { c.deps = deps; h.effects.push(() => { c.off?.(); c.off = f() || null; }); } };
  return { startTransition: (f) => f(), useRef, useState, useCallback, useEffect, default: {} };
});
const store = vi.hoisted(() => ({ recs: new Map(), fail: false, clash: false, time: 1 }));
vi.mock('../src/fontlab/projectStore', () => ({
  listProjects: async () => [...store.recs.values()], loadProject: async (id) => store.recs.get(id), deleteProject: async (id) => { store.recs.delete(id); }, renameProject: async () => {},
  saveProject: async (rec, { base } = {}) => { if (store.fail) throw new Error('storage is full'); if (store.clash && base !== undefined) throw Object.assign(new Error('changed'), { code: 'clash' }); const r = { ...rec, updatedAt: store.time++ }; store.recs.set(r.id, r); return r; },
  keepLabSession() {}, takeLabSession: () => null,
}));
vi.mock('../src/fontlab/engine/project', () => ({ openProject: async (b) => ({ glyphs: [], text: b.text ?? '', ...(b.damaged && { damaged: b.damaged }), ...(b.tables && { damagedTables: b.tables }) }), compileProject: (p) => ({ text: p.text }), compiling: function* (p) { return ({ text: p.text }); }, familyName: () => 'F', styleName: () => 'Regular', newProjectId: () => `p${store.time++}` }));
vi.mock('../src/fontlab/engine/live', () => ({ followLive: (a, b) => b }));
vi.mock('../src/fontlab/engine/conjunctBuilder', () => ({ followConjuncts: (a, b) => b, followingConjuncts: function* (a, b) { return b; }, linkAgain: (a, b) => b }));
vi.mock('../src/fontlab/engine/families', () => ({ followBuilt: (a, b) => b }));
vi.mock('../src/fontlab/engine/anchors', () => ({ followMarks: (a, b) => b, placesAhead: () => {} }));
vi.mock('../src/fontlab/engine/metricsExpr', () => ({ followMetrics: (a, b) => b }));
const said = vi.hoisted(() => []);
vi.mock('react-hot-toast', () => ({ default: Object.assign(() => {}, { error(m) { said.push(m); }, success() {} }) }));
const { default: useProjectDoc } = await import('../src/studio/useProjectDoc.js');

const render = () => { let api; for (let k = 0; k < 3; k++) { h.at = 0; h.effects = []; api = useProjectDoc(); h.effects.forEach(f => f()); } return api; };
const tick = async () => { for (let k = 0; k < 20; k++) await Promise.resolve(); };
const write = (text) => render().apply((p) => ({ ...p, text }), 'Wrote');

describe('a project is never lost on the way to another', () => {
  beforeEach(() => { h.cells = []; store.recs.clear(); store.fail = false; store.clash = false; vi.stubGlobal('window', { addEventListener() {}, removeEventListener() {} }); vi.stubGlobal('document', { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible' }); vi.spyOn(console, 'error').mockImplementation(() => {}); vi.useFakeTimers(); });

  it('stays open when it can’t be saved, until the person lets it go', async () => {
    await render().openProjectObject({ glyphs: [], text: 'a' }, { id: 'one', name: 'One' }); await tick();
    write('b'); store.fail = true;
    const closing = render().close(); await tick();
    let api = render(); expect(api.leaving).toMatchObject({ message: 'storage is full' }); expect(api.saveError.message).toBe('storage is full');
    api.leaving.answer(false); expect(await closing).toBe(false); expect(render().doc.project.text).toBe('b');
    const again = render().close(); await tick(); render().leaving.answer(true); expect(await again).toBe(true);
    api = render(); expect(api.doc).toBe(null); expect(api.leaving).toBe(null); expect(store.recs.get('one').bytes.text).toBe('a');
  });
  it('tries a failed save again by itself', async () => {
    await render().openProjectObject({ glyphs: [], text: 'a' }, { id: 'one' }); await tick();
    write('b'); store.fail = true; render(); await vi.advanceTimersByTimeAsync(1300); expect(render().saveError).toBeTruthy();
    store.fail = false; await vi.advanceTimersByTimeAsync(16000); expect(render().saveError).toBe(null); expect(render().saved).toBe(true); expect(store.recs.get('one').bytes.text).toBe('b');
  });
  it('only opening a project does not save it again', async () => {
    store.recs.set('one', { id: 'one', name: 'One', bytes: { text: 'a' }, updatedAt: -5 });
    await render().openSaved('one'); render(); await vi.advanceTimersByTimeAsync(5000);
    expect(store.recs.get('one').updatedAt).toBe(-5); expect(await render().close()).toBe(true); expect(store.recs.get('one').updatedAt).toBe(-5);
  });
  it('keeps both versions when another tab changed the project', async () => {
    store.recs.set('one', { id: 'one', name: 'One', bytes: { text: 'theirs' }, updatedAt: -5 });
    await render().openSaved('one'); write('mine'); store.clash = true; expect(await render().close()).toBe(true);
    expect([...store.recs.values()].map(r => r.bytes.text).sort()).toEqual(['mine', 'theirs']);
  });
  it('opens a damaged project as a copy and leaves the kept one as it was (2126)', async () => {
    const bytes = { text: 'a', damaged: ['1 rule or more', 'some kerning'], tables: ['GPOS'] }; store.recs.set('one', { id: 'one', name: 'One', bytes, updatedAt: -5 }); said.length = 0;
    await render().openSaved('one'); await tick(); const { doc } = render();
    expect(doc.id).not.toBe('one'); expect(doc.name).toBe('One (rescued)'); expect(doc.project.id).toBe(doc.id); expect(doc.project.damaged).toBeUndefined();
    expect(said[0]).toBe('This project is damaged. Lost: 1 rule or more, some kerning. The rest is open as a copy, “One (rescued)”; the damaged project stays as it was.'); expect(said[1]).toContain('kerning and mark places (GPOS)');
    write('b'); expect(await render().close()).toBe(true); expect(store.recs.get('one')).toEqual({ id: 'one', name: 'One', bytes, updatedAt: -5 }); expect(store.recs.get(doc.id).bytes.text).toBe('b');
  });
  it('opens the saved project of a font instead of beginning a new one', async () => {
    const font = { fileName: 'a.ttf', fileSize: 9, sourceFormat: 'TTF', buffer: Object.assign(new ArrayBuffer(4), { text: 'font' }), name: 'A' };
    await render().openFont(font); await tick(); write('edited'); await render().close();
    expect((await render().openFont(font)).project.text).toBe('edited'); expect(store.recs.size).toBe(1);
  });
  it('two changes before the page draws again both count', async () => {
    await render().openProjectObject({ glyphs: [], text: '' }, { id: 'one' }); const { apply } = render();
    apply(p => ({ ...p, text: `${p.text}a` })); apply(p => ({ ...p, text: `${p.text}b` })); expect(render().doc.project.text).toBe('ab');
  });
});
