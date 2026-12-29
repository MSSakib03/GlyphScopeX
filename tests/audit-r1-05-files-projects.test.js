// Files and projects: faults found reading the code line by line. What is saved comes back, what is opened from elsewhere is whole.
import { afterEach, describe, it, expect, vi } from 'vitest';
import { deflateSync } from 'node:zlib';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject, compileProject, resolveContours } from '../src/fontlab/engine/project.js';
import { renameGlyph, setOutline } from '../src/fontlab/engine/edits.js';
import { encodeSaved, setMeta, setSource, sourceOf } from '../src/fontlab/engine/source.js';
import { readSaved } from '../src/fontlab/engine/savedData.js';
import { keepVersion, restoreVersion } from '../src/fontlab/engine/versions.js';
import { projectToUfo, ufoToProject, writeGlif, writePlist } from '../src/fontlab/engine/ufo.js';
import { designspaceToProject, glyphsToProject, readOpenStep } from '../src/fontlab/engine/glyphsFile.js';
import { createFont } from '../src/fontlab/engine/newFont.js';
import { pathToContours } from '../src/fontlab/engine/svgImport.js';
import { readPdf } from '../src/fontlab/engine/pdfRead.js';
import { readFontAnchors } from '../src/fontlab/engine/anchors.js';
import { writeLayout } from '../src/fontlab/engine/layoutMerge.js';
import { variableMarkSubtables } from '../src/fontlab/engine/varLayout.js';
import { makeStyle, moveFontAnchors } from '../src/fontlab/engine/family.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { runScript } from '../src/fontlab/engine/scriptApi.js';
import { heightKernOf, setHeightKern } from '../src/fontlab/engine/heightKern.js';
import { packSteps, unpackSteps } from '../src/studio/keptSteps.js';
import { glyphListForCps } from '../src/studio/glyphSets.js';
import { endTyping } from '../src/studio/useProjectDoc.js';

const parseCff = (b) => opentype.parse(b);
const deps = { createFont, opentype, parseCff };
const enc = (s) => new TextEncoder().encode(s);
const font = () => openProject(makeTestFontBuffer(), { parseCff });
const at = (p, n) => p.glyphs.findIndex(g => g.name === n);
const box = (x, y, w, h) => [[x, y], [x, y + h], [x + w, y + h], [x + w, y]].map(([a, b]) => ({ x: a, y: b, on: true }));
const part = (glyph, more = {}) => ({ glyph, dx: 0, dy: 0, a: 1, b: 0, c: 0, d: 1, flags: 0x0004, match: null, ...more });

describe('undo after a project was closed and opened again', () => {
  it('brings back the instructions and the variations of a glyph as the bytes they are', async () => {
    const p = await font(); const A = at(p, 'A'); const old = { ...p, glyphs: p.glyphs.map((g, i) => (i === A ? { ...g, instructions: new Uint8Array([0xB0, 1, 0x2C]), vars: new Uint8Array([0, 1, 200, 0]) } : g)) };
    const now = setOutline(old, A, { contours: [box(0, 0, 100, 100)] });
    const kept = JSON.parse(JSON.stringify(packSteps({ project: now, past: [{ project: old, label: 'Drew', at: 1 }] })));
    const [step] = unpackSteps(now, kept); const g = step.project.glyphs[A];
    expect(g.instructions).toEqual(old.glyphs[A].instructions); expect(g.vars).toEqual(old.glyphs[A].vars);
    expect((await openProject(compileProject(step.project), { parseCff })).glyphs[A].instructions).toEqual(old.glyphs[A].instructions);
    // the steps of a project saved before this hold them as lists by place
    const was = JSON.stringify({ glyphs: [[A, { ...old.glyphs[A], instructions: { 0: 0xB0, 1: 1, 2: 0x2C }, vars: { 0: 0, 1: 1, 2: 200, 3: 0 } }]], rest: {} });
    const before = unpackSteps(now, { ...kept, steps: [{ ...kept.steps[0], was }] })[0].project.glyphs[A];
    expect([before.instructions, before.vars]).toEqual([old.glyphs[A].instructions, old.glyphs[A].vars]);
  });
  it('takes away a part of the project the step had brought', async () => {
    const p = await font(); expect(p.design).toBe(undefined); const now = setSource(p, { notes: 'x' });
    const [step] = unpackSteps(now, JSON.parse(JSON.stringify(packSteps({ project: now, past: [{ project: p, label: 'Notes', at: 1 }] }))));
    expect(step.project.design).toBe(undefined);
  });
});

