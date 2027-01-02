// What the page does with the desktop app, and what it says in a browser. The app is stood in for (setDesktop).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import fs from 'node:fs';
import * as opentype from 'opentype.js';

const kept = vi.hoisted(() => { const m = new Map(); globalThis.localStorage = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; return m; });
const made = vi.hoisted(() => ({ next: null, times: 0 }));
vi.mock('../src/studio/backup', async (real) => ({ ...await real(), backUpAll: async () => { made.times++; return made.next; } }));
vi.mock('react-dom', async (real) => ({ ...await real(), createPortal: (what) => what }));

import { makeTestFontBuffer } from './fixture.js';
import { openProject, familyName } from '../src/fontlab/engine/project';
import { renameFamily, setNames, setOS2, transformGlyphs } from '../src/fontlab/engine/edits';
import { buildVariable, guessDesignSpace, variationInfo } from '../src/fontlab/engine/variable';
import { getName } from '../src/fontlab/engine/tables/name';
import { desktop, sendBlob, setDesktop } from '../src/desktop/desktop';
import { DESKTOP_SINCE, RELEASES, isSince, setReleased } from '../src/desktop/release';
import { asTrial, forgetTrials, putOnTrial, takeAway } from '../src/desktop/trialFont';
import { backUpNow, backupFault, isDue } from '../src/desktop/autoBackup';
import { ownFileWriter, ownFolderWriter, startWriters } from '../src/desktop/writers';
import { fileWriter, setFileWriter } from '../src/utils/fileWriter';
import { folderWriter, setFolderWriter } from '../src/utils/folderWriter';
import { canListFonts, fontFile, listFonts, matching } from '../src/desktop/installedFonts';
import BackupPanel from '../src/desktop/BackupPanel';
import ExportDialog from '../src/studio/ExportDialog';
import StudioHome from '../src/studio/StudioHome';

const open = (b = makeTestFontBuffer()) => openProject(b, { parseCff: x => opentype.parse(x) });
const agent = (ua) => vi.stubGlobal('navigator', { userAgent: ua });
const WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140'; const PHONE = 'Mozilla/5.0 (Linux; Android 15) Chrome/140 Mobile';
beforeEach(() => { vi.stubGlobal('window', Object.assign(new EventTarget(), { localStorage: globalThis.localStorage })); kept.clear(); setDesktop(null); setReleased(false); agent(WIN); made.times = 0; forgetTrials(); });
afterEach(() => { vi.unstubAllGlobals(); });
const html = (el) => renderToString(el).replace(/<!-- -->/g, '');
const exportOf = async () => html(<ExportDialog doc={{ id: 'p1', name: 'Kolmi', project: renameFamily(await open(), 'Kolmi', 'Regular') }} issues={[]} onClose={() => {}} />);
const home = (page = 'backup') => html(<StudioHome page={page} fontList={[]} projects={[{ id: 'a', name: 'Kolmi', updatedAt: 1 }]} />);

describe('in a browser', () => {
  it('nothing leads to a release that can’t do it yet', async () => {
    const now = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version; expect(isSince('2.0.0', DESKTOP_SINCE)).toBe(false); expect(isSince('2.1.0', DESKTOP_SINCE)).toBe(true); expect(isSince('2.10.0', '2.9.3')).toBe(true); expect(isSince('3.0.0-beta', '2.1.0')).toBe(true);
    vi.resetModules(); expect((await import('../src/desktop/release')).showsHint()).toBe(isSince(now, DESKTOP_SINCE)); // (raising the version for the release brings the hints out)
    expect(await exportOf()).not.toContain('Try on this computer'); expect(home()).not.toContain('utomatic backup');
  });
  it('a plain line says what the app does, and where it is', async () => {
    setReleased(true); expect(home()).toContain('Automatic backup'); expect(home()).toContain(RELEASES); expect(home()).toContain('version 2.1.0'); expect(home()).toContain('Get the app'); expect(home()).not.toContain('It is for computers with Windows');
    agent(PHONE); expect(home()).toContain('It is for computers with Windows'); kept.set('gsx-export-p1', '{"preset":"here"}'); const page = await exportOf(); expect(page).toContain('data-desktop-hint'); expect(page).not.toContain('Put it on this computer'); expect(page).not.toContain('Before you'); expect(page.match(/take it away again/g)).toHaveLength(2); // (in the list, which a phone doesn’t show, and in the hint)
  });
  it('the app itself never shows the hint', () => { setReleased(true); agent(`${WIN} Electron/39`); expect(html(<BackupPanel />)).toBe(''); });
});

