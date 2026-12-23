// Source files of other editors: UFO, Glyphs, designspace and SVG.
import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject, compileProject, resolveContours, glyphBounds } from '../src/fontlab/engine/project.js';
import * as E from '../src/fontlab/engine/edits.js';
import { createFont } from '../src/fontlab/engine/newFont.js';
import { projectToUfo, ufoToProject, writePlist } from '../src/fontlab/engine/ufo.js';
import { glyphsToProject, designspaceToProject } from '../src/fontlab/engine/glyphsFile.js';
import { mastersOf, masterGlyph, masterProjects, interpolateGlyph, buildFromMasters } from '../src/fontlab/engine/masters.js';
import { readFvar } from '../src/fontlab/engine/variable.js';
import { setSource, setMeta, metaOf, sourceOf } from '../src/fontlab/engine/source.js';
import { setKerning, kernFor } from '../src/fontlab/engine/kerning.js';
import { getName } from '../src/fontlab/engine/tables/name.js';
import { Writer } from '../src/fontlab/engine/binary.js';
import { writeLayout } from '../src/fontlab/engine/layoutMerge.js';
import { pathToContours, svgToContours } from '../src/fontlab/engine/svgImport.js';

const parseCff = (b) => opentype.parse(b);
const deps = { createFont, opentype, parseCff };
const font = () => openProject(makeTestFontBuffer(), { parseCff });
// the font with its own kerning: A V -80 in a 'kern' table
const kerned = async () => { const p = await font(); const w = new Writer(32); w.u16(0).u16(1).u16(0).u16(20).u16(1).u16(1).u16(6).u16(0).u16(0).u16(2).u16(3).i16(-80); return { ...p, raw: { ...p.raw, kern: w.toBytes() } }; };
const part = (glyph, o = {}) => ({ glyph, dx: 0, dy: 0, a: 1, b: 0, c: 0, d: 1, flags: 0, match: null, ...o });
const enc = new TextEncoder(); const dec = new TextDecoder();
const filesOf = (p) => new Map(projectToUfo(p).files.map(f => [f.path, typeof f.data === 'string' ? enc.encode(f.data) : f.data]));
const text = (files, end) => { const k = [...files.keys()].find(n => n.endsWith(end)); return k ? dec.decode(files.get(k)) : ''; };
const change = (files, end, fn) => { const k = [...files.keys()].find(n => n.endsWith(end)); return new Map(files).set(k, enc.encode(fn(dec.decode(files.get(k))))); };
const byName = (p, n) => p.glyphs.findIndex(g => g.name === n);
const [A, V, B, FI] = [2, 3, 4, 7];

const glif = (name, body) => `<?xml version="1.0" encoding="UTF-8"?>\n<glyph name="${name}" format="2">${body}</glyph>`;
const box = (x, y, w, h) => `<contour><point x="${x}" y="${y}" type="line"/><point x="${x}" y="${y + h}" type="line"/><point x="${x + w}" y="${y + h}" type="line"/><point x="${x + w}" y="${y}" type="line"/></contour>`;
const ufo = (folder, glyphs, { info = {}, kerning, groups, lib } = {}) => Object.entries({
  'metainfo.plist': writePlist({ creator: 'org.example', formatVersion: 3 }),
  'fontinfo.plist': writePlist({ familyName: 'DS', styleName: 'Regular', unitsPerEm: 1000, ascender: 750, descender: -250, ...info }),
  'glyphs/contents.plist': writePlist(Object.fromEntries(Object.keys(glyphs).map(n => [n, `${n}_.glif`]))),
  ...Object.fromEntries(Object.entries(glyphs).map(([n, body]) => [`glyphs/${n}_.glif`, glif(n, body)])),
  ...(kerning && { 'kerning.plist': writePlist(kerning) }), ...(groups && { 'groups.plist': writePlist(groups) }), ...(lib && { 'lib.plist': writePlist(lib) }),
}).map(([k, v]) => [`${folder}/${k}`, enc.encode(v)]);

