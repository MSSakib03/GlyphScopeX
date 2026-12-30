import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject, compileProject } from '../src/fontlab/engine/project.js';
import { createFont } from '../src/fontlab/engine/newFont.js';
import { renameGlyph } from '../src/fontlab/engine/edits.js';
import { readPlist, writePlist, glyphFileName, readGlif, writeGlif, projectToUfo, ufoToProject, usableNames } from '../src/fontlab/engine/ufo.js';
import { getName } from '../src/fontlab/engine/tables/name.js';
import { getHarfBuzz } from '../src/utils/hb.js';

const parseCff = (x) => opentype.parse(x);
const open = (b) => openProject(b, { parseCff });
const enc = new TextEncoder();
const asMap = (files) => new Map(files.map(f => [f.path, typeof f.data === 'string' ? enc.encode(f.data) : f.data]));
const back = (files) => ufoToProject(asMap(files), { createFont, opentype, parseCff });
// glyph names, advances and offsets as HarfBuzz shapes the text
const shapeText = async (bytes, text, features = '') => {
  const hb = await getHarfBuzz();
  const font = new hb.Font(new hb.Face(new hb.Blob(bytes)));
  const buf = new hb.Buffer(); buf.addText(text); buf.guessSegmentProperties();
  hb.shape(font, buf, features ? [hb.Feature.fromString(features)] : undefined);
  const pos = buf.getGlyphPositions();
  return buf.getGlyphInfos().map((info, i) => ({ g: info.codepoint, ax: pos[i].xAdvance, dx: pos[i].xOffset, dy: pos[i].yOffset }));
};
const glif = (inner, name = 'a') => `<?xml version="1.0" encoding="UTF-8"?>\n<glyph name="${name}" format="2">\n${inner}\n</glyph>\n`;

