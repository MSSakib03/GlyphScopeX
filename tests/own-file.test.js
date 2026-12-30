// "Save to a file": one file of the person's own, written again and again, never damaged by a save that fails.
import * as opentype from 'opentype.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeTestFontBuffer } from './fixture.js';

const kept = vi.hoisted(() => new Map());
vi.mock('../src/fontlab/placeStore.js', () => ({ placeOf: async (k) => kept.get(k), keepPlace: async (r) => { kept.set(r.key, r); }, dropPlaces: async () => {} }));
import { fileWriter, setFileWriter } from '../src/utils/fileWriter.js';
import { ownFileOf, saveToOwnFile } from '../src/studio/ownFile.js';
import { readGsxFile } from '../src/studio/gsxFile.js';
import { openProject } from '../src/fontlab/engine/project.js';
import { setSpacing } from '../src/fontlab/engine/edits.js';

const parseCff = (b) => opentype.parse(b); const fault = (name, message = name) => Object.assign(new Error(message), { name });
/** A file on a disk as the browser hands it over: what is written stands beside it until it is closed. */
const disk = (name, text = '') => {
  const f = { name, text, modified: 1, there: true, leave: 'granted', failWrite: null, failClose: null, cut: false, aborted: 0 };
  f.handle = {
    name, queryPermission: async () => f.leave, requestPermission: vi.fn(async () => { if (f.leave === 'prompt') f.leave = f.answer; return f.leave; }),
    getFile: async () => { if (!f.there) throw fault('NotFoundError'); return Object.assign(new File([f.text], name), {}) && { size: new Blob([f.text]).size, lastModified: f.modified }; },
    createWritable: async () => { let beside = ''; return { write: async (b) => { if (f.failWrite) throw f.failWrite; beside += await b.text(); }, abort: async () => { f.aborted++; }, close: async () => { if (f.failClose) throw f.failClose; f.text = f.cut ? beside.slice(0, 10) : beside; f.modified++; } }; },
  };
  return f;
};
let doc; let file; let picks;
beforeEach(async () => {
  kept.clear(); file = disk('Mine.gsx'); picks = vi.fn(async () => file.handle); vi.stubGlobal('window', { showSaveFilePicker: picks }); vi.stubGlobal('navigator', { userAgent: 'Edg' }); vi.spyOn(console, 'error').mockImplementation(() => {});
  doc = { id: 'p1', name: 'Mine', project: await openProject(makeTestFontBuffer(), { parseCff }) };
});
afterEach(() => { setFileWriter(null); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const read = async (f = file) => (await readGsxFile(new File([f.text], f.name), { parseCff })).project;

describe('Saving into a file of one’s own', () => {
  it('asks for the file once, and writes the project as it is by then into the same one', async () => {
    expect(await saveToOwnFile(doc)).toMatchObject({ state: 'saved', name: 'Mine.gsx' }); expect(picks.mock.calls[0][0].suggestedName).toBe('Mine.gsx');
    const next = { ...doc, project: setSpacing(doc.project, 1, { advance: 777 }) }; expect((await saveToOwnFile(next)).state).toBe('saved'); expect(picks).toHaveBeenCalledOnce(); expect((await read()).glyphs[1].advance).toBe(777); expect(await ownFileOf('p1')).toMatchObject({ name: 'Mine.gsx' });
    expect(await ownFileOf('p2')).toBeNull(); // (each project has its own)
  });
  it('asks for leave again after a reload, before anything is written; a no changes nothing', async () => {
    await saveToOwnFile(doc); const was = file.text; file.leave = 'prompt'; file.answer = 'denied'; expect((await saveToOwnFile({ ...doc, project: setSpacing(doc.project, 1, { advance: 777 }) })).state).toBe('refused'); expect(file.text).toBe(was);
    file.leave = 'prompt'; file.answer = 'granted'; expect((await saveToOwnFile(doc)).state).toBe('saved');
  });
  it('leaves the file as it was when writing fails, in the middle or at the end, and says why', async () => {
    await saveToOwnFile(doc); const was = file.text; const next = { ...doc, project: setSpacing(doc.project, 1, { advance: 777 }) };
    file.failWrite = fault('QuotaExceededError'); expect(await saveToOwnFile(next)).toMatchObject({ state: 'failed', name: 'Mine.gsx', why: 'there is no room left on that disk' }); expect([file.text === was, file.aborted]).toEqual([true, 1]);
    file.failWrite = null; file.failClose = fault('NoModificationAllowedError'); expect((await saveToOwnFile(next)).why).toMatch(/another program/); expect(file.text).toBe(was); file.failClose = null; expect((await saveToOwnFile(next)).state).toBe('saved');
  });
  it('does not call a file saved that did not arrive whole', async () => { file.cut = true; expect(await saveToOwnFile(doc)).toMatchObject({ state: 'failed' }); expect(await ownFileOf('p1')).toBeNull(); });
  it('asks before it writes over what something else put there since, and leaves it on a no', async () => {
    await saveToOwnFile(doc); file.text = 'work from another computer'; file.modified = 99; const sure = vi.fn(async () => false); expect((await saveToOwnFile(doc, { sure })).state).toBe('kept'); expect(sure).toHaveBeenCalledWith('Mine.gsx'); expect(file.text).toBe('work from another computer');
    expect((await saveToOwnFile(doc, { sure: async () => true })).state).toBe('saved'); expect((await saveToOwnFile(doc, { sure })).state).toBe('saved'); expect(sure).toHaveBeenCalledOnce();
  });
  it('tells that the file is gone and makes no new one behind the person’s back; another file can be chosen', async () => {
    await saveToOwnFile(doc); file.there = false; expect((await saveToOwnFile(doc)).state).toBe('gone'); const two = disk('Two.gsx'); picks.mockResolvedValue(two.handle); expect(await saveToOwnFile(doc, { other: true })).toMatchObject({ state: 'saved', name: 'Two.gsx' }); expect(await ownFileOf('p1')).toMatchObject({ name: 'Two.gsx' });
  });
  it('has the file ready before one is chosen, and gives it back when the browser wants another press', async () => {
    picks.mockRejectedValueOnce(fault('SecurityError', 'Must be handling a user gesture')); const res = await saveToOwnFile(doc); expect(res.state).toBe('press'); expect(res.made.blob.size).toBeGreaterThan(100); expect((await saveToOwnFile(doc, { made: res.made })).state).toBe('saved');
    picks.mockRejectedValueOnce(fault('AbortError')); expect((await saveToOwnFile(doc, { other: true })).state).toBe('none');
  });
  it('is not there without the API, nor in the desktop app, until that has a writer of its own', async () => {
    vi.stubGlobal('window', {}); expect(fileWriter().can()).toBe(false); vi.stubGlobal('window', { showSaveFilePicker: picks }); vi.stubGlobal('navigator', { userAgent: 'Electron/39' }); expect(fileWriter().can()).toBe(false);
    const got = []; setFileWriter({ can: () => true, choose: async (n) => `C:/work/${n}`, nameOf: p => p.split('/').pop(), allow: async () => true, stamp: async () => ({ size: 1, modified: 1 }), write: async (p, b) => { got.push([p, b.size > 100]); return { size: 1, modified: 1 }; } });
    expect(await saveToOwnFile(doc)).toMatchObject({ state: 'saved', name: 'Mine.gsx' }); expect(await saveToOwnFile(doc)).toMatchObject({ state: 'saved' }); expect(got).toEqual([['C:/work/Mine.gsx', true], ['C:/work/Mine.gsx', true]]);
  });
});
