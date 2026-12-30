// The desktop app's side of its few calls (desktop/): what comes in is checked, files are written whole or not at all, only the app's own backups are ever
// removed, and a font on trial never takes the place of one that is installed. All in a folder of the test's own; Windows itself is stood in for.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import * as opentype from 'opentype.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { makeTestFontBuffer } from './fixture.js';
import { openProject } from '../src/fontlab/engine/project';
import { renameFamily } from '../src/fontlab/engine/edits';
import { buildFontFile } from '../src/fontlab/labExport';
import { ownFileWriter, ownFolderWriter } from '../src/desktop/writers';
import { setDesktop } from '../src/desktop/desktop';
import { LIST, syncFolder } from '../src/studio/folderSync';
import { asTrial } from '../src/desktop/trialFont';

const require = createRequire(import.meta.url); const root = path.resolve(__dirname, '..');
const { startBridge, projectsAmong } = require('../desktop/bridge.js'); const { tooOld } = require('../desktop/backup.js');
const open = (b) => openProject(b, { parseCff: x => opentype.parse(x) });

let dir; let ids; let win; let dialogs; let trusted; let registry; let sent; let boxes; let answer;
const windows = { list: async ({ machine } = {}) => ({ own: Object.entries(registry).map(([name, file]) => ({ name, file })), machine: machine ? [] : [] }), change: async ({ take = [], put }) => { if (put && registry[put.name] && !take.some(t => t.name === put.name)) throw new Error('taken'); take.forEach((t) => { if (registry[t.name] === t.file) delete registry[t.name]; }); if (put) registry[put.name] = put.file; return { told: true, ...(await windows.list()) }; } };
const start = () => {
  ids = {}; const app = { getPath: (n) => path.join(dir, n), getVersion: () => '9.9.9' };
  return startBridge({ app, ipcMain: { handle: (n, fn) => { ids[n] = fn; } }, dialog: { showSaveDialog: async (_w, o) => { dialogs.push(o); return win; }, showOpenDialog: async () => win, showMessageBox: async (_w, o) => { boxes.push(o); return { response: answer }; } }, shell: { openPath: async () => '' }, trusted: () => trusted, getWindow: () => ({ webContents: { send: (n) => sent.push(n) } }), platform: 'win32',
    places: { trialFolder: path.join(dir, 'fonts-own'), fontFolders: [path.join(dir, 'fonts-all'), path.join(dir, 'fonts-own')], windows } });
};
const call = async (name, ...a) => { const { value, error } = await ids[`desktop:${name}`]({}, ...a); if (error) throw Object.assign(new Error(error.message), { name: error.name }); return value; };
const bytes = (s) => new Uint8Array(Buffer.from(s));
const into = async (token, text, about = { whole: true }) => { await call('write:piece', token, bytes(text)); return call('write:end', token, text.length, about); };
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gsx-desk-')); for (const d of ['documents', 'userData', 'fonts-all', 'fonts-own', 'out']) fs.mkdirSync(path.join(dir, d)); win = { canceled: true }; dialogs = []; sent = []; trusted = true; registry = {}; boxes = []; answer = 0; start(); });
afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

