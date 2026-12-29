// What the second audit of tracing found: each of these went wrong before.
import { describe, it, expect, beforeAll, afterEach } from 'vitest';
import * as opentype from 'opentype.js';
import { createFont } from '../src/fontlab/engine/newFont.js';
import { traceCentre } from '../src/fontlab/engine/traceCentre';
import { maskLoops, traceOutline } from '../src/fontlab/engine/traceOutline';
import { traceToContours } from '../src/fontlab/engine/autotrace';
import { segmentSheet } from '../src/fontlab/engine/imageTrace';
import { signedArea } from '../src/fontlab/engine/outline';
import { newForm } from '../src/fontlab/engine/sheetForm';
import { runJob } from '../src/fontlab/engine/traceJobs';
import { runTrace, stopTrace, resetTrace } from '../src/fontlab/traceClient';
import { addMaster, masterAsProject } from '../src/fontlab/engine/masters';
import { setOutline } from '../src/fontlab/engine/edits';
import { addPiece, livePieces, strokePiece } from '../src/fontlab/engine/live';
import { loadPathOps } from '../src/fontlab/engine/pathops';
import { editMaster } from '../src/studio/commands';
import { addTraced } from '../src/studio/tracedGlyph';
import { boxKey, columnCut, columnSheet, withColumnOps } from '../src/studio/traceReview';
import { sheetPages } from '../src/studio/practice';

const maskOf = (w, h, ink) => { const m = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (ink(x + 0.5, y + 0.5)) m[y * w + x] = 1; return m; };
const box = (x1, y1, x2, y2) => [{ x: x1, y: y1, on: true }, { x: x1, y: y2, on: true }, { x: x2, y: y2, on: true }, { x: x2, y: y1, on: true }];
const font = (text) => createFont({ family: 'T', metrics: { ascender: 800, descender: -200, lineGap: 0, xHeight: 500, capHeight: 700 }, cps: [...text].map(c => c.codePointAt(0)), opentype });
const of = (p, ch) => p.glyphs.findIndex(g => !g.removed && g.unicodes.includes(ch.codePointAt(0)));

describe('ink as pen strokes', () => {
  it('a round dot is a stroke, wherever it lies between the pixels', () => {
    for (const r of [2, 6, 11, 25]) for (const [dx, dy] of [[0, 0], [0.5, 0.5], [0.3, 0.7], [0.9, 0.2]]) {
      const got = traceCentre(maskOf(80, 80, (x, y) => Math.hypot(x - 40 - dx, y - 40 - dy) <= r), 80, 80);
      expect(got).toHaveLength(1); expect(Math.hypot(got[0].pts[0].x - 40 - dx, got[0].pts[0].y - 40 - dy)).toBeLessThan(1.2); expect(Math.abs(got[0].pts[0].w - 2 * r)).toBeLessThan(2.1);
    }
    const i = maskOf(80, 160, (x, y) => (x > 34 && x < 46 && y > 60 && y < 150) || Math.hypot(x - 40.5, y - 30.5) <= 9);
    expect(traceCentre(i, 80, 160)).toHaveLength(2); expect(traceCentre(i, 80, 160, { minLength: 10 })).toHaveLength(1);
  });
  it('the ball at the end of a short neck stays; a bump on a stem still goes', () => {
    const ball = maskOf(160, 200, (x, y) => (x > 100 && x < 114 && y > 20 && y < 180) || Math.hypot(x - 86.1, y - 100.5) <= 18);
    const pts = traceCentre(ball, 160, 200).flatMap(s => s.pts); expect(pts.some(p => p.x < 88.5 && p.w > 18)).toBe(true);
    const bump = maskOf(160, 200, (x, y) => (x > 90 && x < 114 && y > 20 && y < 180) || Math.hypot(x - 90, y - 100) <= 5); expect(traceCentre(bump, 160, 200)).toHaveLength(1);
  });
});

describe('a counter beside a hair line', () => {
  it('stays a hole, also where the two drawn edges touch', () => {
    const place = { x: 0, y: 0, width: 280, height: 280 }; let n = 0;
    for (const turn of [0.35, 0.7, 1.05]) for (const [rx, ry] of [[9, 16], [11, 19], [8, 13]]) for (const wall of [1.6, 1.9, 2.2, 2.6]) for (const at of [0, 0.4]) {
      const c = Math.cos(turn); const s = Math.sin(turn); const oval = (x, y, a, b, off) => { const u = (x - 35 - at) * c + (y - 35) * s - off; const v = (y - 35) * c - (x - 35 - at) * s; return Math.hypot(u / a, v / b) <= 1; };
      const m = maskOf(70, 70, (x, y) => oval(x, y, rx + 4, ry + wall, 0) && !oval(x, y, rx, ry, 4 - wall));
      if (maskLoops(m, 70, 70).map(l => Math.sign(l.area)).sort().join() !== '-1,1') continue; // (the wall is broken through: no counter)
      [traceOutline(m, 70, 70, place), traceOutline(m, 70, 70, place, { edge: true, minArea: 4 }), traceToContours(m, 70, 70, place)].forEach((got) => { if (got.length !== 2) return; n++; expect(got.map(q => Math.sign(signedArea(q))).sort()).toEqual([-1, 1]); });
    }
    expect(n).toBeGreaterThan(40);
  });
});