describe('saving', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });
  it('what is typed in a field counts before the page goes', () => {
    const did = []; const field = { tagName: 'TEXTAREA', isConnected: true, blur: () => did.push('left'), focus: () => did.push('taken up') };
    vi.stubGlobal('document', { activeElement: field }); endTyping(); expect(did).toEqual(['left', 'taken up']);
    vi.stubGlobal('document', { activeElement: { tagName: 'BUTTON', blur: () => did.push('no') } }); endTyping(); expect(did).toHaveLength(2);
  });
  it('a second name given in another tab is kept too', async () => {
    const recs = new Map(); const later = (f) => queueMicrotask(f);
    const db = { transaction: () => { const t = { open: 0 }; const req = (v) => { const q = { result: v }; t.open++; later(() => { q.onsuccess?.(); if (!--t.open) later(() => t.oncomplete?.()); }); return q; }; t.objectStore = () => ({ get: id => req(structuredClone(recs.get(id))), put: r => { recs.set(r.id, structuredClone(r)); return req(r.id); } }); return t; } };
    vi.stubGlobal('indexedDB', { open: () => { const q = { result: db }; later(() => q.onsuccess()); return q; } });
    const load = async () => { vi.resetModules(); return import('../src/fontlab/projectStore.js'); }; const other = await load(); const here = await load(); const bytes = new ArrayBuffer(1);
    await here.saveProject({ id: 'x', name: 'One', bytes }, { base: 0 }); await other.renameProject('x', 'Two');
    expect((await here.saveProject({ id: 'x', name: 'One', bytes }, { base: 0 })).renamedTo).toBe('Two'); here.tookName('x', 'Two');
    await other.renameProject('x', 'Three'); expect((await here.saveProject({ id: 'x', name: 'Two', bytes }, { base: 0 })).renamedTo).toBe('Three');
    expect(recs.get('x').name).toBe('Three');
  });
  it('a damaged project keeps the pictures that are whole, and says when they are lost', async () => {
    const photo = `data:image/png;base64,${'A'.repeat(400)}`; let p = await font(); p = setMeta(p, [at(p, 'A')], { image: { src: photo, x: 0, y: 0, w: 10, h: 10 } });
    p = setSource(p, { palettes: [['#000000FF']], notes: 'n', paletteInfo: { types: [1], labels: [], entries: [] } });
    const text = new TextDecoder().decode(encodeSaved(p, null)); expect(text).toContain('"@pic:');
    const got = readSaved(enc(text.replace('"notes":"n"', '"notes":n"'))); expect(got.lost).toEqual(['the font’s notes']);
    expect(got.data.meta.A.image.src).toBe(photo); expect(got.data.design.paletteInfo).toEqual(sourceOf(p).paletteInfo);
    const cut = readSaved(enc(text.replace('"notes":"n"', '"notes":n"').replace(/"pictures":\{/, '"pic":{'))); expect(cut.lost).toContain('the pictures behind letters'); expect(cut.data.meta.A.image.src).toBe('');
  });
});