describe('UFO', () => {
  it('brings source data, deleted places and kerning back', async () => {
    let p = setSource(await font(), { groups: { '@kern1.A': ['A', 'B'], '@caps': ['A', 'V'] }, guides: [{ y: 480, label: 'x' }] });
    p = setKerning(p, { '@kern1.A|V': -50 });
    p = setMeta(p, [V], { note: 'mine', noExport: true });
    p = E.clearGlyphs(p, [B]);
    const files = filesOf(p);
    expect(text(files, 'groups.plist')).toContain('public.kern1.A');
    expect(text(files, 'kerning.plist')).toContain('public.kern1.A');
    expect(text(files, 'fontinfo.plist')).toContain('guidelines');
    expect(text(files, 'lib.plist')).toContain('public.skipExportGlyphs');
    const { project: q } = await ufoToProject(files, deps);
    expect(q.glyphs.map(g => !!g.removed)).toEqual(p.glyphs.map(g => !!g.removed));
    expect(sourceOf(q).guides).toEqual([{ y: 480, label: 'x' }]);
    expect(sourceOf(q).kerning).toEqual({ '@kern1.A|V': -50 });
    expect(metaOf(q.glyphs[byName(q, 'V')])).toMatchObject({ note: 'mine', noExport: true });
  });
  it('writes a kerning value that replaces the font\'s, not their sum', async () => {
    const p = setKerning(await kerned(), { 'A|V': -30 });
    expect(text(filesOf(p), 'kerning.plist')).toMatch(/<integer>-30<\/integer>/);
  });
  it('uses kerning changed in another app', async () => {
    const mine = filesOf(await kerned());
    expect((await ufoToProject(mine, deps)).project.raw.kern).toBeDefined(); // unchanged: the table itself
    const { project: q, notes } = await ufoToProject(change(mine, 'kerning.plist', s => s.replace('-80', '-200')), deps);
    expect(kernFor(q, 'A', 'V').value).toBe(-200);
    expect(q.raw.kern).toBeUndefined();
    expect(notes.join(' ')).toMatch(/changed in another app/);
  });
  it('keeps outlines beside parts, leaves open paths out and works out what the font supports', async () => {
    const files = new Map(ufo('x.ufo', {
      A: `<advance width="600"/><unicode hex="0041"/><outline>${box(0, 0, 500, 700)}<contour><point x="0" y="0" type="move"/><point x="90" y="90" type="line"/></contour></outline>`,
      Aacute: `<advance width="600"/><unicode hex="00C1"/><outline>${box(200, 750, 100, 100)}<component base="A"/></outline>`,
    }, { info: { postscriptIsFixedPitch: true, openTypeNamePreferredFamilyName: 'DS Big' } }));
    const { project: p, notes } = await ufoToProject(files, deps);
    expect(p.glyphs[byName(p, 'A')].contours).toHaveLength(1);
    expect(resolveContours(p, byName(p, 'Aacute'))).toHaveLength(2);
    expect(glyphBounds(p, byName(p, 'Aacute'))).toMatchObject({ yMin: 0, yMax: 850 });
    expect(p.os2.ulUnicodeRange[0] & 1).toBe(1);
    expect(p.post.isFixedPitch).toBe(1);
    expect(getName(p.names, 16)).toBe('DS Big');
    expect(notes.join(' ')).toMatch(/1 open path .*left out/);
  });
  it('reads groups under older names as groups', async () => {
    const g = (x) => `<advance width="600"/><unicode hex="${x}"/><outline>${box(0, 0, 500, 700)}</outline>`;
    const { project: p } = await ufoToProject(new Map(ufo('x.ufo', { A: g('0041'), V: g('0056') }, { groups: { '@MMK_L_A': ['A'], '@MMK_R_V': ['V'] }, kerning: { '@MMK_L_A': { '@MMK_R_V': -70 } } })), deps);
    expect(sourceOf(p).kerning).toEqual({ '@kern1.A|@kern2.V': -70 });
    expect(kernFor(p, 'A', 'V').value).toBe(-70);
  });
  it('writes context rules, places left as they are, and says what it cannot write', async () => {
    const p = { ...await font(), rules: [
      { kind: 'ctx', feature: 'calt', backtrack: [['A']], input: [['f'], ['i']], lookahead: [], output: 'f_i', flag: 0 },
      { kind: 'cycle', feature: 'calt', input: ['A'], sets: [['A', 'V']] },
    ] };
    const files = filesOf(p); const fea = text(files, 'features.fea');
    expect(fea).toMatch(/sub \[?A\]? \[?f\]?' \[?i\]?' by f_i;/);
    expect(projectToUfo(p).notes.join(' ')).toMatch(/^1 rule from the Design page|1 rule from the Design page/);
    const chain = { type: 6, subtables: [new Uint8Array([0, 3, 0, 1, 0, 14, 0, 1, 0, 20, 0, 0, 0, 0, 0, 1, 0, 1, 0, 2, 0, 1, 0, 1, 0, 3])] }; // A before V, nothing done
    const g = { ...await font() }; g.raw = { ...g.raw, GSUB: writeLayout('GSUB', ['latn'], [{ tag: 'calt', lookups: [0] }], [chain]) };
    expect(text(filesOf(g), 'features.fea')).toMatch(/ignore sub/);
  });
  it('leaves parts out whose glyph was deleted', async () => {
    let p = E.setOutline(await font(), FI, { contours: [], components: [part(B), part(A)] });
    p = { ...p, glyphs: p.glyphs.map((g, i) => (i === A ? { ...g, removed: true } : g)) };
    expect(text(filesOf(p), 'f_i.glif')).not.toContain('base="A"');
  });
});

