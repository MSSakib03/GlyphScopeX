// Files, exports and project edits: faults of the second hunt.
import fs from 'node:fs';
import { describe, it, expect, beforeAll, vi, afterEach } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject, compileProject, resolveContours, inkBounds } from '../src/fontlab/engine/project.js';
import * as E from '../src/fontlab/engine/edits.js';
import * as S from '../src/fontlab/engine/source.js';
import { readSfnt, writeSfnt } from '../src/fontlab/engine/sfnt.js';
import { readCmap, writeCmap } from '../src/fontlab/engine/tables/cmap.js';
import { getName } from '../src/fontlab/engine/tables/name.js';
import { readOS2 } from '../src/fontlab/engine/tables/os2.js';
import { addMaster, masterAsProject, interpolateGlyph } from '../src/fontlab/engine/masters.js';
import { buildVariable, styleForLocation } from '../src/fontlab/engine/variable.js';
import { autoSpace } from '../src/fontlab/engine/spacing.js';
import { resolveMetrics, followMetrics } from '../src/fontlab/engine/metricsExpr.js';
import { wrongDirection } from '../src/fontlab/engine/outline.js';
import { svgToContours } from '../src/fontlab/engine/svgImport.js';
import { projectToUfo, ufoToProject } from '../src/fontlab/engine/ufo.js';
import { createFont } from '../src/fontlab/engine/newFont.js';
import { subsetFont, getHarfBuzz, layoutLine } from '../src/utils/hb.js';
import { buildFontFile, buildWebKit, limitAxes } from '../src/fontlab/labExport.js';
import { controlName, decodeFontFile } from '../src/utils/fontLoader.js';

