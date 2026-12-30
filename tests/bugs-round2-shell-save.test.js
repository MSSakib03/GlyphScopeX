import { describe, it, expect, vi, beforeEach } from 'vitest';

// The hook run without a page, in as many Studio windows one after the other as a test needs.
const h = vi.hoisted(() => ({ cells: [], at: 0, effects: [], kept: null }));
vi.mock('react', () => {
  const cell = (make) => { const i = h.at++; if (!(i in h.cells)) h.cells[i] = make(); return h.cells[i]; };
  const same = (a, b) => a && b && a.length === b.length && a.every((x, i) => Object.is(x, b[i]));
  const useState = (v) => { const c = cell(() => { const s = { v: typeof v === 'function' ? v() : v }; s.set = (n) => { s.v = typeof n === 'function' ? n(s.v) : n; }; return s; }); return [c.v, c.set]; };
  const useCallback = (f, deps) => { const c = cell(() => ({})); if (!same(c.deps, deps)) { c.f = f; c.deps = deps; } return c.f; };
  const useEffect = (f, deps) => { const c = cell(() => ({ fx: true })); if (!same(c.deps, deps)) { c.deps = deps; h.effects.push(() => { c.off?.(); c.off = f() || null; }); } };
  return { startTransition: (f) => f(), useRef: (v) => cell(() => ({ current: v })), useState, useCallback, useEffect, default: {} };
});
const store = vi.hoisted(() => ({ recs: new Map(), fail: false, time: 1, tries: 0 }));
vi.mock('../src/fontlab/projectStore', () => ({
  listProjects: async () => [...store.recs.values()], loadProject: async (id) => store.recs.get(id), deleteProject: async () => {}, renameProject: async () => {},
  saveProject: async (rec, { base } = {}) => {
    store.tries++; await null; if (store.fail) throw new Error('storage is full');
    if (base !== undefined && store.recs.get(rec.id)?.other) throw Object.assign(new Error('changed'), { code: 'clash' });
    const r = { ...rec, updatedAt: store.time++ }; store.recs.set(r.id, r); return r;
  },
  keepLabSession: (s) => { h.kept = s; }, takeLabSession: () => { const s = h.kept; h.kept = null; return s; },
}));
vi.mock('../src/fontlab/engine/project', () => ({ openProject: async (b) => ({ glyphs: [], text: b.text ?? '' }), compileProject: (p) => ({ text: p.text }), compiling: function* (p) { return ({ text: p.text }); }, familyName: () => 'F', styleName: () => 'Regular', newProjectId: () => `p${store.time++}` }));
vi.mock('../src/fontlab/engine/live', () => ({ followLive: (a, b) => b }));
vi.mock('../src/fontlab/engine/conjunctBuilder', () => ({ followConjuncts: (a, b) => b, followingConjuncts: function* (a, b) { return b; }, linkAgain: (a, b) => b }));
vi.mock('../src/fontlab/engine/families', () => ({ followBuilt: (a, b) => b }));
vi.mock('../src/fontlab/engine/anchors', () => ({ followMarks: (a, b) => b, placesAhead: () => {} }));
vi.mock('../src/fontlab/engine/metricsExpr', () => ({ followMetrics: (a, b) => b }));
vi.mock('react-hot-toast', () => ({ default: Object.assign(() => {}, { error() {}, success() {} }) }));
const { default: useProjectDoc } = await import('../src/studio/useProjectDoc.js');

const bus = () => { const on = new Map(); return { addEventListener: (k, f) => on.set(k, [...(on.get(k) || []), f]), removeEventListener: (k, f) => on.set(k, (on.get(k) || []).filter(x => x !== f)), fire: (k, e = {}) => (on.get(k) || []).slice().forEach(f => f(e)) }; };
const render = () => { let api; for (let k = 0; k < 3; k++) { h.at = 0; h.effects = []; api = useProjectDoc(); h.effects.forEach(f => f()); } return api; };
const tick = async () => { for (let k = 0; k < 40; k++) await Promise.resolve(); };
const write = (text) => { render().apply((p) => ({ ...p, text }), 'Wrote'); return render(); };
const leave = () => { h.cells.filter(c => c.fx).forEach(c => c.off?.()); h.cells = []; };
const asks = () => { let asked = false; window.fire('beforeunload', { preventDefault: () => { asked = true; } }); return asked; };
const begin = async () => { await render().openProjectObject({ glyphs: [], text: 'a' }, { id: 'one', name: 'One' }); await tick(); render(); };

