// Ink into strokes: the middle line of each stroke with the pen's width along it.
import { describe, it, expect } from 'vitest';
import { preparePicture } from '../src/fontlab/engine/tracePrep';
import { distanceMap, thinMask, traceCentre } from '../src/fontlab/engine/traceCentre';
import { labelMask } from '../src/fontlab/engine/tracePrep';
import { paint, inkOf, bar, disc, ring, penLine, letter, inkedS, printedN } from './trace-bitmaps';

const WEAK = { blur: 2, noise: 18, paper: 200, ink: 90 };
const ready = (image) => preparePicture(image, { straighten: false });
const strokesOf = (image, o) => { const p = ready(image); return traceCentre(p.mask, p.width, p.height, o); };
const lengthOf = (s) => s.pts.reduce((sum, p, i) => (i ? sum + Math.hypot(p.x - s.pts[i - 1].x, p.y - s.pts[i - 1].y) : 0), 0);
const widths = (s) => s.pts.map(p => p.w);
/** How far a point is from a line of points. */
const offLine = (p, line) => Math.min(...line.slice(1).map((b, i) => { const a = line[i]; const vx = b.x - a.x; const vy = b.y - a.y; const L = vx * vx + vy * vy; const t = L ? Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / L)) : 0; return Math.hypot(p.x - a.x - t * vx, p.y - a.y - t * vy); }));

describe('how far the ink is from the paper', () => {
  it('is exact: the middle of a bar, the middle of a disc, nothing on paper', () => {
    const w = 60; const h = 40; const m = inkOf(paint(w, h, [bar(10, 10, 50, 30)]));
    const d = distanceMap(m, w, h);
    expect(d[5 * w + 5]).toBe(0);
    expect(d[10 * w + 10]).toBe(1);        // the corner pixel touches paper
    expect(d[20 * w + 30]).toBe(10);       // rows 10..29: row 20 is 10 from row 30
    expect(d[19 * w + 30]).toBe(10);
    expect(d[19 * w + 12]).toBe(3);
    const disk = inkOf(paint(81, 81, [disc(40.5, 40.5, 30)])); const dd = distanceMap(disk, 81, 81);
    expect(dd[40 * 81 + 40]).toBeGreaterThan(29.4); expect(dd[40 * 81 + 40]).toBeLessThan(31);
  });

  it('takes the rim of the picture for paper, and measures slanting distances truly', () => {
    const m = new Uint8Array(30 * 30).fill(1); const d = distanceMap(m, 30, 30);
    expect(d[0]).toBe(1); expect(d[15 * 30 + 15]).toBe(15); expect(d[14 * 30 + 14]).toBe(15);
    m[15 * 30 + 15] = 0; const e = distanceMap(m, 30, 30);
    expect(e[18 * 30 + 19]).toBe(5);       // 3 down and 4 along from the hole
    expect(e[16 * 30 + 16]).toBeCloseTo(Math.SQRT2, 5);
  });
});

describe('thinning', () => {
  const count = (m) => m.reduce((s, v) => s + v, 0);
  it('leaves a line one pixel wide along the middle of a bar', () => {
    const w = 120; const h = 60; const t = thinMask(inkOf(paint(w, h, [bar(10, 20, 110, 40)])), w, h);
    let rows = new Set(); let widest = 0;
    for (let x = 0; x < w; x++) { let n = 0; for (let y = 0; y < h; y++) if (t[y * w + x]) { n++; rows.add(y); } widest = Math.max(widest, n); }
    expect(widest).toBe(1);
    expect([...rows].every(y => y >= 28 && y <= 31)).toBe(true);
    expect(count(t)).toBeGreaterThan(75); expect(count(t)).toBeLessThan(100); // it stops about half the bar's height before the ends
  });

  it('keeps every piece a piece and every hole a hole', () => {
    const w = 300; const h = 200; const shapes = [ring(80, 100, 50, 16), ...letter('x', 160, 150, 100).shapes, disc(270, 40, 9)];
    const m = inkOf(paint(w, h, shapes)); const t = thinMask(m, w, h);
    expect(labelMask(t, w, h).count).toBe(3);
    const paper = new Uint8Array(w * h); for (let i = 0; i < paper.length; i++) paper[i] = t[i] ? 0 : 1;
    expect(labelMask(paper, w, h, false).count).toBe(2); // the page, and the inside of the ring
    for (let i = 0; i < t.length; i++) if (t[i]) expect(m[i]).toBe(1);
  });

  it('gives back nothing for nothing, and a dot for a dot', () => {
    expect(count(thinMask(new Uint8Array(100), 10, 10))).toBe(0);
    const t = thinMask(inkOf(paint(40, 40, [disc(20, 20, 8)])), 40, 40);
    expect(count(t)).toBeGreaterThan(0); expect(count(t)).toBeLessThanOrEqual(3);
  });
});

