import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { compileProject, openProject } from '../src/fontlab/engine/project.js';
import { createFont } from '../src/fontlab/engine/newFont.js';
import { readSfnt } from '../src/fontlab/engine/sfnt.js';
import { renameGlyph, setOutline } from '../src/fontlab/engine/edits.js';
import { projectToUfo, ufoToProject } from '../src/fontlab/engine/ufo.js';
import {
  normColor, cssColor, palettesOf, colorLayersOf, addColorLayer, splitIntoColorLayers, addShadowLayer, moveColorLayer,
  readColrV0, readCpal, hasColorGlyphs, colorDrawing, addPaletteColor, FOREGROUND,
} from '../src/fontlab/engine/color.js';

const parseCff = (x) => opentype.parse(x);
const deps = { createFont, opentype, parseCff };
const sq = (x, y, s) => [{ x, y, on: true }, { x, y: y + s, on: true }, { x: x + s, y: y + s, on: true }, { x: x + s, y, on: true }];
const tablesOf = (bytes) => readSfnt(bytes instanceof ArrayBuffer ? bytes : bytes.slice().buffer).tables;

const base = async () => {
  let p = await createFont({ family: 'Colour', upm: 1000, metrics: { ascender: 800, descender: -200, lineGap: 0, xHeight: 500, capHeight: 700, winAscent: 800, winDescent: 200 }, cps: [0x41, 0x42], opentype, parseCff });
  const A = p.glyphs.findIndex(g => g.unicodes.includes(0x41));
  // two squares, the second with a hole
  p = setOutline(p, A, { contours: [sq(0, 0, 200), sq(300, 0, 300), sq(400, 100, 100).reverse()] });
  return { p, A };
};

describe('colour fonts', () => {
  it('reads colours', () => {
    expect(normColor('#abc')).toBe('#AABBCCFF');
    expect(normColor('11223344')).toBe('#11223344');
    expect(normColor('red')).toBe(null);
    expect(cssColor('#FF000080')).toBe('rgba(255,0,0,0.502)');
    expect(cssColor('#00FF00FF')).toBe('#00FF00');
  });

  it('splits a drawing into layers, one per shape with its holes', async () => {
    const { p, A } = await base();
    const { project: q, layers } = splitIntoColorLayers(p, A);
    expect(layers).toBe(2);
    const ls = colorLayersOf(q, A);
    expect(ls.map(l => l.color)).toEqual([0, 1]);
    const second = q.glyphs.find(g => g.name === ls[1].glyph);
    expect(second.contours).toHaveLength(2);
    expect(palettesOf(q)[0]).toHaveLength(6);
    expect(hasColorGlyphs(q)).toBe(true);
    expect(colorDrawing(q, A).map(d => d.fill)).toEqual(['#E63946', '#F4A261']);
  });

  it('adds a shadow at the back, and the glyph itself on top in the text colour', async () => {
    const { p, A } = await base();
    const { project: q } = addShadowLayer(p, A, { dx: 30, dy: -30 });
    const ls = colorLayersOf(q, A);
    expect(ls).toHaveLength(2);
    expect(ls[1].color).toBe(FOREGROUND);
    expect(palettesOf(q)[0][ls[0].color]).toBe('#00000059');
    const shadow = q.glyphs.find(g => g.name === ls[0].glyph);
    expect(shadow.contours[0][0]).toMatchObject({ x: 30, y: -30 });
    const up = moveColorLayer(q, A, 0, 1);
    expect(colorLayersOf(up, A).map(l => l.glyph)).toEqual([ls[1].glyph, ls[0].glyph]);
  });

  it('writes COLR and CPAL, and a font opened again is editable in colour', async () => {
    const { p, A } = await base();
    let q = addColorLayer(p, A, { color: 2 }).project;
    q = addPaletteColor(q, '#123456').project;
    q = { ...q, design: { ...q.design, palettes: [...palettesOf(q), palettesOf(q)[0].map(() => '#FFFFFFFF')] } };
    const bytes = compileProject(q);
    const t = tablesOf(bytes);
    const colr = readColrV0(t.get('COLR'));
    expect([...colr.keys()]).toEqual([A]);
    expect(colr.get(A)[0][1]).toBe(2);
    const pals = readCpal(t.get('CPAL'));
    expect(pals).toHaveLength(2);
    expect(pals[0][6]).toBe('#123456FF');
    const re = await openProject(bytes, { parseCff });
    expect(re.raw.COLR).toBeUndefined();
    expect(colorLayersOf(re, A)).toEqual([{ glyph: 'uni0041.layer1', color: 2 }]);
    expect(palettesOf(re)[1][0]).toBe('#FFFFFFFF');
    // and once more, unchanged
    expect(readColrV0(tablesOf(compileProject(re)).get('COLR')).get(A)).toEqual(colr.get(A));
  });

  it('follows a renamed layer glyph', async () => {
    const { p, A } = await base();
    const { project: q, gid } = addColorLayer(p, A);
    const r = renameGlyph(q, gid, 'A.red');
    expect(colorLayersOf(r.project || r, A)[0].glyph).toBe('A.red');
  });

  it('keeps colour layers through a UFO (ufo2ft lib keys)', async () => {
    const { p, A } = await base();
    const q = splitIntoColorLayers(p, A).project;
    const { files } = projectToUfo(q);
    const map = new Map(files.map(f => [f.path, typeof f.data === 'string' ? new TextEncoder().encode(f.data) : f.data]));
    const { project: back } = await ufoToProject(map, deps);
    const Ab = back.glyphs.findIndex(g => g.unicodes.includes(0x41));
    expect(colorLayersOf(back, Ab).map(l => l.color)).toEqual([0, 1]);
    expect(palettesOf(back)[0][0]).toBe('#E63946FF');
  });
});
