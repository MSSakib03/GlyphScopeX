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

describe('a project that had to be rescued (3033)', () => {
  beforeEach(() => { h.cells = []; store.recs.clear(); store.fail = false; store.clash = false; vi.stubGlobal('window', { addEventListener() {}, removeEventListener() {} }); vi.stubGlobal('document', { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible' }); vi.spyOn(console, 'error').mockImplementation(() => {}); vi.useFakeTimers(); });
  const damaged = () => store.recs.set('one', { id: 'one', name: 'One', bytes: { text: 'a', damaged: ['1 rule'] }, updatedAt: -5 });

  it('is copied once: opening the damaged one again gives the copy with what was done in it', async () => {
    damaged(); await render().openSaved('one'); await tick(); const first = render().doc;
    expect(first.key).toBe('one'); expect(first.project.id).toBe(first.id); // Back and Forward know it by the damaged one's id
    write('edited'); expect(await render().close()).toBe(true); expect(store.recs.size).toBe(2);
    await render().openSaved('one'); await tick(); const again = render().doc;
    expect(again.id).toBe(first.id); expect(again.key).toBe('one'); expect(again.project.text).toBe('edited'); expect(store.recs.size).toBe(2);
  });
  it('is copied again once the copy was deleted, and a duplicate of the copy is no rescue of it', async () => {
    damaged(); await render().openSaved('one'); await tick(); const { id } = render().doc; await render().close();
    await render().duplicate(id); await tick(); expect([...store.recs.values()].filter(r => r.rescuedFrom).map(r => r.id)).toEqual([id]);
    await render().remove(id); await tick(); await render().openSaved('one'); await tick();
    expect(render().doc.id).not.toBe(id); expect(render().doc.name).toBe('One (rescued)');
  });
});