describe('Font Lab: UFO', () => {
  it('reads and writes property lists', () => {
    const v = { familyName: 'A & B <x>', unitsPerEm: 1000, italicAngle: -12.5, list: [1, 'two', true], empty: {}, none: [] };
    expect(readPlist(writePlist(v))).toEqual(v);
  });

  it('names glyph files by the UFO 3 rules', () => {
    const taken = new Set();
    expect(glyphFileName('a', taken)).toBe('a.glif');
    expect(glyphFileName('A', taken)).toBe('A_.glif');
    expect(glyphFileName('A_', taken)).toBe('A__.glif');
    expect(glyphFileName('.notdef', taken)).toBe('_notdef.glif');
    expect(glyphFileName('con', taken)).toBe('_con.glif');
    expect(glyphFileName('a/b', taken)).toBe('a_b.glif');
    expect(glyphFileName('a', taken)).toBe('a000000000000001.glif');
  });

  it('reads cubic and quadratic contours, components, anchors and code points', () => {
    const g = readGlif(glif(`  <advance width="600"/>
  <unicode hex="0995"/>
  <anchor x="300" y="700" name="top"/>
  <outline>
    <contour>
      <point x="0" y="0" type="line"/>
      <point x="0" y="100"/><point x="100" y="200"/><point x="200" y="200" type="curve"/>
      <point x="300" y="100"/><point x="300" y="0" type="qcurve"/>
    </contour>
    <contour><point x="5" y="5" name="old"/></contour>
    <component base="b" xOffset="10" yScale="-1"/>
  </outline>`));
    expect(g.advance).toBe(600);
    expect(g.unicodes).toEqual([0x995]);
    expect(g.contours).toHaveLength(1);
    // turned to the TrueType direction, the first point staying first
    expect(g.contours[0].map(p => [p.x, p.y, p.on, !!p.cubic])).toEqual([[0, 0, true, false], [300, 0, true, false], [300, 100, false, false], [200, 200, true, false], [100, 200, false, true], [0, 100, false, true]]);
    expect(g.anchors).toEqual([{ name: 'top', x: 300, y: 700 }, { name: 'old', x: 5, y: 5 }]);
    expect(g.components).toEqual([{ base: 'b', a: 1, b: 0, c: 0, d: -1, dx: 10, dy: 0 }]);
  });

  it('writes glyphs that read back the same', async () => {
    const p = await open(makeTestFontBuffer());
    const gid = p.glyphs.findIndex(g => g.name === 'A');
    const g = readGlif(writeGlif(p, gid, [{ name: 'top', x: 300, y: 700 }]));
    expect(g.name).toBe('A');
    expect(g.advance).toBe(p.glyphs[gid].advance);
    expect(g.unicodes).toEqual([65]);
    expect(g.contours.map(c => c.map(({ x, y, on }) => [x, y, on]))).toEqual(p.glyphs[gid].contours.map(c => c.map(({ x, y, on }) => [x, y, on])));
  });

  it('writes a UFO and opens it again without loss: outlines, shaping, the project’s rules', async () => {
    let p = await open(makeTestFontBuffer());
    p = { ...p, rules: [{ kind: 'sub', feature: 'ss01', input: ['B'], output: 'A' }, { kind: 'kern', feature: 'kern', input: ['A', 'V'], value: -80 }] };
    const { folder, files } = projectToUfo(p);
    expect(folder).toBe('TestSans-Regular.ufo');
    const paths = files.map(f => f.path);
    ['metainfo.plist', 'fontinfo.plist', 'glyphs/contents.plist', 'glyphs/A_.glif', 'kerning.plist', 'features.fea', 'lib.plist', 'layercontents.plist'].forEach(x => expect(paths).toContain(`${folder}/${x}`));
    const fea = files.find(f => f.path.endsWith('features.fea')).data;
    expect(fea).toMatch(/sub f i by f_i;/);
    expect(fea).toMatch(/feature ss01 \{[\s\S]*sub B by A;/);
    const kern = readPlist(files.find(f => f.path.endsWith('kerning.plist')).data);
    expect(kern).toEqual({ A: { V: -80 } });

    const { project: q, notes } = await back(files);
    expect(notes).toEqual([]);
    expect(q.glyphs.map(g => [g.name, g.advance, g.unicodes])).toEqual(p.glyphs.map(g => [g.name, g.advance, g.unicodes]));
    expect(q.rules).toEqual(p.rules);
    expect(getName(q.names, 1)).toBe('Test Sans');
    const a = new Uint8Array(compileProject(p)); const b = new Uint8Array(compileProject(q));
    for (const text of ['AV fi', 'B']) {
      for (const features of ['', 'ss01']) expect(await shapeText(b, text, features)).toEqual(await shapeText(a, text, features));
    }
  });

  it('opens a UFO made elsewhere: kerning groups, anchors, simple feature code', async () => {
    const files = [
      { path: 'X.ufo/metainfo.plist', data: writePlist({ creator: 'org.example', formatVersion: 3 }) },
      { path: 'X.ufo/fontinfo.plist', data: writePlist({ familyName: 'Ext', styleName: 'Bold', unitsPerEm: 2048, ascender: 1600, descender: -448, openTypeOS2WeightClass: 700, copyright: 'C' }) },
      { path: 'X.ufo/layercontents.plist', data: writePlist([['public.default', 'glyphs']]) },
      { path: 'X.ufo/glyphs/contents.plist', data: writePlist({ A: 'A_.glif', O: 'O_.glif', V: 'V_.glif', acute: 'acute.glif', f: 'f.glif', i: 'i.glif', f_i: 'f_i.glif' }) },
      { path: 'X.ufo/glyphs/A_.glif', data: glif('<advance width="1200"/><unicode hex="0041"/><anchor x="600" y="1400" name="top"/><outline><contour><point x="0" y="0" type="line"/><point x="600" y="1400" type="line"/><point x="1200" y="0" type="line"/></contour></outline>', 'A') },
      { path: 'X.ufo/glyphs/O_.glif', data: glif('<advance width="1300"/><unicode hex="004F"/><outline><contour><point x="650" y="0" type="curve"/><point x="1000" y="0"/><point x="1250" y="300"/><point x="1250" y="700" type="curve"/><point x="1250" y="1100"/><point x="1000" y="1400"/><point x="650" y="1400" type="curve"/><point x="300" y="1400"/><point x="50" y="1100"/><point x="50" y="700" type="curve"/><point x="50" y="300"/><point x="300" y="0"/></contour></outline>', 'O') },
      { path: 'X.ufo/glyphs/V_.glif', data: glif('<advance width="1200"/><unicode hex="0056"/>', 'V') },
      { path: 'X.ufo/glyphs/acute.glif', data: glif('<advance width="0"/><unicode hex="0301"/><anchor x="0" y="1400" name="_top"/>', 'acute') },
      { path: 'X.ufo/glyphs/f.glif', data: glif('<advance width="600"/><unicode hex="0066"/>', 'f') },
      { path: 'X.ufo/glyphs/i.glif', data: glif('<advance width="500"/><unicode hex="0069"/>', 'i') },
      { path: 'X.ufo/glyphs/f_i.glif', data: glif('<advance width="1000"/><outline><component base="f"/><component base="i" xOffset="600"/></outline>', 'f_i') },
      { path: 'X.ufo/groups.plist', data: writePlist({ 'public.kern1.round': ['O'] }) },
      { path: 'X.ufo/kerning.plist', data: writePlist({ A: { V: -160 }, 'public.kern1.round': { V: -100 } }) },
      { path: 'X.ufo/features.fea', data: 'languagesystem DFLT dflt;\nfeature liga {\n  sub f i by f_i;\n  sub [f i]\' f by f;\n  rsub f i\' by f;\n} liga;\n' },
    ];
    const { project: p, notes } = await back(files);
    expect(p.upm).toBe(2048);
    expect(getName(p.names, 1)).toBe('Ext');
    expect(getName(p.names, 2)).toBe('Bold');
    expect(getName(p.names, 0)).toBe('C');
    expect(p.os2.usWeightClass).toBe(700);
    expect(p.glyphs[0].name).toBe('.notdef');
    const O = p.glyphs.find(g => g.name === 'O');
    expect(O.contours[0].filter(pt => pt.cubic)).toHaveLength(8);
    const fi = p.glyphs.find(g => g.name === 'f_i');
    expect(fi.components.map(c => [p.glyphs[c.glyph].name, c.dx])).toEqual([['f', 0], ['i', 600]]);
    expect(p.rules).toEqual([
      { kind: 'sub', feature: 'liga', input: ['f', 'i'], output: 'f_i' },
      { kind: 'ctx', feature: 'liga', backtrack: [], input: [['f', 'i']], lookahead: [['f']], output: 'f' },
    ]);
    expect(p.design.groups).toEqual({ '@kern1.round': ['O'] });
    expect(p.design.kerning).toEqual({ 'A|V': -160, '@kern1.round|V': -100 });
    expect(p.anchors).toEqual([{ id: 'u0', name: 'top', kind: 'base', marks: { acute: [0, 1400] }, bases: { A: [600, 1400] } }]);
    // (a reverse rule is no rule of the project: it is kept as a lookup of code, and none of the code is left out)
    expect(notes.join(' ')).not.toMatch(/feature code was left out/);
    expect(p.design.lookups.filter(l => l.items)).toEqual([{ name: 'liga_1', table: 'GSUB', uses: [{ feature: 'liga' }], items: [{ k: 'rev', back: [['f']], input: ['i'], look: [], to: ['f'] }] }]);
    const font = new Uint8Array(compileProject(p));
    const out = await shapeText(font, 'AV OV fi A\u0301');
    const id = (n) => p.glyphs.findIndex(g => g.name === n);
    expect(out.map(g => g.g)).toEqual(['A', 'V', '.notdef', 'O', 'V', '.notdef', 'f_i', '.notdef', 'A', 'acute'].map(id));
    expect(out[0].ax).toBe(1200 - 160);
    expect(out[3].ax).toBe(1300 - 100);
    expect(out[9].dx).toBe(600 - 1200);
  });

  it('gives glyphs names other apps can use', async () => {
    let p = await open(makeTestFontBuffer());
    p = renameGlyph(p, 4, '.notdef.4');
    p = renameGlyph(p, 7, 'f i');
    const { project: q, renamed } = usableNames(p);
    expect(renamed).toBe(2);
    expect(q.glyphs[4].name).toBe('uni0042');
    expect(q.glyphs[7].name).toBe('glyph7');
  });

  it('refuses a folder that is not a UFO', async () => {
    await expect(back([{ path: 'a/b.txt', data: 'x' }])).rejects.toThrow(/metainfo/);
  });
});
