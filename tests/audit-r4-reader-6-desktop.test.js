// The desktop app's side of its calls, read a second time: what a page that means harm, a full disk, a slow Windows or a crash could still do.
// All in a folder of the test's own; Windows itself is stood in for.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import * as opentype from 'opentype.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeTestFontBuffer } from './fixture.js';
import { openProject } from '../src/fontlab/engine/project';
import { renameFamily } from '../src/fontlab/engine/edits';
import { buildFontFile } from '../src/fontlab/labExport';
import { asTrial } from '../src/desktop/trialFont';

const require = createRequire(import.meta.url);
const { startBridge } = require('../desktop/bridge.js'); const { namesInBytes } = require('../desktop/fontNames.js');

let dir; let ids; let win; let registry; let bridge; let trialFolder;
const listed = () => ({ own: Object.entries(registry).map(([name, file]) => ({ name, file })), machine: [] });
const windows = { list: async () => listed(), change: async ({ take = [], put }) => { take.forEach((t) => { if (registry[t.name] === t.file) delete registry[t.name]; }); if (put) registry[put.name] = put.file; return { told: true, ...listed() }; } };
const start = () => {
  ids = {}; bridge = startBridge({ app: { getPath: (n) => path.join(dir, n), getVersion: () => '9' }, ipcMain: { handle: (n, fn) => { ids[n] = fn; } }, dialog: { showSaveDialog: async () => win, showOpenDialog: async () => win, showMessageBox: async () => ({ response: 0 }) }, shell: {}, trusted: () => true, getWindow: () => null, platform: 'win32', places: { trialFolder, fontFolders: [path.join(dir, 'fonts-all'), trialFolder], windows } });
};
const call = async (name, ...a) => { const { value, error } = await ids[`desktop:${name}`]({}, ...a); if (error) throw Object.assign(new Error(error.message), { name: error.name }); return value; };
const bytes = (s) => new Uint8Array(Buffer.from(s));
const trialOf = async (family) => { const p = renameFamily(await openProject(makeTestFontBuffer(), { parseCff: x => opentype.parse(x) }), family, 'Regular'); return new Uint8Array(await buildFontFile(asTrial(p, await call('trial:name', family, 0)))); };
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gsx-desk6-')); for (const d of ['documents', 'userData', 'fonts-all', 'fonts-own', 'out']) fs.mkdirSync(path.join(dir, d)); trialFolder = path.join(dir, 'fonts-own'); win = { canceled: true }; registry = {}; start(); });
afterEach(() => { vi.restoreAllMocks(); fs.rmSync(dir, { recursive: true, force: true }); });

describe('a folder for the UFO', () => {
  const chosen = async () => { win = { filePaths: [path.join(dir, 'out')] }; return (await call('folder:choose')).id; };
  it('takes no JSON but the list of the app: other programs run what stands in theirs', async () => {
    const id = await chosen(); fs.writeFileSync(path.join(dir, 'out/package.json'), '{}');
    for (const p of ['.vscode/tasks.json', 'package.json', 'K.ufo/x.json', 'sub/glyphscopex-files.json']) { await expect(call('folder:write', id, p, bytes('x')), p).rejects.toThrow(); await expect(call('folder:read', id, p), p).rejects.toThrow(); await expect(call('folder:remove', id, p), p).rejects.toThrow(); }
    expect(fs.readFileSync(path.join(dir, 'out/package.json'), 'utf8')).toBe('{}'); expect(await call('folder:write', id, 'glyphscopex-files.json', bytes('x'))).toBe(true);
  });
  it('gives nothing of a file that is a link to somewhere else', async () => {
    const id = await chosen(); fs.writeFileSync(path.join(dir, 'secret.txt'), 'theirs'); const file = path.join(dir, 'out/notes.txt');
    try { fs.symlinkSync(path.join(dir, 'secret.txt'), file, 'file'); } catch { // (Windows lets not everybody make such a link: then it is stood in for)
      fs.writeFileSync(file, 'theirs'); const { lstat } = fs.promises; const real = fs.realpathSync(file); vi.spyOn(fs.promises, 'lstat').mockImplementation(async (f, ...o) => { const s = await lstat(f, ...o); if (path.resolve(f) === real) { s.isFile = () => false; s.isSymbolicLink = () => true; } return s; });
    }
    await expect(call('folder:read', id, 'notes.txt')).rejects.toThrow(/no file/);
  });
});

