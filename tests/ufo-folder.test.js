// The UFO as a folder for Git: only what changed is written, what is not from here is never touched, and a run that broke off can go on.
import fs from 'node:fs';
import * as opentype from 'opentype.js';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeTestFontBuffer } from './fixture.js';
import { openProject } from '../src/fontlab/engine/project.js';
import { createFont } from '../src/fontlab/engine/newFont.js';
import { clearGlyphs, renameFamily, setNames, setSpacing } from '../src/fontlab/engine/edits.js';
import { chooseLicence } from '../src/fontlab/engine/licence.js';
import { addMaster } from '../src/fontlab/engine/masters.js';
import { setMeta, setSource, sourceOf } from '../src/fontlab/engine/source.js';
import { ufoFiles, readUfo } from '../src/fontlab/labExport.js';
import { masterFont } from '../src/studio/masterTools.js';
import { safePath, folderWriter, setFolderWriter } from '../src/utils/folderWriter.js';
import { LIST, syncFolder } from '../src/studio/folderSync.js';

const parseCff = (b) => opentype.parse(b); const dec = new TextDecoder(); const enc = new TextEncoder();
/** A folder in memory that counts what is done to it. */
const folder = () => { const f = { files: new Map(), wrote: [], took: [], failAt: Infinity }; f.w = { read: async (_, p) => f.files.get(p) || null, write: async (_, p, b) => { if (f.wrote.length >= f.failAt) throw new Error('unplugged'); f.wrote.push(p); f.files.set(p, new Uint8Array(b)); }, remove: async (_, p) => { f.took.push(p); f.files.delete(p); } }; return f; };
const put = async (f, p, o = {}) => { f.wrote = []; f.took = []; const res = await syncFolder((await ufoFiles(p, masterFont)).files, { w: f.w, place: f, last: f.last, onList: async (l) => { f.last = l; }, ...o }); if (res.list) f.last = res.list; return res; };
const drawn = (f) => f.wrote.filter(p => p !== LIST);
let p; let f; const at = (q, n) => q.glyphs.findIndex(g => g.name === n);
beforeAll(async () => { p = chooseLicence(await openProject(makeTestFontBuffer(), { parseCff }), 'ofl'); }); beforeEach(() => { f = folder(); f.last = null; });

