import { describe, it, expect, beforeAll } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject, glyphBounds } from '../src/fontlab/engine/project.js';
import { addGlyph } from '../src/fontlab/engine/edits.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { makeSmallCaps, makeFigures } from '../src/fontlab/engine/generators.js';
import { saveCurrentPart, listParts, placePart } from '../src/fontlab/engine/partsLibrary.js';
import { runScript } from '../src/fontlab/engine/scriptApi.js';
import {
  plannedSmallCaps, plannedFigures, smallCapHeights, targetGlyphs, pickedContours, previewBox,
  fitSvgToFont, appendContours, partOrigin, mergeScriptResult, insertIndent, SCRIPT_SNIPPETS,
} from '../src/studio/toolHelpers.js';

const open = (buf) => openProject(buf, { parseCff: (b) => opentype.parse(b) });
const gid = (p, n) => p.glyphs.findIndex(g => g.name === n);
const sq = (x, y, s) => [{ x, y, on: true }, { x, y: y + s, on: true }, { x: x + s, y: y + s, on: true }, { x: x + s, y, on: true }];
const mem = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };

describe('Studio tool helpers', () => {
  beforeAll(async () => { await loadPathOps(); });

  it('counts the small capitals and figures the generators will make', async () => {
    let p = await open(makeTestFontBuffer());
    p = { ...p, os2: { ...p.os2, sCapHeight: 700, sxHeight: 500 } };
    p = addGlyph(p, { name: 'one', unicodes: [0x31], advance: 500, contours: [sq(200, 0, 100)] });
    expect(plannedSmallCaps(p)).toEqual(makeSmallCaps(p).made);
    const f = plannedFigures(p);
    expect([...f.sups, ...f.subs].sort()).toEqual([...makeFigures(p).made].sort());
    expect(smallCapHeights(p)).toEqual({ cap: 700, xh: 500, height: 530 });
    // once made, there is nothing left to make
    expect(plannedSmallCaps(makeSmallCaps(p).project)).toEqual([]);
  });

  it('picks the glyphs and contours to work on', async () => {
    const p = await open(makeTestFontBuffer());
    expect(targetGlyphs(p, [1, 999])).toEqual([1]);
    expect(targetGlyphs(p, []).length).toBe(p.glyphs.length);
    const cs = [sq(0, 0, 10), sq(20, 0, 10), sq(40, 0, 10)];
    expect(pickedContours(cs, new Set(['2:0', '0:3']))).toEqual([cs[0], cs[2]]);
    expect(pickedContours(cs, new Set()).length).toBe(3);
    expect(previewBox([sq(0, 0, 100)], 200, 10)).toBe('-10 -110 220 120');
  });

  it('fits an SVG drawing to the font: flipped, on the baseline, scaled only when far off', async () => {
    const p = { ...(await open(makeTestFontBuffer())), os2: { sCapHeight: 700 } };
    const huge = fitSvgToFont(p, [[{ x: 0, y: 0, on: true }, { x: 0, y: 7000, on: true }, { x: 1000, y: 7000, on: true }]], { left: 50 });
    const ys = huge[0].map(pt => pt.y); const xs = huge[0].map(pt => pt.x);
    expect(Math.min(...ys)).toBe(0); expect(Math.max(...ys)).toBe(700); expect(Math.min(...xs)).toBe(50);
    // y down in SVG: the top of the drawing (y 0) ends up at the top
    expect(huge[0].find(pt => pt.x === 50 && pt.y === 700)).toBeTruthy();
    const plain = fitSvgToFont(p, [sq(10, -600, 600)], { left: 0 });
    expect(Math.max(...plain[0].map(pt => pt.y))).toBe(600);
    expect(fitSvgToFont(p, [])).toEqual([]);
  });

  it('adds contours to a glyph and widens an empty one', async () => {
    let p = await open(makeTestFontBuffer());
    p = addGlyph(p, { name: 'blank', advance: 0 });
    const g = gid(p, 'blank');
    const q = appendContours(p, g, [sq(50, 0, 300)]);
    expect(q.glyphs[g].contours.length).toBe(1);
    expect(q.glyphs[g].advance).toBe(400);
    const r = appendContours(q, g, [sq(400, 0, 10)]);
    expect(r.glyphs[g].contours.length).toBe(2);
    expect(r.glyphs[g].advance).toBe(400);
    expect(partOrigin(r, g)).toEqual({ dx: 50, dy: 0 });
    expect(appendContours(p, g, [])).toBe(p);
  });

  it('keeps curves when saving and placing a part', () => {
    const s = mem();
    saveCurrentPart('curve', [[{ x: 10, y: 10, on: true }, { x: 20, y: 30, on: false, cubic: true }, { x: 30, y: 30, on: false, cubic: true }, { x: 40, y: 10, on: true }]], 1000, s);
    const placed = placePart(listParts(s)[0], 2000);
    expect(placed[0][1]).toEqual({ x: 20, y: 40, on: false, cubic: true });
    expect(placed[0][0]).toEqual({ x: 0, y: 0, on: true });
  });

  it('runs the example scripts and merges their result', async () => {
    let p = await open(makeTestFontBuffer());
    p = addGlyph(p, { name: 'one', unicodes: [0x31], advance: 500, contours: [sq(200, 0, 100)] });
    SCRIPT_SNIPPETS.forEach((s) => { expect(runScript(p, s.code, { selection: [gid(p, 'one')] }).error, s.name).toBeNull(); });
    const wider = runScript(p, SCRIPT_SNIPPETS[1].code);
    const merged = mergeScriptResult(p, wider.project);
    const one = gid(p, 'one');
    expect(merged.glyphs[one].advance).toBe(520);
    expect(glyphBounds(merged, one).xMin).toBe(210);
    // a glyph the script left alone is the same object
    const empty = p.glyphs.findIndex(g => !g.contours.length && !g.components?.length);
    expect(merged.glyphs[empty]).toBe(p.glyphs[empty]);
    expect(insertIndent('ab', 1, 1)).toEqual({ value: 'a  b', caret: 3 });
  });
});