describe('changes to a project', () => {
  it('a glyph with another name keeps its rulers, its kerning by height and the pairs still to be looked at', async () => {
    let p = await font(); p = setSource(p, { settings: { rulers: [{ id: 'r1', of: 'A' }, { id: 'r2', of: 'V' }], kernProposal: { pairs: [['A', 'V', -40]], total: 1, names: ['A', 'V'] } } }); p = setHeightKern(p, { step: 50, rows: [{ left: 'A', by: [1, 2, 3] }] });
    p = renameGlyph(p, at(p, 'A'), 'Alpha'); const { rulers, kernProposal } = sourceOf(p).settings;
    expect(rulers.map(r => r.of)).toEqual(['Alpha', 'V']); expect(kernProposal).toMatchObject({ pairs: [['Alpha', 'V', -40]], names: ['Alpha', 'V'] }); expect(heightKernOf(p).rows[0].left).toBe('Alpha');
  });
  it('an earlier version of a letter never makes it a part of itself', async () => {
    let p = await font(); const [A, V] = [at(p, 'A'), at(p, 'V')]; p = setOutline(p, A, { contours: [], components: [part(V)] }); const kept = keepVersion(p, A, 'Of parts');
    p = setOutline(kept.project, A, { contours: [box(0, 0, 100, 100)], components: [] }); p = setOutline(p, V, { contours: [], components: [part(A)] });
    p = restoreVersion(p, A, kept.id); expect(p.glyphs[A].components).toEqual([]);
  });
  it('a script gives smooth points back', async () => {
    let p = await font(); const A = at(p, 'A'); p = setOutline(p, A, { contours: [box(0, 0, 100, 100).map((q, i) => (i ? q : { ...q, smooth: true }))] });
    const r = runScript(p, "font.setContours('A', font.glyph('A').contours.map(c => c.map(q => ({ ...q, x: q.x + 1 }))));"); expect(r.error).toBe(null); expect(r.project.glyphs[A].contours[0][0]).toEqual({ x: 1, y: 0, on: true, smooth: true });
  });
  it('whole blocks are added only as far as a font has room', async () => {
    const p = await font(); const list = glyphListForCps(Array.from({ length: 70000 }, (_, i) => 0x20000 + i), p); expect(list.cut).toBe(true); expect(list.length + p.glyphs.length).toBe(65535);
  });
});

describe('a style made from a font', () => {
  it('a letter and a mark that share one record of a place each go their own way', () => {
    // one mark (5) and one base (3); the mark's record is led to the base's
    const [t] = variableMarkSubtables(new Map([[5, { cls: 0, at: [1, 1], inner: null }]]), new Map([[3, [{ at: [100, 500], inner: null }]]]), 1); const v = new DataView(t.buffer, t.byteOffset, t.byteLength);
    const [ma, ba] = [v.getUint16(8), v.getUint16(10)]; v.setUint16(ma + 4, ba + v.getUint16(ba + 2) - ma); const gpos = writeLayout('GPOS', ['latn'], [{ tag: 'mark', lookups: [0] }], [{ type: 4, flag: 0, subtables: [t] }]);
    const [was] = readFontAnchors(gpos); expect([was.marks.get(5).at, was.bases.get(3)[0]]).toEqual([[100, 500], [100, 500]]);
    const [now] = readFontAnchors(moveFontAnchors(gpos, (g, x, y) => [x + (g === 5 ? -20 : 20), y])); expect([now.marks.get(5).at, now.bases.get(3)[0]]).toEqual([[80, 500], [120, 500]]);
  });
});