describe('A UFO kept in a folder', () => {
  it('is one file for each letter, opens again as the same font, and is left alone when nothing changed', async () => {
    const res = await put(f, p); expect(res).toMatchObject({ state: 'done', removed: 0, same: 0 }); const names = [...f.files.keys()]; expect(names.filter(n => n.endsWith('.glif'))).toHaveLength(p.glyphs.filter(g => !g.removed).length); expect(names).toContain('OFL.txt'); expect(names).toContain(LIST);
    const picked = [...f.files].filter(([n]) => n.includes('.ufo/')).map(([n, b]) => ({ name: n.split('/').pop(), webkitRelativePath: `x/${n}`, arrayBuffer: async () => b.slice().buffer })); const back = await readUfo(picked, { createFont, opentype, parseCff }); expect(back.project.glyphs.map(g => [g.name, g.contours, g.advance])).toEqual(p.glyphs.map(g => [g.name, g.contours, g.advance]));
    expect(await put(f, p)).toMatchObject({ state: 'done', written: 0, removed: 0 }); expect(f.wrote).toEqual([]);
  });
  it('gets only the file of the letter that changed, and the list', async () => { await put(f, p); await put(f, setSpacing(p, at(p, 'A'), { advance: 777 })); expect(drawn(f)).toHaveLength(1); expect(drawn(f)[0]).toMatch(/glyphs\/A_\.glif$/); expect(f.took).toEqual([]); });
  it('has a line for each letter in the source data, so a note on one letter is one line of a diff', async () => {
    const with2 = setMeta(setMeta(p, [at(p, 'A')], { note: 'one' }), [at(p, 'B')], { note: 'two' }); await put(f, with2); const lib = [...f.files.keys()].find(n => n.endsWith('/lib.plist')); const before = dec.decode(f.files.get(lib)).split('\n'); await put(f, setMeta(with2, [at(p, 'B')], { note: 'three' })); const after = dec.decode(f.files.get(lib)).split('\n');
    expect(drawn(f).sort()).toEqual([lib.replace('lib.plist', 'glyphs/B_.glif'), lib].sort()); expect(before.filter((l, i) => l !== after[i])).toHaveLength(1);
  });
  it('does not change by the note of an export', async () => { await put(f, setSource(p, { ...sourceOf(p) })); await put(f, setSource(p, { exported: { v: 1, at: 5, letters: {} } })); expect(drawn(f)).toEqual([]); });
  it('loses the files of a letter that was deleted and of a family that was renamed, and nothing else', async () => {
    await put(f, p); f.files.set('README.md', enc.encode('mine')); f.files.set('sketch.png', enc.encode('mine')); await put(f, clearGlyphs(p, [at(p, 'V')])); expect(f.took).toHaveLength(1); expect(f.took[0]).toMatch(/V_\.glif$/);
    await put(f, renameFamily(p, 'Other', 'Regular')); expect([...f.files.keys()].filter(n => n.includes('.ufo/')).every(n => n.startsWith('Other-Regular.ufo/'))).toBe(true); expect(['README.md', 'sketch.png'].every(n => dec.decode(f.files.get(n)) === 'mine')).toBe(true);
  });
  it('writes nothing at all when a file that is not from here stands in the way', async () => {
    const { files } = await ufoFiles(p, masterFont); const lib = files.find(x => x.path.endsWith('/lib.plist')).path; f.files.set(lib, enc.encode('work of another app')); const sure = vi.fn(async () => true); expect(await put(f, p, { sure })).toEqual({ state: 'taken', files: [lib] }); expect([f.wrote, f.took]).toEqual([[], []]); expect(sure).not.toHaveBeenCalled(); expect(f.files.size).toBe(1);
    f = folder(); f.files.set(LIST, enc.encode('{"something":"else"}')); expect((await put(f, p)).state).toBe('taken'); expect(f.wrote).toEqual([]);
  });
  it('asks before a file that another app changed is written over, and leaves everything on a no', async () => {
    await put(f, p); const a = [...f.files.keys()].find(n => n.endsWith('/A_.glif')); f.files.set(a, enc.encode('<glyph changed="elsewhere"/>')); const sure = vi.fn(async () => false); expect((await put(f, p, { sure })).state).toBe('kept'); expect(sure).toHaveBeenCalledWith({ changed: [a], elsewhere: false }); expect(f.wrote).toEqual([]);
    expect(await put(f, p, { sure: async () => true })).toMatchObject({ state: 'done', written: 1 });
    // an old file that was changed is not taken away
    f.files.set(a, enc.encode('<glyph changed="elsewhere"/>')); expect(await put(f, renameFamily(p, 'Other', 'Regular'))).toMatchObject({ state: 'done', left: [a] }); expect(f.files.has(a)).toBe(true);
  });
  it('asks when the folder came from elsewhere, with Git, but only if something would be written', async () => {
    await put(f, p); f.last = null; const sure = vi.fn(async () => false); expect((await put(f, p, { sure })).state).toBe('done'); expect(sure).not.toHaveBeenCalled(); f.last = null; expect((await put(f, setSpacing(p, at(p, 'A'), { advance: 777 }), { sure })).state).toBe('kept'); expect(sure).toHaveBeenCalledWith({ changed: [], elsewhere: true });
  });
  it('does not take line ends that Git turned for a change', async () => { await put(f, p); [...f.files].forEach(([n, b]) => { if (/\.(plist|glif|fea|txt|json)$/.test(n)) f.files.set(n, enc.encode(dec.decode(b).replace(/\r?\n/g, '\r\n'))); }); const sure = vi.fn(async () => false); expect(await put(f, p, { sure })).toMatchObject({ state: 'done', written: 0 }); expect(sure).not.toHaveBeenCalled(); });
  it('goes on where it broke off, without a question', async () => {
    f.failAt = 5; await expect(put(f, p)).rejects.toThrow('unplugged'); f.failAt = Infinity; const sure = vi.fn(async () => false); const res = await put(f, p, { sure }); expect(res).toMatchObject({ state: 'done', same: 4 }); expect(sure).not.toHaveBeenCalled(); expect((await put(f, p)).written).toBe(0);
    f.failAt = 1; const q = setNames(setSpacing(p, at(p, 'A'), { advance: 777 }), { 9: 'Me' }); f.wrote = []; await expect(syncFolder((await ufoFiles(q, masterFont)).files, { w: f.w, place: f, last: f.last, onList: async (l) => { f.last = l; } })).rejects.toThrow(); f.failAt = Infinity; expect((await put(f, q, { sure })).state).toBe('done'); expect(sure).not.toHaveBeenCalled();
  });
  it('takes nothing away on the word of a list that names other files', async () => {
    const mine = enc.encode('mine'); f.files.set('notes.docx', mine); f.files.set(LIST, enc.encode(JSON.stringify({ format: 'glyphscopex-files', files: { 'notes.docx': 'x', '../up.txt': 'x', '.git/config': 'x' } }))); expect((await put(f, p)).state).toBe('done'); expect(f.took).toEqual([]); expect(f.files.get('notes.docx')).toBe(mine);
  });
  it('holds every master with the designspace, and a real Bengali font with paths any system takes', async () => {
    const m = addMaster(p, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', default: 400 } }).project; await put(f, m); const names = [...f.files.keys()]; expect(names.some(n => n.endsWith('.designspace'))).toBe(true); expect(new Set(names.filter(n => n.includes('/')).map(n => n.split('/')[0])).size).toBe(2);
    const b = Buffer.from(JSON.parse(fs.readFileSync('fonts/kolmi/dist/Kolmi.gsx', 'utf8')).font, 'base64'); const k = await openProject(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), { parseCff }); f = folder(); f.last = null; await put(f, k); const all = [...f.files.keys()].filter(n => n !== LIST); expect(all.every(safePath)).toBe(true); expect(new Set(all.map(n => n.toLowerCase())).size).toBe(all.length); expect(await put(f, k)).toMatchObject({ written: 0 }); expect(await put(f, setSpacing(k, 60, { advance: 1234 }))).toMatchObject({ removed: 0 }); expect(drawn(f).length).toBeLessThanOrEqual(2);
    expect(Object.keys(JSON.parse(dec.decode(f.files.get(LIST))).files).sort()).toEqual(all.sort());
  }, 60000);
});

describe('The way to the folder', () => {
  it('stays inside it', () => { expect(['a.ufo/glyphs/A_.glif', 'OFL.txt'].every(safePath)).toBe(true); expect(['', '/a', '../a', 'a/../b', 'a//b', 'C:/a', 'a\\b', '.git/config', 'x/.GIT/y', 'a\nb'].some(safePath)).toBe(false); });
  it('is the browser’s own, where it has one, or another writer’s', () => {
    vi.stubGlobal('window', {}); vi.stubGlobal('navigator', { userAgent: 'x' }); expect(folderWriter().can()).toBe(false); vi.stubGlobal('window', { showDirectoryPicker: () => {} }); expect(folderWriter().can()).toBe(true); vi.stubGlobal('navigator', { userAgent: 'Electron/39' }); expect(folderWriter().can()).toBe(false); setFolderWriter({ can: () => true }); expect(folderWriter().can()).toBe(true); setFolderWriter(null); vi.unstubAllGlobals();
  });
});
