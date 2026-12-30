// A device with no room left: copying a project still makes the copy, and says what is missing.
import { beforeEach, describe, it, expect, vi } from 'vitest';

const h = vi.hoisted(() => ({ cells: [], at: 0, effects: [], said: [], recs: new Map(), added: 0, full: true, damaged: undefined }));
vi.mock('react', () => { // (the hook run without a page, as in bugs-round4-ui-save.test.js)
  const cell = (make) => { const i = h.at++; if (!(i in h.cells)) h.cells[i] = make(); return h.cells[i]; };
  const useState = (v) => { const c = cell(() => { const s = { v: typeof v === 'function' ? v() : v }; s.set = (n) => { s.v = typeof n === 'function' ? n(s.v) : n; }; return s; }); return [c.v, c.set]; };
  return { startTransition: (f) => f(), useRef: (v) => cell(() => ({ current: v })), useState, useCallback: (f) => f, useEffect: (f) => { h.effects.push(f); }, default: {} };
});
const noRoom = () => Promise.reject(Object.assign(new Error(''), { name: 'QuotaExceededError' }));
vi.mock('../src/fontlab/versionStore', () => ({ MAX_FONT_VERSIONS: 40, roomFor: () => [], listVersions: async () => [], loadVersion: async () => new ArrayBuffer(4), dropVersions: async () => {}, dropVersionsOf: async () => {}, addVersions: async (id, l) => (h.full ? noRoom() : l), copyVersions: async () => (h.full ? noRoom() : []) }));
vi.mock('../src/fontlab/projectStore', () => ({ listProjects: async () => [...h.recs.values()], loadProject: async id => h.recs.get(id), saveProject: async (r) => { h.recs.set(r.id, r); return r; }, deleteProject: async () => {}, renameProject: async () => {}, tookName() {}, keepLabSession() {}, takeLabSession: () => null }));
vi.mock('../src/fontlab/engine/project', async (real) => ({ ...await real(), openProject: async () => ({ glyphs: [], damaged: h.damaged }), compiling: function* () { return new ArrayBuffer(4); } }));
vi.mock('react-hot-toast', () => ({ default: Object.assign(() => {}, { error(m) { h.said.push(m); }, success() {} }) }));
const { default: useProjectDoc } = await import('../src/studio/useProjectDoc.js');
beforeEach(() => { h.said.length = 0; h.full = true; h.damaged = undefined; vi.spyOn(console, 'error').mockImplementation(() => {}); });

describe('A full device', () => {
  it('a copied project is there, and only its versions are told to be missing', async () => {
    h.recs.set('one', { id: 'one', name: 'One', updatedAt: 1 }); h.at = 0; await useProjectDoc().duplicate('one'); expect([...h.recs.values()].map(r => r.name)).toEqual(['One', 'One copy']); expect(h.said).toEqual([expect.stringMatching(/^The copy is made, but without the kept versions/)]);
  });
});