const parseCff = (b) => opentype.parse(b);
const open = (b) => openProject(b, { parseCff });
const font = () => open(makeTestFontBuffer());
const part = (glyph, o = {}) => ({ glyph, dx: 0, dy: 0, a: 1, b: 0, c: 0, d: 1, flags: 0, match: null, ...o });
const [A, V, B, F, I, FI] = [2, 3, 4, 5, 6, 7];
const built = (p, gid, components, advance = p.glyphs[gid].advance) => E.setGlyphProps(E.setOutline(p, gid, { contours: [], components }), gid, { advance });
const sides = (p, i) => { const b = inkBounds(p, i); return [b.xMin, p.glyphs[i].advance - b.xMax]; };
const fileOf = (path) => { const b = fs.readFileSync(path); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
let hb;
beforeAll(async () => { hb = await getHarfBuzz(); });
const line = (buffer, text) => { const l = layoutLine(hb, buffer, text, { fontSize: 1000 }); return { width: Math.round(l.width), n: l.glyphs.length, ids: l.glyphs.map(g => g.id), x: l.glyphs.map(g => Math.round(g.x)) }; };
const roundTrip = async (p) => { const { files } = projectToUfo(p); return (await ufoToProject(new Map(files.map(f => [f.path, typeof f.data === 'string' ? new TextEncoder().encode(f.data) : f.data])), { createFont, opentype, parseCff })).project; };

describe('subsets', () => {
  const NIRMALA = 'C:/Windows/Fonts/Nirmala.ttc';
  it.each([['Kolmi', 'fonts/kolmi/dist/Kolmi-Regular.ttf'], ['Nirmala UI', NIRMALA]].filter(([, f]) => fs.existsSync(f)))('keep ো and ৌ in %s', async (_, file) => {
    const [{ buffer }] = await decodeFontFile(fileOf(file), 'ttf');
    for (const text of ['কো', 'কৌ', 'ভালো বৌ']) {
      const cut = await subsetFont(buffer, { unicodes: new Set(Array.from(text, c => c.codePointAt(0))) });
      const a = line(buffer, text); const b = line(cut, text);
      expect([b.width, b.x, b.ids.includes(0)]).toEqual([a.width, a.x, false]);
    }
  });
  it('keep the parts of Thai sara am, and no more than was asked for with split off', async () => {
    let p = await font();
    p = E.setUnicodes(p, A, [0x0E33]); p = E.setUnicodes(p, V, [0x0E4D]); p = E.setUnicodes(p, B, [0x0E32]);
    const chars = async (o) => [...readCmap(readSfnt(await subsetFont(compileProject(p), { unicodes: [0x0E33], ...o })).tables.get('cmap')).map.keys()].sort();
    expect(await chars()).toEqual([0x0E32, 0x0E33, 0x0E4D]);
    expect(await chars({ split: false })).toEqual([0x0E33]);
  });
  it('keep the character map of a symbol font and the language table', async () => {
    const { tables, flavor } = readSfnt(compileProject(await font()));
    tables.set('cmap', writeCmap(new Map([[0xF041, A], [0xF042, B]]), { symbol: true }));
    tables.set('meta', new Uint8Array([0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 16, 0, 0, 0, 0]));
    const out = readSfnt(await subsetFont(writeSfnt(tables, flavor), { unicodes: [0xF042] })).tables;
    const { map, symbol } = readCmap(out.get('cmap'));
    expect([symbol, [...map]]).toEqual([true, [[0xF042, 1]]]);
    expect(out.has('meta')).toBe(true);
  });
});

describe('side bearings that move the outline', () => {
  // a font whose B is drawn 30 units further right than its points say, and "fi" uses B's metrics
  const shifted = async () => {
    const p = built(await font(), FI, [part(B, { flags: 0x0200 }), part(A, { dx: 100 })]);
    const { tables, flavor } = readSfnt(compileProject(p)); const hmtx = tables.get('hmtx').slice(); const v = new DataView(hmtx.buffer);
    v.setInt16(B * 4 + 2, v.getInt16(B * 4 + 2) + 30); tables.set('hmtx', hmtx);
    return { p, q: await open(writeSfnt(tables, flavor)) };
  };
  it('are part of the outline once a font is open, for the glyphs built from it too', async () => {
    const { p, q } = await shifted();
    const xs = (r, g) => resolveContours(r, g).flat().map(pt => pt.x);
    expect(xs(q, B)).toEqual(xs(p, B).map(x => x + 30));
    expect(xs(q, FI)).toEqual(xs(p, FI).map(x => x + 30));
    const again = await open(compileProject(q, { forStorage: true }));
    expect(xs(again, FI)).toEqual(xs(q, FI));
    expect(sides(E.setSpacing(q, B, { advance: 700 }), B)[0]).toBe(sides(q, B)[0]);
  });
});

describe('downloads', () => {
  it('take a deleted ligature out of an .otf', async () => {
    const p = await font(); expect(line(compileProject(p), 'fi').n).toBe(1);
    const out = await buildFontFile(E.clearGlyphs(p, [FI]), { format: 'otf', compact: true });
    expect(new DataView(out).getUint32(0)).toBe(0x4F54544F);
    expect(line(out, 'fi')).toMatchObject({ n: 2, width: 650 });
  });
  it('drop the program of an accented letter when its base was redrawn', async () => {
    let p = await font(); p = { ...p, source: 'glyf' };
    p = built(p, FI, [part(B), part(A)]); p = E.setGlyphProps(p, FI, { instructions: new Uint8Array([1, 2]), edited: false });
    p = { ...p, glyphs: p.glyphs.map(g => ({ ...g, edited: false })) };
    const prog = async (q) => (await open(compileProject(q))).glyphs[FI].instructions;
    expect(await prog(p)).toBeTruthy();
    expect(await prog(E.setOutline(p, B, { contours: [p.glyphs[B].contours[0].slice(0, 3)] }))).toBe(null);
  });
  it('say how far the rules look', async () => {
    const p = await font();
    const q = { ...p, raw: {}, rules: [{ kind: 'sub', feature: 'liga', input: ['A', 'V', 'B'], output: 'f_i' }] };
    expect(readOS2(readSfnt(compileProject(q)).tables.get('OS/2')).usMaxContext).toBe(3);
  });
  it('write file names into CSS so that a # is part of them', async () => {
    const { blob } = await buildWebKit(await font(), { stem: 'C#Mono' });
    const { default: JSZip } = await import('jszip'); const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    expect(await zip.file('C#Mono.css').async('string')).toContain('url("C%23Mono.woff2")');
    expect(await zip.file('index.html').async('string')).toContain('href="C%23Mono.css"');
  });
});

describe('styles of a variable font', () => {
  const variable = async () => {
    const p = await font(); const bold = { ...p, glyphs: p.glyphs.map(g => ({ ...g, advance: g.advance + 50 })) };
    return compileProject(buildVariable([p, bold], { axes: [{ tag: 'wght', name: 'Weight', min: 400, default: 400, max: 700 }, { tag: 'wdth', name: 'Width', min: 100, default: 100, max: 125 }], locations: [{ wght: 400, wdth: 100 }, { wght: 700, wdth: 100 }], defaultIndex: 0, instances: [] }).project);
  };
  it('are named for the place an axis is fixed at', async () => {
    const some = await open(await limitAxes(await variable(), { pin: { wght: 700 } }));
    expect([getName(some.names, 2), some.os2.fsSelection & 97, some.os2.usWeightClass, some.head.macStyle, !!some.raw.fvar]).toEqual(['Bold', 32, 700, 1, true]);
    const none = await open(await limitAxes(await variable(), { pin: { wght: 700, wdth: 100 } }));
    expect([getName(none.names, 2), none.raw.STAT, none.raw.fvar]).toEqual(['Bold', undefined, undefined]);
  });
  it('are italic in an italic font', () => {
    const wght = [{ tag: 'wght', default: 400 }];
    expect([400, 550, 700].map(v => styleForLocation({ wght: v }, wght, { italic: true }))).toEqual(['Italic', 'Weight 550 Italic', 'Bold Italic']);
    expect(styleForLocation({ wght: 700, slnt: -10 }, [...wght, { tag: 'slnt', min: -10, default: 0, max: 0 }])).toBe('Bold Italic');
  });
});

describe('masters', () => {
  const project = async () => {
    const p = built(await font(), FI, [part(B), part(A, { dx: 50 })]);
    const heavy = { ...p, glyphs: p.glyphs.map(g => ({ ...g, contours: g.contours.map(c => c.map(pt => ({ ...pt, y: pt.y * 2 }))) })) };
    return addMaster(p, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 }, source: heavy }).project;
  };
  const top = (p, i) => inkBounds(masterAsProject(p, 'Bold'), i)?.yMax;
  it('keep a glyph that is decomposed, or whose part is deleted', async () => {
    const p = await project(); expect(top(p, FI)).toBe(1400);
    for (const q of [E.decompose(p, FI), E.clearGlyphs(p, [B])]) { expect(top(q, FI)).toBe(1400); expect(interpolateGlyph(q, FI, { wght: 550 })).toBeTruthy(); }
  });
  it('are split along when a contour becomes a component', async () => {
    let p = await font(); p = E.setOutline(p, FI, { contours: [...p.glyphs[B].contours, ...p.glyphs[A].contours] });
    p = addMaster(p, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 }, source: { ...p, glyphs: p.glyphs.map(g => ({ ...g, contours: g.contours.map(c => c.map(pt => ({ ...pt, y: pt.y * 2 }))) })) } }).project;
    const { project: q } = E.contoursToComponent(p, FI, [0]);
    expect(top(q, FI)).toBe(1400); expect(interpolateGlyph(q, FI, { wght: 700 }).contours).toHaveLength(2);
  });
});

