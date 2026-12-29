import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject, compileProject, inkBounds } from '../src/fontlab/engine/project.js';
import { importDrawing, copyGlyphFrom, duplicateGlyphs, addGlyph, clearGlyphs } from '../src/fontlab/engine/edits.js';
import { svgToContours, pathToContours, parseTransform } from '../src/fontlab/engine/svgImport.js';
import { insertPoint, deletePoints, movePoints, nearestSegment, keyOf, segmentsOf } from '../src/fontlab/editorOps.js';
import { boundsOfContours, signedArea } from '../src/fontlab/engine/outline.js';
import { readSfnt } from '../src/fontlab/engine/sfnt.js';

const open = (buf) => openProject(buf, { parseCff: (b) => opentype.parse(b) });
const gidOf = (p, ch) => p.glyphs.findIndex(g => g.unicodes.includes(ch.codePointAt(0)));
const square = () => [[{ x: 0, y: 0, on: true }, { x: 100, y: 0, on: true }, { x: 100, y: 100, on: true }, { x: 0, y: 100, on: true }]];

describe('Font Lab: SVG drawings', () => {
  it('reads paths, shapes, groups and transforms', () => {
    const svg = `<?xml version="1.0"?><!-- drawn --><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100">
      <defs><path d="M0 0h999v999z"/></defs>
      <g transform="translate(10 20)"><rect x="0" y="0" width="50" height="40"/></g>
      <circle cx="150" cy="50" r="25"/>
      <path d="M100 10 L120 10 L110 30 Z" fill="none"/>
    </svg>`;
    const { contours, viewBox } = svgToContours(svg);
    expect(viewBox).toEqual({ x: 0, y: 0, w: 200, h: 100 });
    expect(contours).toHaveLength(2); // the defs path and the unfilled path are skipped
    expect(boundsOfContours([contours[0]])).toEqual({ xMin: 10, yMin: 20, xMax: 60, yMax: 60 });
    const c = boundsOfContours([contours[1]]);
    expect(c.xMin).toBeCloseTo(125, 0); expect(c.xMax).toBeCloseTo(175, 0);
  });
  it('reads relative commands, curves and arcs', () => {
    const cs = pathToContours('m10 10 h80 v80 h-80 z M20 20 c0 10 10 10 10 0 s10 -10 10 0 a5 5 0 0 1 10 0 z');
    expect(cs).toHaveLength(2);
    expect(boundsOfContours([cs[0]])).toEqual({ xMin: 10, yMin: 10, xMax: 90, yMax: 90 });
    expect(cs[1].some(p => p.cubic)).toBe(true);
    expect(parseTransform('scale(2) translate(5,0)')).toEqual([2, 0, 0, 2, 10, 0]);
  });
  it('puts a drawing into a glyph at the chosen size, facing the right way', async () => {
    const p = await open(makeTestFontBuffer());
    const gid = gidOf(p, 'A');
    const { contours, viewBox } = svgToContours('<svg viewBox="0 0 10 10"><rect x="1" y="1" width="8" height="8"/><rect x="3" y="3" width="4" height="4" fill="white"/></svg>');
    const q = importDrawing(p, gid, contours, { fit: 'cap', viewBox });
    const cap = p.os2.sCapHeight || Math.round(p.upm * 0.7);
    const b = inkBounds(q, gid);
    expect(b.yMin).toBe(0); expect(b.yMax).toBe(cap);
    const areas = q.glyphs[gid].contours.map(signedArea);
    expect(Math.sign(areas[0])).toBe(-Math.sign(areas[1])); // the inner square is a hole
    const ttf = compileProject(q);
    expect(readSfnt(ttf).tables.has('glyf')).toBe(true);
    const keep = importDrawing(p, gid, contours, { fit: 'glyph', keepWidth: true });
    expect(keep.glyphs[gid].advance).toBe(p.glyphs[gid].advance);
  });
});

describe('Font Lab: glyphs from other fonts', () => {
  it('copies a glyph scaled to this font, and adds, duplicates and removes glyphs', async () => {
    const a = await open(makeTestFontBuffer());
    const b = { ...a, upm: a.upm * 2, glyphs: a.glyphs.map(g => ({ ...g, advance: g.advance * 2 })) };
    const gidB = gidOf(a, 'B');
    const src = { ...b, glyphs: b.glyphs.slice() };
    src.glyphs[gidB] = { ...a.glyphs[gidB], contours: a.glyphs[gidB].contours.map(c => c.map(pt => ({ ...pt, x: pt.x * 2, y: pt.y * 2 }))), advance: a.glyphs[gidB].advance * 2 };
    const gidA = gidOf(a, 'A');
    const q = copyGlyphFrom(a, gidA, src, gidB);
    expect(inkBounds(q, gidA)).toEqual(inkBounds(a, gidB));
    expect(q.glyphs[gidA].advance).toBe(a.glyphs[gidB].advance);
    const n = q.glyphs.length;
    const r = duplicateGlyphs(addGlyph(q, { unicodes: [0x09CE] }), [gidA, gidA]);
    expect(r.glyphs.length).toBe(n + 3);
    expect(r.glyphs[n + 1].name).toBe('A.copy');
    expect(r.glyphs[n + 2].name).toBe('A.copy.1');
    const s = clearGlyphs(r, [n]);
    expect(s.glyphs[n].removed).toBe(true);
    expect(s.glyphs[n].unicodes).toEqual([]);
  });
});