describe('designspace', () => {
  const I = (w, x) => `<advance width="${w}"/><unicode hex="0049"/><outline>${box(100, 0, x, 700)}</outline>`;
  const src = (file, name, at, extra = '') => `<source filename="${file}" stylename="${name}">${extra}<location><dimension name="Weight" xvalue="${at}"/></location></source>`;
  const DS = `<?xml version="1.0"?><designspace format="4.1"><axes><axis tag="wght" name="Weight" minimum="400" default="400" maximum="900"><map input="400" output="80"/><map input="700" output="100"/><map input="900" output="200"/></axis></axes>
    <rules><rule name="r"/></rules>
    <sources>${src('../masters/./R.ufo', 'Regular', 80)}${src('../masters/K.ufo', 'Black', 200, '<info copy="1"/>')}</sources>
    <instances><instance stylename="Bold"><location><dimension name="Weight" xvalue="100"/></location></instance></instances></designspace>`;
  it('starts from the default place, keeps the axis map and the named styles', async () => {
    const files = new Map([['Fam/ds/f.designspace', enc.encode(DS)], ...ufo('Fam/masters/R.ufo', { I: I(300, 100) }), ...ufo('Fam/masters/K.ufo', { I: I(420, 220) }, { kerning: { I: { I: -10 } } })]);
    const { project: p, notes } = await designspaceToProject(files, ufoToProject, deps);
    const info = mastersOf(p);
    expect([info.mainName, info.axes[0].min, info.axes[0].max]).toEqual(['Regular', 400, 900]);
    // 700 is design 100: a sixth of the way from 80 to 200
    expect(interpolateGlyph(p, byName(p, 'I'), { wght: 700 }).advance).toBe(320);
    const fvar = readFvar(buildFromMasters(p).project.raw.fvar);
    expect(fvar.instances.map(i => i.coords?.[0] ?? i.location?.wght)).toContain(700);
    expect(notes.join(' ')).toMatch(/1 rule that swaps glyphs/);
    expect(notes.join(' ')).toMatch(/kerning of the other master was left out/);
  });
});

