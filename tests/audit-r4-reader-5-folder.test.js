// Second reading of the UFO folder: names that are one on Windows and a Mac, what would be taken away, names Windows keeps for itself.
import * as opentype from 'opentype.js';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { makeTestFontBuffer } from './fixture.js';
import { openProject } from '../src/fontlab/engine/project.js';
import { renameFamily, setSpacing } from '../src/fontlab/engine/edits.js';
import { addMaster } from '../src/fontlab/engine/masters.js';
import { ufoFiles } from '../src/fontlab/labExport.js';
import { masterFont } from '../src/studio/masterTools.js';
import { LIST, syncFolder } from '../src/studio/folderSync.js';

const enc = new TextEncoder();
/** A folder of a system for which Foo and foo are one name (Windows, a Mac), or two (Linux). */
const folder = (one) => { const at = one ? (p) => p.toLowerCase() : (p) => p; const f = { files: new Map(), last: null, failAt: Infinity, n: 0 }; f.has = p => f.files.has(at(p)); f.get = p => f.files.get(at(p)); f.w = { read: async (_, p) => f.files.get(at(p)) || null, write: async (_, p, b) => { if (++f.n > f.failAt) throw new Error('unplugged'); f.files.set(at(p), new Uint8Array(b)); }, remove: async (_, p) => { f.files.delete(at(p)); } }; return f; };
const put = async (f, p, o = {}) => { const { files } = await ufoFiles(p, masterFont); const res = await syncFolder(files, { w: f.w, place: f, last: f.last, onList: async (l) => { f.last = l; }, ...o }); if (res.list) f.last = res.list; return { ...res, files }; };
let p; beforeAll(async () => { p = renameFamily(await openProject(makeTestFontBuffer(), { parseCff: (b) => opentype.parse(b) }), 'Lota', 'Regular'); });
const whole = (f, files) => files.every(x => f.has(x.path));

describe('A UFO folder, read again', () => {
  it.each([['are one', true], ['are two', false]])('a family renamed only in its capitals keeps its files where such names %s', async (_, one) => {
    const f = folder(one); await put(f, p); const sure = vi.fn(async () => false); const res = await put(f, renameFamily(p, 'LOTA', 'Regular'), { sure }); expect(res.state).toBe('done'); expect(sure).not.toHaveBeenCalled(); expect(whole(f, res.files)).toBe(true); expect(f.files.size).toBe(res.files.length + 1);
    expect(await put(f, renameFamily(p, 'LOTA', 'Regular'))).toMatchObject({ written: 0, removed: 0 });
  });
  it('also when it breaks off in the middle of that', async () => {
    for (const failAt of [1, 2, 4, 8]) { const f = folder(true); await put(f, p); f.n = 0; f.failAt = failAt; const q = renameFamily(p, 'LOTA', 'Regular'); await expect(put(f, q)).rejects.toThrow('unplugged'); f.failAt = Infinity; const res = await put(f, q); expect(whole(f, res.files)).toBe(true); }
  });
  it('asks before a file is written over that something else changed, under the other spelling too', async () => {
    const f = folder(true); await put(f, p); const a = [...f.files.keys()].find(n => n.endsWith('/a_.glif')); f.files.set(a, enc.encode('<glyph mine="1"/>')); const sure = vi.fn(async () => false); expect((await put(f, renameFamily(p, 'LOTA', 'Regular'), { sure })).state).toBe('kept'); expect(sure.mock.calls[0][0].changed).toHaveLength(1); expect(new TextDecoder().decode(f.files.get(a))).toContain('mine');
  });
  it('says how many files of another project would be taken away', async () => {
    const f = folder(true); const { files } = await put(f, p); f.last = null; const sure = vi.fn(async () => false); expect((await put(f, renameFamily(p, 'Shapla', 'Regular'), { sure })).state).toBe('kept'); expect(sure.mock.calls[0][0]).toMatchObject({ elsewhere: true }); expect(sure.mock.calls[0][0].gone.length).toBe(files.filter(x => x.path.includes('/')).length); expect(whole(f, files)).toBe(true);
    f.last = null; await put(f, setSpacing(p, 1, { advance: 777 }), { sure }); expect(sure.mock.calls[1][0].gone).toBeUndefined();
  });
  it('gives no file a name that Windows keeps for itself', async () => { const m = addMaster(renameFamily(p, 'Con', 'Regular'), { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', default: 400 } }).project; const { files } = await ufoFiles(m, masterFont); expect(files.filter(x => x.path.split('/').some(part => /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(part))).map(x => x.path)).toEqual([]); expect(LIST).toBeTruthy(); });
});