describe('a traced letter in a master', () => {
  it('that draws the letter with other contours: a new layer goes into what is in view, not into the main master', async () => {
    let p = await font('ab'); const a = of(p, 'a'); p = addTraced(p, a, [box(60, 0, 300, 500), box(100, 100, 200, 200)], {});
    p = addMaster(p, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', min: 400, default: 400, max: 700, name: 'Weight' } }).project;
    const count = (q) => [q.glyphs[a].contours.length, masterAsProject(q, 'Bold').glyphs[a].contours.length];
    expect(count(addTraced(p, a, [box(400, 0, 500, 500)], { into: 'new', master: 'Bold' }))).toEqual([3, 3]); // it fits: a layer in both
    for (const [cs, now] of [[[box(60, 0, 380, 500)], 2], [[], 1]]) { const q = editMaster(p, 'Bold', x => setOutline(x, a, { contours: cs })).project; expect(count(addTraced(q, a, [box(400, 0, 500, 500)], { into: 'new', master: 'Bold' }))).toEqual([2, now]); }
  });
});

describe('square signs read from the right', () => {
  it('a box cut in two: the right half takes the first letter', () => {
    const m = maskOf(220, 80, (x, y) => y > 10 && y < 70 && x > 10 && x < 210 && !(x > 108 && x < 112 && y < 60)); const seg = segmentSheet(m, 220, 80, { direction: 'rtl', square: true }); const b = seg.lines[0].boxes[0];
    const op = { cut: boxKey(b), axis: 'x', at: columnCut(seg, b, 'x', m, 220) }; const see = (rtl) => columnSheet(withColumnOps(seg, [op], rtl), ['一', '二']).boxes.map(q => [q.letter, q.x0 < 100]);
    expect(see(true)).toEqual([['一', false], ['二', true]]); expect(see(false)).toEqual([['一', true], ['二', false]]);
  });
});

describe('a form read while a tracing window is closed', () => {
  afterEach(() => resetTrace());
  it('goes on, though what the window asked for is refused', async () => {
    const made = []; const make = () => { const w = { postMessage: ({ id, job, args }) => { setTimeout(() => { if (!w.ended) w.onmessage({ data: { id, result: runJob(job, args) } }); }, 20); }, terminate: () => { w.ended = true; } }; made.push(w); return w; };
    const args = { grey: new Uint8Array(100).fill(9), width: 10, height: 10, level: 128 }; const form = runTrace('mask', args, { make, stay: true }); const slider = runTrace('mask', args, { make }); const no = expect(slider).rejects.toThrow('Tracing was stopped.');
    stopTrace(); await no; expect((await form).mask[0]).toBe(1); expect(made.map(w => !!w.ended)).toEqual([true, false]);
  });
});

describe('the number of a form', () => {
  it('is never one that another form of the project has', () => {
    const frame = { top: 900, bottom: -300 }; const by = new Map(); let pair = null;
    for (let i = 0; !pair && i < 5000; i++) { const chars = [String.fromCodePoint(0x4E00 + i)]; const { id } = newForm(chars, frame); if (by.has(id)) pair = [by.get(id), chars]; else by.set(id, chars); }
    const one = newForm(pair[0], frame); const known = { [one.id]: one }; const two = newForm(pair[1], frame, known);
    expect(newForm(pair[1], frame).id).toBe(one.id); expect(two.id).not.toBe(one.id); expect(newForm(pair[0], frame, known).id).toBe(one.id); expect(newForm(pair[1], frame, { ...known, [two.id]: two }).id).toBe(two.id);
  });
});

describe('a dotted practice sheet', () => {
  beforeAll(() => loadPathOps());
  it('shows a letter of strokes and a shape whole', async () => {
    let p = await font('ab'); const a = of(p, 'a'); p = setOutline(p, a, { contours: [box(300, 600, 400, 700)], components: [] });
    p = addPiece(p, a, strokePiece({ line: [{ x: 100, y: 500, t: 0 }, { x: 100, y: 0, t: 200 }], size: 70, brush: { id: 'round' } })); expect(livePieces(p.glyphs[a])).toHaveLength(1);
    const [page] = sheetPages(p, [{ text: 'a', advance: 500, glyphs: [{ gid: a, x: 0, y: 0 }] }], { kind: 'dots', body: 12 }); const dots = page.slice(page.indexOf(`<g id="g${a}d">`), page.indexOf('</g>'));
    expect(dots).toMatch(/>1<\/text>/); expect(dots).toMatch(/d="M ?300[ ,]/);
  });
});