describe('the calls', () => {
  it('are the same ones on both sides, and all of it goes into the exe', () => {
    const preload = fs.readFileSync(path.join(root, 'desktop/preload.js'), 'utf8'); expect([...preload.matchAll(/call\('([^']+)'\)/g)].map(m => `desktop:${m[1]}`).sort()).toEqual(Object.keys(ids).sort());
    expect([...preload.matchAll(/require\('([^']+)'\)/g)].map(m => m[1])).toEqual(['electron']); // (a sandboxed preload has nothing else)
    const pack = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).build; expect(pack.files).toEqual(expect.arrayContaining(['main.js', 'desktop/**/*'])); expect(pack.fileAssociations.map(f => f.ext)).toEqual(['gsx']);
    const main = fs.readFileSync(path.join(root, 'main.js'), 'utf8'); expect(main).toMatch(/nodeIntegration: false/); expect(main).toMatch(/contextIsolation: true/); expect(main).toMatch(/sandbox: true/);
  });
  it('take nothing but what they are for', async () => {
    const wrong = [['trial:name', 5, 0], ['trial:name', '', 0], ['trial:name', 'a', -1], ['trial:name', 'a', 1.5], ['trial:put', 'text'], ['trial:put', new Uint8Array()], ['trial:take', ['../../x']], ['trial:take', 'all'], ['files:choose'], ['files:stamp', path.join(dir, 'x.gsx')], ['files:begin', 'C:\\x'], ['files:begin', 'a'.repeat(24), 1], ['backup:set', { every: 60 }], ['backup:set', { every: 60, keep: 10, folder: 'C:\\' }], ['backup:set', { every: 1, keep: 10 }], ['write:piece', 'a'.repeat(24), 'x'], ['write:end', 'a'.repeat(24), 1, {}], ['fonts:read', '..\\x'], ['folder:write', 'a'.repeat(24), 'run.exe', bytes('x')], ['folder:write', 'a'.repeat(24), 'A.ufo/a.glif', 'x'], ['about', 1]];
    for (const [name, ...a] of wrong) await expect(call(name, ...a), `${name} ${JSON.stringify(a)}`).rejects.toThrow();
    await expect(call('files:begin', 'a'.repeat(24))).rejects.toMatchObject({ name: 'NotFoundError' }); // a number nobody was given
    trusted = false; await expect(call('about')).rejects.toThrow(/may not/); trusted = true; expect(await call('about')).toEqual({ version: '9.9.9', windows: true });
  });
});

describe('a file of one’s own', () => {
  const choose = async (name) => { win = { filePath: path.join(dir, 'out', name) }; return call('files:choose', 'My: font'); };
  it('is written whole, again and again, also after a new start', async () => {
    const place = await choose('Mine.gsx'); expect(place).toEqual({ id: expect.stringMatching(/^[0-9a-f]{24}$/), name: 'Mine.gsx' }); expect(path.basename(dialogs[0].defaultPath)).toBe('My- font.gsx');
    expect(await call('files:stamp', place.id)).toBeNull(); const stamp = await into(await call('files:begin', place.id), 'one'); expect(stamp.size).toBe(3); expect(await call('files:stamp', place.id)).toEqual(stamp);
    start(); await into(await call('files:begin', place.id), 'second'); expect(fs.readFileSync(path.join(dir, 'out/Mine.gsx'), 'utf8')).toBe('second'); expect(fs.readdirSync(path.join(dir, 'out'))).toEqual(['Mine.gsx']);
    expect((await choose('mine.gsx')).id === place.id).toBe(process.platform === 'win32'); win = { canceled: true }; expect(await call('files:choose', 'x')).toBeNull();
  });
  it('stays as it was when the writing does not come to its end', async () => {
    const place = await choose('Mine.gsx'); const file = path.join(dir, 'out/Mine.gsx'); fs.writeFileSync(file, 'old');
    const a = await call('files:begin', place.id); await call('write:piece', a, bytes('new')); await expect(call('write:end', a, 99, { whole: true })).rejects.toThrow(/arrived/); expect(fs.readFileSync(file, 'utf8')).toBe('old'); expect(fs.readdirSync(path.join(dir, 'out'))).toEqual(['Mine.gsx']);
    const b = await call('files:begin', place.id); await call('write:piece', b, bytes('ne')); await call('write:drop', b); expect(fs.readdirSync(path.join(dir, 'out'))).toEqual(['Mine.gsx']);
    // a crash: the half file is there, and goes at the next start; a file somebody else named like that stays
    await call('files:begin', place.id); fs.writeFileSync(path.join(dir, 'out/~other.gsx-part'), 'x'); expect(fs.readdirSync(path.join(dir, 'out'))).toHaveLength(3);
    start(); expect(fs.readdirSync(path.join(dir, 'out')).sort()).toEqual(['Mine.gsx', '~other.gsx-part']);
  });
  it('is not written over by an ending that was added', async () => { fs.writeFileSync(path.join(dir, 'out/Mine.gsx'), 'old'); await expect(choose('Mine')).rejects.toThrow(/already/); });
});

describe('a folder of one’s own', () => {
  const page = () => setDesktop({ folder: Object.fromEntries(['choose', 'read', 'write', 'remove'].map(n => [n, (...a) => call(`folder:${n}`, ...a)])), files: Object.fromEntries(['choose', 'stamp', 'begin'].map(n => [n, (...a) => call(`files:${n}`, ...a)])), write: Object.fromEntries(['piece', 'end', 'drop'].map(n => [n, (...a) => call(`write:${n}`, ...a)])) });
  afterEach(() => setDesktop(undefined));
  it('is brought up to date, and what somebody else has there stays', async () => {
    page(); const out = path.join(dir, 'out'); win = { filePaths: [out] }; const place = await ownFolderWriter.choose(); expect(place.name).toBe('out'); fs.writeFileSync(path.join(out, 'README.txt'), 'mine');
    const one = [{ path: 'K.ufo/metainfo.plist', data: 'm' }, { path: 'K.ufo/glyphs/A_.glif', data: 'A' }, { path: 'K.ufo/glyphs/B_.glif', data: 'B' }, { path: 'K.ufo/data/empty.fea', data: '' }]; const go = (files, last) => syncFolder(files, { w: ownFolderWriter, place, last });
    const first = await go(one, null); expect(first).toMatchObject({ state: 'done', written: 4 }); expect(fs.readFileSync(path.join(out, 'K.ufo/glyphs/A_.glif'), 'utf8')).toBe('A'); start(); page();
    expect(await go([one[0], { ...one[1], data: 'A2' }, one[3]], first.list)).toMatchObject({ state: 'done', written: 1, removed: 1, same: 2 }); expect(fs.readdirSync(path.join(out, 'K.ufo/glyphs'))).toEqual(['A_.glif']); expect(fs.readdirSync(out).sort()).toEqual(['K.ufo', 'README.txt', LIST].sort());
    expect(await go([{ path: 'README.txt', data: 'x' }], null)).toMatchObject({ state: 'taken' }); fs.rmSync(out, { recursive: true }); await expect(go(one, null)).rejects.toMatchObject({ name: 'NotFoundError' });
  });
  it('is never left, whatever the page asks', async () => {
    const out = path.join(dir, 'out'); win = { filePaths: [out] }; const { id } = await call('folder:choose'); win = { filePath: path.join(dir, 'documents/F.gsx') }; const file = await call('files:choose', 'F');
    for (const p of ['../a.txt', 'a/../../a.txt', '/a.txt', 'C:/a.txt', 'a\\b.txt', '.git/config.txt', '.GIT/a.txt', 'GIT~1/a.txt', '.git./a.txt', 'a /b.txt', 'con.glif', 'a//b.txt', 'a.bat', 'a.txt:b.txt', '']) await expect(call('folder:write', id, p, bytes('x')), p).rejects.toThrow();
    await expect(call('folder:write', file.id, 'a.txt', bytes('x'))).rejects.toThrow(/not chosen/); await expect(call('files:begin', id)).rejects.toThrow(/not chosen/);
    fs.mkdirSync(path.join(dir, 'far')); fs.writeFileSync(path.join(dir, 'far/x.txt'), 'theirs'); fs.symlinkSync(path.join(dir, 'far'), path.join(out, 'link'), 'junction'); for (const n of ['read', 'remove']) await expect(call(`folder:${n}`, id, 'link/x.txt')).rejects.toThrow(/leads out/); await expect(call('folder:write', id, 'link/sub/y.txt', bytes('x'))).rejects.toThrow(/leads out/); expect(fs.readdirSync(path.join(dir, 'far'))).toEqual(['x.txt']);
  });
  it('and a file are what the page’s own “Save to a file” writes through', async () => {
    page(); win = { filePath: path.join(dir, 'out/K.gsx') }; const place = await ownFileWriter.choose('K.gsx'); const stamp = await ownFileWriter.write(place, new Blob(['one'])); expect(await ownFileWriter.stamp(place)).toEqual(stamp); fs.rmSync(path.join(dir, 'out/K.gsx')); expect(await ownFileWriter.stamp(place)).toBeNull();
  });
});

describe('the automatic backup', () => {
  const day = 86400000;
  it('keeps the newest ones, and the last of each of the past seven days', () => {
    const now = new Date(2026, 5, 20, 12).getTime(); const at = [0, 1, 2, 3, 4].map(h => now - h * 3600000).concat([1, 1.1, 2, 6, 9, 30].map(d => now - d * day)); const list = at.map(t => ({ at: t }));
    expect(tooOld(list, 3, now).map(b => Math.round((now - b.at) / day * 100) / 100)).toEqual([0.13, 0.17, 1.1, 9, 30]); expect(tooOld(list, 20, now)).toEqual([]);
  });
  it('removes only what it wrote itself and nobody changed, and nothing while a project can’t be read', async () => {
    const out = path.join(dir, 'out'); await expect(call('backup:begin')).rejects.toThrow(/no folder/); win = { filePaths: [out] }; expect(await call('backup:choose')).toMatchObject({ folder: out, there: true, every: 60, keep: 10, last: null });
    await call('backup:set', { every: 15, keep: 5 }); const strange = 'GlyphScopeX automatic backup 2020-01-01 10.00.00.zip'; fs.writeFileSync(path.join(out, strange), 'mine'); fs.writeFileSync(path.join(out, 'thesis.docx'), 'mine');
    // seven older ones from the days long before, as the app wrote them
    const file = path.join(dir, 'userData/desktop.json'); const kept = JSON.parse(fs.readFileSync(file, 'utf8'));
    kept.backup.made = Array.from({ length: 7 }, (_, i) => { const name = `GlyphScopeX automatic backup 2021-01-0${7 - i} 10.00.00.zip`; fs.writeFileSync(path.join(out, name), `b${i}`); const s = fs.statSync(path.join(out, name)); return { folder: out, name, at: new Date(2021, 0, 7 - i, 10).getTime(), size: s.size, modified: Math.round(s.mtimeMs) }; });
    kept.backup.made.push({ folder: out, name: '..\\thesis.docx', at: 1, size: 4, modified: Math.round(fs.statSync(path.join(out, 'thesis.docx')).mtimeMs) }); fs.writeFileSync(file, JSON.stringify(kept)); start();
    fs.writeFileSync(path.join(out, kept.backup.made[6].name), 'changed by somebody');
    const zips = () => fs.readdirSync(out).filter(n => n.startsWith('GlyphScopeX auto') && n !== strange); await into(await call('backup:begin'), 'half', { whole: false }); expect(zips()).toHaveLength(8);
    await new Promise((ok) => { setTimeout(ok, 1100); }); const state = await into(await call('backup:begin'), 'whole'); expect(state.last.size).toBe(5);
    const left = zips(); expect(left).toHaveLength(6); expect(left).toContain(kept.backup.made[6].name); expect(left).toContain(kept.backup.made[2].name); expect(left).not.toContain(kept.backup.made[3].name); // 5 newest + the changed one
    expect(fs.existsSync(path.join(out, strange))).toBe(true); expect(fs.existsSync(path.join(out, 'thesis.docx'))).toBe(true); expect(await call('backup:off')).toMatchObject({ folder: null }); expect(zips()).toHaveLength(6);
  });
  it('says so when the folder is gone', async () => { const f = path.join(dir, 'drive'); fs.mkdirSync(f); win = { filePaths: [f] }; await call('backup:choose'); fs.rmdirSync(f); expect(await call('backup:state')).toMatchObject({ folder: f, there: false }); await expect(call('backup:begin')).rejects.toMatchObject({ name: 'NotFoundError' }); });
  it('settings that were damaged are begun anew', () => { fs.writeFileSync(path.join(dir, 'userData/desktop.json'), '{"places":'); start(); expect(fs.existsSync(path.join(dir, 'userData/desktop.json.damaged'))).toBe(true); });
});

describe('a project opened by a double click', () => {
  it('is handed over once, with nothing else of the command', async () => {
    const f = path.join(dir, 'out/A b.gsx'); fs.writeFileSync(f, 'project'); fs.writeFileSync(path.join(dir, 'out/x.txt'), ''); expect(projectsAmong(['app.exe', '--x.gsx', 'A b.gsx', 'x.txt', 'none.gsx'], path.join(dir, 'out'))).toEqual([f]);
    const bridge = start(); bridge.open(['app.exe'], dir); expect(sent).toEqual([]); bridge.open(['app.exe', f], dir); expect(sent).toEqual(['desktop:opened']);
    const [got] = await call('opened:take'); expect(Buffer.from(got.bytes).toString()).toBe('project'); expect(got.name).toBe('A b.gsx'); expect(await call('files:stamp', got.place.id)).toEqual(got.stamp); expect(await call('opened:take')).toEqual([]);
    bridge.open(['app.exe', f], dir); fs.rmSync(f); expect((await call('opened:take'))[0].error.name).toBe('NotFoundError');
  });
});

describe('a font on trial', () => {
  const font = async (family, style = 'Regular') => new Uint8Array(await buildFontFile(renameFamily(await open(makeTestFontBuffer()), family, style)));
  const trialOf = async (family, style = 'Regular') => { const p = renameFamily(await open(makeTestFontBuffer()), family, style); const name = await call('trial:name', family, 0); return { name, bytes: new Uint8Array(await buildFontFile(asTrial(p, name))) }; };
  const own = () => fs.readdirSync(path.join(dir, 'fonts-own'));

  it('goes in under a name of its own, is replaced when it comes again, and goes away', async () => {
    const a = await trialOf('Kolmi'); expect(a.name).toBe('Kolmi Trial'); const one = await call('trial:put', a.bytes); expect(one).toMatchObject({ told: true, again: false, held: 0, fonts: [{ family: 'Kolmi Trial', style: 'Regular' }] });
    expect(Object.keys(registry)).toEqual(['Kolmi Trial (TrueType)']); expect(own()).toHaveLength(1);
    const two = await call('trial:put', (await trialOf('Kolmi')).bytes); expect(two.again).toBe(true); expect(two.fonts).toHaveLength(1); expect(two.id).not.toBe(one.id); expect(own()).toHaveLength(1);
    const bold = await call('trial:put', (await trialOf('Kolmi', 'Bold')).bytes); expect(bold.fonts.map(f => f.style).sort()).toEqual(['Bold', 'Regular']); await call('trial:put', (await trialOf('কলমি')).bytes); expect((await call('trial:list')).fonts).toHaveLength(3);
    expect((await call('trial:take', [bold.id])).fonts).toHaveLength(2); expect((await call('trial:take', null)).fonts).toEqual([]); expect(own()).toEqual([]); expect(registry).toEqual({});
  });
  it('goes in only when the person says so in Windows’ own box, asked once until the app is closed', async () => {
    const a = await trialOf('Kolmi', 'Bold'); answer = 1; expect(await call('trial:put', a.bytes)).toBeNull(); expect(own()).toEqual([]); expect(registry).toEqual({}); expect(boxes).toHaveLength(1);
    expect(boxes[0].message).toContain('“Kolmi Trial Bold”'); expect(boxes[0].buttons[boxes[0].cancelId]).toBe('Cancel'); expect(boxes[0].defaultId).toBe(boxes[0].cancelId);
    answer = 0; const both = await Promise.all([call('trial:put', a.bytes), call('trial:put', (await trialOf('Shapla')).bytes)]); expect(both.map(x => !!x)).toEqual([true, true]); expect(boxes).toHaveLength(2); await call('trial:put', a.bytes); expect(boxes).toHaveLength(2);
    answer = 1; expect((await call('trial:take', null)).fonts).toEqual([]); expect(boxes).toHaveLength(2); start(); expect(await call('trial:put', a.bytes)).toBeNull(); expect(boxes).toHaveLength(3);
    await expect(call('trial:put', await font('Arial'))).rejects.toThrow(/on trial/); expect(boxes).toHaveLength(3); // (what is refused anyway is not asked about)
    const sly = new Uint8Array(await buildFontFile(asTrial(renameFamily(await open(makeTestFontBuffer()), 'K', 'Regular'), `A\u202Eb${'x'.repeat(40)} Trial`))); await call('trial:put', sly); expect(boxes).toHaveLength(4); expect(boxes[3].message).toContain('“Abxx'); // (nothing in the name can turn the question round)
  });
  it('never takes the name of a font that is installed', async () => {
    fs.writeFileSync(path.join(dir, 'fonts-all/k.ttf'), await font('Kolmi Trial')); const { name, bytes: b } = await trialOf('Kolmi'); expect(name).toBe('Kolmi Trial 2'); await call('trial:put', b);
    await expect(call('trial:put', await font('Kolmi Trial'))).rejects.toThrow(/installed already/); await expect(call('trial:put', await font('Arial'))).rejects.toThrow(/on trial/); await expect(call('trial:put', bytes('no font at all'))).rejects.toThrow(/not a font/);
    // its real name must not be left anywhere in it
    const p = await open(makeTestFontBuffer()); const half = { ...p, names: [...renameFamily(p, 'Kolmi Trial 3', 'Regular').names, { platformID: 3, encodingID: 1, languageID: 0x409, nameID: 21, value: 'Kolmi' }] }; await expect(call('trial:put', new Uint8Array(await buildFontFile(half)))).rejects.toThrow(/on trial/);
    expect(own()).toHaveLength(1);
  });
  it('has a name Windows takes whole', async () => { const n = await call('trial:name', 'A very long family name for a typeface', 6); expect(n).toMatch(/ Trial$/); expect(n.length + 6).toBeLessThanOrEqual(31); });
  it('what a crash left is found, and nothing else is touched', async () => {
    const f = path.join(dir, 'fonts-own'); fs.writeFileSync(path.join(f, 'GlyphScopeX-trial-0123456789abcdef.ttf'), 'half'); fs.writeFileSync(path.join(f, 'GlyphScopeX-trial-mine.ttf'), 'x'); fs.writeFileSync(path.join(f, 'Real.ttf'), 'x');
    registry = { 'Real (TrueType)': path.join(f, 'Real.ttf'), 'Gone Trial (TrueType)': path.join(f, 'GlyphScopeX-trial-aaaaaaaaaaaaaaaa.ttf'), 'Else (TrueType)': path.join(dir, 'GlyphScopeX-trial-bbbbbbbbbbbbbbbb.ttf') };
    expect(await call('trial:list')).toEqual({ fonts: [], held: 0 }); expect(own().sort()).toEqual(['GlyphScopeX-trial-mine.ttf', 'Real.ttf']); expect(Object.keys(registry)).toEqual(['Real (TrueType)', 'Else (TrueType)']);
    const { bytes: b } = await trialOf('Kolmi'); await call('trial:put', b); fs.rmSync(path.join(dir, 'userData'), { recursive: true }); start(); expect((await call('trial:list')).fonts).toHaveLength(1);
  });
  it('leaves nothing when Windows does not take it', async () => { const { bytes: b } = await trialOf('Kolmi'); const { change } = windows; windows.change = async () => { throw new Error('no'); }; try { await expect(call('trial:put', b)).rejects.toThrow('no'); } finally { windows.change = change; } expect(own()).toEqual([]); });
});

describe('the fonts of this computer', () => {
  it('are listed by name and read by number only', async () => {
    fs.writeFileSync(path.join(dir, 'fonts-all/one.ttf'), Buffer.from(makeTestFontBuffer())); fs.writeFileSync(path.join(dir, 'fonts-all/bad.ttf'), 'nothing'); fs.writeFileSync(path.join(dir, 'fonts-all/readme.txt'), 'x'); fs.writeFileSync(path.join(dir, 'out/far.ttf'), Buffer.from(makeTestFontBuffer())); registry = { 'Far (TrueType)': path.join(dir, 'out/far.ttf') };
    const list = await call('fonts:list'); expect(list.map(f => f.fileName).sort()).toEqual(['far.ttf', 'one.ttf']); expect(list[0]).not.toHaveProperty('file');
    const one = list.find(f => f.fileName === 'one.ttf'); expect((await call('fonts:read', one.id)).bytes.length).toBe(makeTestFontBuffer().byteLength); await expect(call('fonts:read', 'a'.repeat(24))).rejects.toThrow(/not in the list/);
  });
});
