// Sources of other editors (UFO, Glyphs, designspace, SVG): faults of the third hunt.
import { describe, it, expect, beforeAll } from 'vitest';
import * as opentype from 'opentype.js';
import { ufoToProject, projectToUfo, writePlist } from '../src/fontlab/engine/ufo.js';
import { glyphsToProject, designspaceToProject } from '../src/fontlab/engine/glyphsFile.js';
import { buildFromMasters } from '../src/fontlab/engine/masters.js';
import { createFont } from '../src/fontlab/engine/newFont.js';
import { compileProject } from '../src/fontlab/engine/project.js';
import { svgToContours } from '../src/fontlab/engine/svgImport.js';
import { getName } from '../src/fontlab/engine/tables/name.js';
import { readFvar } from '../src/fontlab/engine/variable.js';
import { getHarfBuzz, layoutLine } from '../src/utils/hb.js';

const deps = { createFont, opentype, parseCff: (b) => opentype.parse(b) };
const bytes = (s) => new TextEncoder().encode(s);
let hb;
beforeAll(async () => { hb = await getHarfBuzz(); });
const shape = (p, text, o) => layoutLine(hb, compileProject(p), text, { fontSize: p.upm, ...o }).glyphs.map(g => [p.glyphs[g.id].name, Math.round(g.x), Math.round(-g.y) || 0]);
const byName = (p, n) => p.glyphs.find(g => g.name === n);

const box = (x, y, w, h, more = '') => `<contour>${[[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(([a, b]) => `<point x="${a}" y="${b}" type="line"${more}/>`).join('')}</contour>`;
const anchor = (n, x, y) => `<anchor name="${n}" x="${x}" y="${y}"/>`;
const ufo = (glyphs, { fea = '', info = {}, lib = {}, extra = {}, dir = 'T' } = {}) => {
  const out = new Map(); const put = (k, v) => out.set(`${dir}.ufo/${k}`, bytes(v));
  put('metainfo.plist', writePlist({ creator: 'x', formatVersion: 3 }));
  put('fontinfo.plist', writePlist({ familyName: 'T', styleName: 'Regular', unitsPerEm: 1000, ascender: 800, descender: -200, ...info }));
  put('glyphs/contents.plist', writePlist(Object.fromEntries(glyphs.map(([n], i) => [n, `g${i}.glif`]))));
  glyphs.forEach(([n, u, w, body, marks = ''], i) => put(`glyphs/g${i}.glif`, `<glyph name="${n}" format="2"><advance width="${w}"/>${u ? `<unicode hex="${u}"/>` : ''}${marks}<outline>${body}</outline></glyph>`));
  put('lib.plist', writePlist({ 'public.glyphOrder': glyphs.map(g => g[0]), ...lib }));
  if (fea) put('features.fea', fea);
  Object.entries(extra).forEach(([k, v]) => out.set(k, bytes(v)));
  return out;
};
const LETTERS = [['a', '0061', 500, box(0, 0, 400, 500, ' smooth="yes"')], ['a.sc', '', 520, box(0, 0, 400, 400)], ['b', '0062', 500, box(0, 0, 300, 700)], ['b.sc', '', 530, box(0, 0, 300, 400)], ['i', '0069', 300, box(50, 0, 100, 500)], ['i.t', '', 310, box(50, 0, 110, 500)]];
const files = (p) => new Map(projectToUfo(p).files.map(f => [f.path, typeof f.data === 'string' ? bytes(f.data) : f.data]));