describe('UFO', () => {
  const files = (p) => new Map(projectToUfo(p).files.map(f => [f.path, typeof f.data === 'string' ? enc(f.data) : f.data]));
  it('a part held by a point stands where it did, and a turned one keeps its angle', async () => {
    let p = await font(); const [A, V, B] = [at(p, 'A'), at(p, 'V'), at(p, 'B')]; p = setOutline(p, A, { contours: [], components: [part(V, { a: 0.7071, b: 0.7071, c: -0.7071, d: 0.7071 }), part(B, { match: [2, 0] })] });
    const { project: q } = await ufoToProject(files(p), deps); const same = (x, y) => x.flat().forEach((pt, i) => { expect(Math.abs(pt.x - y.flat()[i].x)).toBeLessThan(0.51); expect(Math.abs(pt.y - y.flat()[i].y)).toBeLessThan(0.51); });
    same(resolveContours(p, A), resolveContours(q, A)); expect(q.glyphs[A].components[0].a).toBeCloseTo(0.7071, 5);
  });
  it('a font whose own rule tables are damaged can be written, and made bolder', async () => {
    const whole = await font(); const p = await openProject(compileProject({ ...whole, raw: { ...whole.raw, GSUB: whole.raw.GSUB.slice(0, 20) } }, { forStorage: true }), { parseCff }); expect(p.damagedTables).toEqual(['GSUB']);
    const { files: out, notes } = projectToUfo(p); expect(notes[0]).toMatch(/GSUB could not be read/); expect(out.some(f => /GSUB/.test(f.path))).toBe(false);
    await loadPathOps(); const { project: bold } = await makeStyle(p, { weight: 700, italic: false }); expect(bold.glyphs[at(bold, 'B')].advance).toBeGreaterThan(p.glyphs[at(p, 'B')].advance); expect(compileProject(bold).byteLength).toBeGreaterThan(500);
  });
  it('has no signs XML does not allow', async () => { const p = await font(); expect(writeGlif(setMeta(p, [1], { note: 'a\u0003b\nc' }), 1)).toContain('<note>ab\nc</note>'); });
  it('kept versions find their parts again when another app put the glyphs in another order', async () => {
    let p = await font(); const [A, V] = [at(p, 'A'), at(p, 'V')]; p = setOutline(p, A, { contours: [], components: [part(V)] }); p = setOutline(keepVersion(p, A, 'v').project, A, { contours: [box(0, 0, 100, 100)], components: [] });
    const all = files(p); const lib = [...all.keys()].find(k => k.endsWith('lib.plist')); const text = new TextDecoder().decode(all.get(lib)); const i = text.indexOf('public.glyphOrder');
    all.set(lib, enc(text.slice(0, i) + text.slice(i).replace('<string>space</string>\n', '').replace('</array>', '<string>space</string>\n</array>'))); const { project: q } = await ufoToProject(all, deps); expect(at(q, 'V')).not.toBe(V);
    // …and the font's own rules, which go by number, are not taken for the glyphs that stand there now
    expect(q.raw.GSUB).toBe(undefined); expect(q.rules).toMatchObject([{ input: ['f', 'i'], output: 'f_i' }]);
    expect(q.glyphs[restoreVersion(q, at(q, 'A'), 'v1').glyphs[at(q, 'A')].components[0].glyph].name).toBe('V');
  });
});

describe('Glyphs and designspace', () => {
  const glyph = (n, u, w) => ({ glyphname: n, unicode: u, leftKerningGroup: n === 'odieresis' ? 'o' : n, layers: [{ layerId: 'm', width: '500', paths: [{ closed: '1', nodes: ['0 0 LINE', `${w} 0 LINE`, `${w} 400 LINE`] }] }] });
  it('a pair of 0 is an exception from its group', async () => {
    const { project: p } = await glyphsToProject({ familyName: 'T', unitsPerEm: '1000', fontMaster: [{ id: 'm', ascender: '800', descender: '-200' }], glyphs: [glyph('T', '0054', 400), glyph('o', '006F', 300), glyph('odieresis', '00F6', 300)], kerning: { m: { T: { '@MMK_R_o': '-80', odieresis: '0' } } } }, deps);
    expect(sourceOf(p).kerning).toEqual({ 'T|@kern2.o': -80, 'T|odieresis': 0 });
  });
  it('a file cut off in its data is refused at once', () => { expect(() => readOpenStep('({a = 1;}, <0fbd')).toThrow(/unfinished data/); });
  it('two sources with one style name are both kept', async () => {
    const ufo = (dir, w) => [['metainfo.plist', writePlist({ formatVersion: 3 })], ['fontinfo.plist', writePlist({ familyName: 'T', styleName: 'Regular', unitsPerEm: 1000, ascender: 800, descender: -200 })], ['glyphs/contents.plist', writePlist({ a: 'a.glif' })], ['glyphs/a.glif', `<glyph name="a" format="2"><advance width="${w + 50}"/><unicode hex="0061"/><outline><contour><point x="0" y="0" type="line"/><point x="${w}" y="0" type="line"/><point x="${w}" y="500" type="line"/></contour></outline></glyph>`]].map(([k, v]) => [`${dir}.ufo/${k}`, enc(v)]);
    const src = (f, x) => `<source filename="${f}.ufo" stylename="Regular"><location><dimension name="Width" xvalue="${x}"/></location></source>`;
    const all = new Map([...ufo('A', 400), ...ufo('B', 500), ['T.designspace', enc(`<designspace format="4.1"><axes><axis tag="wdth" name="Width" minimum="75" default="100" maximum="100"/></axes><sources>${src('A', 100)}${src('B', 75)}</sources></designspace>`)]]);
    const { project: p, notes } = await designspaceToProject(all, ufoToProject, deps); expect(sourceOf(p).masters.map(m => m.name)).toEqual(['Regular 2']); expect(notes.join()).not.toMatch(/left out/);
  });
});