describe('Font Lab: point editing', () => {
  it('inserts a point without changing the shape and deletes it again', () => {
    const cs = square();
    const near = nearestSegment(cs, 50, -2);
    expect(near.ci).toBe(0);
    const { contours, key } = insertPoint(cs, near.ci, near.seg, near.t);
    expect(contours[0]).toHaveLength(5);
    expect(contours[0][1]).toMatchObject({ x: 50, y: 0, on: true });
    expect(key).toBe(keyOf(0, 1));
    expect(deletePoints(contours, new Set([key]))).toEqual(cs);
  });
  it('splits a cubic curve into two and moves points', () => {
    const c = [[{ x: 0, y: 0, on: true }, { x: 0, y: 50, on: false, cubic: true }, { x: 100, y: 50, on: false, cubic: true }, { x: 100, y: 0, on: true }]];
    const seg = segmentsOf(c[0]).find(s => s.kind === 'cubic');
    const { contours } = insertPoint(c, 0, seg, 0.5);
    expect(contours[0].filter(p => p.on)).toHaveLength(3);
    expect(contours[0].find(p => p.on && p.x === 50).y).toBe(38); // 0.75 × 50 at the middle of the curve
    const moved = movePoints(square(), new Set([keyOf(0, 2)]), 5, -5);
    expect(moved[0][2]).toMatchObject({ x: 105, y: 95 });
  });
});

describe('Font Lab: editing tools', () => {
  it('flips, turns and slants selected points, keeping whole contours facing the right way', async () => {
    const { transformPoints, mirrorFix, allKeys: all } = await import('../src/fontlab/editorOps.js');
    const { makeMatrix } = await import('../src/fontlab/engine/outline.js');
    const c = square();
    const m = makeMatrix({ sx: -1, ox: 50, oy: 50 });
    const flipped = mirrorFix(transformPoints(c, all(c), m), [0], m);
    expect(boundsOfContours(flipped)).toEqual(boundsOfContours(c));
    expect(Math.sign(signedArea(flipped[0]))).toBe(Math.sign(signedArea(c[0])));
    const slanted = transformPoints(c, all(c), makeMatrix({ skewX: 45 }));
    expect(slanted[0][2]).toMatchObject({ x: 200, y: 100 });
    // only the top two points move
    const top = new Set([keyOf(0, 2), keyOf(0, 3)]);
    expect(transformPoints(c, top, makeMatrix({ dx: 10 }))[0].map(p => p.x)).toEqual([0, 100, 110, 10]);
  });
  it('turns a line into a curve and back, and lines up handles', async () => {
    const { toggleCurves, smoothPoints } = await import('../src/fontlab/editorOps.js');
    const c = square();
    const sel = new Set([keyOf(0, 0), keyOf(0, 1)]);
    const curved = toggleCurves(c, sel);
    expect(curved.changed).toBe(1);
    expect(curved.contours[0]).toHaveLength(6);
    expect(curved.contours[0].filter(p => p.cubic)).toHaveLength(2);
    const back = toggleCurves(curved.contours, new Set([keyOf(0, 0), keyOf(0, 3)]));
    expect(back.contours[0]).toEqual(c[0]);
    // a corner with handles at a right angle becomes smooth: the handles end up opposite each other
    const corner = [[{ x: 0, y: 100, on: false, cubic: true }, { x: 0, y: 0, on: true }, { x: 100, y: 0, on: false, cubic: true }, { x: 200, y: 200, on: true }]];
    const smooth = smoothPoints(corner, new Set([keyOf(0, 1)]))[0];
    const [a, p, b] = smooth;
    expect((a.x - p.x) * (b.y - p.y) - (a.y - p.y) * (b.x - p.x)).toBeCloseTo(0, -1);
    expect(Math.hypot(a.x, a.y)).toBeCloseTo(100, -1);
  });
  it('builds a glyph from other glyphs, copied or linked', async () => {
    const { findParts } = await import('../src/fontlab/editorOps.js');
    const { addParts } = await import('../src/fontlab/engine/edits.js');
    let p = await open(makeTestFontBuffer());
    p = addGlyph(p, { name: 'A_B.new', advance: 0 });
    const gid = p.glyphs.length - 1;
    const parts = findParts(p, 'AB');
    expect(parts.map(x => x.gid)).toEqual([gidOf(p, 'A'), gidOf(p, 'B')]);
    expect(findParts(p, 'AB')[0].label).toBe('A');
    expect(findParts(p, 'A ∞ A_B.new').map(x => x.gid)).toEqual([gidOf(p, 'A'), -1, p.glyphs.length - 1]);
    const copied = addParts(p, gid, parts.map(x => ({ src: p, gid: x.gid })));
    const g = copied.project.glyphs[gid];
    const wA = p.glyphs[gidOf(p, 'A')].advance; const wB = p.glyphs[gidOf(p, 'B')].advance;
    expect(g.advance).toBe(wA + wB);
    expect(copied.added).toBe(p.glyphs[gidOf(p, 'A')].contours.length + p.glyphs[gidOf(p, 'B')].contours.length);
    const linked = addParts(p, gid, parts.map(x => ({ src: p, gid: x.gid })), { linked: true });
    const lg = linked.project.glyphs[gid];
    expect(lg.components.map(c => [c.glyph, c.dx])).toEqual([[gidOf(p, 'A'), 0], [gidOf(p, 'B'), wA]]);
    const back = await open(compileProject(linked.project));
    expect(inkBounds(back, gid)).toEqual(inkBounds(copied.project, gid));
  });
});
