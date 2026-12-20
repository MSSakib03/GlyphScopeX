import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject, compileProject, glyphBounds, resolveContours } from '../src/fontlab/engine/project.js';
import { transformGlyphs, setVerticalMetrics, setNames, addGlyph, clearGlyphs, setSpacing, fitInside, alignGlyphs, setUnicodes, decompose } from '../src/fontlab/engine/edits.js';
import { checkProject, wrongDirection } from '../src/fontlab/engine/health.js';
import { getName } from '../src/fontlab/engine/tables/name.js';
import { encodeGlyphVariations, expandGlyphVariations } from '../src/fontlab/engine/gvar.js';
import { cubicToQuadratic, cubicsToQuadratic } from '../src/fontlab/engine/cu2qu.js';
import { makeMatrix, contoursToPath } from '../src/fontlab/engine/outline.js';
import { buildFontFile } from '../src/fontlab/labExport.js';
import { getHarfBuzz, layoutLine } from '../src/utils/hb.js';
import { readSfnt } from '../src/fontlab/engine/sfnt.js';

const parseCff = (b) => opentype.parse(b);
const open = (buf) => openProject(buf, { parseCff });
const gidOf = (p, ch) => p.glyphs.findIndex(g => g.unicodes.includes(ch.codePointAt(0)));

describe('Font Lab engine: reading and writing fonts', () => {
  it('turns a CFF font into a TrueType font that shapes the same', async () => {
    const p = await open(makeTestFontBuffer());
    expect(p.source).toBe('cff');
    expect(p.glyphs.map(g => g.name)).toEqual(['.notdef', 'space', 'A', 'V', 'B', 'f', 'i', 'f_i']);
    const ttf = compileProject(p);
    const { tables } = readSfnt(ttf);
    expect(tables.has('glyf')).toBe(true);
    expect(tables.has('CFF ')).toBe(false);
    expect(tables.has('GSUB')).toBe(true);
    const hb = await getHarfBuzz();
    expect(layoutLine(hb, ttf, 'fi', { fontSize: 1000 }).glyphs.map(g => g.id)).toEqual([7]);
    const q = await open(ttf);
    expect(q.source).toBe('glyf');
    const b = glyphBounds(q, gidOf(q, 'B'));
    expect(b).toEqual({ xMin: 100, yMin: 0, xMax: 500, yMax: 700 });
    expect(q.glyphs.map(g => g.advance)).toEqual(p.glyphs.map(g => g.advance));
    // TrueType outer contours run clockwise
    expect(wrongDirection(q.glyphs[gidOf(q, 'B')].contours)).toEqual([]);
  });

  it('keeps a TrueType font identical when nothing changes', async () => {
    const ttf = compileProject(await open(makeTestFontBuffer()));
    const p = await open(ttf);
    const again = compileProject(p);
    const a = readSfnt(ttf).tables; const b = readSfnt(again).tables;
    ['glyf', 'loca', 'hmtx', 'cmap', 'GSUB', 'post', 'name', 'maxp', 'hhea'].forEach(tag => expect(Array.from(b.get(tag))).toEqual(Array.from(a.get(tag))));
  });

  it('moves, scales and keeps side spacing', async () => {
    let p = await open(makeTestFontBuffer());
    const B = gidOf(p, 'B');
    p = transformGlyphs(p, [B], { dy: 50 });
    expect(glyphBounds(p, B)).toEqual({ xMin: 100, yMin: 50, xMax: 500, yMax: 750 });
    p = transformGlyphs(p, [B], (b) => ({ sx: 0.5, sy: 0.5, ox: (b.xMin + b.xMax) / 2, oy: 0 }), { keepSidebearings: true });
    const b = glyphBounds(p, B);
    expect(b.xMin).toBe(100);
    expect(b.xMax - b.xMin).toBe(200);
    expect(p.glyphs[B].advance).toBe(400); // 100 + 200 + the old right space (100)
    expect(p.glyphs[B].edited).toBe(true);
  });

  it('lines glyphs up and fits them inside limits', async () => {
    let p = await open(makeTestFontBuffer());
    const [A, B] = [gidOf(p, 'A'), gidOf(p, 'B')];
    p = transformGlyphs(p, [A], { dy: -30 });
    p = alignGlyphs(p, [A, B], 'bottom', 10);
    expect(glyphBounds(p, A).yMin).toBe(10);
    expect(glyphBounds(p, B).yMin).toBe(10);
    p = transformGlyphs(p, [B], { dy: 300 });
    p = fitInside(p, [B], 800, -200);
    expect(glyphBounds(p, B).yMax).toBeLessThanOrEqual(800);
    p = transformGlyphs(p, [A], (b) => ({ sy: 2, oy: b.yMin }));
    p = fitInside(p, [A], 800, -200);
    const a = glyphBounds(p, A);
    expect(a.yMax).toBeLessThanOrEqual(800);
    expect(a.yMin).toBeGreaterThanOrEqual(-200);
  });

  it('sets spacing, names, metrics, code points and new glyphs', async () => {
    let p = await open(makeTestFontBuffer());
    const B = gidOf(p, 'B');
    p = setSpacing(p, B, { lsb: 50, rsb: 50 });
    expect(glyphBounds(p, B).xMin).toBe(50);
    expect(p.glyphs[B].advance).toBe(500);
    p = setNames(p, { 1: 'Lab Sans', 4: 'Lab Sans Regular' });
    p = setVerticalMetrics(p, { usWinAscent: 900, usWinDescent: 250, ascender: 850 });
    p = addGlyph(p, { unicodes: [0x0995], advance: 555 });
    p = setUnicodes(p, gidOf(p, 'A'), [0x41, 0x0391]);
    const q = await open(compileProject(p));
    expect(getName(q.names, 1)).toBe('Lab Sans');
    expect(q.os2.usWinAscent).toBe(900);
    expect(q.os2.usWinDescent).toBe(250);
    expect(q.hhea.ascender).toBe(850);
    expect(q.glyphs[gidOf(q, 'ক')].advance).toBe(555);
    expect(gidOf(q, 'Α')).toBe(gidOf(q, 'A'));
  });

  it('leaves removed glyphs out when asked', async () => {
    let p = await open(makeTestFontBuffer());
    p = clearGlyphs(p, [gidOf(p, 'V')]);
    const full = await open(await buildFontFile(p));
    expect(full.glyphs.length).toBe(8);
    const compact = await open(await buildFontFile(p, { compact: true }));
    expect(compact.glyphs.length).toBe(7);
    expect(gidOf(compact, 'V')).toBe(-1);
    const hb = await getHarfBuzz();
    const buf = await buildFontFile(p, { compact: true });
    expect(layoutLine(hb, buf, 'fi', { fontSize: 1000 }).glyphs).toHaveLength(1);
  });

  it('finds and fixes glyphs that Windows would cut off', async () => {
    let p = await open(makeTestFontBuffer());
    p = setVerticalMetrics(p, { usWinAscent: 800, usWinDescent: 200 });
    p = transformGlyphs(p, [gidOf(p, 'B')], { dy: 300 });
    const issue = checkProject(p).find(i => i.id === 'win-clip');
    expect(issue.glyphs).toEqual([gidOf(p, 'B')]);
    p = issue.fixes[0].apply(p);
    expect(p.os2.usWinAscent).toBe(1000);
    expect(checkProject(p).find(i => i.id === 'win-clip')).toBeUndefined();
  });

  it('separates a composite glyph into plain contours', async () => {
    let p = await open(makeTestFontBuffer());
    p = addGlyph(p, { name: 'BB', components: [{ glyph: gidOf(p, 'B'), dx: 0, dy: 0, a: 1, b: 0, c: 0, d: 1, flags: 0 }, { glyph: gidOf(p, 'B'), dx: 500, dy: 0, a: 1, b: 0, c: 0, d: 1, flags: 0 }], advance: 1100 });
    const gid = p.glyphs.length - 1;
    expect(resolveContours(p, gid)).toHaveLength(2);
    const q = await open(compileProject(p));
    expect(q.glyphs[gid].components).toHaveLength(2);
    expect(glyphBounds(q, gid)).toEqual({ xMin: 100, yMin: 0, xMax: 1000, yMax: 700 });
    const r = decompose(q, gid);
    expect(r.glyphs[gid].components).toHaveLength(0);
    expect(r.glyphs[gid].contours).toHaveLength(2);
  });
});

