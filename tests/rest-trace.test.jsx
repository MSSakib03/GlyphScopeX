// Sheets: joins and cuts in columns, another drawing of a letter kept as a version, a page that is not the sheet it is said to be; and letters lined up.
import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import * as opentype from 'opentype.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { setOutline, setSpacing } from '../src/fontlab/engine/edits.js';
import { segmentSheet } from '../src/fontlab/engine/imageTrace.js';
import { versionsOf, restoreVersion } from '../src/fontlab/engine/versions.js';
import { fitLetters, nudgeLetters, resizeAll, sizeBeside, wallGroups, wallOf } from '../src/fontlab/engine/lineUp.js';
import { NO_EDITS, boxKey, columnCut, columnSheet, lettersToPlace, placedSay, reviewOf, sheetVerdict, withColumnOps } from '../src/studio/traceReview.js';
import { putTake, putTraced } from '../src/studio/tracedGlyph.js';
import WallPage from '../src/studio/WallPage.jsx';
import TraceSheetDialog from '../src/studio/TraceSheetDialog.jsx';

const box = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => ({ x, y, on: true }));
const oval = (cx, cy, rx, ry) => { const k = 0.5523; const pt = (x, y, on) => ({ x: Math.round(cx + x * rx), y: Math.round(cy + y * ry), on, ...(on ? {} : { cubic: true }) }); return [pt(1, 0, true), pt(1, k), pt(k, 1), pt(0, 1, true), pt(-k, 1), pt(-1, k), pt(-1, 0, true), pt(-1, -k), pt(-k, -1), pt(0, -1, true), pt(k, -1), pt(1, -k)]; };
const at = (p, ch) => p.glyphs.findIndex(g => g.unicodes.includes(ch.codePointAt(0)));
const make = async (chars, draw) => { let p = await createFont({ family: 'L', upm: 1000, metrics: METRIC_PRESETS.latin, cps: [...chars].map(c => c.codePointAt(0)), opentype, parseCff: (b) => opentype.parse(b) }); Object.entries(draw).forEach(([ch, cs]) => { p = setSpacing(setOutline(p, at(p, ch), { contours: cs, components: [] }), at(p, ch), { lsb: 50, rsb: 50 }); }); return p; };
const page = (w, h, rects) => { const m = new Uint8Array(w * h); rects.forEach(([x0, y0, x1, y1]) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) m[y * w + x] = 1; }); return m; };

describe('columns and squares by hand', () => {
  it('two boxes become one letter, and one is cut in two where it is thinnest; the letters after them move', () => {
    // a column of three signs, the second made of two parts far apart, the third two signs joined by a thin stroke
    const w = 100; const h = 420; const mask = page(w, h, [[20, 10, 80, 70], [20, 110, 80, 130], [20, 175, 80, 190], [20, 240, 80, 300], [45, 300, 50, 320], [20, 320, 80, 380]]);
    const seg = segmentSheet(mask, w, h, { direction: 'ttb', square: true }); const keys = seg.lines[0].boxes.map(boxKey); expect(keys.length).toBeGreaterThanOrEqual(3);
    const big = seg.lines[0].boxes[seg.lines[0].boxes.length - 1]; const cut = columnCut(seg, big, 'y', mask, w); expect(cut).toBeGreaterThanOrEqual(299); expect(cut).toBeLessThanOrEqual(320);
    const two = withColumnOps(seg, [{ cut: boxKey(big), axis: 'y', at: cut }]); expect(two.lines[0].boxes).toHaveLength(keys.length + 1); expect(two.lines[0].boxes.at(-1).y0).toBe(cut);
    const one = withColumnOps(two, [{ join: keys.slice(0, 2) }]); const letters = columnSheet(one, ['一', '二', '三', '四']).boxes.map(b => b.letter); expect(one.lines[0].boxes).toHaveLength(keys.length); expect(letters.slice(0, 2)).toEqual(['一', '二']); expect(one.lines[0].boxes[0].ids.length).toBeGreaterThan(1); expect(columnCut(seg, { x0: 0, x1: 5, y0: 0, y1: 5 }, 'y', mask, w)).toBeNull();
  });
  it('a row of squares has a baseline to move, a column has none', () => {
    const mask = page(300, 100, [[10, 20, 70, 80], [110, 20, 170, 80], [210, 20, 270, 80]]); const row = columnSheet(segmentSheet(mask, 300, 100, { direction: 'ltr', square: true }), ['一', '二', '三']); expect(row.rows).toHaveLength(1); const moved = reviewOf(row, { ...NO_EDITS, bases: { 0: -5 } }); expect(moved.items[0].base).toBe(75);
    expect(columnSheet(segmentSheet(mask, 300, 100, { direction: 'ttb', square: true }), []).rows).toEqual([]);
  });
});

