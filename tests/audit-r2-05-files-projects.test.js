// Files and projects, second round. A drawing brought in shows what the drawing program showed; what is opened is the file that was chosen.
import { beforeAll, describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { compileProject, openProject } from '../src/fontlab/engine/project.js';
import { svgToContours } from '../src/fontlab/engine/svgImport.js';
import { importDrawing, renameGlyph, setOutline } from '../src/fontlab/engine/edits.js';
import { setMeta, setSource } from '../src/fontlab/engine/source.js';
import { keepVersion, restoreVersion } from '../src/fontlab/engine/versions.js';
import { setLayerPaint, splitIntoColorLayers } from '../src/fontlab/engine/color.js';
import { readSfnt } from '../src/fontlab/engine/sfnt.js';
import { readPdf } from '../src/fontlab/engine/pdfRead.js';
import { asLines, pointInPolygon, signedArea } from '../src/fontlab/engine/outline.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { projectToUfo, readGlif, ufoToProject } from '../src/fontlab/engine/ufo.js';
import { addLayer, layersOf, onGlyph } from '../src/fontlab/engine/layers.js';
import { createFont } from '../src/fontlab/engine/newFont.js';
import { setNames } from '../src/fontlab/engine/edits.js';
import { getName } from '../src/fontlab/engine/tables/name.js';
import { fitSvgToFont } from '../src/studio/toolHelpers.js';
import { renameMaster } from '../src/studio/masterTools.js';
import { sameFile } from '../src/studio/useProjectDoc.js';

const parseCff = (b) => opentype.parse(b);
const font = () => openProject(makeTestFontBuffer(), { parseCff });
/** Whether there is ink at a place of outlines as a font fills them (non-zero). */
const inkAt = (contours, x, y) => contours.reduce((n, c) => n + (pointInPolygon(x, y, asLines(c)) ? Math.sign(signedArea(c)) : 0), 0) !== 0;

describe('shapes painted one over another (05-26)', () => {
  beforeAll(() => loadPathOps());
  const svg = (body) => svgToContours(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${body}</svg>`).contours;
  /** The ink of a drawing once it is in the font, asked at places of the drawing. */
  const inked = async (body, ...places) => {
    const p = await font(); const mark = '<path d="M0 0h1v1h-1zM99 99h1v1h-1z"/>'; const g = fitSvgToFont(p, svg(body + mark), { left: 0 }); const ys = g.flat().map(q => q.y); const k = (Math.max(...ys) - Math.min(...ys)) / 100;
    return places.map(([x, y]) => inkAt(g, x * k, (100 - y) * k));
  };
  it('two shapes of one colour are one, however they lie', async () => {
    const square = '<rect x="10" y="10" width="60" height="60"/>';
    expect(await inked(`${square}<rect x="30" y="30" width="20" height="20"/>`, [40, 40], [20, 20], [80, 80])).toEqual([true, true, false]);
    expect(await inked(`${square}<rect x="30" y="30" width="20" height="20" fill="#000"/><circle cx="40" cy="40" r="5" style="fill:rgb(0,0,0)"/>`, [40, 40], [32, 32])).toEqual([true, true]);
    expect(await inked(`<rect x="30" y="30" width="20" height="20"/>${square}`, [40, 40])).toEqual([true]); // the small one first
    expect(svg(`${square}<rect x="30" y="30" width="20" height="20"/>`)).toHaveLength(1);
  });
  it('white on black is a hole still, and black on that is ink', async () => {
    const body = '<rect x="10" y="10" width="80" height="80"/><rect x="20" y="20" width="60" height="60" fill="#fff"/><rect x="40" y="40" width="20" height="20"/>';
    expect(await inked(body, [15, 50], [30, 50], [50, 50])).toEqual([true, false, true]);
    expect(await inked(body.replace('x="40" y="40" width="20" height="20"', 'x="15" y="15" width="70" height="70"'), [30, 50], [50, 50])).toEqual([true, true]); // the white is painted over
  });
  it('a bar over a ring, inside it, stays whole, and so does a dot that fills a counter', async () => {
    const ring = '<path fill-rule="evenodd" d="M10 10h80v80h-80zM30 30h40v40h-40z"/>';
    expect(await inked(`${ring}<rect x="20" y="45" width="60" height="10"/>`, [25, 50], [50, 50], [75, 50], [50, 35], [15, 50])).toEqual([true, true, true, false, true]);
    expect(await inked(`${ring}<rect x="25" y="25" width="50" height="50"/>`, [50, 50], [28, 28])).toEqual([true, true]);
  });
  it('goes by the fill rule within a path', async () => {
    const d = 'M10 10h60v60h-60zM30 30h20v20h-20z'; // both run the same way round
    expect(await inked(`<path d="${d}"/>`, [40, 40])).toEqual([true]);
    expect(await inked(`<path fill-rule="evenodd" d="${d}"/>`, [40, 40])).toEqual([false]);
    expect(await inked(`<g style="fill-rule:evenodd"><path d="${d}"/></g>`, [40, 40])).toEqual([false]);
    expect(await inked('<path d="M10 10h60v60h-60zM30 30v20h20v-20z"/>', [40, 40])).toEqual([false]);
  });
  it('leaves the curves of shapes that do not meet as they were drawn, and stays the same in the set of a new font', async () => {
    const [ring, hole] = svg('<circle cx="50" cy="50" r="40"/><circle cx="50" cy="50" r="20" fill="white"/>'); expect([ring.length, hole.length]).toEqual([12, 12]); expect(Math.sign(signedArea(ring))).toBe(-Math.sign(signedArea(hole)));
    const p = await font(); const gid = 1; const q = importDrawing(p, gid, svg('<rect x="10" y="10" width="60" height="60"/><rect x="30" y="30" width="20" height="20"/>')); expect(q.glyphs[gid].contours).toHaveLength(1);
  });
  it('a white sheet behind a drawing with white in it is left out', async () => {
    const r = svgToContours('<svg viewBox="0 0 100 100"><rect width="100" height="100" fill="#fff"/><circle cx="50" cy="50" r="40"/><circle cx="50" cy="50" r="20" fill="#fff"/><rect x="45" y="0" width="10" height="100" fill="#fff"/></svg>');
    expect(r.background).toBe(true); expect([[20, 50], [50, 50], [50, 15], [5, 5]].map(([x, y]) => inkAt(r.contours, x, y))).toEqual([true, false, false, false]);
  });
});

describe('a PDF page is what it shows', () => {
  const pdf = (content, res = '') => { const o = (n, body) => `${n} 0 obj\n${body}\nendobj\n`; return new TextEncoder().encode(`%PDF-1.5\n${o(1, '<< /Type /Catalog /Pages 2 0 R >>')}${o(2, '<< /Type /Pages /Kids [3 0 R] /MediaBox [0 0 100 100] >>')}${o(3, `<< /Type /Page /Parent 2 0 R /Contents 4 0 R /Resources << ${res} >> >>`)}${o(4, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`)}`); };
  const ink = async (content, places, res) => { const [p] = await readPdf(pdf(content, res)); return places.map(([x, y]) => inkAt(p.contours, x, 100 - y)); };
  it('white on black is a hole, black on black is not', async () => {
    expect(await ink('0 g 10 10 60 60 re f 1 g 30 30 20 20 re f', [[40, 40], [20, 20]])).toEqual([false, true]);
    expect(await ink('0 g 10 10 60 60 re f 30 30 20 20 re f', [[40, 40], [20, 20]])).toEqual([true, true]);
    expect(await ink('0 g 10 10 60 60 re f 1 g 40 40 50 50 re f', [[60, 60], [20, 20], [80, 80]])).toEqual([false, true, false]); // over the edge: only what is painted over goes
  });
  it('a page with both fill rules keeps each', async () => {
    expect(await ink('0 g 10 10 30 30 re 20 20 10 10 re f* 60 10 30 30 re 70 20 10 10 re f', [[25, 25], [75, 25]])).toEqual([false, true]);
  });
  it('white that a window cuts off, or that shines through, hides nothing', async () => {
    expect(await ink('0 g 10 10 60 60 re f q 80 80 10 10 re W n 1 g 30 30 20 20 re f Q', [[40, 40]])).toEqual([true]);
    expect(await ink('0 g 10 10 60 60 re f /G gs 1 g 30 30 20 20 re f', [[40, 40]], '/ExtGState << /G << /ca 0.2 >> >>')).toEqual([true]);
  });
});

describe('pictures in a PDF', () => {
  const jpeg = (parts) => String.fromCharCode(0xFF, 0xD8, 0xFF, 0xE0, 0, 4, 1, 2, 0xFF, 0xC0, 0, 8 + parts * 3, 8, 0, 2, 0, 2, parts, ...Array(parts * 3).fill(1), 0xFF, 0xDA);
  const page = async (parts, extra = '') => {
    const o = (n, body) => `${n} 0 obj\n${body}\nendobj\n`; const j = jpeg(parts);
    const text = `%PDF-1.5\n${o(1, '<< /Type /Catalog /Pages 2 0 R >>')}${o(2, '<< /Type /Pages /Kids [3 0 R] /MediaBox [0 0 100 100] >>')}${o(3, '<< /Type /Page /Parent 2 0 R /Contents 4 0 R /Resources << /XObject << /I 5 0 R >> >> >>')}${o(4, '<< /Length 5 >>\nstream\n/I Do\nendstream')}${o(5, `<< /Subtype /Image /Width 2 /Height 2 /Filter /DCTDecode ${extra} /Length ${j.length} >>\nstream\n${j}\nendstream`)}`;
    return (await readPdf(Uint8Array.from(text, c => c.charCodeAt(0))))[0];
  };
  it('a JPEG in CMYK that a browser would show all black is said to be unreadable, one written upside down is taken', async () => {
    expect(await page(4)).toMatchObject({ pictures: [], unread: 1 });
    const turned = await page(4, '/Decode [1 0 1 0 1 0 1 0]'); expect(turned.pictures).toHaveLength(1); expect(turned.pictures[0].negative).toBeUndefined();
    expect((await page(3)).pictures[0].negative).toBeUndefined(); expect((await page(1, '/Decode [1 0]')).pictures[0].negative).toBe(true);
  });
});

describe('names that change', () => {
  const sq = (a, b) => [[{ x: a, y: 0, on: true }, { x: a, y: b, on: true }, { x: b, y: b, on: true }, { x: b, y: 0, on: true }]];
  it('a version kept before a master got another name still has the drawing of that master', async () => {
    let p = await font(); p = setSource(p, { mainMaster: 'Regular', axes: [{ tag: 'wght', name: 'Weight', min: 400, default: 400, max: 700 }], masters: [{ name: 'Bold', location: { wght: 700 } }] });
    p = setMeta(setOutline(p, 1, { contours: sq(0, 100), components: [] }), [1], { masters: { Bold: { contours: sq(0, 180), advance: 500 } } });
    const kept = keepVersion(p, 1, 'Before'); p = renameMaster(kept.project, 'Bold', 'Heavy');
    p = setOutline(p, 1, { contours: sq(10, 90) }); p = setMeta(p, [1], { masters: undefined });
    const q = restoreVersion(p, 1, kept.id); expect(Object.keys(q.glyphs[1].meta.masters)).toEqual(['Heavy']); expect(q.glyphs[1].meta.masters.Heavy.contours[0][2].x).toBe(180);
  });
  it('strokes that rest under an effect, sleep or are kept in a version go by the new name of the letter they use', async () => {
    let p = await font(); const old = p.glyphs[2].name; const item = { id: 's1', kind: 'part', part: old, brush: { motif: `glyph:${old}` }, at: [[1, 2, 3]] }; const other = { id: 's2', kind: 'stroke' };
    p = setMeta(p, [1], { asleep: [item, other], layers: [{ id: 'i1', kind: 'ink', n: 1, fx: { weight: 1, round: 0, slant: 0, from: {}, live: [item] } }, { id: 'k1', kind: 'sketch', live: [item] }], versions: [{ id: 'v1', name: 'V', at: 1, advance: 5, contours: [], meta: { live: [item] } }, { id: 'v2', name: 'W', at: 1, advance: 5, contours: [] }] });
    const q = renameGlyph(p, 2, 'fresh'); const m = q.glyphs[1].meta; const now = { part: 'fresh', brush: { motif: 'glyph:fresh' } };
    [m.asleep[0], m.layers[0].fx.live[0], m.layers[1].live[0], m.versions[0].meta.live[0]].forEach(it => expect(it).toMatchObject(now)); expect(m.asleep[1]).toBe(other); expect(m.versions[1]).toBe(p.glyphs[1].meta.versions[1]);
    expect(renameGlyph(p, 3, 'else').glyphs[1]).toBe(p.glyphs[1]);
  });
});

describe('a colour letter of very many layers', () => {
  it('keeps them all when one of them has a gradient', async () => {
    const n = 300; let p = await font(); const dot = (i) => { const x = (i % 30) * 20; const y = Math.floor(i / 30) * 20; return [{ x, y, on: true }, { x, y: y + 10, on: true }, { x: x + 10, y: y + 10, on: true }, { x: x + 10, y, on: true }]; };
    p = splitIntoColorLayers(setOutline(p, 1, { contours: Array.from({ length: n }, (_, i) => dot(i)), components: [] }), 1).project; p = setLayerPaint(p, 1, null, { type: 'linear', to: 1, angle: 90 }, 0);
    // the layers as an app that draws gradients goes through them: PaintColrLayers (format 1) can point at more of its kind
    const t = readSfnt(compileProject(p)).tables.get('COLR'); const d = new DataView(t.buffer, t.byteOffset, t.byteLength); const base = d.getUint32(14); const list = d.getUint32(18);
    const drawn = (at) => (d.getUint8(at) === 1 ? Array.from({ length: d.getUint8(at + 1) }, (_, i) => drawn(list + d.getUint32(list + 4 + 4 * (d.getUint32(at + 2) + i)))).flat() : [d.getUint16(at + 4)]);
    const seen = drawn(base + d.getUint32(base + 6)); expect([seen.length, new Set(seen).size]).toEqual([n, n]);
  });
});

describe('the font that was chosen', () => {
  it('is known by what is in it: one made again has the name and often the size of the one before', () => {
    const a = new Uint8Array([1, 2, 3, 4]).buffer; expect(sameFile(a, new Uint8Array([1, 2, 3, 4]).buffer)).toBe(true); expect(sameFile(a, new Uint8Array([1, 2, 9, 4]).buffer)).toBe(false); expect(sameFile(null, a)).toBe(true);
  });
});

describe('a UFO', () => {
  const box = (x, y, w, h) => [{ x, y, on: true }, { x, y: y + h, on: true }, { x: x + w, y: y + h, on: true }, { x: x + w, y, on: true }]; const enc = new TextEncoder();
  const filesOf = (p) => new Map(projectToUfo(p).files.map(f => [f.path, typeof f.data === 'string' ? enc.encode(f.data) : f.data])); const back = async (files) => (await ufoToProject(files, { createFont, opentype, parseCff })).project;
  it('shows other apps what the font has of a letter in layers, and brings the layers back here', async () => {
    await loadPathOps(); let p = setOutline(await font(), 1, { contours: [box(0, 0, 400, 400)], components: [] });
    p = onGlyph(p, 1, g => addLayer(addLayer(g, { name: 'Hole', contours: [box(100, 100, 200, 200)], mode: 'cut' }), { name: 'Try', contours: [box(600, 0, 50, 50)], out: false }));
    const files = filesOf(p); const path = [...files.keys()].find(k => k.endsWith('.glif') && readGlif(new TextDecoder().decode(files.get(k))).name === p.glyphs[1].name); const text = new TextDecoder().decode(files.get(path)); const seen = readGlif(text).contours;
    expect([[50, 50], [200, 200], [620, 20]].map(([x, y]) => inkAt(seen, x, y))).toEqual([true, false, false]);
    const q = await back(files); expect(layersOf(q.glyphs[1])).toEqual(layersOf(p.glyphs[1])); expect(q.glyphs[1].contours).toEqual(p.glyphs[1].contours);
    // drawn on in another app: that drawing counts
    files.set(path, enc.encode(text.replace(/x="400"/g, 'x="420"'))); const r = (await back(files)).glyphs[1]; expect(Math.max(...r.contours.flat().map(o => o.x))).toBe(420); expect(layersOf(r).filter(l => l.kind === 'ink')).toHaveLength(1);
  });
  it('keeps a full name and a style name of the font’s own', async () => {
    const p = setNames(await font(), { 2: 'Book', 4: 'Test Font the Book' }); const q = await back(filesOf(p)); expect([getName(q.names, 2), getName(q.names, 4)]).toEqual(['Book', 'Test Font the Book']);
  });
});
