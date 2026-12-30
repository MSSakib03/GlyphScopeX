// A device with no room left for a project and its undo steps: the project is kept without them, whatever name the browser gives the fault.
import { beforeEach, expect, it, vi } from 'vitest';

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
const store = vi.hoisted(() => ({ recs: new Map(), full: null, time: 1 }));
vi.mock('../src/fontlab/projectStore', () => ({
  listProjects: async () => [...store.recs.values()], loadProject: async (id) => store.recs.get(id), deleteProject: async (id) => { store.recs.delete(id); }, renameProject: async () => {},
  saveProject: async (rec) => { if (rec.steps && store.full) throw Object.assign(new Error('x'), { name: store.full }); const r = { ...rec, updatedAt: store.time++ }; store.recs.set(r.id, r); return r; },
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
beforeEach(() => { h.cells = []; store.recs.clear(); said.length = 0; vi.stubGlobal('window', { addEventListener() {}, removeEventListener() {} }); vi.stubGlobal('document', { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible' }); vi.spyOn(console, 'error').mockImplementation(() => {}); vi.useFakeTimers(); });
it.each(['QuotaExceededError', 'DataError'])('%s: the work itself is written', async (full) => {
  store.full = null; store.recs.set('one', { id: 'one', name: 'One', bytes: { text: 'a' }, updatedAt: -5 }); await render().openSaved('one'); await tick(); render().apply(p => ({ ...p, text: 'edited' }), 'Wrote');
  store.full = full; expect(await render().close()).toBe(true); expect(store.recs.get('one').bytes.text).toBe('edited'); expect(store.recs.get('one').steps).toBeUndefined(); expect(said).toEqual([]);
  // with room, the steps are kept beside it
  store.full = null; h.cells = []; await render().openSaved('one'); await tick(); render().apply(p => ({ ...p, text: 'more' }), 'Wrote'); expect(await render().close()).toBe(true); expect(store.recs.get('one').steps.steps).toHaveLength(1);
});
