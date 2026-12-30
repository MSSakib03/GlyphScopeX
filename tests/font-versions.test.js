// Versions of the whole font: kept apart from the project, compared letter by letter, put back whole, and carried in its file.
import fs from 'node:fs';
import { beforeAll, beforeEach, describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';

// a small IndexedDB in memory: what versionStore.js asks for, answered later as the real one does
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
const { addMissing, addVersions, copyVersions, dropVersions, dropVersionsOf, listVersions, loadVersion, renameVersionOf, roomFor, wholeVersions } = await import('../src/fontlab/versionStore.js');
const { compareFonts, nextFontVersion } = await import('../src/fontlab/engine/fontVersions.js');
const { inOneGo } = await import('../src/fontlab/engine/pieces.js');
const { compileProject, openProject } = await import('../src/fontlab/engine/project.js');
const { addGlyph, clearGlyphs, setNames, setOS2, setOutline, setSpacing } = await import('../src/fontlab/engine/edits.js');
const { setColorLayers, setPalettes } = await import('../src/fontlab/engine/color.js');
const { setKern } = await import('../src/fontlab/engine/kerning.js');
const { addMaster, masterGlyph, setMasterGlyph } = await import('../src/fontlab/engine/masters.js');
const { gsxPieces, readGsxFile } = await import('../src/studio/gsxFile.js');
const { soon } = await import('../src/studio/afterChange.js');
const { makeTestFontBuffer } = await import('./fixture.js');

const parseCff = (b) => opentype.parse(b); const open = (b) => openProject(b, { parseCff }); const at = (p, n) => p.glyphs.findIndex(g => g.name === n); const diff = (a, b) => inOneGo(compareFonts(a, b));
const taller = (p, n, by = 20) => setOutline(p, at(p, n), { contours: p.glyphs[at(p, n)].contours.map(c => c.map(q => ({ ...q, y: q.y > 300 ? q.y + by : q.y }))) }); const bytes = (n) => new Uint8Array([n, n, n]).buffer;
let p; beforeAll(async () => { p = await open(makeTestFontBuffer()); });

describe('Two states of a font', () => {
  it('names what is drawn or spaced otherwise, what came and what went, and what else changed', () => {
    expect(diff(p, p)).toEqual({ letters: [], other: [] });
    let q = setSpacing(taller(p, 'A'), at(p, 'B'), { advance: 700 }); q = addGlyph(q, { name: 'new', unicodes: [0x43], advance: 500 }); q = clearGlyphs(q, [at(q, 'V')]); q = setNames(setKern(q, 'A', 'B', -33), { 9: 'Somebody' }); const d = diff(q, p); const of = (n) => d.letters.find(l => l.name === n);
    expect(of('A')).toMatchObject({ kind: 'changed', what: ['drawing'] }); expect(of('B').what).toContain('width'); expect(of('new')).toMatchObject({ kind: 'new', then: null }); expect(of('i')).toBeUndefined(); expect(d.other).toEqual(expect.arrayContaining(['Kerning', 'Names and licence'])); expect(d.other).not.toContain('Line spacing');
    expect(diff(p, q).letters.find(l => l.name === 'new')).toMatchObject({ kind: 'gone', now: null });
  });
  it('sees a drawing that changed in another master only', () => {
    const m = addMaster(p, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', default: 400 } }).project; const own = masterGlyph(m, at(m, 'A'), 'Bold'); const n = setMasterGlyph(m, at(m, 'A'), 'Bold', { contours: own.contours.map(c => c.map(q => ({ ...q, x: q.x + 9 }))), advance: own.advance });
    expect(diff(n, m).letters).toEqual([expect.objectContaining({ name: 'A', what: ['in Bold'] })]);
  });
  it('sees colours and settings of the font, though every outline is the same', async () => {
    const q = setOS2(setColorLayers(setPalettes(p, [['#FF0000FF']]), at(p, 'A'), [{ glyph: 'B', color: 0 }]), { usWeightClass: 700 }); const d = diff(q, p); expect(d.letters).toEqual([expect.objectContaining({ name: 'A', what: ['colour'] })]); expect(d.other).toEqual(['Settings', 'Colours']);
    expect(diff(q, await open(compileProject(q, { forStorage: true })))).toEqual({ letters: [], other: [] });
  });
  it('raises no false alarm: a real project that was kept and opened again is the same, and so is one that was put back', async () => {
    const kolmi = JSON.parse(fs.readFileSync('fonts/kolmi/dist/Kolmi.gsx', 'utf8')); const b = Buffer.from(kolmi.font, 'base64'); const k = await open(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
    const kept = await open(compileProject(k, { forStorage: true })); expect(diff(k, kept)).toEqual({ letters: [], other: [] });
    const ka = k.glyphs.findIndex(g => g.unicodes.includes(0x995)); const moved = setOutline(k, ka, { contours: k.glyphs[ka].contours.map(c => c.map(q => ({ ...q, y: q.y - 15 }))) }); const now = soon(k, moved, {}); const other = now.project; expect(diff(other, kept).letters.map(l => l.name)).toContain(k.glyphs[ka].name);
    const back = soon(other, { ...kept, id: other.id }, { over: true }); expect(diff(back.project, kept)).toEqual({ letters: [], other: [] });
  }, 60000);
});

describe('Kept versions', () => {
  beforeEach(async () => { await dropVersionsOf('a'); await dropVersionsOf('b'); });
  it('are listed the newest first, each with its own font, and belong to one project', async () => {
    await addVersions('a', [{ name: 'One', at: 1, bytes: bytes(1) }, { name: 'Two', at: 2, auto: true, bytes: bytes(2) }]); await addVersions('b', [{ name: 'Other', at: 3, bytes: bytes(3) }]);
    const list = await listVersions('a'); expect(list.map(v => [v.name, v.at, !!v.auto, v.size])).toEqual([['Two', 2, true, 3], ['One', 1, false, 3]]); expect(new Uint8Array(await loadVersion(list[1].id))).toEqual(new Uint8Array(bytes(1)));
    await renameVersionOf(list[1].id, 'First'); await dropVersions([list[0].id]); expect((await listVersions('a')).map(v => v.name)).toEqual(['First']); expect(await loadVersion(list[0].id)).toBeUndefined(); expect(await listVersions('b')).toHaveLength(1);
    await copyVersions('a', 'b'); expect((await listVersions('b')).map(v => v.name)).toEqual(['Other', 'First']); await dropVersionsOf('b'); expect(await listVersions('b')).toEqual([]); expect(await listVersions('a')).toHaveLength(1);
  });
  it('those kept by the Studio give way first, one of the person’s never', () => {
    const list = [{ id: 'x', at: 1 }, { id: 'y', at: 2, auto: true }, { id: 'z', at: 3, auto: true }]; expect(roomFor(list, 4)).toEqual([]); expect(roomFor(list, 3)).toEqual(['y']); expect(roomFor(list.slice(0, 1), 1)).toBe(null); expect(nextFontVersion([{ name: 'Version 1' }, { name: 'Version 3' }])).toBe('Version 2');
  });
  it('travel in the project file, and one that is damaged there keeps nothing else from opening', async () => {
    const font = compileProject(p, { forStorage: true }); const old = compileProject(taller(p, 'A'), { forStorage: true }); await addVersions('a', [{ name: 'বর্ণ "1"', at: 5, glyphs: 8, bytes: old }]);
    const file = async (versions) => { const parts = []; for await (const u of gsxPieces({ name: 'T', bytes: font, updatedAt: 9 }, versions)) parts.push(u); return new File(parts, 'x.gsx'); };
    const got = await readGsxFile(await file(await wholeVersions('a')), { parseCff }); expect(got.lostVersions).toBe(0); expect(got.versions.map(v => [v.name, v.at, v.glyphs])).toEqual([['বর্ণ "1"', 5, 8]]); expect(Buffer.from(got.versions[0].bytes).equals(Buffer.from(old))).toBe(true); expect(diff(got.project, await open(got.versions[0].bytes)).letters.map(l => l.name)).toEqual(['A']);
    await addMissing('a', got.versions); expect(await listVersions('a')).toHaveLength(1); await addMissing('b', got.versions); expect(await listVersions('b')).toHaveLength(1);
    const bad = await readGsxFile(await file([{ name: 'Bad', at: 1, bytes: bytes(7) }]), { parseCff }); expect([bad.versions.length, bad.lostVersions, bad.project.glyphs.length]).toEqual([0, 1, p.glyphs.length]); expect((await readGsxFile(await file([]), { parseCff })).versions).toEqual([]);
  });
});