describe('Font Lab engine: curves and variations', () => {
  it('turns a cubic into quadratics within the tolerance', () => {
    const c = [[0, 0], [0, 552], [448, 1000], [1000, 1000]];
    const s = cubicToQuadratic(c, 1);
    expect(s[0]).toEqual([0, 0]);
    expect(s[s.length - 1]).toEqual([1000, 1000]);
    expect(s.length).toBeGreaterThan(3);
    const [a, b] = cubicsToQuadratic([c, [[0, 0], [0, 300], [300, 500], [500, 500]]], 1);
    expect(a.length).toBe(b.length);
  });

  it('encodes and decodes glyph variation deltas', () => {
    const tuples = [{ peak: [1, 0], x: [10, -20, 0, 300, 0, 0, 0, 0], y: [0, 5, -7, 0, 0, 0, 0, 0] }, { peak: [0, 1], start: [0, 0], end: [0, 1], x: [1, 1, 1, 1, 0, 0, 0, 0], y: [0, 0, 0, 0, 0, 0, 0, 0] }];
    const bytes = encodeGlyphVariations(tuples);
    const coords = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }];
    const back = expandGlyphVariations(bytes, 2, [], 8, coords, [3]);
    expect(back).toHaveLength(2);
    expect(back[0].x).toEqual(tuples[0].x);
    expect(back[0].y).toEqual(tuples[0].y);
    expect(back[1].x).toEqual(tuples[1].x);
    expect(encodeGlyphVariations([{ peak: [1], x: [0, 0], y: [0, 0] }])).toBeNull();
  });

  it('builds matrices for scale and rotation about a point', () => {
    const m = makeMatrix({ sx: 2, ox: 100, oy: 0 });
    expect(m).toEqual([2, 0, 0, 1, -100, 0]);
    const r = makeMatrix({ rotate: 90 });
    expect(r[0]).toBeCloseTo(0); expect(r[1]).toBeCloseTo(1);
    expect(contoursToPath([[{ x: 0, y: 0, on: true }, { x: 10, y: 0, on: false }, { x: 10, y: 10, on: true }]])).toBe('M0 0Q10 0 10 10Z');
  });
});