describe('strokes from ink', () => {
  it('a bar is one straight stroke of two points, as wide as the bar', () => {
    const s = strokesOf(paint(300, 200, [bar(40, 80, 260, 120)]));
    expect(s.length).toBe(1); expect(s[0].closed).toBe(false); expect(s[0].pts.length).toBe(2);
    const [a, b] = s[0].pts;
    expect(Math.abs(a.y - 100)).toBeLessThan(0.75); expect(Math.abs(b.y - 100)).toBeLessThan(0.75);
    expect(Math.abs(a.x - 60)).toBeLessThan(3); expect(Math.abs(b.x - 240)).toBeLessThan(3); // half the width in from each end: a round nib fills the rest
    widths(s[0]).forEach(w => expect(Math.abs(w - 40)).toBeLessThan(1));
  });

  it('a ring is one closed stroke on its middle circle', () => {
    const s = strokesOf(paint(300, 300, [ring(150, 150, 100, 30)]));
    expect(s.length).toBe(1); expect(s[0].closed).toBe(true);
    s[0].pts.forEach((p) => { expect(Math.abs(Math.hypot(p.x - 150, p.y - 150) - 100)).toBeLessThan(1.2); expect(Math.abs(p.w - 30)).toBeLessThan(1); });
    expect(s[0].pts.length).toBeLessThanOrEqual(40); expect(s[0].pts.length).toBeGreaterThanOrEqual(16);
  });

  it('two strokes that cross are two strokes, each running straight on through the crossing', () => {
    const s = strokesOf(paint(240, 280, letter('x', 40, 240, 200).shapes));
    expect(s.length).toBe(2);
    s.forEach((st) => {
      expect(st.pts.length).toBeLessThanOrEqual(3);
      expect(lengthOf(st)).toBeGreaterThan(190);
      st.pts.forEach(p => expect(Math.abs(p.w - 28)).toBeLessThan(1.5)); // not the blot of the crossing
    });
    // one falls, one rises
    const slopes = s.map(st => Math.sign((st.pts[st.pts.length - 1].x - st.pts[0].x) * (st.pts[st.pts.length - 1].y - st.pts[0].y)));
    expect(slopes.sort()).toEqual([-1, 1]);
  });

  it('a stem with a bar across it: two strokes, each with its own width', () => {
    const s = strokesOf(paint(300, 400, [...penLine([{ x: 150, y: 40 }, { x: 150, y: 360 }], 14), ...penLine([{ x: 60, y: 140 }, { x: 240, y: 140 }], 9)]));
    expect(s.length).toBe(2);
    const stem = s.find(st => Math.abs(st.pts[0].x - 150) < 2); const cross = s.find(st => st !== stem);
    expect(stem.pts[0].y).toBeLessThan(stem.pts[stem.pts.length - 1].y); // written from the top
    expect(cross.pts[0].x).toBeLessThan(cross.pts[cross.pts.length - 1].x); // and from the left
    widths(stem).forEach(w => expect(Math.abs(w - 28)).toBeLessThan(1.2));
    widths(cross).forEach(w => expect(Math.abs(w - 18)).toBeLessThan(1.2));
    expect(lengthOf(stem)).toBeGreaterThan(300); expect(lengthOf(cross)).toBeGreaterThan(165);
  });

  it('an i is a stem and a dot; the dot is a stroke of no length to speak of', () => {
    const s = strokesOf(paint(120, 300, letter('i', 50, 260, 150).shapes));
    expect(s.length).toBe(2);
    const dot = s.find(st => lengthOf(st) < 3); const stem = s.find(st => st !== dot);
    expect(dot).toBeTruthy(); expect(Math.abs(dot.pts[0].w - 26)).toBeLessThan(1.5);
    expect(lengthOf(stem)).toBeGreaterThan(120);
    // dots can be left out by their length
    expect(strokesOf(paint(120, 300, letter('i', 50, 260, 150).shapes), { minLength: 10 }).length).toBe(1);
  });

  it('a hand-inked S is one long stroke with the pen swelling in the middle', () => {
    const pic = inkedS(400); const s = strokesOf(pic.image);
    expect(s.length).toBe(1); expect(s[0].closed).toBe(false);
    expect(s[0].pts.length).toBeLessThanOrEqual(36);
    s[0].pts.forEach(p => expect(offLine(p, pic.line)).toBeLessThan(2.5));
    const w = widths(s[0]); expect(Math.min(...w)).toBeGreaterThan(22); expect(Math.max(...w)).toBeLessThan(41); expect(Math.max(...w)).toBeGreaterThan(37);
    expect(s[0].pts[0].y).toBeLessThan(s[0].pts[s[0].pts.length - 1].y);
  });

  it('a pale, blurred, grainy S is still one stroke: the rough edge grows no twigs', () => {
    const pic = inkedS(400, WEAK); const s = strokesOf(pic.image);
    expect(s.length).toBe(1);
    expect(s[0].pts.length).toBeLessThanOrEqual(36);
    s[0].pts.forEach(p => expect(offLine(p, pic.line)).toBeLessThan(2.5));
  });

  it('an n is one stroke up the stem and over the arch; a p is a bowl that runs on into its tail', () => {
    const n = strokesOf(printedN(300).image);
    expect(n.length).toBe(1); expect(n[0].pts.length).toBeLessThanOrEqual(20);
    const p = strokesOf(paint(300, 400, letter('p', 60, 250, 180).shapes));
    expect(p.length).toBeLessThanOrEqual(2);
  });

  it('joined-up writing with loops comes out as one stroke, not a piece for every crossing', () => {
    // a row of loops, as in a written "elle": the line crosses itself four times
    const line = Array.from({ length: 400 }, (_, i) => { const t = (i / 399) * 8 * Math.PI; return { x: 80 + t * 22 - 46 * Math.sin(t), y: 150 + 60 * Math.cos(t) }; });
    const s = strokesOf(paint(720, 300, penLine(line, 5)));
    expect(s.length).toBe(1);
    const true0 = lengthOf({ pts: line });
    expect(lengthOf(s[0])).toBeGreaterThan(true0 * 0.96); expect(lengthOf(s[0])).toBeLessThan(true0 * 1.01);
    s[0].pts.forEach(p => expect(offLine(p, line)).toBeLessThan(2.5));
    s[0].pts.forEach(p => expect(Math.abs(p.w - 10)).toBeLessThan(2));
    expect(s[0].pts.length).toBeLessThan(140);
  });

  it('three words of writing are three long strokes', () => {
    const shapes = [];
    [0, 1, 2].forEach((k) => { const line = Array.from({ length: 200 }, (_, i) => { const t = (i / 199) * 5 * Math.PI; return { x: 50 + k * 310 + t * 15 - 30 * Math.sin(t), y: 120 + 45 * Math.cos(t) + 6 * Math.sin(t / 3) }; }); shapes.push(...penLine(line, 4)); });
    const pic = paint(960, 240, shapes, { noise: 6 });
    const t = performance.now(); const s = strokesOf(pic); const ms = performance.now() - t;
    console.log(`three written words, 960 x 240: ${s.length} strokes, ${s.reduce((n, st) => n + st.pts.length, 0)} points, ${ms.toFixed(1)} ms`);
    expect(s.length).toBe(3);
    expect(s[0].pts[0].x).toBeLessThan(s[1].pts[0].x); expect(s[1].pts[0].x).toBeLessThan(s[2].pts[0].x);
    s.forEach(st => expect(lengthOf(st)).toBeGreaterThan(500));
  });

  it('where the pen went back over its own line, the stroke is cut there: an m is three', () => {
    // arches whose stems the pen retraced: nothing tells which way it went, so each arch is a stroke
    const line = Array.from({ length: 200 }, (_, i) => { const t = (i / 199) * 5 * Math.PI; return { x: 60 + t * 14 - 20 * Math.sin(t), y: 120 + 40 * Math.cos(t) + 6 * Math.sin(t / 3) }; });
    const s = strokesOf(paint(330, 240, penLine(line, 4), { noise: 6 }));
    expect(s.length).toBe(3);
    expect(s.reduce((n, st) => n + lengthOf(st), 0)).toBeGreaterThan(380);
  });

  it('gives font units, y up, when told where the picture stands', () => {
    const image = paint(300, 200, [bar(40, 80, 260, 120)]); const p = ready(image);
    const [s] = traceCentre(p.mask, p.width, p.height, { place: { x: 100, y: -50, width: 600, height: 400 } });
    expect(Math.abs(s.pts[0].y - (-50 + 400 - 200))).toBeLessThan(2);
    expect(Math.abs(s.pts[0].x - (100 + 120))).toBeLessThan(6);
    expect(Math.abs(s.pts[0].w - 80)).toBeLessThan(2);
  });

  it('gives nothing for an empty picture, and keeps the twigs when asked to', () => {
    expect(traceCentre(new Uint8Array(400), 20, 20)).toEqual([]);
    const pic = inkedS(400, WEAK); const p = ready(pic.image);
    const all = traceCentre(p.mask, p.width, p.height, { spur: 0, calm: 0, detail: 0.25 });
    expect(all.reduce((n, st) => n + st.pts.length, 0)).toBeGreaterThan(40);
  });
});
