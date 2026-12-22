import { describe, it, expect } from 'vitest';
import { inkMask, otsuThreshold, imageToMask, traceImage, segmentSheet, traceSheetBox, findComponents } from '../src/fontlab/engine/imageTrace.js';

const blank = (w, h) => new Uint8Array(w * h);
const rect = (m, w, x0, y0, x1, y1) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) m[y * w + x] = 1; };
const bounds = (contours) => {
  const pts = contours.flat();
  return { xMin: Math.min(...pts.map(p => p.x)), xMax: Math.max(...pts.map(p => p.x)), yMin: Math.min(...pts.map(p => p.y)), yMax: Math.max(...pts.map(p => p.y)) };
};
const rgba = (w, h, ink) => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) { const v = ink(i % w, Math.floor(i / w)) ? 20 : 235; data.set([v, v, v, 255], i * 4); }
  return { data, width: w, height: h };
};

describe('imageTrace', () => {
  it('Otsu splits two greys in the middle', () => {
    const g = new Uint8Array(1000).map((_, i) => (i % 3 ? 230 : 20));
    const t = otsuThreshold(g);
    expect(t).toBeGreaterThan(100);
    expect(t).toBeLessThan(200);
  });

  it('makes a mask, with invert and transparency', () => {
    const img = rgba(4, 1, x => x < 2);
    img.data[3 * 4 + 3] = 0; // last pixel transparent: paper
    expect([...imageToMask(img).mask]).toEqual([1, 1, 0, 0]);
    expect([...imageToMask(img, { invert: true }).mask]).toEqual([0, 0, 1, 0]);
    expect(imageToMask(img, { threshold: 10 }).mask.every(v => v === 0)).toBe(true);
  });

  it('traces a picture into font units, y up', () => {
    const img = rgba(40, 40, (x, y) => x >= 10 && x < 30 && y >= 5 && y < 35);
    const c = traceImage(img, { x: 100, y: 700, scale: 10 });
    expect(c.length).toBe(1);
    const b = bounds(c);
    expect(b.xMin).toBeCloseTo(200, -1);
    expect(b.xMax).toBeCloseTo(400, -1);
    expect(b.yMax).toBeCloseTo(650, -1);
    expect(b.yMin).toBeCloseTo(350, -1);
  });

  it('finds 8-connected pieces', () => {
    const w = 5; const m = blank(w, 5);
    m[0] = 1; m[w + 1] = 1; m[4 * w + 4] = 1;
    expect(findComponents(m, w, 5).comps.length).toBe(2);
  });

  it('cuts a box letter and an "i" with its dot', () => {
    const w = 60; const h = 40; const m = blank(w, h);
    rect(m, w, 5, 10, 20, 30); // box letter
    rect(m, w, 30, 15, 34, 30); // i stem
    rect(m, w, 30, 9, 34, 12); // i dot
    const { lines } = segmentSheet(m, w, h);
    expect(lines.length).toBe(1);
    expect(lines[0].boxes.length).toBe(2);
    expect(lines[0].boxes[1]).toMatchObject({ x0: 30, y0: 9, x1: 34, y1: 30 });
    expect(lines[0].baseline).toBe(30);
  });

  it('keeps a dot above the line in its line, finds two lines, and reads right to left', () => {
    const w = 60; const h = 80; const m = blank(w, h);
    rect(m, w, 10, 2, 14, 5); // dot with blank rows under it
    rect(m, w, 10, 8, 14, 30); rect(m, w, 30, 10, 45, 30); // line 1
    rect(m, w, 5, 45, 20, 70); rect(m, w, 30, 50, 45, 70); rect(m, w, 50, 50, 55, 75); // line 2, a descender
    const ltr = segmentSheet(m, w, h);
    expect(ltr.lines.length).toBe(2);
    expect(ltr.lines[0].boxes.map(b => b.x0)).toEqual([10, 30]);
    expect(ltr.lines[0].boxes[0].y0).toBe(2);
    expect(ltr.lines[1].baseline).toBe(70);
    const rtl = segmentSheet(m, w, h, { direction: 'rtl' });
    expect(rtl.lines[1].boxes.map(b => b.x0)).toEqual([50, 30, 5]);
  });

  it('reads vertical columns right to left, or left to right', () => {
    const w = 60; const h = 60; const m = blank(w, h);
    rect(m, w, 5, 5, 15, 15); rect(m, w, 5, 30, 15, 40); // left column
    rect(m, w, 40, 5, 50, 8); rect(m, w, 40, 11, 50, 15); rect(m, w, 40, 30, 50, 40); // right column, a two-part character
    const ttb = segmentSheet(m, w, h, { direction: 'ttb' });
    expect(ttb.lines.length).toBe(2);
    expect(ttb.lines[0].left).toBe(40);
    expect(ttb.lines[0].boxes.length).toBe(2);
    expect(ttb.lines[0].boxes[0]).toMatchObject({ y0: 5, y1: 15 });
    expect(segmentSheet(m, w, h, { direction: 'ttb-ltr' }).lines[0].left).toBe(5);
  });

  it('traces a letter onto the baseline with side bearings', () => {
    const w = 60; const h = 40; const m = blank(w, h);
    rect(m, w, 5, 10, 20, 30); rect(m, w, 30, 15, 45, 35); rect(m, w, 50, 15, 55, 30);
    const { lines, labels } = segmentSheet(m, w, h);
    const line = lines[0];
    const r = traceSheetBox(m, w, h, line.boxes[0], line, { unitsPerPixel: 10, sidebearing: 40, labels });
    expect(r.lsb).toBe(40);
    expect(r.advance).toBe(150 + 80);
    const b = bounds(r.contours);
    expect(b.xMin).toBeCloseTo(40, -1);
    expect(b.yMin).toBeCloseTo(0, -1);
    expect(b.yMax).toBeCloseTo(200, -1);
    const d = bounds(traceSheetBox(m, w, h, line.boxes[1], line, { unitsPerPixel: 10, labels }).contours);
    expect(d.yMin).toBeCloseTo(-50, -1); // below the baseline
  });
});

describe('a photo of ruled paper', () => {
  it('leaves out scraps of the ruled lines, so the letters keep their order', () => {
    const w = 400; const h = 200; const data = new Uint8ClampedArray(w * h * 4).fill(255);
    const ink = (x0, y0, x1, y1) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const o = (y * w + x) * 4; data[o] = data[o + 1] = data[o + 2] = 30; } };
    [60, 160, 260].forEach((x) => { ink(x, 40, x + 60, 54); ink(x + 40, 40, x + 54, 140); }); // three letters
    ink(180, 150, 192, 162); // a dot under the second
    ink(20, 60, 23, 95); ink(350, 100, 390, 103); // scraps of ruled lines
    const m = inkMask({ data, width: w, height: h });
    const boxes = segmentSheet(m.mask, w, h).lines.flatMap(l => l.boxes);
    expect(boxes.map(b => b.x0)).toEqual([60, 160, 260]);
    expect(boxes[1].y1).toBe(162);
  });
});
