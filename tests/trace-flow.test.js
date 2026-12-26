// The tracing dialogs' own sums: the newest request, the cut of a picture, a traced letter's place in its glyph.
import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { createFont } from '../src/fontlab/engine/newFont.js';
import { preparePicture } from '../src/fontlab/engine/tracePrep';
import { runJob } from '../src/fontlab/engine/traceJobs';
import { paint, letter, turned } from './trace-bitmaps';
import { newestWins, WHOLE, cropPixels, dragCrop, isWhole, cornersOf, cornersFit, turnFor, placeOnPicture, placeForInk, contoursAt, pictureAt, strokesAt, pointsIn } from '../src/studio/traceFlow';

const font = (text) => createFont({ family: 'T', metrics: { ascender: 800, descender: -200, lineGap: 0, xHeight: 500, capHeight: 700 }, cps: [...text].map(c => c.codePointAt(0)), opentype });
const tick = () => new Promise((r) => { setTimeout(r, 0); });

describe('the newest request wins', () => {
  it('runs one job at a time, keeps only the newest waiting, and drops overtaken answers', async () => {
    const q = newestWins(); const started = []; const answers = []; const gates = [];
    const job = (n) => () => { started.push(n); return new Promise((r) => { gates.push(() => r(n)); }); };
    q.ask(job(1), a => answers.push(a)); q.ask(job(2), a => answers.push(a)); q.ask(job(3), a => answers.push(a));
    expect(started).toEqual([1]); expect(q.busy()).toBe(true);
    gates[0](); await tick();
    expect(started).toEqual([1, 3]); expect(answers).toEqual([]); // 1 was overtaken, 2 never ran
    gates[1](); await tick();
    expect(answers).toEqual([3]); expect(q.busy()).toBe(false);
  });

  it('tells a failure of the newest only, and nothing after it was stopped', async () => {
    const q = newestWins(); const seen = [];
    q.ask(() => Promise.reject(new Error('no')), (a, err) => seen.push(err?.message)); await tick();
    expect(seen).toEqual(['no']);
    q.ask(() => Promise.resolve(1), a => seen.push(a)); q.stop(); await tick();
    expect(seen).toEqual(['no']);
  });

  it('waits a moment for a newer one when told to', async () => {
    const waits = []; const q = newestWins({ delay: 50, later: (fn) => { waits.push(fn); return waits.length; }, never: (id) => { waits[id - 1] = null; } });
    const ran = []; q.ask(() => { ran.push('a'); return Promise.resolve(); }, () => {}); q.ask(() => { ran.push('b'); return Promise.resolve(); }, () => {});
    expect(ran).toEqual([]); expect(waits.filter(Boolean)).toHaveLength(1);
    waits.filter(Boolean)[0](); await tick(); expect(ran).toEqual(['b']);
  });
});

describe('the cut of a picture', () => {
  it('is the whole picture to begin with, and stays inside it when dragged', () => {
    expect(cropPixels(WHOLE, 400, 300)).toEqual({ x0: 0, y0: 0, x1: 400, y1: 300 }); expect(isWhole(WHOLE)).toBe(true);
    const c = dragCrop(WHOLE, 'nw', 0.25, 0.5); expect(c).toEqual({ x0: 0.25, y0: 0.5, x1: 1, y1: 1 }); expect(isWhole(c)).toBe(false);
    expect(cropPixels(c, 400, 300)).toEqual({ x0: 100, y0: 150, x1: 400, y1: 300 });
    expect(dragCrop(c, 'e', -5, 0).x1).toBeCloseTo(0.29, 5); // never thinner than the least size
    expect(dragCrop(c, 'move', -1, -1)).toEqual({ x0: 0, y0: 0, x1: 0.75, y1: 0.5 });
    const px = cropPixels({ x0: 0.5, y0: 0.5, x1: 0.5, y1: 0.5 }, 400, 300); expect(px.x1 - px.x0).toBeGreaterThanOrEqual(8); expect(px.y1 - px.y0).toBeGreaterThanOrEqual(8);
  });

  it('has four corners that can be pulled square only while they make a proper shape', () => {
    const c = cornersOf(400, 300); expect(c).toHaveLength(4); expect(cornersFit(c)).toBe(true);
    expect(cornersFit([c[0], c[2], c[1], c[3]])).toBe(false); // crossed
    expect(cornersFit([c[0], { x: c[0].x + 3, y: c[0].y }, c[2], c[3]])).toBe(false); // two on one spot
  });

  it('turns a picture back by what the engine found, when that is worth it', () => {
    expect(turnFor({ angle: 4.04, sure: 0.9 })).toBe(-4); expect(turnFor({ angle: 0.1, sure: 0.9 })).toBe(0); expect(turnFor({ angle: 3, sure: 0.05 })).toBe(0); expect(turnFor(null)).toBe(0);
  });
});

