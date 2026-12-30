// All projects in one ZIP and back again: whole, none written over, and one that can't be read stops nothing.
import fs from 'node:fs';
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import * as opentype from 'opentype.js';
import JSZip from 'jszip';

const store = vi.hoisted(() => ({ recs: new Map(), broken: new Set(), full: false }));
vi.mock('../src/fontlab/projectStore', () => ({
  projectIds: async () => [...store.recs.keys()],
  loadProject: async (id) => { if (store.broken.has(id)) throw new Error('the record can’t be read'); return store.recs.get(id); },
  saveProject: async (rec, { at } = {}) => { if (store.full) throw Object.assign(new Error(''), { name: 'QuotaExceededError' }); expect(store.recs.has(rec.id)).toBe(false); const r = { ...rec, updatedAt: at }; store.recs.set(r.id, r); return r; },
}));
const { backUpAll, bringBack, projectsIn, backupFileName } = await import('../src/studio/backup.js');
const { zipWriter, zipEntries, crc32, freeName } = await import('../src/utils/zipParts.js');
const { createFont } = await import('../src/fontlab/engine/newFont.js');
const { compileProject, openProject } = await import('../src/fontlab/engine/project.js');
const { setOutline } = await import('../src/fontlab/engine/edits.js');
const { readGsxFile } = await import('../src/studio/gsxFile.js');

const parseCff = b => opentype.parse(b); const metrics = { ascender: 900, descender: -350, lineGap: 0, xHeight: 500, capHeight: 700 };
const box = (w) => [[{ x: 50, y: 0, on: true }, { x: 50, y: 600, on: true }, { x: w, y: 600, on: true }, { x: w, y: 0, on: true }]];
const list = () => [...store.recs.values()].map(r => ({ id: r.id, name: r.name }));
const rec = (id, name, bytes, more = {}) => { store.recs.set(id, { id, name, bytes, original: null, sourceName: '', createdAt: 1e12, updatedAt: 1.1e12, glyphCount: 2, ...more }); };
let a; let b; let kolmi;
beforeAll(async () => {
  const p = await createFont({ family: 'T', metrics, cps: [32, 65], opentype, parseCff }); const gid = p.glyphs.findIndex(g => g.unicodes.includes(65));
  a = compileProject(setOutline(p, gid, { contours: box(450) }), { forStorage: true }); b = compileProject(setOutline(p, gid, { contours: box(300) }), { forStorage: true });
  const k = fs.readFileSync('fonts/kolmi/dist/Kolmi-Regular.ttf'); kolmi = k.buffer.slice(k.byteOffset, k.byteOffset + k.length);
}, 60000);
beforeEach(() => { store.recs.clear(); store.broken.clear(); store.full = false; vi.spyOn(console, 'error').mockImplementation(() => {}); });

describe('Back up all', () => {
  it('holds every project byte for byte, under names of their own, in a ZIP other programs read', async () => {
    rec('1', 'My/Font', a); rec('2', 'my:font', b, { original: kolmi, sourceName: 'K.ttf' }); rec('3', 'বর্ণ', a); rec('4', 'CON', b);
    const steps = []; const { blob, count, failed } = await backUpAll(list(), { onStep: (n, of) => steps.push(`${n}/${of}`) });
    expect([count, failed, steps]).toEqual([4, [], ['1/4', '2/4', '3/4', '4/4']]);
    const zip = await JSZip.loadAsync(await blob.arrayBuffer(), { checkCRC32: true }); expect(Object.keys(zip.files)).toEqual(['My-Font.gsx', 'my-font (2).gsx', 'বর্ণ.gsx', '_CON.gsx']);
    const two = await readGsxFile(new File([await zip.file('my-font (2).gsx').async('uint8array')], 'x.gsx'), { parseCff });
    expect(two.name).toBe('my:font'); expect(two.sourceName).toBe('K.ttf'); expect(Buffer.from(two.bytes).equals(Buffer.from(b))).toBe(true); expect(Buffer.from(two.original).equals(Buffer.from(kolmi))).toBe(true); expect(two.savedAt).toBe(1.1e12);
  });
  it('names a project that can’t be read and goes on with the others', async () => {
    rec('1', 'Lost', a); rec('2', 'Empty', null); rec('3', 'Torn', a.slice(0, 200)); rec('4', 'Whole', b); store.broken.add('1');
    const { blob, count, failed } = await backUpAll(list()); expect(count).toBe(1); expect(failed.map(f => f.name)).toEqual(['Lost', 'Empty', 'Torn']); expect((await projectsIn(blob)).map(e => e.name)).toEqual(['Whole.gsx']);
    store.recs.delete('4'); expect((await backUpAll(list())).blob).toBe(null);
  });
  it('takes a project the list doesn’t know (made in another tab)', async () => { rec('1', 'One', a); const known = list(); rec('2', 'Two', b); expect((await backUpAll(known)).count).toBe(2); });
});

