// A project file with kept versions is read piece by piece, also when it was cut off.
import { beforeAll, describe, it, expect, vi } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { compileProject, openProject } from '../src/fontlab/engine/project.js';
import { gsxPieces, readGsxFile } from '../src/studio/gsxFile.js';

const parseCff = (b) => opentype.parse(b); const open = (b) => openProject(b, { parseCff });
let p; let font; beforeAll(async () => { p = await open(makeTestFontBuffer()); font = compileProject(p, { forStorage: true }); vi.spyOn(console, 'error').mockImplementation(() => {}); });

describe('A project file with kept versions', () => {
  const file = async (versions) => { const parts = []; for await (const u of gsxPieces({ name: 'T', bytes: font, updatedAt: 9 }, versions)) parts.push(u); return new File(parts, 'x.gsx'); };
  const list = [{ name: 'One ","font":" two', at: 1, glyphs: 8 }, { name: 'Two', at: 2, auto: true, glyphs: 8 }];
  it('is never read as one text, which could be too long', async () => {
    const f = await file(list.map(v => ({ ...v, bytes: font }))); f.text = () => Promise.reject(new Error('Cannot create a string longer than 0x1fffffe8 characters'));
    const got = await readGsxFile(f, { parseCff }); expect(got.versions.map(v => [v.name, v.at, v.auto])).toEqual([[list[0].name, 1, false], ['Two', 2, true]]); expect(got.lostVersions).toBe(0); got.versions.forEach(v => expect(Buffer.from(v.bytes).equals(Buffer.from(font))).toBe(true));
  });
  it('still gives its project when it was cut off among the versions, and says that some are lost', async () => {
    const f = await file(list.map(v => ({ ...v, bytes: font }))); const got = await readGsxFile(f.slice(0, f.size - 200), { parseCff }); expect(got.name).toBe('T'); expect(got.project.glyphs.length).toBe(p.glyphs.length); expect([got.versions.length, got.lostVersions]).toEqual([1, 1]);
  });
  it('is read when another program wrote it out in its own way', async () => {
    const data = JSON.parse(await (await file(list.map(v => ({ ...v, bytes: font })))).text()); for (const text of [JSON.stringify(data, null, 2), JSON.stringify({ ...data, versions: data.versions.map(({ font: b, ...v }) => ({ font: b, ...v })), more: 1 })]) { const got = await readGsxFile(new File([text], 'x.gsx'), { parseCff }); expect([got.versions.length, got.lostVersions]).toEqual([2, 0]); }
  });
});