describe('the font on trial', () => {
  it('keeps nothing of its real name, in a variable font too', async () => {
    const light = setNames(setOS2(renameFamily(await open(), 'Kolmi', 'Regular'), { usWeightClass: 400 }), { 21: 'Kolmi WWS', 25: 'Kolmi' }); const bold = setOS2(transformGlyphs(light, [1, 2], { sx: 1.2 }, { scaleAdvance: true }), { usWeightClass: 700 });
    const { project } = buildVariable([light, bold], { ...guessDesignSpace([light, bold]), instances: [{ name: 'Regular', location: { wght: 400 } }, { name: 'Bold', location: { wght: 700 } }] }); const t = asTrial(project, 'Kolmi Trial 2'); expect(familyName(t)).toBe('Kolmi Trial 2'); expect(getName(t.names, 6)).toMatch(/^KolmiTrial2-/);
    const own = [1, 3, 4, 6, 16, 18, 20, 21, 22, 25].flatMap(id => t.names.filter(r => r.nameID === id && r.value).map(r => r.value)); expect(own.length).toBeGreaterThan(3); own.forEach(v => expect(v).toContain('Trial'));
    const ps = variationInfo(t).instances.map(i => getName(t.names, i.psNameID)); expect(ps.length).toBeGreaterThan(1); ps.forEach(v => expect(v).toMatch(/^KolmiTrial2-/));
    expect(getName(asTrial(renameFamily(light, 'কলমি', 'Regular'), 'কলমি Trial').names, 6)).not.toBe(getName(asTrial(renameFamily(light, 'শিউলি', 'Regular'), 'শিউলি Trial').names, 6));
  });
  it('goes to the app as a TTF, and comes away', async () => {
    let got; setDesktop({ trial: { name: async (f, room) => { expect([f, room]).toEqual(['Kolmi', 6]); return 'Kolmi Trial'; }, put: async (b) => { got = b; return { fonts: [{ id: '1', family: 'Kolmi Trial', style: 'Light', at: 1 }], held: 0, told: true, again: false }; }, take: async (ids) => { expect(ids).toEqual(['1']); return { fonts: [], held: 1 }; } } });
    expect(await putOnTrial(renameFamily(await open(), 'Kolmi', 'Light'))).toEqual({ family: 'Kolmi Trial', told: true, again: false }); expect(getName((await open(got.slice().buffer)).names, 1)).toBe('Kolmi Trial Light'); expect(await takeAway(['1'])).toBe(1);
    setDesktop({ trial: { name: async () => 'Kolmi Trial', put: async () => null } }); expect(await putOnTrial(renameFamily(await open(), 'Kolmi', 'Light'))).toBeNull(); // (the person said no)
    const page = await exportOf(); expect(page).toContain('Try on this computer');
  });
});