describe('another drawing of the same letter', () => {
  it('the one placed and the one there: either is used, the other kept as a version', async () => {
    const p = await make('ab', { a: [box(0, 0, 300, 500)] }); const a = at(p, 'a'); const put = (q, i) => putTraced(q, i, [box(0, 0, 200, 480)], { cp: 97 }); const wide = (q) => { const xs = q.glyphs[a].contours[0].map(c => c.x); return Math.max(...xs) - Math.min(...xs); };
    const fresh = putTake(p, a, put, 'new', { now: 1 }); expect(wide(fresh.project)).toBe(200); expect(versionsOf(fresh.project.glyphs[a])).toHaveLength(1); expect(wide(restoreVersion(fresh.project, a, 'v1'))).toBe(300);
    const old = putTake(p, a, put, 'old', { now: 1, name: 'Another from the sheet' }); expect(wide(old.project)).toBe(300); expect(old.project.glyphs[a].advance).toBe(p.glyphs[a].advance); expect(versionsOf(old.project.glyphs[a])[0].name).toBe('Another from the sheet'); expect(wide(restoreVersion(old.project, a, 'v1'))).toBe(200);
    expect(versionsOf(putTake(p, a, put, 'replace').project.glyphs[a])).toHaveLength(0); const empty = putTake(p, at(p, 'b'), put, 'old'); expect(empty.kept).toBe(false); expect(empty.project.glyphs[at(p, 'b')].contours).toHaveLength(1);
  });
  it('a letter on the sheet again is traced too when it is wanted, and said', () => {
    const b = (i, letter) => ({ x0: i * 50, y0: 0, x1: i * 50 + 40, y1: 40, index: i, row: 0, base: 40, letter, at: i, confidence: 1, left: 5, right: 5 }); const sheet = { boxes: [b(0, 'a'), b(1, 'a')], rows: [], missing: [] }; const review = reviewOf(sheet); const traced = { boxes: sheet.boxes.map(x => ({ ...x, scale: 10, contours: [box(50, 0, 450, 400)] })) };
    expect(lettersToPlace(review, traced).letters).toHaveLength(1); const both = lettersToPlace(review, traced, new Map(), { takes: true }); expect(both.letters.map(l => !!l.take)).toEqual([false, true]); expect(both.skipped).toEqual([]); expect(placedSay(1, review, [], 1)).toContain('1 other drawing is kept as versions of its letter');
  });
  it('says when the page is not the sheet that was typed', () => {
    const of = (letters, found, shapes) => sheetVerdict({ counts: { letters, found } }, { boxes: Array(shapes).fill({}) }); expect(of(26, 25, 27)).toBeNull(); expect(of(26, 0, 0)).toMatch(/No letters were found/); expect(of(26, 6, 6)).toMatch(/Only 6 shapes were found for the 26/); expect(of(10, 9, 80)).toMatch(/80 shapes/); expect(of(20, 6, 22)).toMatch(/order they stand/); expect(of(0, 0, 9)).toBeNull();
  });
  it('the empty window has a place for each set of letters', async () => { const html = renderToString(<TraceSheetDialog project={await make('ab', {})} apply={() => {}} onClose={() => {}} />); expect(html).toContain('data-zone="Latn-a"'); expect(html).toContain('Anything else'); expect(html).toContain('capture="environment"'); });
});

describe('letters lined up', () => {
  const font = () => make('xzvnmobpHIEOÉ', { x: [box(0, 0, 300, 500)], z: [box(0, 0, 300, 500)], v: [box(0, 0, 300, 500)], n: [box(0, 24, 300, 524)], m: [box(0, 0, 400, 440)], o: [oval(200, 250, 200, 262)], b: [box(0, 0, 300, 740)], p: [box(0, -200, 300, 500)], H: [box(0, 0, 400, 700)], I: [box(0, 0, 90, 700)], E: [box(0, -30, 300, 700)], O: [oval(250, 350, 250, 362)] });
  it('finds who is off, and lets round letters past the line and tall ones up', async () => {
    const p = await font(); const wall = wallOf(p); const by = Object.fromEntries(wall.map(x => [x.ch, x])); expect(wall.filter(x => x.off).map(x => x.ch).sort()).toEqual(['E', 'm', 'n']); expect(by.n).toMatchObject({ offFoot: 24, offTop: 24 }); expect(by.m.offTop).toBe(-60); expect(by.E.offFoot).toBe(-30); expect(by.b.wantTop).toBeNull(); expect(by.p.wantFoot).toBeNull();
    expect(wallGroups(wall)).toMatchObject([{ id: 'Latn:small', off: 2, name: 'Latin small letters' }, { id: 'Latn:capital', off: 1 }]);
  });
  it('puts them on the line, all or one, and leaves what is quite another shape', async () => {
    const p = await font(); const all = fitLetters(p); expect(all.changed).toHaveLength(3); expect(wallOf(all.project).filter(x => x.off)).toEqual([]); const m = all.project.glyphs[at(p, 'm')]; expect(Math.max(...m.contours[0].map(c => c.x)) - 50).toBeCloseTo(455, -1); // larger in both directions, the sides as they were
    const one = fitLetters(p, [at(p, 'n')]); expect(one.changed).toEqual([at(p, 'n')]); const far = setOutline(p, at(p, 'm'), { contours: [box(0, 0, 300, 200)] }); expect(fitLetters(far, [at(p, 'm')])).toMatchObject({ changed: [], left: [at(p, 'm')] });
    expect(wallOf(nudgeLetters(p, [at(p, 'x')], { up: 30 })).find(x => x.ch === 'x').offFoot).toBe(30);
  });
  it('compares the size with another font and makes every letter larger with its width and the heights', async () => {
    const p = await font(); const ratio = sizeBeside(p, wallOf(p).filter(x => x.kind === 'capital'), () => 777.8); expect(ratio).toBeCloseTo(0.9, 1); const q = resizeAll(p, 1.1); expect(q.os2.sCapHeight).toBe(770); expect(q.glyphs[at(p, 'H')].advance).toBe(550); expect(wallOf(q).find(x => x.ch === 'H').top).toBe(770); expect(sizeBeside(p, wallOf(p), () => null)).toBeNull();
    const html = renderToString(<WallPage project={p} apply={() => {}} />); expect(html).toContain('Latin small letters'); expect(html).toMatch(/Put all (<!-- -->)?2/);
  });
});
