import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { compileProject, openProject } from '../src/fontlab/engine/project.js';
import { createFont } from '../src/fontlab/engine/newFont.js';
import { writePlist, ufoToProject } from '../src/fontlab/engine/ufo.js';
import { readOpenStep, glyphsToProject, readDesignspace, designspaceToProject } from '../src/fontlab/engine/glyphsFile.js';
import { getName } from '../src/fontlab/engine/tables/name.js';
import { kernFor } from '../src/fontlab/engine/kerning.js';
import { mastersOf, masterGlyph } from '../src/fontlab/engine/masters.js';

const parseCff = (x) => opentype.parse(x);
const deps = { createFont, opentype, parseCff };

const G2 = `{
.appVersion = "1342";
copyright = "(c) Someone \\U2019s";
designer = "A Designer";
familyName = "Test Sans";
fontMaster = (
{
ascender = 750;
capHeight = 700;
descender = -250;
id = "M1";
weightValue = 100;
xHeight = 500;
},
{
ascender = 750;
capHeight = 700;
descender = -250;
id = "M2";
weight = Bold;
weightValue = 200;
xHeight = 500;
}
);
glyphs = (
{
glyphname = A;
rightKerningGroup = A;
leftKerningGroup = A;
layers = (
{
anchors = ({ name = top; position = "{300, 700}"; });
layerId = "M1";
paths = ({ closed = 1; nodes = ("0 0 LINE", "300 700 LINE", "600 0 LINE"); });
width = 600;
},
{
layerId = "M2";
paths = ({ closed = 1; nodes = ("0 0 LINE", "320 700 LINE", "660 0 LINE"); });
width = 660;
},
{
associatedMasterId = "M1";
layerId = "X9";
name = "[120]";
width = 600;
}
);
unicode = 0041;
},
{
glyphname = O;
leftKerningGroup = O;
rightKerningGroup = O;
layers = (
{
layerId = "M1";
paths = ({ closed = 1; nodes = ("500 300 OFFCURVE", "400 0 OFFCURVE", "300 0 CURVE SMOOTH", "200 0 OFFCURVE", "100 300 OFFCURVE", "100 350 CURVE SMOOTH", "100 400 OFFCURVE", "200 700 OFFCURVE", "300 700 CURVE SMOOTH", "400 700 OFFCURVE", "500 400 OFFCURVE", "500 350 CURVE SMOOTH"); });
width = 600;
}
);
unicode = 004F;
},
{
glyphname = V;
layers = ({ layerId = "M1"; paths = ({ closed = 1; nodes = ("0 700 LINE", "300 0 LINE", "600 700 LINE"); }); width = 600; });
unicode = 0056;
},
{
glyphname = acutecomb;
layers = ({ layerId = "M1"; anchors = ({ name = _top; position = "{0, 700}"; }); width = 0; });
unicode = 0301;
},
{
glyphname = Aacute;
layers = ({ layerId = "M1"; components = ({ name = A; }, { name = acutecomb; transform = "{1, 0, 0, 1, 300, 0}"; }); width = 600; });
unicode = 00C1;
},
{
glyphname = A.ss01;
export = 0;
layers = ({ layerId = "M1"; width = 600; });
}
);
classes = ({ name = Caps; code = "A O V"; });
features = ({ name = ss01; code = "sub A by A.ss01;"; });
kerning = {
M1 = {
"@MMK_L_A" = { "@MMK_R_O" = -30; V = -80; };
};
};
unitsPerEm = 1000;
versionMajor = 2;
versionMinor = 5;
}`;