describe('a traced letter in its glyph', () => {
  const pic = (deg = 0) => { const l = letter('n', 110, 300, 160); return paint(360, 400, l.shapes, deg ? { view: turned(deg, 180, 200) } : {}); };

  it('stands on the baseline, as tall as the letter usually is, with the script\'s side', async () => {
    const p = await font('n'); const prep = preparePicture(pic(), { straighten: false, despeckle: false, rules: false });
    const at = placeForInk(p, 0x6E, prep.box); const box = cropPixels(WHOLE, prep.width, prep.height);
    const { contours } = runJob('outline', { mask: prep.mask, grey: prep.grey, width: prep.width, height: prep.height, level: prep.level });
    const cs = contoursAt(contours, at, box); const xs = cs.flat().map(q => q.x); const ys = cs.flat().map(q => q.y);
    expect(Math.abs(Math.min(...ys))).toBeLessThanOrEqual(3); expect(Math.abs(Math.max(...ys) - 500)).toBeLessThanOrEqual(3); // the x-height of this font
    expect(Math.abs(Math.min(...xs) - 60)).toBeLessThanOrEqual(3);
    expect(pointsIn(cs)).toBeLessThan(40);
    const where = pictureAt(at, box); expect(where.w).toBe(Math.round(360 * at.k)); expect(Math.abs(where.y - (300 * at.k))).toBeLessThanOrEqual(2);
  });

  it('stays where a placed picture shows it, also after the picture was turned straight', async () => {
    const img = { x: 100, y: 700, w: 720 }; // 2 units a pixel
    const flat = preparePicture(pic(), { straighten: false, despeckle: false, rules: false });
    const a = placeOnPicture(flat, cropPixels(WHOLE, flat.width, flat.height), img, 360);
    expect(a.k).toBeCloseTo(2, 3);
    const box = cropPixels(WHOLE, flat.width, flat.height);
    const { contours } = runJob('outline', { mask: flat.mask, grey: flat.grey, width: flat.width, height: flat.height, level: flat.level });
    const cs = contoursAt(contours, a, box); const ys = cs.flat().map(q => q.y); const xs = cs.flat().map(q => q.x);
    expect(Math.abs(Math.min(...xs) - (100 + 110 * 2))).toBeLessThanOrEqual(4); expect(Math.abs(Math.min(...ys) - (700 - 300 * 2))).toBeLessThanOrEqual(4);
    // the same letter photographed 4 degrees askew, turned back: its middle is where the photo has it, and it stands upright
    const prep = preparePicture(pic(4), { straighten: 4, despeckle: false, rules: false });
    const b = placeOnPicture(prep, prep.box, img, 360); expect(b.k).toBeCloseTo(2, 1);
    const out = runJob('outline', { mask: prep.mask, grey: prep.grey, width: prep.width, height: prep.height, level: prep.level });
    const t = contoursAt(out.contours, b, cropPixels(WHOLE, prep.width, prep.height)); const tx = t.flat().map(q => q.x); const ty = t.flat().map(q => q.y);
    expect(Math.abs((Math.max(...tx) - Math.min(...tx)) - (Math.max(...xs) - Math.min(...xs)))).toBeLessThanOrEqual(8); // as wide as the straight one: it is upright
    expect(Math.abs((Math.min(...tx) + Math.max(...tx)) / 2 - (Math.min(...xs) + Math.max(...xs)) / 2)).toBeLessThanOrEqual(30);
    expect(Math.abs((Math.min(...ty) + Math.max(...ty)) / 2 - (Math.min(...ys) + Math.max(...ys)) / 2)).toBeLessThanOrEqual(30);
  });

  it('gives its centre lines as strokes for the brush, as wide as the pen', async () => {
    const p = await font('l'); const l = letter('l', 100, 300, 160); const prep = preparePicture(paint(300, 400, l.shapes), { straighten: false, despeckle: false, rules: false });
    const { strokes } = runJob('centre', { mask: prep.mask, width: prep.width, height: prep.height });
    const at = placeForInk(p, 0x6C, prep.box); const items = strokesAt(strokes, at, cropPixels(WHOLE, prep.width, prep.height), { kind: 'round' });
    expect(items).toHaveLength(1); expect(items[0].kind).toBe('stroke'); expect(items[0].brush).toEqual({ kind: 'round' });
    const stem = 160 * 0.14 * at.k; expect(Math.abs(items[0].size - stem)).toBeLessThan(stem * 0.25);
    const ys = items[0].line.map(q => q[1]); expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(500);
  });
});