describe('Glyphs files', () => {
  const layer = (id, w, body) => `{ layerId = ${id}; ${body} width = ${w}; }`;
  const node = (x) => `shapes = ({ closed = 1; nodes = ((50,0,l),(50,700,l),(${x},700,l),(${x},0,l)); });`;
  const G = `{ .formatVersion = 3; axes = ({ name = Weight; tag = wght; });
fontMaster = ({ axesValues = (400); id = m01; name = Regular; }, { axesValues = (700); id = m02; name = Bold; });
glyphs = (
{ glyphname = H; layers = (${layer('m01', 600, node(150))}, ${layer('m02', 640, node(200))}); unicode = 72; },
{ glyphname = space; layers = (${layer('m01', 200, '')}, ${layer('m02', 260, '')}); unicode = 32; },
{ glyphname = HH; layers = (${layer('m01', 1200, 'shapes = ({ ref = H; }, { ref = H; pos = (600,0); });')}, ${layer('m02', 1280, 'shapes = ({ ref = H; }, { ref = H; pos = (640,0); });')}); },
{ glyphname = lean; layers = (${layer('m01', 600, 'shapes = ({ ref = H; slant = (45,0); });')}, ${layer('m02', 640, 'shapes = ({ ref = H; slant = (45,0); });')}); }
);
unitsPerEm = 1000; familyName = G; }`;
  it('keep the parts and spaces of every master, and slanted parts', async () => {
    const { project: p } = await glyphsToProject(G, deps);
    expect(masterGlyph(p, byName(p, 'space'), 'Bold').advance).toBe(260);
    const bold = masterProjects(p)[1].glyphs[byName(p, 'HH')];
    expect([bold.advance, bold.components[1].dx]).toEqual([1280, 640]);
    expect(glyphBounds(p, byName(p, 'lean')).xMax).toBe(850);
  });
});

describe('SVG', () => {
  const svg = (body) => svgToContours(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${body}</svg>`);
  const R = '<rect width="10" height="10"/>';
  it('reads arc flags written without spaces', () => {
    const ends = (d) => pathToContours(d)[0].filter(q => q.on).map(q => [Math.round(q.x), Math.round(q.y)]);
    expect(ends('M0 0a10 10 0 0120 0L20 30z')).toEqual(ends('M0 0a10 10 0 0 1 20 0L20 30z'));
  });
  it('follows fill, display and visibility from groups and style', () => {
    expect(svg(`<g fill="none" stroke="#000">${R}</g>`)).toMatchObject({ contours: [], strokes: 1 });
    expect(svg('<g fill="none"><rect width="10" height="10" fill="red"/></g>').contours).toHaveLength(1);
    expect(svg(`<g style="display:none">${R}</g>${R}`).contours).toHaveLength(1);
    expect(svg('<rect style="fill: none" width="10" height="10"/>').contours).toHaveLength(0);
  });
  it('draws what <use> points to', () => {
    const { contours } = svg('<defs><rect id="a" width="10" height="10"/></defs><use href="#a" x="50"/><use xlink:href="#a"/>');
    expect(contours.map(c => Math.min(...c.map(q => q.x)))).toEqual([50, 0]);
  });
  it('closes tags with a prefix', () => {
    const { contours } = svgToContours('<svg:svg viewBox="0 0 9 9"><svg:g transform="translate(5 0)"><svg:rect width="1" height="1"/></svg:g><svg:rect width="1" height="1"/></svg:svg>');
    expect(contours.map(c => Math.min(...c.map(q => q.x)))).toEqual([5, 0]);
  });
});

it('a UFO still compiles to a font that opens', async () => {
  const { project } = await ufoToProject(filesOf(E.clearGlyphs(await font(), [B])), deps);
  expect((await openProject(compileProject(project), { parseCff })).glyphs).toHaveLength(8);
});