describe('drawings from other programs', () => {
  it('a path that comes back to its start without Z has that point once', () => { expect(pathToContours('M0 0L10 0L10 10L0 0')[0]).toHaveLength(3); expect(pathToContours('M0 0L10 0L10 10L0 0M20 0L30 0L30 9Z').map(c => c.length)).toEqual([3, 3]); });
  const bytes = (parts) => Uint8Array.from(Buffer.concat(parts.map(x => (typeof x === 'string' ? Buffer.from(x, 'latin1') : Buffer.from(x)))));
  const obj = (n, o) => (Array.isArray(o) ? [`${n} 0 obj\n${o[0]} /Length ${o[1].length} >>\nstream\n`, o[1], '\nendstream\nendobj\n'] : [`${n} 0 obj\n${o}\nendobj\n`]);
  const pdf = (content, { page = '', res = '', more = [] } = {}) => bytes(['%PDF-1.5\n', ...obj(1, '<< /Type /Catalog /Pages 2 0 R >>'), ...obj(2, '<< /Type /Pages /Kids [3 0 R] /MediaBox [0 0 200 300] >>'), ...obj(3, `<< /Type /Page /Parent 2 0 R /Contents 4 0 R /Resources << ${res} >> ${page} >>`), ...obj(4, ['<<', Buffer.from(content)]), ...more]);
  const span = (c) => ['x', 'y'].flatMap(k => [Math.min(...c.map(q => q[k])), Math.max(...c.map(q => q[k]))]);
  it('a turned page of a PDF is upright', async () => {
    const [p] = await readPdf(pdf('10 20 30 40 re f', { page: '/Rotate 90' })); expect([p.width, p.height, p.turn]).toEqual([300, 200, 90]); expect(span(p.contours[0])).toEqual([20, 60, 10, 40]);
    const [q] = await readPdf(pdf('10 20 30 40 re f', { page: '/Rotate 270' })); expect(span(q.contours[0])).toEqual([240, 280, 160, 190]);
    const [r] = await readPdf(pdf('10 20 30 40 re f', { page: '/Rotate -180' })); expect([r.width, r.height]).toEqual([200, 300]); expect(span(r.contours[0])).toEqual([160, 190, 20, 60]);
  });
  it('an ink of its own, and Lab, are no white paper', async () => {
    const res = '/ColorSpace << /S [/Separation /Black /DeviceGray 9 0 R] /L [/Lab << >>] >>';
    const [p] = await readPdf(pdf('/S cs 1 scn 0 0 10 10 re f 0 scn 20 0 10 10 re f /L cs 20 0 0 scn 40 0 10 10 re f 100 0 0 scn 60 0 10 10 re f 1 g 80 0 9 9 re f', { res })); expect(p.contours.map(c => span(c)[0])).toEqual([0, 40]);
  });
  it('a file saved again shows its new state, also when its objects are packed', async () => {
    const pack = (n, x) => { const s = `<< /Type /Page /Contents ${x} 0 R >>`; const head = '3 0 '; return obj(n, [`<< /Type /ObjStm /N 1 /First ${head.length} /Filter /FlateDecode`, deflateSync(Buffer.from(head + s))]); };
    const more = [...obj(5, ['<<', Buffer.from('50 0 10 10 re f')]), ...obj(6, ['<<', Buffer.from('90 0 10 10 re f')]), ...pack(7, 5), ...pack(8, 6)];
    const [p] = await readPdf(pdf('0 0 10 10 re f', { more })); expect(span(p.contours[0])[0]).toBe(90);
  });
  it('a picture packed by its differences from left to right is read', async () => {
    const more = obj(5, ['<< /Subtype /Image /Width 3 /Height 1 /ColorSpace /DeviceGray /BitsPerComponent 8 /DecodeParms << /Predictor 2 /Columns 3 >> /Filter /FlateDecode', deflateSync(Buffer.from([10, 5, 5]))]);
    expect([...(await readPdf(pdf('/I Do', { res: '/XObject << /I 5 0 R >>', more })))[0].pictures[0].rgb].filter((_, i) => i % 3 === 0)).toEqual([10, 15, 20]);
  });
});