describe('spacing glyphs with parts', () => {
  it('moves each part once and keeps the white after a wider glyph', async () => {
    const p = built(await font(), FI, [part(B), part(B, { dx: 600 })], 1200);
    const q = E.setSpacing(p, B, { lsb: sides(p, B)[0] + 40 });
    expect(q.glyphs[FI].components.map(c => c.dx)).toEqual([0, 600]);
    expect([q.glyphs[FI].advance, sides(q, FI)[1]]).toEqual([1240, sides(p, FI)[1]]);
  });
  it('carries a change of width to glyphs of the same width, and never goes below 0', async () => {
    const p = built(await font(), A, [part(B)], 600);
    expect(E.setSpacing(p, B, { rsb: 300 }).glyphs[A].advance).toBe(800);
    expect(E.setSpacing(p, B, { lsb: -900 }).glyphs[B].advance).toBe(0);
  });
  it('gives the same sides in any order', async () => {
    const p = built(await font(), A, [part(B), part(I, { dx: 400 })], 700); // A comes before its base B
    const alone = sides(autoSpace(p, [A], { ref: V }).project, A);
    expect(sides(autoSpace(p, [A, B], { ref: V }).project, A)).toEqual(alone);
    const linked = S.setMeta(S.setMeta(p, [A], { metrics: { l: 'V', r: 'V' } }), [B], { metrics: { l: 'V', r: 'V' } });
    const r = resolveMetrics(linked).project; expect([sides(r, A), sides(r, B)]).toEqual([sides(p, V), sides(p, V)]);
    const moved = E.setSpacing(linked, V, { lsb: 90, rsb: 70 }); const f = followMetrics(linked, moved);
    expect([sides(f, A), sides(f, B)]).toEqual([[90, 70], [90, 70]]);
  });
});

