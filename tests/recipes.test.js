import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject, compileProject, resolveContours } from '../src/fontlab/engine/project.js';
import { addGlyph } from '../src/fontlab/engine/edits.js';
import { addAnchorClass, newAnchorClass, setAnchors } from '../src/fontlab/engine/anchors.js';
import { parseRecipe, layoutRecipe, buildFromRecipe, suggestRecipe, buildableCharacters, detectComposites, toComponents, dependentsOf } from '../src/fontlab/engine/recipes.js';

const open = (buf) => openProject(buf, { parseCff: (b) => opentype.parse(b) });
const gid = (p, n) => p.glyphs.findIndex(g => g.name === n);
const box = (x1, y1, x2, y2) => [{ x: x1, y: y1, on: true }, { x: x1, y: y2, on: true }, { x: x2, y: y2, on: true }, { x: x2, y: y1, on: true }];

const withAcute = async () => {
  let p = await open(makeTestFontBuffer());
  p = addGlyph(p, { unicodes: [0xB4], advance: 300, contours: [box(100, 550, 200, 650)] }); // acute, drawn at x-height
  return p;
};

describe('recipes', () => {
  it('parses parts, joins, offsets and width', () => {
    expect(parseRecipe('= A + acute@0,30 & V ^900')).toEqual({ parts: [{ ref: 'A', join: '&', dx: 0, dy: 0 }, { ref: 'acute', join: '+', dx: 0, dy: 30 }, { ref: 'V', join: '&', dx: 0, dy: 0 }], width: 900 });
    expect(parseRecipe('A acute').error).toBeTruthy();
  });

  it('places side-by-side parts like text and a mark on the base anchor', async () => {
    let p = await withAcute();
    const side = layoutRecipe(p, '= f & i');
    expect(side.components).toEqual([{ glyph: gid(p, 'f'), dx: 0, dy: 0 }, { glyph: gid(p, 'i'), dx: 350, dy: 0 }]);
    expect(side.width).toBe(650);
    const cls = newAnchorClass('top');
    p = addAnchorClass(p, cls);
    p = setAnchors(p, cls.id, 'bases', [['A', [300, 700]]]);
    p = setAnchors(p, cls.id, 'marks', [[p.glyphs[gid(p, 'uni00B4')].name, [150, 500]]]);
    const lay = layoutRecipe(p, '= A + ´');
    expect(lay.components[1]).toEqual({ glyph: gid(p, 'uni00B4'), dx: 150, dy: 200 });
    expect(lay.placed).toEqual(['side', 'anchor']);
  });

  it('suggests recipes from Unicode and ligature names, and builds them as components', async () => {
    let p = await withAcute();
    p = addGlyph(p, { unicodes: [0xC1] });
    const a = p.glyphs.length - 1;
    expect(suggestRecipe(p, a)).toBe('= A + uni00B4');
    expect(suggestRecipe(p, gid(p, 'f_i'))).toBe('= f & i');
    const r = buildFromRecipe(p, a, suggestRecipe(p, a));
    expect(r.error).toBeUndefined();
    const g = r.project.glyphs[a];
    expect(g.components.map(c => c.glyph)).toEqual([gid(p, 'A'), gid(p, 'uni00B4')]);
    expect(g.meta.recipe).toBe('= A + uni00B4');
    // the acute is centred over the A and lifted above it
    const pts = resolveContours(r.project, a).flat();
    expect(Math.max(...pts.map(q => q.y))).toBeGreaterThan(700);
    // it compiles
    expect(compileProject(r.project).byteLength).toBeGreaterThan(0);
    // as outlines
    const plain = buildFromRecipe(p, a, '= A + uni00B4', { linked: false }).project.glyphs[a];
    expect(plain.components).toEqual([]);
    expect(plain.contours.length).toBe(2);
  });

  it('lists accented characters the font can build', async () => {
    const p = await withAcute();
    const list = buildableCharacters(p);
    expect(list.map(x => x.cp)).toEqual([0xC1, 0xED]); // Á, and í from i (no dotless i here)
  });

  it('finds glyphs made of copies of others and makes them components', async () => {
    let p = await withAcute();
    const A = p.glyphs[gid(p, 'A')]; const acute = p.glyphs[gid(p, 'uni00B4')];
    p = addGlyph(p, { name: 'Aacute.copy', advance: 600, contours: [...A.contours, ...acute.contours.map(c => c.map(q => ({ ...q, x: q.x + 150, y: q.y + 200 })))] });
    const found = detectComposites(p);
    expect(found).toEqual([{ gid: p.glyphs.length - 1, parts: [{ glyph: gid(p, 'A'), dx: 0, dy: 0 }, { glyph: gid(p, 'uni00B4'), dx: 150, dy: 200 }] }]);
    const q = toComponents(p, found);
    expect(q.glyphs[p.glyphs.length - 1].components.length).toBe(2);
    expect(dependentsOf(q, gid(p, 'A')).components).toEqual([p.glyphs.length - 1]);
  });

  it('refuses a glyph built from itself and names missing parts', async () => {
    const p = await withAcute();
    expect(buildFromRecipe(p, gid(p, 'A'), '= A + uni00B4').error).toMatch(/itself/);
    expect(layoutRecipe(p, '= A + nothing').error).toMatch(/nothing/);
  });
});