const G3 = `{
.formatVersion = 3;
axes = ({ name = Weight; tag = wght; });
familyNames = ();
properties = (
{ key = familyNames; values = ({ language = dflt; value = "Three Serif"; }); },
{ key = designers; values = ({ language = dflt; value = "B"; }); }
);
fontMaster = (
{ axesValues = (400); id = m01; metricValues = ({ over = 16; pos = 800; }, { pos = 700; }, { pos = 480; }, { over = -16; }, { pos = -200; }); name = Regular; },
{ axesValues = (700); id = m02; metricValues = ({ pos = 800; }, { pos = 700; }, { pos = 480; }, {}, { pos = -200; }); name = Bold; }
);
glyphs = (
{
glyphname = H;
kernLeft = H;
kernRight = H;
layers = (
{ layerId = m01; shapes = ({ closed = 1; nodes = ((50,0,l),(50,700,l),(150,700,l),(150,0,l)); }); width = 600; },
{ layerId = m02; shapes = ({ closed = 1; nodes = ((40,0,l),(40,700,l),(200,700,l),(200,0,l)); }); width = 640; }
);
unicode = 72;
},
{
glyphname = Hbar;
layers = ({ layerId = m01; shapes = ({ ref = H; pos = (10,0); angle = 90; }); width = 600; });
unicode = 294;
},
{
glyphname = n;
layers = ({ layerId = m01; shapes = ({ closed = 0; nodes = ((0,0,l),(100,100,l)); }); width = 500; });
unicode = (110,1080);
}
);
kerningLTR = { m01 = { "@MMK_L_H" = { "@MMK_R_H" = 12; }; }; };
metrics = ({ type = ascender; }, { type = "cap height"; }, { type = "x-height"; }, { type = baseline; }, { type = descender; });
unitsPerEm = 1000;
}`;

describe('OpenStep property lists', () => {
  it('reads dictionaries, arrays, quoted and bare strings, escapes and comments', () => {
    const v = readOpenStep('{ a = 1; "b c" = ( x, "y\\"z", (1,2,l) ); /* note */ d = "\\U00e9\\012"; e = <0A0B>; }');
    expect(v).toEqual({ a: '1', 'b c': ['x', 'y"z', ['1', '2', 'l']], d: 'é\n', e: '0A0B' });
  });
});

describe('Glyphs files', () => {
  it('opens a Glyphs 2 file: outlines, components, metrics, names, kerning groups, features, anchors, masters', async () => {
    const { project: p, notes } = await glyphsToProject(G2, deps);
    expect(getName(p.names, 1)).toBe('Test Sans');
    expect(getName(p.names, 0)).toBe('(c) Someone ’s');
    expect(p.hhea.ascender).toBe(750);
    expect(p.os2.sCapHeight).toBe(700);
    const byName = (n) => p.glyphs.findIndex(g => g.name === n);
    const A = p.glyphs[byName('A')];
    expect(A.unicodes).toEqual([0x41]);
    expect(A.contours[0]).toHaveLength(3);
    const O = p.glyphs[byName('O')];
    expect(O.contours[0].filter(pt => pt.cubic)).toHaveLength(8);
    expect(O.contours[0].filter(pt => pt.smooth)).toHaveLength(4);
    const Aa = p.glyphs[byName('Aacute')];
    expect(Aa.components.map(c => [p.glyphs[c.glyph].name, c.dx])).toEqual([['A', 0], ['acutecomb', 300]]);
    expect(p.glyphs[byName('A.ss01')].meta?.noExport).toBe(true);
    expect(p.rules).toEqual([expect.objectContaining({ kind: 'sub', feature: 'ss01', input: ['A'], output: 'A.ss01' })]);
    expect(kernFor(p, 'A', 'O').value).toBe(-30);
    expect(kernFor(p, 'A', 'V').value).toBe(-80);
    expect(p.anchors[0]).toMatchObject({ name: 'top', marks: { acutecomb: [0, 700] }, bases: { A: [300, 700] } });
    // the Bold master, on the weight axis, with its own A
    const info = mastersOf(p);
    expect(info.masters.map(m => [m.name, m.location.wght])).toEqual([['Bold', 200]]);
    expect(masterGlyph(p, byName('A'), 'Bold').advance).toBe(660);
    expect(notes.join(' ')).toMatch(/1 brace or bracket layer/);
    // it compiles, and the kerning and the stylistic set work
    const bytes = compileProject(p);
    const font = opentype.parse(bytes instanceof ArrayBuffer ? bytes : bytes.slice().buffer);
    expect(font.charToGlyph('A').name).toBe('A');
  });

  it('opens a Glyphs 3 file: properties, metric values, shapes, decimal code points, rotated components', async () => {
    const { project: p, notes } = await glyphsToProject(G3, deps);
    expect(getName(p.names, 1)).toBe('Three Serif');
    expect(getName(p.names, 9)).toBe('B');
    expect(p.hhea.ascender).toBe(800);
    expect(p.os2.sxHeight).toBe(480);
    const byName = (n) => p.glyphs.findIndex(g => g.name === n);
    expect(p.glyphs[byName('n')].unicodes).toEqual([110, 1080]);
    const c = p.glyphs[byName('Hbar')].components[0];
    expect([c.a, c.b, c.c, c.d, c.dx]).toEqual([0, 1, -1, 0, 10]);
    expect(kernFor(p, 'H', 'H').value).toBe(12);
    expect(mastersOf(p).masters.map(m => [m.name, m.location.wght])).toEqual([['Bold', 700]]);
    expect(mastersOf(p).axes[0]).toMatchObject({ tag: 'wght', min: 400, default: 400, max: 700 });
    expect(notes.join(' ')).toMatch(/1 open path/);
    const re = await openProject(compileProject(p), { parseCff });
    expect(re.glyphs.length).toBe(p.glyphs.length);
  });
});