describe('the automatic backup', () => {
  const H = 3600000; const st = (o) => ({ folder: 'D:\\B', there: true, every: 60, keep: 10, last: { at: 10 * H }, ...o });
  it('is due when something changed, at most as often as was set', () => {
    const was = { change: 'a', folder: 'D:\\B' };
    expect(isDue(st({ folder: null }), 'b', was, 20 * H)).toBe(false); expect(isDue(st(), 'a', was, 20 * H)).toBe(false); expect(isDue(st(), 'b', was, 20 * H)).toBe(true); expect(isDue(st(), 'b', was, 10.9 * H)).toBe(false);
    expect(isDue(st({ last: null }), 'a', {}, 1)).toBe(true); expect(isDue(st({ last: null }), 'a', was, 20 * H)).toBe(false); expect(isDue(st({ folder: 'E:\\' }), 'a', was, 10.1 * H)).toBe(true); expect(isDue(st({ last: { at: 30 * H } }), 'b', was, 20 * H)).toBe(true);
  });
  it('a project that is saved, renamed or deleted is a change, in the app only', async () => {
    const { noteChange, lastChange } = await import('../src/fontlab/changeNote'); noteChange(); expect(lastChange()).toBe(''); window.desktop = {}; noteChange(); const one = lastChange(); expect(one).not.toBe(''); noteChange(); expect(lastChange()).not.toBe(one);
    for (const f of ['projectStore', 'versionStore']) expect(fs.readFileSync(new URL(`../src/fontlab/${f}.js`, import.meta.url), 'utf8')).toMatch(/if \(mode === 'readwrite'\) noteChange\(\)/);
  });
  it('goes over in pieces, whole or not at all, and says what went wrong', async () => {
    const got = []; const log = []; let fail = null; const state = st({}); setDesktop({ backup: { state: async () => state, begin: async () => 'tok' }, write: { piece: async (t, b) => { if (fail) throw fail; got.push(b); }, end: async (t, size, about) => { log.push([size, about]); return state; }, drop: async (t) => { log.push(['drop', t]); } } });
    kept.set('gsx-projects-changed', 'c1'); const big = new Blob([new Uint8Array(9 * 1024 * 1024)]); made.next = { blob: big, count: 2, failed: [], partly: [] };
    const both = [backUpNow(), backUpNow()]; await Promise.all(both); expect(made.times).toBe(1); expect(got.map(b => b.length)).toEqual([4194304, 4194304, 1048576]); expect(log).toEqual([[big.size, { whole: true }]]); expect(JSON.parse(kept.get('gsx-auto-backup'))).toEqual({ change: 'c1', folder: 'D:\\B' }); expect(backupFault()).toBeNull();
    made.next = { blob: new Blob(['x']), count: 1, failed: [{ name: 'Old', why: 'damaged' }], partly: [] }; await backUpNow(); expect(log.at(-1)).toEqual([1, { whole: false }]); expect(backupFault()).toContain('“Old”');
    kept.set('gsx-projects-changed', 'c2'); made.next = { blob: new Blob(['x']), count: 1, failed: [], partly: [] }; fail = Object.assign(new Error('x'), { name: 'QuotaExceededError' }); const quiet = vi.spyOn(console, 'error').mockImplementation(() => {}); await backUpNow(); quiet.mockRestore();
    expect(log.at(-1)).toEqual(['drop', 'tok']); expect(backupFault()).toContain('no room'); expect(JSON.parse(kept.get('gsx-auto-backup')).change).toBe('c1');
  });
});

it('the calls of the preload come as values and as errors with a name', async () => {
  const part = (...n) => Object.fromEntries(n.map(c => [c, async (...a) => (c === 'begin' ? { error: { name: 'NotFoundError', message: 'gone' } } : { value: [c, ...a] })]));
  window.desktop = { about: async () => ({ value: 1 }), trial: part('list', 'name', 'put', 'take'), files: part('choose', 'stamp', 'begin'), folder: part('choose', 'read', 'write', 'remove'), backup: part('state', 'choose', 'set', 'off', 'show', 'begin'), write: part('piece', 'end', 'drop'), fonts: part('list', 'read'), opened: { ...part('take'), on: () => {} } };
  setDesktop(undefined); expect(await desktop().fonts.read('x')).toEqual(['read', 'x']); await expect(sendBlob(desktop().files.begin, new Blob(['x']))).rejects.toMatchObject({ name: 'NotFoundError', message: 'gone' });
});

