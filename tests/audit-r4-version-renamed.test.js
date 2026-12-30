// A version renamed after a backup is still that version: bringing the backup back does not put it there a second time.
import { describe, expect, it } from 'vitest';

const fakeDb = () => {
  const dbs = new Map(); const later = (f) => setTimeout(f, 0);
  const storeOf = (s) => { const ask = (f) => { const r = {}; s.open++; later(() => { r.result = f(); r.onsuccess?.({ target: r }); s.open--; s.check(); }); return r; };
    return { put: (v) => ask(() => { s.data.set(v[s.key], structuredClone(v)); return v[s.key]; }), get: (k) => ask(() => structuredClone(s.data.get(k))), delete: (k) => ask(() => { s.data.delete(k); }), index: (n) => ({ getAll: (v) => ask(() => [...s.data.values()].filter(x => x[n] === v).map(x => structuredClone(x))) }), createIndex() {} }; };
  return { open: (name) => { const req = {}; later(() => {
    const stores = dbs.get(name) || new Map(); const isNew = !dbs.has(name); dbs.set(name, stores);
    req.result = { createObjectStore: (n, { keyPath }) => { const s = { data: new Map(), key: keyPath, open: 0, check() {} }; stores.set(n, s); return storeOf(s); }, transaction: (names) => { const t = {}; const mine = names.map(n => ({ ...stores.get(n), open: 0 })); let done = false; const check = () => later(() => { if (!done && mine.every(s => !s.open)) { done = true; t.oncomplete?.(); } }); mine.forEach((s) => { s.check = check; }); check(); t.objectStore = (n) => storeOf(mine[names.indexOf(n)]); return t; }, close() {} };
    if (isNew) req.onupgradeneeded?.(); req.onsuccess?.();
  }); return req; } };
};
globalThis.indexedDB = fakeDb();
const { addMissing, addVersions, dropVersions, listVersions, renameVersionOf, wholeVersions } = await import('../src/fontlab/versionStore.js');

const font = (...x) => Uint8Array.from(x).buffer;
describe('a backup brought back', () => {
  it('knows a version by its font, whatever it is called by now', async () => {
    const [one, two] = await addVersions('a', [{ name: 'First', at: 1, glyphs: 2, bytes: font(1, 2, 3) }, { name: 'Second', at: 2, glyphs: 2, bytes: font(1, 2, 4) }]); const backup = await wholeVersions('a');
    await renameVersionOf(one.id, 'Before the new bowls'); await addMissing('a', backup); expect((await listVersions('a')).map(v => v.name)).toEqual(['Second', 'Before the new bowls']);
    await dropVersions([two.id]); await addMissing('a', backup); await addMissing('a', backup); expect((await listVersions('a')).map(v => v.name)).toEqual(['Second', 'Before the new bowls']); // (one that is gone comes back, once)
  });
});