describe('writing', () => {
  it('goes on while the disk of the app’s own notes is full', async () => {
    const real = fs.writeFileSync; vi.spyOn(console, 'error').mockImplementation(() => {}); vi.spyOn(fs, 'writeFileSync').mockImplementation((f, ...a) => { if (String(f).includes('userData')) throw Object.assign(new Error('full'), { code: 'ENOSPC' }); return real(f, ...a); });
    win = { filePath: path.join(dir, 'out/K.gsx') }; const place = await call('files:choose', 'K'); const token = await call('files:begin', place.id); await call('write:piece', token, bytes('one')); expect((await call('write:end', token, 3, { whole: true })).size).toBe(3); expect(fs.readdirSync(path.join(dir, 'out'))).toEqual(['K.gsx']);
  });
  it('that began just as the page went is given up too', async () => {
    win = { filePath: path.join(dir, 'out/K.gsx') }; const place = await call('files:choose', 'K');
    for (let i = 0; i < 5; i++) { const begun = call('files:begin', place.id).catch(() => {}); bridge.pageGone(); await begun; }
    await vi.waitFor(() => expect(fs.readdirSync(path.join(dir, 'out'))).toEqual([])); expect(await call('files:begin', place.id)).toMatch(/^[0-9a-f]{24}$/);
    const all = await Promise.allSettled(Array.from({ length: 9 }, () => call('files:begin', place.id))); expect(all.filter(r => r.status === 'fulfilled')).toHaveLength(3);
  });
});

describe('a font on trial', () => {
  it('leaves no value without a file when Windows took it but its answer never came', async () => {
    const font = await trialOf('Kolmi'); const { change } = windows; let n = 0; windows.change = async (what) => { const got = await change(what); if (!n++) throw new Error('no answer'); return got; };
    try { await expect(call('trial:put', font)).rejects.toThrow('no answer'); } finally { windows.change = change; }
    expect(registry).toEqual({}); expect(fs.readdirSync(trialFolder)).toEqual([]);
  });
  it('keeps the file while its value may still stand, so that it can be taken away', async () => {
    const font = await trialOf('Kolmi'); const { change } = windows; let n = 0; windows.change = async (what) => { if (!n++) await change(what); throw Object.assign(new Error('no answer'), { unsure: true }); };
    try { await expect(call('trial:put', font)).rejects.toThrow('no answer'); } finally { windows.change = change; }
    const { fonts } = await call('trial:list'); expect(fonts).toHaveLength(1); expect((await call('trial:take', [fonts[0].id])).fonts).toEqual([]); expect(registry).toEqual({}); expect(fs.readdirSync(trialFolder)).toEqual([]);
  });
  it('is known again when its folder is reached by another way', async () => {
    await call('trial:put', await trialOf('Kolmi')); const [value] = Object.values(registry); const own = trialFolder; fs.symlinkSync(own, path.join(dir, 'way'), 'junction'); trialFolder = path.join(dir, 'way'); start();
    const { fonts } = await call('trial:list'); expect(fonts).toHaveLength(1); expect(fs.existsSync(value)).toBe(true); await call('trial:take', null); expect(registry).toEqual({}); expect(fs.readdirSync(own)).toEqual([]);
  });
});

describe('the names in a font', () => {
  it('that say the same bytes over and over do not hold the app', async () => {
    const count = 20000; const size = 12 + 16 + 6 + count * 12; const b = Buffer.alloc(size); b.writeUInt32BE(0x00010000, 0); b.writeUInt16BE(1, 4); b.write('name', 12, 'latin1'); b.writeUInt32BE(28, 20); b.writeUInt32BE(size - 28, 24); b.writeUInt16BE(count, 30); b.writeUInt16BE(6, 32);
    for (let i = 0; i < count; i++) { const r = 34 + i * 12; b.writeUInt16BE(3, r); b.writeUInt16BE(1, r + 2); b.writeUInt16BE(0x409, r + 4); b.writeUInt16BE(1, r + 6); b.writeUInt16BE(65534, r + 8); }
    const t = Date.now(); const [face] = await namesInBytes(b); expect(face.records).toEqual([]); expect(Date.now() - t).toBeLessThan(1500);
  }, 120000);
});
