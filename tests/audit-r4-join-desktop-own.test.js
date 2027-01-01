// "Save to a file" and the UFO folder through the desktop app's own writers and the real files behind them (desktop/): the same rules as in the browser.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import * as opentype from 'opentype.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeTestFontBuffer } from './fixture.js';

const kept = vi.hoisted(() => new Map()); const versions = vi.hoisted(() => ({ fail: false }));
vi.mock('../src/fontlab/placeStore', () => ({ placeOf: async (k) => kept.get(k), keepPlace: async (r) => { kept.set(r.key, r); }, dropPlaces: async (id) => { kept.delete(`file:${id}`); } }));
vi.mock('../src/fontlab/versionStore', () => ({ wholeVersions: async () => { if (versions.fail) throw new Error('damaged'); return []; }, addMissing: async () => {} }));
import { openProject } from '../src/fontlab/engine/project';
import { renameFamily, setSpacing } from '../src/fontlab/engine/edits';
import { ufoFiles } from '../src/fontlab/labExport';
import { masterFont } from '../src/studio/masterTools';
import { readGsxFile } from '../src/studio/gsxFile';

const { startBridge } = createRequire(import.meta.url)('../desktop/bridge.js'); const parseCff = (b) => opentype.parse(b);
let dir; let ids; let win; let doc; let file;
const start = () => { ids = {}; startBridge({ app: { getPath: (n) => path.join(dir, n), getVersion: () => '9' }, ipcMain: { handle: (n, fn) => { ids[n] = fn; } }, dialog: { showSaveDialog: async () => win, showOpenDialog: async () => win }, shell: {}, trusted: () => true, getWindow: () => null, platform: 'win32', places: { trialFolder: dir, fontFolders: [], windows: { list: async () => ({ own: [], machine: [] }) } } }); };
const call = (name) => async (...a) => { const { value, error } = await ids[`desktop:${name}`]({}, ...a); if (error) throw Object.assign(new Error(error.message), { name: error.name }); return value; };
const part = (name, ...calls) => Object.fromEntries(calls.map(c => [c, call(`${name}:${c}`)]));
/** The modules as a window that was just loaded has them, with the desktop's writers in place. */
const page = async () => {
  vi.resetModules(); const { setDesktop } = await import('../src/desktop/desktop'); setDesktop({ files: part('files', 'choose', 'stamp', 'begin'), folder: part('folder', 'choose', 'read', 'write', 'remove'), write: part('write', 'piece', 'end', 'drop') });
  const writers = await import('../src/desktop/writers'); writers.startWriters(); return { ...writers, ...await import('../src/studio/ownFile'), ...await import('../src/studio/tieToFile'), ...await import('../src/studio/folderSync'), ...await import('../src/studio/lastWritten') };
};
const wide = (w) => ({ ...doc, project: setSpacing(doc.project, 1, { advance: w }) });
const inFile = async () => (await readGsxFile(new File([fs.readFileSync(file)], 'Mine.gsx'), { parseCff })).project.glyphs[1].advance;
const byOther = (text) => { fs.writeFileSync(file, text); fs.utimesSync(file, new Date(), new Date(Date.now() + 5000)); };
beforeEach(async () => {
  kept.clear(); versions.fail = false; vi.stubGlobal('indexedDB', {}); vi.spyOn(console, 'error').mockImplementation(() => {}); dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gsx-join-')); for (const d of ['documents', 'userData', 'out']) fs.mkdirSync(path.join(dir, d));
  file = path.join(dir, 'out/Mine.gsx'); win = { filePath: file, filePaths: [path.join(dir, 'out')] }; start(); doc = { id: 'p1', name: 'Mine', project: await openProject(makeTestFontBuffer(), { parseCff }) };
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); fs.rmSync(dir, { recursive: true, force: true }); });