it('a file of one’s own is written by the number of its place', async () => {
  expect(ownFileWriter.can()).toBe(false); const log = []; let there = true; const gone = Object.assign(new Error('x'), { name: 'NotFoundError' });
  setDesktop({ files: { choose: async (n) => ({ id: 'a1', name: n }), stamp: async (id) => { if (!there) throw gone; return { size: 1, modified: 2, id }; }, begin: async (id) => { log.push(id); return 't'; } }, write: { piece: async () => {}, end: async (_t, size) => ({ size, modified: 5 }), drop: async () => {} } });
  expect(ownFileWriter.can()).toBe(true); const place = await ownFileWriter.choose('Kolmi.gsx'); expect(ownFileWriter.nameOf(place)).toBe('Kolmi.gsx'); expect(structuredClone(place)).toEqual(place); expect(await ownFileWriter.allow(place)).toBe(true);
  expect(await ownFileWriter.write(place, new Blob(['four']))).toEqual({ size: 4, modified: 5 }); expect(log).toEqual(['a1']); there = false; expect(await ownFileWriter.stamp(place)).toBeNull();
});

it('the app’s writers stand from its start, in a browser its own stay', () => {
  startWriters(); expect(fileWriter()).not.toBe(ownFileWriter); setDesktop({}); startWriters(); expect([fileWriter(), folderWriter()]).toEqual([ownFileWriter, ownFolderWriter]); expect(folderWriter().can()).toBe(true); setFileWriter(null); setFolderWriter(null);
});

describe('the fonts of this computer', () => {
  it('come from the app, or from a browser that can list them and may', async () => {
    expect(canListFonts()).toBe(false); expect(home('open')).not.toContain('Fonts on this computer'); const ttf = new Uint8Array(makeTestFontBuffer());
    window.queryLocalFonts = async () => [{ family: 'Zed', style: 'Bold', fullName: 'Zed Bold', postscriptName: 'Zed-Bold', blob: async () => new Blob([ttf]) }, { family: 'কলমি', style: 'Regular', fullName: 'কলমি', postscriptName: 'Kolmi', blob: async () => new Blob([ttf]) }, { family: 'Arial', style: 'Regular', fullName: 'Arial', postscriptName: 'ArialMT', blob: async () => new Blob([ttf]) }];
    expect(home('open')).toContain('Fonts on this computer'); const list = await listFonts(); expect(list[0].family).toBe('Arial'); expect(matching(list, 'bold zed').map(f => f.family)).toEqual(['Zed']); expect(matching(list, 'কল')).toHaveLength(1); expect(matching(list, ' ')).toHaveLength(3);
    const file = await fontFile(list.find(f => f.family === 'Zed')); expect(file.name).toBe('Zed Bold.otf'); expect(file.size).toBe(ttf.length);
    window.queryLocalFonts = async () => []; await expect(listFonts()).rejects.toThrow(/leave/); window.queryLocalFonts = async () => { throw Object.assign(new Error('x'), { name: 'NotAllowedError' }); }; await expect(listFonts()).rejects.toThrow(/leave/);
  });
  it('one of a collection comes alone', async () => {
    const fonts = await Promise.all(['One', 'Two'].map(async n => new Uint8Array(await (await import('../src/fontlab/labExport')).buildFontFile(renameFamily(await open(), n, 'Regular')))));
    const at = [20, 20 + Math.ceil(fonts[0].length / 4) * 4]; const all = new Uint8Array(at[1] + fonts[1].length); const v = new DataView(all.buffer); all.set([0x74, 0x74, 0x63, 0x66]); v.setUint32(4, 0x10000); v.setUint32(8, 2); at.forEach((a, i) => { v.setUint32(12 + i * 4, a); all.set(fonts[i], a); const n = v.getUint16(a + 4); for (let k = 0; k < n; k++) v.setUint32(a + 12 + k * 16 + 8, v.getUint32(a + 12 + k * 16 + 8) + a); });
    const file = await fontFile({ family: 'Two', style: 'Regular', postscript: 'Two-Regular', open: async () => ({ name: 'both.ttc', bytes: all }) }); expect(file.name).toBe('Two Regular.ttf'); expect(familyName(await open(await file.arrayBuffer()))).toBe('Two');
  });
});