describe('names, slots and drawings', () => {
  it('keep what was placed by hand through a rename, and free the name of a deleted glyph', async () => {
    let p = await font();
    p = { ...p, anchors: [{ id: 'a', marks: { V: [1, 2] }, bases: { A: [3, 4] }, own: { marks: ['V'], bases: ['A'] } }] };
    expect(E.renameGlyph(p, A, 'aa').anchors[0]).toMatchObject({ bases: { aa: [3, 4] }, own: { marks: ['V'], bases: ['aa'] } });
    const q = E.renameGlyph(E.clearGlyphs(p, [B]), A, 'B'); expect(q.glyphs.filter(g => g.name === 'B')).toHaveLength(1);
    const built2 = S.setMeta(p, [FI], { built: { base: 'A', mark: 'V', also: { mark: 'B' } } });
    expect(E.renameGlyph(built2, B, 'ring').glyphs[FI].meta.built).toEqual({ base: 'A', mark: 'V', also: { mark: 'ring' } });
  });
  it('put a deleted letter back in its own place, also after the project was saved', async () => {
    const p = E.clearGlyphs(await font(), [A]);
    for (const q of [p, await open(compileProject(p, { forStorage: true }))]) for (const spec of [{ name: 'A', unicodes: [65] }, { unicodes: [65] }]) {
      const { project, gid } = E.putGlyph(q, { ...spec, advance: 600 });
      expect([gid, project.glyphs[gid].name, project.glyphs[gid].removed, project.glyphs[gid].unicodes]).toEqual([A, 'A', undefined, [65]]);
      expect(line(compileProject(project), 'AV').width).toBe(line(makeTestFontBuffer(), 'AV').width);
    }
  });
  it('remember how syllables were built and how tall a glyph is', async () => {
    const p = S.setMeta(await font(), [A], { hangul: true, vadvance: 900 });
    expect((await open(compileProject(p, { forStorage: true }))).glyphs[A].meta).toEqual({ hangul: true, vadvance: 900 });
    // every field the code reads from meta is one that is kept
    const src = fs.readdirSync('src/fontlab/engine').filter(f => f.endsWith('.js')).map(f => fs.readFileSync(`src/fontlab/engine/${f}`, 'utf8')).join('\n');
    const read = new Set([...src.matchAll(/\b(?:g|glyph)\??\.meta\?\.(\w+)/g)].map(m => m[1]));
    expect([...read].filter(k => !S.META_KEYS.includes(k))).toEqual([]);
  });
  it('turn mirrored parts the right way round, and leave out lines without an inside', async () => {
    const p = built(await font(), FI, [part(B, { a: -1, dx: 700 })]);
    const d = E.decompose(p, FI); expect(wrongDirection(d.glyphs[FI].contours)).toHaveLength(0);
    expect(svgToContours('<svg><path d="M0 50H100"/></svg>')).toMatchObject({ contours: [], strokes: 1 });
    const flat = [[{ x: 0, y: 50, on: true }, { x: 100, y: 50, on: true }]];
    expect(E.importDrawing(p, B, flat)).toBe(p);
    const dash = [[{ x: 0, y: 0, on: true }, { x: 100, y: 0, on: true }, { x: 100, y: 1, on: true }, { x: 0, y: 1, on: true }]];
    expect(E.importDrawing(p, B, dash, { fit: 'cap' }).glyphs[B].advance).toBeLessThan(2000);
  });
  it('call control characters by their names', () => { expect([0, 13, 0x7F, 0x85, 0x9F, 65].map(controlName)).toEqual(['Null', 'Carriage Return', 'Delete', 'Next Line', 'Application Program Command', undefined]); });
});