describe('a file of one’s own in the desktop app', () => {
  it('ends with the last state when a save is asked for while one runs', async () => {
    const w = await page(); await w.saveToOwnFile(doc); const all = await Promise.all([701, 702, 703].map(n => w.saveToOwnFile(wide(n)))); expect(all.map(r => r.state)).toEqual(['saved', 'busy', 'saved']); expect(await inFile()).toBe(703); expect(fs.readdirSync(path.join(dir, 'out'))).toEqual(['Mine.gsx']);
  });
  it('a window that is behind asks first', async () => {
    const one = await page(); await one.saveToOwnFile(doc); const two = await page(); await two.ownFileOf('p1'); expect((await one.saveToOwnFile(wide(777))).state).toBe('saved');
    const sure = vi.fn(async () => false); expect((await two.saveToOwnFile(doc, { sure })).state).toBe('kept'); expect(sure).toHaveBeenCalledOnce(); expect(await inFile()).toBe(777);
  });
  it('sees a change that came while the file was being made', async () => {
    const w = await page(); await w.saveToOwnFile(doc); let once = true; const late = { ...wide(777), get original() { if (once) { once = false; byOther('work of another app'); } return null; } }; const sure = vi.fn(async () => false);
    expect((await w.saveToOwnFile(late, { sure })).state).toBe('kept'); expect(sure).toHaveBeenCalledOnce(); expect(fs.readFileSync(file, 'utf8')).toBe('work of another app');
  });
  it('keeps the file as it is when the kept versions can’t be read, and says when it is gone', async () => {
    const w = await page(); await w.saveToOwnFile(doc); const was = fs.readFileSync(file); versions.fail = true; expect(await w.saveToOwnFile(wide(777))).toMatchObject({ state: 'failed', why: expect.stringMatching(/kept versions/) }); expect(fs.readFileSync(file).equals(was)).toBe(true);
    versions.fail = false; fs.rmSync(file); expect((await w.saveToOwnFile(doc)).state).toBe('gone'); expect(fs.existsSync(file)).toBe(false);
  });
  it('a file opened by a double click is known as it stands now, not as this window last wrote it', async () => {
    const w = await page(); await w.saveToOwnFile(doc); await w.ownFileOf('p2'); const { place } = kept.get('file:p1'); fs.utimesSync(file, new Date(), new Date(Date.now() + 5000));
    const got = { project: {}, versions: [] }; const f = { name: 'Mine.gsx', place, stamp: await w.ownFileWriter.stamp(place), lastModified: 1 }; const sure = vi.fn(async () => false);
    expect((await w.tieToFile('p1', f, got)).tied).toBe(true); expect((await w.saveToOwnFile(wide(777), { sure })).state).toBe('saved'); expect(sure).not.toHaveBeenCalled();
    // the same for a project that is open and had no file yet; its menu hears of it
    const heard = vi.fn(); const deaf = w.hearTied('file:p2', heard); f.stamp = await w.ownFileWriter.stamp(place); await w.tieToFile('p2', f, got); expect(heard).toHaveBeenCalledTimes(1); expect(await w.ownFileOf('p2')).toMatchObject({ name: 'Mine.gsx' }); expect((await w.saveToOwnFile({ ...doc, id: 'p2' }, { sure })).state).toBe('saved'); expect(sure).not.toHaveBeenCalled();
    await w.untie('p2'); expect(heard).toHaveBeenCalledTimes(2); expect(await w.ownFileOf('p2')).toBeNull(); deaf();
  });
});

describe('the UFO folder in the desktop app', () => {
  const at = (p) => path.join(dir, 'out', ...p.split('/'));
  it('a family renamed in its capitals keeps its files; those of another project are counted and asked about', async () => {
    const w = await page(); const place = await w.ownFolderWriter.choose(); let last = null; const put = async (p, sure) => { const { files } = await ufoFiles(p, masterFont); const res = await w.syncFolder(files, { w: w.ownFolderWriter, place, last, sure, onList: async (l) => { last = l; } }); if (res.list) last = res.list; return { ...res, files }; };
    const p = renameFamily(doc.project, 'Lota', 'Regular'); const sure = vi.fn(async () => false); expect((await put(p, sure)).state).toBe('done'); const caps = await put(renameFamily(p, 'LOTA', 'Regular'), sure); expect(caps.state).toBe('done'); expect(sure).not.toHaveBeenCalled(); expect(caps.files.every(f => fs.existsSync(at(f.path)))).toBe(true); expect(await put(renameFamily(p, 'LOTA', 'Regular'), sure)).toMatchObject({ written: 0, removed: 0 });
    last = null; expect((await put(renameFamily(p, 'Shapla', 'Regular'), sure)).state).toBe('kept'); expect(sure.mock.calls[0][0]).toMatchObject({ elsewhere: true }); expect(sure.mock.calls[0][0].gone.length).toBeGreaterThan(3); expect(caps.files.every(f => fs.existsSync(at(f.path)))).toBe(true);
  });
});
