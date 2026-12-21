import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject, compileProject } from '../src/fontlab/engine/project.js';
import { addGlyph, renameGlyph } from '../src/fontlab/engine/edits.js';
import { newAnchorClass, addAnchorClass, setAnchors, spreadAnchor, readFontAnchors, fontPlacement, anchorsFromFont, gdefWithMarks } from '../src/fontlab/engine/anchors.js';
import { readGlyphClasses } from '../src/fontlab/engine/layout.js';
import { getHarfBuzz } from '../src/utils/hb.js';
import { readSfnt } from '../src/fontlab/engine/sfnt.js';

const open = (buf) => openProject(buf, { parseCff: (b) => opentype.parse(b) });
const sq = (x0, y0, x1, y1) => [[{ x: x0, y: y0, on: true }, { x: x0, y: y1, on: true }, { x: x1, y: y1, on: true }, { x: x1, y: y0, on: true }]];

/** HarfBuzz positions of a text: [{ g, x, y }] with x as the pen position plus the offset. */
const shape = async (buffer, text) => {
  const hb = await getHarfBuzz();
  const font = new hb.Font(new hb.Face(new hb.Blob(buffer)));
  const buf = new hb.Buffer(); buf.addText(text); buf.guessSegmentProperties();
  hb.shape(font, buf);
  let pen = 0;
  return buf.getGlyphInfos().map((info, i) => { const p = buf.getGlyphPositions()[i]; const o = { g: info.codepoint, x: pen + p.xOffset, y: p.yOffset }; pen += p.xAdvance; return o; });
};

const withMark = async () => {
  let p = await open(makeTestFontBuffer({ kerning: false }));
  // a combining mark (U+0301) drawn at the origin with no width
  p = addGlyph(p, { name: 'acutecomb', unicodes: [0x301], advance: 0, contours: sq(-50, 0, 50, 100) });
  return p;
};

describe('Font Lab: mark positions (GPOS mark-to-base)', () => {
  it('puts a mark where its point meets the letter’s point', async () => {
    let p = await withMark();
    const c = newAnchorClass('Above', 'base');
    p = addAnchorClass(p, c);
    p = setAnchors(p, c.id, 'marks', [['acutecomb', [0, 0]]]);
    p = setAnchors(p, c.id, 'bases', [['B', [300, 720]], ['A', [310, 750.4]]]);
    const buffer = compileProject(p);
    const markGid = p.glyphs.findIndex(g => g.name === 'acutecomb');
    const placed = await shape(buffer, 'B\u0301');
    expect(placed.map(x => x.g)).toEqual([4, markGid]);
    expect(placed[1].x).toBe(300);
    expect(placed[1].y).toBe(720);
    const onA = await shape(buffer, 'A\u0301');
    expect([onA[1].x, onA[1].y]).toEqual([310, 750]);
    // a letter left out keeps the old placement (after the letter)
    const onV = await shape(buffer, 'V\u0301');
    expect(onV[1].x).toBe(600);
    // the font now classes the mark as a mark
    const tables = readSfnt(buffer).tables;
    expect(readGlyphClasses(tables.get('GDEF')).get(markGid)).toBe(3);
    expect(readGlyphClasses(tables.get('GDEF')).get(4)).toBe(1);
  });

  it('reads the anchors back from the built font, and keeps them in a saved project', async () => {
    let p = await withMark();
    const c = newAnchorClass('Above');
    p = setAnchors(setAnchors(addAnchorClass(p, c), c.id, 'marks', [['acutecomb', [10, -5]]]), c.id, 'bases', [['B', [300, 700]]]);
    const built = await open(compileProject(p));
    const found = readFontAnchors(built.raw.GPOS);
    const markGid = p.glyphs.findIndex(g => g.name === 'acutecomb');
    expect(fontPlacement(found, 4, markGid)).toEqual({ base: [300, 700], mark: [10, -5], kind: 'base' });
    const groups = anchorsFromFont(built);
    expect(groups).toHaveLength(1);
    expect(groups[0].bases).toEqual({ B: [300, 700] });
    const saved = await open(compileProject(p, { forStorage: true }));
    expect(saved.anchors).toHaveLength(1);
    expect(saved.anchors[0].marks).toEqual({ acutecomb: [10, -5] });
    expect(saved.raw.GPOS).toBeUndefined();
  });

  it('places the same way on every letter, from the ink', async () => {
    let p = await withMark();
    const c = newAnchorClass('Above');
    p = setAnchors(setAnchors(addAnchorClass(p, c), c.id, 'marks', [['acutecomb', [0, 0]]]), c.id, 'bases', [['B', [300, 750]], ['i', [0, 0]]]);
    const ink = { B: { xMin: 100, xMax: 500, yMin: 0, yMax: 700 }, i: { xMin: 100, xMax: 200, yMin: 0, yMax: 500 } };
    p = spreadAnchor(p, c.id, 'B', ['B', 'i'], n => ink[n]);
    expect(p.anchors[0].bases.i).toEqual([150, 550]);
  });

  it('follows a renamed glyph', async () => {
    let p = await withMark();
    const c = newAnchorClass('Above');
    p = setAnchors(setAnchors(addAnchorClass(p, c), c.id, 'marks', [['acutecomb', [0, 0]]]), c.id, 'bases', [['B', [1, 2]]]);
    p = renameGlyph(p, p.glyphs.findIndex(g => g.name === 'acutecomb'), 'acute.mark');
    expect(Object.keys(p.anchors[0].marks)).toEqual(['acute.mark']);
  });

  it('adds glyph classes to a font’s own GDEF without losing the rest', async () => {
    const p = await withMark();
    const gdef = gdefWithMarks(p, null, new Set([8]), new Set([4]));
    const classes = readGlyphClasses(gdef);
    expect(classes.get(8)).toBe(3);
    expect(classes.get(2)).toBe(1); // A, from its character
    // again over the table it made: nothing to change
    expect(gdefWithMarks(p, gdef, new Set([8]), new Set([4]))).toBeNull();
  });
});