const enc = new TextEncoder();
const glif = (name, body) => `<?xml version="1.0" encoding="UTF-8"?>\n<glyph name="${name}" format="2">${body}</glyph>`;
const ufo = (folder, style, x) => [
  [`${folder}/metainfo.plist`, writePlist({ creator: 'org.example', formatVersion: 3 })],
  [`${folder}/fontinfo.plist`, writePlist({ familyName: 'DS', styleName: style, unitsPerEm: 1000, ascender: 750, descender: -250 })],
  [`${folder}/glyphs/contents.plist`, writePlist({ I: 'I_.glif' })],
  [`${folder}/glyphs/I_.glif`, glif('I', `<advance width="${300 + x}"/><unicode hex="0049"/><outline><contour><point x="100" y="0" type="line"/><point x="100" y="700" type="line"/><point x="${200 + x}" y="700" type="line"/><point x="${200 + x}" y="0" type="line"/></contour></outline>`)],
];

describe('Designspace', () => {
  const DS = `<?xml version="1.0"?>
<designspace format="4.1">
  <axes><axis tag="wght" name="Weight" minimum="100" default="400" maximum="900"><map input="100" output="20"/><map input="400" output="80"/><map input="900" output="200"/></axis></axes>
  <sources>
    <source filename="masters/DS-Light.ufo" stylename="Light"><location><dimension name="Weight" xvalue="20"/></location></source>
    <source filename="masters/DS-Regular.ufo" stylename="Regular"><info copy="1"/><location><dimension name="Weight" xvalue="80"/></location></source>
    <source filename="masters/DS-Black.ufo" stylename="Black"><location><dimension name="Weight" uservalue="900"/></location></source>
  </sources>
</designspace>`;
  it('reads axes, maps and sources', () => {
    const { axes, sources } = readDesignspace(DS);
    expect(axes[0]).toMatchObject({ tag: 'wght', default: 400, designDefault: 80 });
    expect(sources.map(s => [s.name, s.location.wght, s.copiesInfo])).toEqual([['Light', 20, false], ['Regular', 80, true], ['Black', 200, false]]);
  });
  it('opens the default source with the others as masters', async () => {
    const files = new Map([['Fam/fam.designspace', enc.encode(DS)], ...ufo('Fam/masters/DS-Light.ufo', 'Light', 0), ...ufo('Fam/masters/DS-Regular.ufo', 'Regular', 60), ...ufo('Fam/masters/DS-Black.ufo', 'Black', 200)].map(([k, v]) => [k, typeof v === 'string' ? enc.encode(v) : v]));
    const { project: p } = await designspaceToProject(files, ufoToProject, deps);
    expect(getName(p.names, 2)).toBe('Regular');
    const info = mastersOf(p);
    expect(info.mainName).toBe('Regular');
    expect(info.masters.map(m => [m.name, m.location.wght])).toEqual([['Light', 100], ['Black', 900]]);
    const I = p.glyphs.findIndex(g => g.name === 'I');
    expect(p.glyphs[I].advance).toBe(360);
    expect(masterGlyph(p, I, 'Black').advance).toBe(500);
    expect(info.axes[0]).toMatchObject({ min: 100, default: 400, max: 900 });
  });
});