describe('UFO', () => {
  it('keeps a rule for one language in that language', async () => {
    const { project: p, notes } = await ufoToProject(ufo(LETTERS, { fea: 'feature locl { script latn; language TRK; sub i by i.t; } locl;' }), deps);
    expect(p.rules[0].lang).toBe('TRK'); expect(notes).toEqual([]);
    expect(shape(p, 'i')[0][0]).toBe('i'); expect(shape(p, 'i', { language: 'tr' })[0][0]).toBe('i.t');
  });
  it('reads classes, lookups, included files and kerning in feature code, and names what is left', async () => {
    const fea = '@lc = [a b]; @sc = [a.sc b.sc];\nlookup X { sub @lc by @sc; } X;\nfeature smcp { lookup X; } smcp;\ninclude(shared/kern.fea);\ninclude(none.fea);\nfeature mark { pos base a <anchor 1 2> mark @T; } mark;';
    const { project: p, notes } = await ufoToProject(ufo(LETTERS, { fea, extra: { 'shared/kern.fea': 'feature kern {\n pos a b -50;\n} kern;' } }), deps);
    expect(p.rules.map(r => [r.input, r.output])).toEqual([[['a'], 'a.sc'], [['b'], 'b.sc']]);
    expect(p.design.kerning).toEqual({ 'a|b': -50 });
    expect(notes).toHaveLength(1); expect(notes[0]).toMatch(/line 5: The file none\.fea is not here; line 6: Mark/);
  });
  it('keeps smooth points both ways', async () => {
    const { project: p } = await ufoToProject(ufo(LETTERS), deps);
    expect(byName(p, 'a').contours[0].every(q => q.smooth)).toBe(true);
    expect(byName((await ufoToProject(files(p), deps)).project, 'a').contours[0].every(q => q.smooth)).toBe(true);
  });
  it('reads entry and exit anchors as joins and writes them again', async () => {
    const g = [['beh', '0628', 650, box(50, 0, 500, 300)], ['beh.init', '', 400, box(0, 0, 400, 200), anchor('exit', 0, 40)], ['beh.fina', '', 600, box(0, 100, 600, 200), anchor('entry', 600, 150)]];
    const { project: p } = await ufoToProject(ufo(g, { fea: 'feature init { sub beh by beh.init; } init; feature fina { sub beh by beh.fina; } fina;' }), deps);
    expect(shape(p, 'بب')).toEqual([['beh.fina', 0, 0], ['beh.init', 600, 110]]);
    const glif = projectToUfo(p).files.find(f => /beh\.init\.glif$/.test(f.path)).data;
    expect(glif).toContain('<anchor x="0" y="40" name="exit"/>');
  });
  it('gives each letter of a ligature with numbered anchors its place', async () => {
    const g = [['f', '0066', 300, box(0, 0, 200, 700)], ['f_i', 'FB01', 600, box(0, 0, 500, 700), anchor('top_1', 100, 700) + anchor('top_2', 400, 600)], ['acutecomb', '0301', 0, box(-100, 550, 80, 100), anchor('_top', -60, 500)]];
    const { project: p, notes } = await ufoToProject(ufo(g), deps);
    expect(shape(p, '\uFB01\u0301')[1]).toEqual(['acutecomb', 460, 100]);
    expect(p.anchors[0].ligs.f_i).toEqual([[100, 700], [400, 600]]); expect(notes).toEqual([]);
  });
  it('reads variation sequences and the family class, and writes them', async () => {
    const { project: p } = await ufoToProject(ufo(LETTERS, { info: { openTypeOS2FamilyClass: [8, 2] }, lib: { 'public.unicodeVariationSequences': { FE00: { '0061': 'a.sc', '0062': 'b' } } } }), deps);
    expect(p.os2.sFamilyClass).toBe(0x802); expect(shape(p, 'a\uFE00')[0][0]).toBe('a.sc');
    const lib = new TextDecoder().decode(files(p).get('T-Regular.ufo/lib.plist'));
    expect(lib).toMatch(/unicodeVariationSequences[\s\S]*FE00[\s\S]*a\.sc/);
  });
  it('carries colours, pictures and formulas, and says where they are', async () => {
    const { project } = await ufoToProject(ufo(LETTERS), deps);
    const p = { ...project, raw: { ...project.raw, COLR: new Uint8Array([0, 1, 9]), CPAL: new Uint8Array([1]), 'SVG ': new Uint8Array([2]), MATH: new Uint8Array([3]) } };
    expect(projectToUfo(p).notes.join()).toMatch(/colours, pictures and formula data are kept/);
    const back = (await ufoToProject(files(p), deps)).project;
    expect(['COLR', 'CPAL', 'SVG ', 'MATH'].map(t => back.raw[t]?.at(-1))).toEqual([9, 1, 2, 3]);
  });
});

