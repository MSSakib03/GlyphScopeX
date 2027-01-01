// A project opened by a double click is saved back into its file only when all of the file came in: what could not be read of it is still there else, and only there.
import { beforeEach, expect, it, vi } from 'vitest';
const kept = vi.hoisted(() => ({ places: new Map(), versions: [], full: false }));
vi.mock('../src/fontlab/placeStore', () => ({ keepPlace: async (r) => { kept.places.set(r.key, r); }, placeOf: async (k) => kept.places.get(k), dropPlaces: async () => {} }));
vi.mock('../src/fontlab/versionStore', () => ({  wholeVersions: async () => [], addMissing: async (id, list) => { if (kept.full) throw new Error('full'); kept.versions.push(...list.map(v => [id, v.name])); } }));
import { tieToFile } from '../src/studio/tieToFile';

const file = { name: 'K.gsx', place: { id: 'a', name: 'K.gsx' }, stamp: { size: 1, modified: 2 }, lastModified: 2 };
const got = (o) => ({ project: {}, versions: [], lostVersions: 0, lostOriginal: false, ...o });
beforeEach(() => { kept.places.clear(); kept.versions = []; kept.full = false; });
it('a whole file, with its kept versions', async () => {
  expect(await tieToFile('p', file, got({ versions: [{ name: 'one' }] }))).toEqual({ tied: true, versions: true }); expect(kept.places.get('file:p')).toMatchObject({ place: file.place, stamp: file.stamp }); expect(kept.versions).toEqual([['p', 'one']]);
});
it('not one that was damaged', async () => {
  for (const o of [{ lostVersions: 1 }, { lostOriginal: true }, { project: { damaged: ['the guides'] } }, { project: { unreadable: [3] } }]) expect((await tieToFile('p', file, got(o))).tied, JSON.stringify(o)).toBe(false);
  expect(kept.places.size).toBe(0);
});
it('not when its versions found no room here', async () => { vi.spyOn(console, 'error').mockImplementation(() => {}); kept.full = true; expect(await tieToFile('p', file, got({ versions: [{ name: 'one' }] }))).toEqual({ tied: false, versions: false }); expect(kept.places.size).toBe(0); });
it('nothing is tied for a file that was picked in the page', async () => { expect((await tieToFile('p', { name: 'K.gsx' }, got())).tied).toBe(false); expect(kept.places.size).toBe(0); });
it('a project of a newer app says what helps where it is read', async () => {
  const { readGsxFile } = await import('../src/studio/gsxFile'); const newer = new Blob(['{"format":"gsx","version":2,"font":""}']);
  vi.stubGlobal('navigator', { userAgent: 'Chrome/140 Electron/39' }); await expect(readGsxFile(newer, {})).rejects.toThrow(/Install the newest/); vi.stubGlobal('navigator', { userAgent: 'Chrome/140' }); await expect(readGsxFile(newer, {})).rejects.toThrow(/Reload the page/); vi.unstubAllGlobals();
});
