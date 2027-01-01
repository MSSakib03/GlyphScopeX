// Second reading of "Save to a file": two presses, two tabs, a change while the file is made, kept versions that can't be read, a field still being typed in.
import * as opentype from 'opentype.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeTestFontBuffer } from './fixture.js';

const kept = vi.hoisted(() => new Map()); const versions = vi.hoisted(() => ({ fail: false }));
vi.mock('../src/fontlab/placeStore.js', () => ({ placeOf: async (k) => kept.get(k), keepPlace: async (r) => { kept.set(r.key, r); }, dropPlaces: async () => {} }));
vi.mock('../src/fontlab/versionStore.js', () => ({ wholeVersions: async () => { if (versions.fail) throw new Error('damaged'); return []; } }));
vi.mock('react-hot-toast', () => ({ default: { error: () => {} } }));
import { readGsxFile } from '../src/studio/gsxFile.js';
import { openProject } from '../src/fontlab/engine/project.js';
import { setSpacing } from '../src/fontlab/engine/edits.js';

const parseCff = (b) => opentype.parse(b); let file; let doc; let tab;
/** The module as a tab of its own has it. */
const newTab = async () => { vi.resetModules(); return import('../src/studio/ownFile.js'); };
beforeEach(async () => {
  kept.clear(); versions.fail = false; vi.stubGlobal('indexedDB', {}); file = { text: '', modified: 1, onOpen: null }; const handle = { name: 'Mine.gsx', queryPermission: async () => 'granted', getFile: async () => ({ size: file.text.length, lastModified: file.modified }), createWritable: async () => { let beside = ''; return { write: async (b) => { beside += await b.text(); }, abort: async () => {}, close: async () => { file.text = beside; file.modified++; } }; } };
  vi.stubGlobal('window', { showSaveFilePicker: async () => handle }); vi.stubGlobal('navigator', { userAgent: 'Edg' }); vi.spyOn(console, 'error').mockImplementation(() => {});
  doc = { id: 'p1', name: 'Mine', project: await openProject(makeTestFontBuffer(), { parseCff }) }; tab = await newTab();
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const wide = (w) => ({ ...doc, project: setSpacing(doc.project, 1, { advance: w }) });
const inFile = async () => (await readGsxFile(new File([file.text], 'Mine.gsx'), { parseCff })).project.glyphs[1].advance;

describe('Saving into a file of one’s own, read again', () => {
  it('a save asked for while one runs is done after it: the file ends with the last state', async () => {
    await tab.saveToOwnFile(doc); const all = await Promise.all([tab.saveToOwnFile(wide(701)), tab.saveToOwnFile(wide(702)), tab.saveToOwnFile(wide(703))]);
    expect(all.map(r => r.state)).toEqual(['saved', 'busy', 'saved']); expect(await inFile()).toBe(703);
  });
  it('a tab that is behind asks before it writes over what another tab saved', async () => {
    await tab.saveToOwnFile(doc); const two = await newTab(); await two.ownFileOf('p1'); // (the other tab opens the project now)
    expect((await tab.saveToOwnFile(wide(777))).state).toBe('saved'); const sure = vi.fn(async () => false); expect((await two.saveToOwnFile(doc, { sure })).state).toBe('kept'); expect(sure).toHaveBeenCalledOnce(); expect(await inFile()).toBe(777);
    expect((await tab.saveToOwnFile(wide(778), { sure })).state).toBe('saved'); expect(sure).toHaveBeenCalledOnce();
  });
  it('sees a change that came while the file was being made', async () => {
    await tab.saveToOwnFile(doc); const sure = vi.fn(async () => false); let once = true; const d = wide(777);
    const late = { ...d, get original() { if (once) { once = false; file.text = 'work of another app'; file.modified = 99; } return null; } }; // (read while the file is put together)
    expect((await tab.saveToOwnFile(late, { sure })).state).toBe('kept'); expect(file.text).toBe('work of another app');
  });
  it('does not write a file without the kept versions over one that has them', async () => {
    await tab.saveToOwnFile(doc); const was = file.text; versions.fail = true; const res = await tab.saveToOwnFile(wide(777)); expect(res).toMatchObject({ state: 'failed' }); expect(res.why).toMatch(/kept versions/); expect(file.text).toBe(was);
    expect((await tab.saveToOwnFile(wide(777), { other: true })).state).toBe('saved'); // (a file of its own can be had all the same)
  });
});