describe('a UFO that comes back', () => {
  it('has the caret, dates, flags, names and kind of character map it had', async () => {
    let p = await font();
    p = { ...p, hhea: { ...p.hhea, caretSlopeRise: 24, caretSlopeRun: 7, caretOffset: 3 }, head: { ...p.head, created: Date.UTC(2001, 1, 3, 4, 5, 6), flags: 27, lowestRecPPEM: 9 }, cmapOptions: { symbol: true, uvs: null } };
    p = { ...E.setNames(p, { 19: 'Sample' }) }; p = { ...p, names: [...p.names, { platformID: 3, encodingID: 1, languageID: 0x411, nameID: 1, value: 'テスト' }, { platformID: 3, encodingID: 1, languageID: 0x409, nameID: 300, value: 'Round a' }] };
    const q = await roundTrip(p);
    expect(q.hhea).toMatchObject({ caretSlopeRise: 24, caretSlopeRun: 7, caretOffset: 3 });
    expect(q.head).toMatchObject({ created: p.head.created, flags: 27, lowestRecPPEM: 9 });
    expect([getName(q.names, 19), getName(q.names, 300), q.names.find(r => r.languageID === 0x411)?.value]).toEqual(['Sample', 'Round a', 'テスト']);
    expect(getName(q.names, 1)).toBe(getName(p.names, 1));
    expect(q.cmapOptions.symbol).toBe(true);
  });
  it('has its vertical metrics and gradients', async () => {
    let p = await font(); p = S.setSource(p, { settings: { scripts: ['Hani'] }, palettes: [['#FF0000FF', '#00FF00FF']] });
    p = S.setMeta(p, [A], { vadvance: 800 });
    const paint = { kind: 'linear', stops: [[0, 0], [1, 1]] };
    p = S.setMeta(await open(compileProject(p, { forStorage: true })), [FI], { colorLayers: [{ glyph: 'B', color: 0, paint }, { glyph: 'A', color: 1 }] });
    const q = await roundTrip(p); // height and top of every glyph
    const col = (r) => { const { tables } = readSfnt(compileProject(r)); const [h, m] = ['vhea', 'vmtx'].map(x => { const b = tables.get(x); return new DataView(b.buffer, b.byteOffset, b.byteLength); }); const n = h.getUint16(34); return r.glyphs.map((_, i) => (i < n ? [m.getUint16(i * 4), m.getInt16(i * 4 + 2)] : [m.getUint16((n - 1) * 4), m.getInt16(n * 4 + (i - n) * 2)])); };
    expect(col(p)[A][0]).toBe(800); expect(col(q)).toEqual(col(p));
    expect(q.glyphs[FI].meta.colorLayers).toEqual(p.glyphs[FI].meta.colorLayers);
  });
});

describe('the project store', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });
  // just enough of IndexedDB for one store
  const fakeDb = () => {
    const recs = new Map(); const later = (f) => queueMicrotask(f);
    const db = { transaction: () => {
      const t = { open: 0 }; const req = (v) => { const q = { result: v }; t.open++; later(() => { q.onsuccess?.(); if (!--t.open) later(() => t.oncomplete?.()); }); return q; };
      t.objectStore = () => ({ get: id => req(structuredClone(recs.get(id))), put: r => { recs.set(r.id, structuredClone(r)); return req(r.id); }, getAll: () => req([...recs.values()]), delete: id => { recs.delete(id); return req(); } });
      return t;
    } };
    return { open: () => { const q = { result: db }; later(() => q.onsuccess()); return q; } };
  };
  it('keeps a name given in another tab, unless this tab renamed the project too', async () => {
    vi.stubGlobal('indexedDB', fakeDb());
    const load = async () => { vi.resetModules(); return import('../src/fontlab/projectStore.js'); };
    const a = await load(); const b = await load();
    const first = await b.saveProject({ id: 'x', name: 'Old', bytes: new ArrayBuffer(1) }, { base: 0 });
    await a.renameProject('x', 'New');
    let base = first.updatedAt;
    for (let i = 0; i < 2; i++) { const m = await b.saveProject({ id: 'x', name: 'Old', bytes: new ArrayBuffer(2) }, { base }); expect(m).toMatchObject({ name: 'Old', renamedTo: 'New' }); base = m.updatedAt; }
    expect((await a.loadProject('x')).name).toBe('New');
    await b.saveProject({ id: 'x', name: 'Mine', bytes: new ArrayBuffer(2) }, { base });
    expect((await a.loadProject('x')).name).toBe('Mine');
  });
});
