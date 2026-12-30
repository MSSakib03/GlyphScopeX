// A backup that is damaged: what is whole in it is found, and that there may have been more is known.
import { beforeAll, describe, it, expect, vi } from 'vitest';
import { zipEntries, zipWriter } from '../src/utils/zipParts.js';
import { projectsIn } from '../src/studio/backup.js';

beforeAll(() => { vi.spyOn(console, 'error').mockImplementation(() => {}); });

describe('A backup that is damaged', () => {
  const zip = async () => { const w = zipWriter(); for (const n of ['a.gsx', 'b.gsx', 'c.gsx']) await w.add(n, [new TextEncoder().encode(n.repeat(400))]); return new Uint8Array(await w.end().arrayBuffer()); };
  const read = async (e) => { try { return (await (await e.read()).text()).slice(0, 5); } catch { return 'damaged'; } }; const all = async (list) => Promise.all(list.map(async e => [e.name, await read(e)]));
  it('never leaves out projects unsaid when its list of files is damaged', async () => {
    const u = await zip(); u[Buffer.from(u).lastIndexOf('b.gsx') - 46] ^= 255; await expect(zipEntries(new Blob([u]))).rejects.toThrow(/damaged/);
    const got = await projectsIn(new Blob([u])); expect(got.torn).toBe(true); expect(await all(got)).toEqual([['a.gsx', 'a.gsx'], ['b.gsx', 'b.gsx'], ['c.gsx', 'c.gsx']]);
  });
  it('gives the projects that are whole in one that was cut off, and names the one that is not', async () => {
    const u = await zip(); const cut = u.slice(0, Buffer.from(u).indexOf('c.gsx') + 9); const got = await projectsIn(new Blob([cut])); expect(got.torn).toBe(true); expect(await all(got)).toEqual([['a.gsx', 'a.gsx'], ['b.gsx', 'b.gsx'], ['c.gsx', 'damaged']]);
    expect((await projectsIn(new Blob([u]))).torn).toBe(false);
  });
});