describe('Glyphs files', () => {
  const rect = (x, y, w, h) => `{closed = 1;nodes = ((${x},${y},l),(${x + w},${y},l),(${x + w},${y + h},l),(${x},${y + h},l));}`;
  const mark = (n, x, y) => `{name = ${n};pos = (${x},${y});}`;
  const layer = (id, w, shapes, anchors = '', more = '') => `{layerId = ${id};width = ${w};shapes = (${shapes});anchors = (${anchors});${more}}`;
  const glyph = (n, u, layers, more = '') => `{glyphname = "${n}";${u ? `unicode = ${u};` : ''}${more}layers = (${layers});}`;
  const doc = (glyphs, more = '', masters = '{id = m1;name = Regular;axesValues = (90);metricValues = ({pos = 800;},{pos = -200;});}') => `{.formatVersion = 3;familyName = T;axes = ({name = Weight;tag = wght;});fontMaster = (${masters});metrics = ({type = ascender;},{type = descender;});unitsPerEm = 1000;versionMajor = 1;versionMinor = 0;${more}glyphs = (${glyphs.join(',')});}`;
  const A = glyph('A', 65, layer('m1', 600, rect(50, 0, 400, 700), mark('top', 250, 700)));
  const two = '{id = m1;name = Regular;axesValues = (90);metricValues = ({pos = 800;},{pos = -200;});},{id = m2;name = Black;axesValues = (200);metricValues = ({pos = 800;},{pos = -200;});}';
  const both = glyph('A', 65, `${layer('m1', 600, rect(50, 0, 400, 700))},${layer('m2', 640, rect(50, 0, 440, 700))}`);

  it('hand the anchors of the parts on to a letter made of them', async () => {
    const marks = [glyph('macroncomb', 772, layer('m1', 300, rect(100, 550, 80, 60), `${mark('_top', 140, 500)},${mark('top', 140, 640)}`)), glyph('acutecomb', 769, layer('m1', 300, rect(100, 550, 80, 120), `${mark('_top', 140, 500)},${mark('top', 140, 700)}`))];
    const { project: p } = await glyphsToProject(doc([A, ...marks, glyph('Aacute', 193, layer('m1', 600, '{ref = A;},{pos = (110,200);ref = acutecomb;}')), glyph('Alpha', 913, layer('m1', 600, '{ref = A;}'))]), deps);
    expect(shape(p, '\u00C1\u0304')[1]).toEqual(['macroncomb', 110, 400]);
    expect(shape(p, '\u0391\u0304')[1]).toEqual(['macroncomb', 110, 200]);
  });
  it('bring line spacing, permissions, Panose, dates and names', async () => {
    const more = 'date = "2023-05-01 10:00:00 +0200";customParameters = ({name = typoAscender;value = 1000;},{name = winDescent;value = 350;},{name = hheaAscender;value = 1100;},{name = fsType;value = (2);},{name = panose;value = (2,0,5,3,0,0,0,0,0,0);},{name = Strange;value = 1;});properties = ({key = trademarks;values = ({language = dflt;value = TM;});},{key = descriptions;values = ({language = dflt;value = D;});},{key = familyNames;values = ({language = dflt;value = T;},{language = JAN;value = "\\U30C8";});},{key = postscriptFontName;value = "Tri-X";});';
    const { project: p, notes } = await glyphsToProject(doc([A], more), deps);
    expect([p.os2.sTypoAscender, p.os2.usWinDescent, p.hhea.ascender, p.os2.fsType, p.os2.panose[2]]).toEqual([1000, 350, 1100, 4, 5]);
    expect([getName(p.names, 6), getName(p.names, 7), getName(p.names, 10)]).toEqual(['Tri-X', 'TM', 'D']);
    expect(p.names.find(n => n.languageID === 0x411)?.value).toBe('ト');
    expect(new Date(p.head.created).toISOString()).toBe('2023-05-01T08:00:00.000Z');
    expect(notes).toEqual(['Custom parameters not used here: Strange.']);
  });
  it.each([
    ['the styles', '', [100, 400, 700, 900]],
    ['the axis mappings', 'customParameters = ({name = "Axis Mappings";value = {wght = {200 = 40;400 = 90;800 = 200;};};});', [200, 400, 618.182, 800]],
  ])('have the weights of %s', async (_, more, weights) => {
    const styles = 'instances = ({axesValues = (40);name = Thin;weightClass = 100;},{axesValues = (90);name = Regular;},{axesValues = (150);name = Bold;weightClass = 700;},{axesValues = (200);name = Black;weightClass = 900;});';
    const { project: p, notes } = await glyphsToProject(doc([both], styles + more, two), deps);
    expect(p.design.styles.map(s => s.location.wght)).toEqual(weights);
    expect(notes.join()).toMatch(/Thin: this style lies outside/);
    const { axes, instances } = readFvar(buildFromMasters(p).project.raw.fvar);
    expect([axes[0].default, axes[0].max, instances.length]).toEqual([400, weights[3], 3]);
  });
  it('draw smart parts at their settings and name what they miss', async () => {
    const part = glyph('_part.stem', '', `${layer('m1', 200, rect(0, 0, 100, 500), '', 'partSelection = {Height = 1;};')},{associatedMasterId = m1;layerId = hi;partSelection = {Height = 2;};width = 200;shapes = (${rect(0, 0, 100, 900)});}`, 'partsSettings = ({bottomValue = 0;name = Height;topValue = 100;});');
    const l = (n, u, h) => glyph(n, u, layer('m1', 200, `{piece = {Height = ${h};};ref = _part.stem;}`));
    const backup = glyph('B', 66, `${layer('m1', 200, rect(0, 0, 100, 500), '', 'hints = ({name = _corner.x;originNode = (0,0);type = Corner;});')},{associatedMasterId = m1;layerId = b1;name = "14 Mar 23, 10:22";width = 1;shapes = ();},{associatedMasterId = m1;attr = {coordinates = (140);};layerId = b2;width = 1;shapes = ();}`);
    const { project: p, notes } = await glyphsToProject(doc([part, l('l', 108, 100), l('t', 116, 50), l('i', 105, 0), backup]), deps);
    const top = (n) => Math.max(...byName(p, n).contours.flat().map(q => q.y));
    expect([top('l'), top('t'), byName(p, 'i').components.length]).toEqual([900, 700, 1]);
    expect(notes).toEqual(['1 brace or bracket layer left out.', expect.stringMatching(/^1 glyph misses its corner.*\(B\)/)]);
  });
});