describe('A backup brought back', () => {
  const backup = async () => projectsIn((await backUpAll(list())).blob);
  it('brings all back whole on an empty device, with their dates', async () => {
    rec('1', 'One', a); rec('2', 'Two', kolmi, { original: kolmi }); const zip = await backup(); store.recs.clear();
    const { added, here, failed } = await bringBack(zip, [], { parseCff }); expect([added.length, here, failed]).toEqual([2, 0, []]);
    const [one, two] = [...store.recs.values()]; expect([one.name, one.createdAt, one.updatedAt]).toEqual(['One', 1e12, 1.1e12]); expect(Buffer.from(one.bytes).equals(Buffer.from(a))).toBe(true);
    expect(two.bytes).toBe(two.original); expect(two.glyphCount).toBeGreaterThan(300); expect((await openProject(one.bytes, { parseCff })).glyphs.find(g => g.unicodes.includes(65)).contours).toEqual((await openProject(a, { parseCff })).glyphs.find(g => g.unicodes.includes(65)).contours);
  });
  it('never writes over a project that is here, and does not double what is the same', async () => {
    rec('1', 'One', a); const zip = await backup(); expect(await bringBack(zip, list(), { parseCff })).toMatchObject({ added: [], here: 1 });
    rec('1', 'One', b); await bringBack(zip, list(), { parseCff }); expect([...store.recs.values()].map(r => r.name)).toEqual(['One', 'One (from backup)']); expect(store.recs.get('1').bytes).toBe(b);
    expect(await bringBack(zip, list(), { parseCff })).toMatchObject({ added: [], here: 1 }); expect(store.recs.size).toBe(2);
    store.recs.clear(); rec('1', 'Twin', a); rec('2', 'Twin', a); const twins = await backup(); store.recs.clear(); await bringBack(twins, [], { parseCff }); expect([...store.recs.values()].map(r => r.name)).toEqual(['Twin', 'Twin (from backup)']);
  });
  it('a damaged file in it is named, the rest comes; a full device says so', async () => {
    const w = zipWriter(); const enc = (s) => [new TextEncoder().encode(s)]; await w.add('in/Bad.gsx', enc('{"format":"gsx","version":1,"font":"AAEC"}')); rec('1', 'One', a); const good = (await backup())[0]; await w.add('One.gsx', [new Uint8Array(await (await good.read()).arrayBuffer())]); store.recs.clear();
    const zip = await projectsIn(w.end()); const r = await bringBack(zip, [], { parseCff }); expect(r.added.map(x => x.name)).toEqual(['One']); expect(r.failed.map(f => f.name)).toEqual(['Bad']);
    store.recs.clear(); store.full = true; expect((await bringBack(zip, [], { parseCff })).failed[1].why).toMatch(/not enough storage/);
  });
  it('is told apart from a UFO in a ZIP, and reads a ZIP packed by another program', async () => {
    const ufo = new JSZip(); ufo.file('A.ufo/metainfo.plist', 'x'); expect(await projectsIn(new Blob([await ufo.generateAsync({ type: 'uint8array' })]))).toBe(null); expect(await projectsIn(new Blob(['no zip']))).toBe(null);
    rec('1', 'One', a); const text = await (await (await backup())[0].read()).text(); store.recs.clear(); const z = new JSZip(); z.file('f/One.gsx', text); z.file('__MACOSX/f/._One.gsx', 'x'); z.file('f/Two.gsx', text.replace('"One"', '"Two"'), { compression: 'DEFLATE' });
    const got = await projectsIn(new Blob([await z.generateAsync({ type: 'uint8array' })])); expect(got).toHaveLength(2); expect((await bringBack(got, [], { parseCff })).added.map(x => x.name)).toEqual(['One', 'Two']);
  });
});

describe('The parts', () => {
  it('names and checksums', async () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xCBF43926); expect(crc32(new TextEncoder().encode('6789'), crc32(new TextEncoder().encode('12345')))).toBe(0xCBF43926);
    const t = new Set(); expect([freeName('a', t), freeName('A', t), freeName('', t), freeName('é', t), freeName('e\u0301', t)]).toEqual(['a.gsx', 'A (2).gsx', 'project.gsx', 'é.gsx', 'e\u0301 (2).gsx']); expect(backupFileName(new Date(2026, 0, 5))).toBe('GlyphScopeX-backup-2026-01-05.zip');
    const w = zipWriter(); await w.add('x', [new Uint8Array(100000).fill(7)]); const blob = w.end(); await expect(zipEntries(blob.slice(0, blob.size - 5))).rejects.toThrow(/damaged/);
    const bytes = new Uint8Array(await blob.arrayBuffer()); bytes[40] ^= 255; await expect((await zipEntries(new Blob([bytes])))[0].read()).rejects.toThrow(/damaged/);
  });
});
