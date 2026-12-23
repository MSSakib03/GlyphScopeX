import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject, compileProject } from '../src/fontlab/engine/project.js';
import { transformGlyphs, setOS2, addGlyph } from '../src/fontlab/engine/edits.js';
import { buildVariable, guessDesignSpace, normalize } from '../src/fontlab/engine/variable.js';
import { buildAvar, readAvar } from '../src/fontlab/engine/varStore.js';
import { readKerning } from '../src/fontlab/engine/varLayout.js';
import { newAnchorClass, addAnchorClass, setAnchors } from '../src/fontlab/engine/anchors.js';
import { readSfnt } from '../src/fontlab/engine/sfnt.js';
import { getHarfBuzz } from '../src/utils/hb.js';

const open = (b) => openProject(b, { parseCff: (x) => opentype.parse(x) });
const sq = (x0, y0, x1, y1) => [[{ x: x0, y: y0, on: true }, { x: x0, y: y1, on: true }, { x: x1, y: y1, on: true }, { x: x1, y: y0, on: true }]];

/** HarfBuzz pen positions of a text at a weight. */
const shapeAt = async (buffer, text, coords) => {
  const hb = await getHarfBuzz();
  const font = new hb.Font(new hb.Face(new hb.Blob(buffer)));
  font.setVariations(Object.entries(coords).map(([t, v]) => new hb.Variation(t, v)));
  const buf = new hb.Buffer(); buf.addText(text); buf.guessSegmentProperties(); hb.shape(font, buf);
  let pen = 0;
  return buf.getGlyphPositions().map(p => { const o = { x: pen + p.xOffset, y: p.yOffset, adv: p.xAdvance }; pen += p.xAdvance; return o; });
};
const extents = async (buffer, coords) => {
  const hb = await getHarfBuzz();
  const font = new hb.Font(new hb.Face(new hb.Blob(buffer)));
  font.setVariations(Object.entries(coords).map(([t, v]) => new hb.Variation(t, v)));
  return font.hExtents?.() || null;
};

/** Two masters (weight 400 and 700) with kerning, a mark and line spacing that differ. */
const masters = async () => {
  const withMark = async (kern, anchorY, ascender) => {
    let p = await open(makeTestFontBuffer());
    p = addGlyph(p, { name: 'acutecomb', unicodes: [0x301], advance: 0, contours: sq(-50, 0, 50, 100) });
    const c = newAnchorClass('Above');
    p = setAnchors(setAnchors(addAnchorClass(p, c), c.id, 'marks', [['acutecomb', [0, 0]]]), c.id, 'bases', [['B', [300, anchorY]]]);
    p = { ...p, rules: [{ kind: 'kern', feature: 'kern', input: ['A', 'V'], value: kern }], hhea: { ...p.hhea, ascender }, os2: { ...p.os2, sTypoAscender: ascender } };
    return open(compileProject(p)); // the rules and anchors baked in, as in a real master
  };
  const light = setOS2(await withMark(-80, 700, 800), { usWeightClass: 400 });
  let bold = await withMark(-160, 900, 900);
  const ids = bold.glyphs.map((_, i) => i).filter(i => bold.glyphs[i].contours.length);
  bold = setOS2(transformGlyphs(bold, ids, { sx: 1.2 }, { scaleAdvance: true }), { usWeightClass: 700 });
  return [light, bold];
};

describe('Font Lab: variable fonts with HVAR, MVAR, avar and layout per master', () => {
  it('reads kerning pairs by name', async () => {
    const [light] = await masters();
    expect(readKerning(light).get('A V')).toBe(-80);
  });
  it('varies advances (HVAR), line spacing (MVAR), kerning and mark positions', async () => {
    const [light, bold] = await masters();
    const ds = guessDesignSpace([light, bold]);
    const { project, report } = buildVariable([light, bold], { ...ds, instances: [{ name: 'Regular', location: { wght: 400 } }, { name: 'Bold', location: { wght: 700 } }] });
    expect(report.layout.kerning).toBeGreaterThan(0);
    expect(report.layout.anchors).toBe(1);
    const buffer = compileProject(project);
    const tables = readSfnt(buffer).tables;
    ['HVAR', 'MVAR', 'GDEF', 'GPOS', 'fvar', 'gvar'].forEach(t => expect(tables.has(t)).toBe(true));
    // the same advances with HVAR as without (from the outlines' phantom points)
    const mid = { wght: 550 };
    const B = await shapeAt(buffer, 'BBB', mid);
    expect(B[1].adv).toBe(Math.round((600 + 720) / 2));
    // kerning: -80 at 400, -160 at 700, halfway between
    const kernAt = async (w) => { const s = await shapeAt(buffer, 'AV', { wght: w }); return s[0].adv - (await shapeAt(buffer, 'A', { wght: w }))[0].adv; };
    expect(await kernAt(400)).toBe(-80);
    expect(await kernAt(700)).toBe(-160);
    expect(await kernAt(550)).toBe(-120);
    // the mark sits higher in the bold
    const markY = async (w) => (await shapeAt(buffer, 'B\u0301', { wght: w }))[1].y;
    expect(await markY(400)).toBe(700);
    expect(await markY(700)).toBe(900);
    expect(await markY(550)).toBe(800);
    // line spacing follows the weight
    const e = await extents(buffer, { wght: 700 });
    expect(e).toBeTruthy();
    expect(e.ascender).toBe(900);
  });
  it('writes avar from style values to design values', () => {
    const axes = [{ tag: 'wght', min: 100, default: 400, max: 900 }];
    const bytes = buildAvar(axes, { wght: [[700, 600]] }, normalize);
    const [pts] = readAvar(bytes, 1);
    expect(pts.map(([a, b]) => [Math.round(a * 100) / 100, Math.round(b * 100) / 100])).toEqual([[-1, -1], [0, 0], [0.6, 0.4], [1, 1]]);
    expect(buildAvar(axes, {}, normalize)).toBeNull();
    expect(() => buildAvar(axes, { wght: [[600, 700], [700, 650]] }, normalize)).toThrow();
  });
});