describe('saving', () => {
  beforeEach(() => { leave(); h.kept = null; store.recs.clear(); store.fail = false; store.tries = 0; vi.stubGlobal('window', bus()); vi.stubGlobal('document', { ...bus(), visibilityState: 'visible' }); vi.spyOn(console, 'error').mockImplementation(() => {}); vi.useFakeTimers(); });

  it('goes on after the Studio was left, and the browser still asks', async () => {
    await begin(); store.fail = true; write('b'); leave(); await tick();
    expect(asks()).toBe(true); await tick(); expect(store.recs.get('one').bytes.text).toBe('a');
    store.fail = false; await vi.advanceTimersByTimeAsync(16000); expect(store.recs.get('one').bytes.text).toBe('b'); expect(asks()).toBe(false);
    expect(render().doc.project.text).toBe('b'); expect(render().saveError).toBe(null);
  });
  it('coming back to a project that can’t be saved still says so', async () => {
    await begin(); store.fail = true; write('b'); leave(); await tick(); expect(render().saveError.message).toBe('storage is full');
  });
  it('a change made while a retry is being written is saved too', async () => {
    await begin(); store.fail = true; write('b'); render().save(render().docRef.current); await tick(); expect(render().saveError).toBeTruthy();
    store.fail = false; const again = render().retrySave(); write('c'); await again; await tick(); render(); expect(store.recs.get('one').bytes.text).toBe('b');
    await vi.advanceTimersByTimeAsync(5000); render(); expect(store.recs.get('one').bytes.text).toBe('c'); expect(render().saved).toBe(true);
  });
  it('a shape the pen is in the middle of ends before the project is closed', async () => {
    await begin(); const api = render(); api.endDrawing.current = () => api.apply(p => ({ ...p, text: 'ended' }), 'Ended'); await api.close(); expect(store.recs.get('one').bytes.text).toBe('ended');
  });
  it('what goes into a file has what still stands in a field that is typed in (Ctrl+S)', async () => {
    await begin(); const api = render(); const field = { tagName: 'INPUT', isConnected: false, blur: () => api.apply(p => ({ ...p, text: 'typed' }), 'Typed') }; document.activeElement = field; expect(api.latest().project.text).toBe('typed');
  });
  it('two saves at once after another tab wrote make one copy', async () => {
    await begin(); store.recs.set('one', { ...store.recs.get('one'), other: true }); write('mine');
    window.fire('pagehide'); document.visibilityState = 'hidden'; document.fire('visibilitychange'); await tick();
    expect([...store.recs.values()].map(r => r.name)).toEqual(['One', 'One (second tab)']);
  });
  it('leaving during a clash and coming back makes one copy', async () => {
    await begin(); store.recs.set('one', { ...store.recs.get('one'), other: true }); write('mine'); leave(); await tick();
    expect(render().doc.name).toBe('One (second tab)'); await vi.advanceTimersByTimeAsync(5000); expect(store.recs.size).toBe(2);
  });
  it('undoing back to what is kept takes the warning away', async () => {
    await begin(); store.fail = true; write('b'); await vi.advanceTimersByTimeAsync(3500); expect(render().saveError).toBeTruthy();
    render().undo(); render(); expect(render().saveError).toBe(null); expect(render().saved).toBe(true);
  });
  it('while it fails, changes do not each try again', async () => {
    await begin(); store.fail = true; write('b'); await vi.advanceTimersByTimeAsync(3500); const n = store.tries;
    for (const t of ['c', 'd', 'e']) { write(t); await vi.advanceTimersByTimeAsync(2500); } expect(store.tries).toBe(n);
    store.fail = false; await vi.advanceTimersByTimeAsync(9000); expect(store.recs.get('one').bytes.text).toBe('e');
  });
  it('every project opened gets a seat of its own', async () => {
    await begin(); const a = render().doc.seat; await render().close(); await render().openSaved('one'); expect(render().doc.seat).not.toBe(a);
  });
});