describe('designspace', () => {
  it('names the glyphs one of its UFOs does not have', async () => {
    const all = new Map([...ufo(LETTERS, { dir: 'Light' }), ...ufo(LETTERS.slice(0, 1), { dir: 'Bold' })]);
    const source = (f, v) => `<source filename="${f}.ufo" stylename="${f}"><location><dimension name="Weight" xvalue="${v}"/></location></source>`;
    all.set('T.designspace', bytes(`<designspace><axes><axis tag="wght" name="Weight" minimum="300" default="300" maximum="700"/></axes><sources>${source('Light', 300)}${source('Bold', 700)}</sources></designspace>`));
    expect((await designspaceToProject(all, ufoToProject, deps)).notes.join()).toMatch(/Bold: 5 glyphs are not in its UFO and stay as in the main master \(a\.sc, b/);
  });
});

describe('SVG drawings', () => {
  const svg = (body, attrs = 'viewBox="0 0 24 24"') => svgToContours(`<svg ${attrs}>${body}</svg>`);
  const size = (r) => { const xs = r.contours.flat().map(p => p.x); return [Math.min(...xs), Math.max(...xs)].map(x => Math.round(x * 10) / 10); };
  const letter = '<path d="M4 4h4v16H4z"/>';
  it('look up the styles of classes', () => {
    const ring = svg('<style><![CDATA[.a,.cls-1{fill:none;stroke:#000}.h{display:none}#x{fill:none}]]></style><circle class="cls-1" cx="12" cy="12" r="10"/><path class="h" d="M0 0h9v9z"/>');
    expect([ring.contours.length, ring.strokes]).toEqual([0, 1]);
    expect(svg('<style>.a{fill:none}</style><path class="a" style="fill:red" d="M0 0h9v9z"/>').contours).toHaveLength(1);
  });
  it.each(['<rect width="24" height="24" fill="white"/>', '<path d="M0 0h24v24H0z" fill="#FFF"/>', '<rect width="100%" height="100%" fill="rgb(250,250,250)"/>'])('leave the paper behind %s', (paper) => {
    const r = svg(paper + letter); expect([r.contours.length, r.background]).toEqual([1, true]);
  });
  it('keep a dark ground with a light letter, and a white drawing alone', () => {
    expect(svg('<rect width="24" height="24"/><path fill="white" d="M4 4h4v16H4z"/>').contours).toHaveLength(2);
    expect(svg('<rect width="24" height="24" fill="white"/>').contours).toHaveLength(1);
  });
  it.each(['fill="transparent"', 'fill-opacity="0"', 'opacity="0"', 'fill="rgba(0,0,0,0)"', 'fill="#0000"'])('leave out what cannot be seen: %s', (look) => {
    expect(svg(`<path d="M0 0h24v24H0z" ${look}/>${letter}`).contours).toHaveLength(1);
  });
  it('read sizes with units', () => {
    expect(size(svg('<rect width="50%" height="50%"/>'))).toEqual([0, 12]);
    expect(size(svg('<rect width="1in" height="10mm"/>'))).toEqual([0, 96]);
    expect(Math.round(svg(letter, 'width="100mm" height="100mm"').viewBox.w)).toBe(378);
    expect(svg(letter, 'width="100%" height="100%"').viewBox).toBe(null);
  });
  it('stop at the first fault of a path', () => {
    const { contours } = svg('<path d="M60 60H90V90H60L"/>');
    expect(contours).toEqual([[[60, 60], [90, 60], [90, 90], [60, 90]].map(([x, y]) => ({ x, y, on: true }))]);
    expect(svg('<path d="M0 0L9 0L9 9L5"/>').contours[0]).toHaveLength(3);
  });
});
