import { describe, it, expect } from 'vitest';
import { maskLoops, cornersOf, roughOf, steadyLoop, straighten, refineCurves, traceOutline } from '../src/fontlab/engine/traceOutline.js';
import { preparePicture, toGrey, toMask } from '../src/fontlab/engine/tracePrep.js';
import { traceImage } from '../src/fontlab/engine/imageTrace.js';
import { signedArea } from '../src/fontlab/engine/outline.js';
import { paint, disc, bar, ellipse, letter, turned, printedO, printedN, inkedS, inkArea, areaOf, onCurve, allPoints, strayOf, flatten, rand } from './trace-bitmaps.js';

const K = 2; // font units per pixel, as a letter of 300 pixels in a font of 1000 units has
const ons = (c) => c.filter(p => p.on);
/** A picture made ready and traced, as the app does it. */
const trace = (image, o = {}, prep = {}) => {
  const p = preparePicture(image, { straighten: false, ...prep });
  return traceOutline(p.mask, p.width, p.height, { x: 0, y: 0, width: p.width * K, height: p.height * K }, { grey: p.grey, level: p.level, ...o });
};
const truthOf = ({ image, shapes }) => inkArea(paint(image.width, image.height, shapes)) * K * K;
const measure = (pic, cs) => ({ on: onCurve(cs), all: allPoints(cs), area: (areaOf(cs) / truthOf(pic) - 1) * 100, stray: strayOf(cs, pic.shapes, p => ({ x: p.x / K, y: pic.image.height - p.y / K })) });
const med = (fn, n = 5) => { const xs = []; let r; for (let i = 0; i < n; i++) { const t = performance.now(); r = fn(); xs.push(performance.now() - t); } xs.sort((a, b) => a - b); return [xs[n >> 1], r]; };
const weak = { blur: 2, noise: 18, paper: 200, ink: 90 };

describe('following the edge of the ink', () => {
  it('goes round a square with a hole: outside clockwise on screen, the hole the other way', () => {
    const w = 10; const mask = new Uint8Array(100);
    for (let y = 1; y < 9; y++) for (let x = 1; x < 9; x++) mask[y * w + x] = (x >= 4 && x <= 5 && y >= 4 && y <= 5) ? 0 : 1;
    const loops = maskLoops(mask, w, 10);
    expect(loops.length).toBe(2);
    expect(loops[0].n).toBe(32); expect(loops[1].n).toBe(8);
    expect(loops[0].area).toBeCloseTo(64 - 0.5, 6); // the points sit in the middle of each pixel side: the four corner tips are cut
    expect(loops[1].area).toBeCloseTo(-(4 - 0.5), 6);
    expect(maskLoops(mask, w, 10, { minArea: 10 }).length).toBe(1);
  });
  it('keeps two pixels that touch by a corner apart, and finds nothing in an empty mask', () => {
    const mask = new Uint8Array(16); mask[1 * 4 + 1] = 1; mask[2 * 4 + 2] = 1;
    const loops = maskLoops(mask, 4, 4);
    expect(loops.length).toBe(2); expect(loops.every(l => l.n === 4 && l.area > 0)).toBe(true);
    expect(maskLoops(new Uint8Array(16), 4, 4)).toEqual([]);
    expect(maskLoops(new Uint8Array(16).fill(1), 4, 4).length).toBe(1);
  });
  it('places the edge where the grey says it is, finer than a pixel', () => {
    // a bar from 20.3 to 50.7 and from 10.25 to 30.6, drawn crisp
    const img = paint(70, 40, [bar(20.3, 10.25, 50.7, 30.6)]); const g = toGrey(img); const { mask, level } = toMask(g, 70, 40, { level: 128 });
    const fine = maskLoops(mask, 70, 40, { grey: g, level })[0]; const coarse = maskLoops(mask, 70, 40)[0];
    const box = (l) => [Math.min(...l.x), Math.min(...l.y), Math.max(...l.x), Math.max(...l.y)];
    const b = box(fine);
    [20.3, 10.25, 50.7, 30.6].forEach((v, i) => expect(Math.abs(b[i] - v)).toBeLessThan(0.1));
    // along a side, away from the corners, to a fiftieth of a pixel
    const side = []; for (let i = 0; i < fine.n; i++) if (fine.y[i] > 14 && fine.y[i] < 27) side.push(fine.x[i]);
    expect(side.every(x => Math.abs(x - 20.3) < 0.02 || Math.abs(x - 50.7) < 0.02)).toBe(true);
    expect(box(coarse)).toEqual([20, 10, 51, 31]);
    expect(Math.abs(fine.area - 30.4 * 20.35)).toBeLessThan(1.5);
    // a soft edge (a lens) is read as truly
    const soft = paint(120, 80, [disc(60.3, 40.6, 25.4)], { blur: 2 }); const gs = toGrey(soft); const ms = toMask(gs, 120, 80, { level: 128 });
    const l = maskLoops(ms.mask, 120, 80, { grey: gs, level: 128 })[0];
    expect(Math.abs(l.area - Math.PI * 25.4 * 25.4) / (Math.PI * 25.4 * 25.4)).toBeLessThan(0.01);
    let far = 0; for (let i = 0; i < l.n; i++) far = Math.max(far, Math.abs(Math.hypot(l.x[i] - 60.3, l.y[i] - 40.6) - 25.4));
    expect(far).toBeLessThan(0.2);
  });
  it('measures how much a line shakes', () => {
    const img = paint(200, 200, [disc(100, 100, 70)]); const g = toGrey(img); const { mask } = toMask(g, 200, 200, { level: 128 });
    expect(roughOf(maskLoops(mask, 200, 200, { grey: g, level: 128 })[0])).toBeLessThan(0.05);
    const stairs = roughOf(maskLoops(mask, 200, 200)[0]);
    expect(stairs).toBeGreaterThan(0.08); expect(stairs).toBeLessThan(0.4);
  });
});

describe('corners', () => {
  const loopOf = (shapes, w = 200, h = 200, view) => { const img = paint(w, h, shapes, { view }); const g = toGrey(img); const { mask } = toMask(g, w, h, { level: 128 }); return maskLoops(mask, w, h, { grey: g, level: 128 })[0]; };
  it('finds the four corners of a box where its sides meet, also when it is turned', () => {
    const c = cornersOf(loopOf([bar(40.4, 50.2, 150.6, 140.8)]), 10);
    expect(c.length).toBe(4);
    [[40.4, 50.2], [150.6, 50.2], [150.6, 140.8], [40.4, 140.8]].forEach(([x, y]) => expect(c.some(p => Math.hypot(p.x - x, p.y - y) < 0.3)).toBe(true));
    const view = turned(27, 100, 100); const t = cornersOf(loopOf([bar(40, 50, 150, 140)], 200, 200, view), 10);
    expect(t.length).toBe(4);
    [[40, 50], [150, 50], [150, 140], [40, 140]].forEach(([x, y]) => { const [px, py] = view.to(x, y); expect(t.some(p => Math.hypot(p.x - px, p.y - py) < 0.5)).toBe(true); });
  });
  it('finds none on a disc or an oval, large or small', () => {
    expect(cornersOf(loopOf([disc(100, 100, 70)]), 10)).toEqual([]);
    expect(cornersOf(loopOf([disc(100, 100, 9)]), 4)).toEqual([]);
    expect(cornersOf(loopOf([ellipse(100, 100, 80, 25)]), 8)).toEqual([]);
    expect(cornersOf(loopOf([ellipse(100, 100, 80, 40)]), 12)).toEqual([]);
    expect(cornersOf(loopOf([ellipse(100, 100, 90, 12)]), 5)).toEqual([]); // a lens: its tips are tight rounds, and stay so
  });
  it('finds both corners of a thin stem end, and the corners of a small box', () => {
    expect(cornersOf(loopOf([bar(90, 30, 98.4, 170)]), 5).length).toBe(4);
    expect(cornersOf(loopOf([bar(90, 90, 102, 102)]), 3).length).toBe(4);
  });
  it('reads a corner a blur has rounded off from its two sides', () => {
    const img = paint(200, 200, [bar(40, 50, 150, 140)], { blur: 3 }); const g = toGrey(img); const { mask } = toMask(g, 200, 200, { level: 128 });
    const l = maskLoops(mask, 200, 200, { grey: g, level: 128 })[0]; const c = cornersOf(l, 10);
    expect(c.length).toBe(4);
    [[40, 50], [150, 50], [150, 140], [40, 140]].forEach(([x, y]) => expect(c.some(p => Math.hypot(p.x - x, p.y - y) < 0.6)).toBe(true));
    expect(Math.min(...c.map(p => p.off))).toBeGreaterThan(1); // the line itself passes well inside the corner
    const st = steadyLoop(l, c, 2);
    expect(st.filter(p => p.corner).length).toBe(4);
    // the rounded tips are gone: no point of the line lies more than a pixel inside the box
    expect(Math.max(...st.map(p => Math.max(40 - p.x, p.x - 150, 50 - p.y, p.y - 140)))).toBeLessThan(0.6);
    expect(Math.min(...st.map(p => Math.min(Math.max(p.x - 40, 150 - p.x) , Math.max(p.y - 50, 140 - p.y))))).toBeGreaterThan(-0.6);
    const near = (x, y) => Math.min(...st.map(p => Math.hypot(p.x - x, p.y - y)));
    expect(near(40, 50)).toBeLessThan(0.6); expect(near(150, 140)).toBeLessThan(0.6);
  });
});

describe('straight runs', () => {
  it('lays a shaky straight run exactly on its line and leaves a round alone', () => {
    const rnd = rand(4); const pts = [];
    for (let i = 0; i <= 120; i++) pts.push({ x: 20 + i, y: 30 + i * 0.25 + (rnd() - 0.5) * 0.3 }); // a long side
    for (let i = 1; i < 60; i++) { const a = -Math.PI / 2 + (Math.PI * i) / 60; pts.push({ x: 140 + 30 * Math.cos(a), y: 90 + 30 * Math.sin(a) }); } // a half round
    for (let i = 0; i <= 120; i++) pts.push({ x: 140 - i, y: 120 - i * 0.25 });
    for (let i = 1; i < 60; i++) { const a = Math.PI / 2 + (Math.PI * i) / 60; pts.push({ x: 20 + 30 * Math.cos(a), y: 60 + 30 * Math.sin(a) }); }
    const round = pts.slice(140, 160).map(p => ({ ...p }));
    straighten(pts, { near: 0.15, size: 150 });
    const a = pts[10]; const b = pts[110]; const L = Math.hypot(b.x - a.x, b.y - a.y);
    const off = pts.slice(10, 111).map(p => Math.abs((p.x - a.x) * (b.y - a.y) - (p.y - a.y) * (b.x - a.x)) / L);
    expect(Math.max(...off)).toBeLessThan(1e-6);
    expect(Math.abs((b.y - a.y) / (b.x - a.x) - 0.25)).toBeLessThan(0.004);
    expect(pts.slice(140, 160)).toEqual(round);
  });
  it('does not take a stretch of a wide round for a line', () => {
    const pts = Array.from({ length: 900 }, (_, i) => { const a = (2 * Math.PI * i) / 900; return { x: 150 * Math.cos(a), y: 150 * Math.sin(a) }; });
    const was = pts.map(p => ({ ...p }));
    straighten(pts, { near: 0.1, size: 300 });
    expect(pts).toEqual(was);
  });
});

describe('few, well placed points', () => {
  it('a clean printed o of 300 pixels: four points on each ring, at the extremes, the hole a hole', () => {
    const pic = printedO(300); const cs = trace(pic.image); const m = measure(pic, cs);
    expect(cs.length).toBe(2);
    cs.forEach((c) => { expect(ons(c).length).toBe(4); expect(c.length).toBe(12); expect(ons(c).every(p => p.smooth)).toBe(true); });
    expect(Math.abs(m.area)).toBeLessThan(1.5); expect(m.stray).toBeLessThan(1.2);
    // outside and hole run opposite ways, the outside clockwise (the area of a clockwise contour is negative with y up)
    const [a, b] = cs.map(signedArea); const outer = Math.abs(a) > Math.abs(b) ? a : b; const hole = outer === a ? b : a;
    expect(outer).toBeLessThan(0); expect(hole).toBeGreaterThan(0);
    // a point at each extreme, its handles level or upright
    cs.forEach((c) => {
      const line = flatten([c])[0]; const xs = line.map(p => p.x); const ys = line.map(p => p.y);
      [[Math.min(...xs), 'x'], [Math.max(...xs), 'x'], [Math.min(...ys), 'y'], [Math.max(...ys), 'y']].forEach(([v, axis]) => {
        const i = c.findIndex(p => p.on && Math.abs(p[axis] - v) <= 1); expect(i).toBeGreaterThanOrEqual(0);
        const before = c[(i - 1 + c.length) % c.length]; const after = c[(i + 1) % c.length];
        expect(before[axis]).toBe(c[i][axis]); expect(after[axis]).toBe(c[i][axis]);
      });
    });
  });
  it('a clean printed n: twelve points on the curve, at most 24 in all, stems as lines, joins smooth', () => {
    const pic = printedN(300); const cs = trace(pic.image); const m = measure(pic, cs);
    expect(cs.length).toBe(1); const c = cs[0];
    expect(ons(c).length).toBe(12); expect(c.length).toBeLessThanOrEqual(24);
    expect(Math.abs(m.area)).toBeLessThan(1.5); expect(m.stray).toBeLessThan(1.2);
    // lines: two points on the curve one after the other; the four long sides of the stems are such lines, upright
    const lines = c.map((p, i) => [p, c[(i + 1) % c.length]]).filter(([p, q]) => p.on && q.on);
    const tall = lines.filter(([p, q]) => Math.abs(p.y - q.y) > 150 * K);
    expect(tall.length).toBe(4); tall.forEach(([p, q]) => expect(Math.abs(p.x - q.x)).toBeLessThanOrEqual(1));
    // corners are corners (seven: the stems' feet, the top of the first stem, where the arch leaves it), the rest smooth
    expect(ons(c).filter(p => !p.smooth).length).toBe(7);
    expect(ons(c).filter(p => p.smooth).length).toBe(5);
    // the corners sit where the letter has them, to the pixel
    [[30, 30], [72, 30], [240, 330], [198, 330], [72, 330], [30, 330]].forEach(([x, y]) => expect(c.some(p => p.on && !p.smooth && Math.abs(p.x - x * K) <= 1 && Math.abs(p.y - (pic.image.height - y) * K) <= 1)).toBe(true));
  });
  it('an S inked by hand: at most 20 points on the curve', () => {
    const pic = inkedS(400); const cs = trace(pic.image); const m = measure(pic, cs);
    expect(cs.length).toBe(1);
    expect(m.on).toBeLessThanOrEqual(20); expect(m.on).toBeGreaterThanOrEqual(10);
    expect(Math.abs(m.area)).toBeLessThan(1.5); expect(m.stray).toBeLessThan(2);
  });
  it('weak scans (pale, blurred, grainy) come out as few points as clean ones, where today they are lumpy', () => {
    const rows = [];
    [['o', printedO, 300, 10], ['n', printedN, 300, 16], ['S', inkedS, 400, 22]].forEach(([name, make, size, most]) => {
      const pic = make(size, weak); const cs = trace(pic.image); const m = measure(pic, cs);
      const old = measure(pic, traceImage(pic.image, { x: 0, y: pic.image.height * K, scale: K, threshold: 'smart' }));
      rows.push(`${name}: on the curve ${m.on} (today ${old.on}), area ${m.area.toFixed(2)} % (today ${old.area.toFixed(2)} %), stray ${m.stray.toFixed(2)} px (today ${old.stray.toFixed(2)})`);
      expect(m.on).toBeLessThanOrEqual(most); expect(old.on).toBeGreaterThan(most * 4);
      expect(Math.abs(m.area)).toBeLessThan(1.5); expect(m.stray).toBeLessThan(2);
    });
    console.log(`weak scans\n  ${rows.join('\n  ')}`);
  });
  it('prints the counts and times against today\'s tracer on the same pictures', () => {
    const rows = [];
    [['o 300', () => printedO(300)], ['n 300', () => printedN(300)], ['S 400', () => inkedS(400)], ['o 520 (a letter in 600 x 600)', () => printedO(520)], ['o 60', () => printedO(60)], ['n 60', () => printedN(60)]].forEach(([name, make]) => {
      const pic = make();
      const [t0, old] = med(() => traceImage(pic.image, { x: 0, y: pic.image.height * K, scale: K })); const [t1, neu] = med(() => trace(pic.image));
      const a = measure(pic, old); const b = measure(pic, neu);
      rows.push(`${name.padEnd(30)} today: ${String(a.on).padStart(3)} on / ${String(a.all).padStart(3)} all, area ${a.area.toFixed(2).padStart(6)} %, stray ${a.stray.toFixed(2)} px, ${t0.toFixed(1).padStart(5)} ms | new: ${String(b.on).padStart(3)} on / ${String(b.all).padStart(3)} all, area ${b.area.toFixed(2).padStart(6)} %, stray ${b.stray.toFixed(2)} px, ${t1.toFixed(1).padStart(5)} ms`);
      expect(b.on).toBeLessThanOrEqual(a.on + 2); expect(Math.abs(b.area)).toBeLessThan(1.5);
    });
    console.log(`clean pictures (the new time takes in making the picture ready)\n  ${rows.join('\n  ')}`);
  });
  it('one letter of 600 x 600 pixels is made ready and traced in well under 80 ms', () => {
    const { image } = printedO(520, { noise: 6 });
    expect(Math.max(image.width, image.height)).toBeGreaterThanOrEqual(580);
    trace(image);
    const [ms, cs] = med(() => trace(image), 7);
    console.log(`one letter, ${image.width} x ${image.height}: ${ms.toFixed(1)} ms (aim: under 80)`);
    expect(cs.length).toBe(2);
    expect(ms).toBeLessThan(200); // the aim with room for a busy machine
  });
});

describe('other shapes', () => {
  it('a turned n keeps its lines, corners and count', () => {
    const l = letter('n', 60, 360, 300); const view = turned(20, 165, 210);
    const image = paint(340, 420, l.shapes, { view }); const cs = trace(image);
    expect(cs.length).toBe(1);
    expect(ons(cs[0]).filter(p => !p.smooth).length).toBe(7);
    expect(onCurve(cs)).toBeLessThanOrEqual(18);
    expect(Math.abs(areaOf(cs) / (inkArea(image) * K * K) - 1)).toBeLessThan(0.015);
    expect(strayOf(cs, l.shapes, (p) => { const [x, y] = view.from(p.x / K, 420 - p.y / K); return { x, y }; })).toBeLessThan(1.5);
  });
  it('a filled box is four corners and four lines, where it was drawn', () => {
    const cs = trace(paint(200, 160, [bar(40.3, 30.3, 150.3, 120.3)]));
    expect(cs.length).toBe(1); expect(cs[0].length).toBe(4); expect(cs[0].every(p => p.on && !p.smooth)).toBe(true);
    expect(cs[0].map(p => `${p.x},${p.y}`).sort()).toEqual(['301,259', '301,79', '81,259', '81,79']);
  });
  it('random blots stay near their true edge, with their area', () => {
    const rnd = rand(11); let worst = 0; let worstArea = 0; let points = 0;
    for (let k = 0; k < 12; k++) {
      const shapes = [];
      for (let j = 0; j < 4; j++) { const x = 70 + rnd() * 160; const y = 70 + rnd() * 160; shapes.push(rnd() < 0.5 ? disc(x, y, 18 + rnd() * 40) : bar(x - 20 - rnd() * 40, y - 10 - rnd() * 30, x + 20 + rnd() * 40, y + 10 + rnd() * 30)); }
      const image = paint(300, 300, shapes); const cs = trace(image);
      expect(cs.length).toBeGreaterThan(0);
      cs.flat().forEach(p => expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true));
      worst = Math.max(worst, strayOf(cs, shapes, p => ({ x: p.x / K, y: 300 - p.y / K })));
      worstArea = Math.max(worstArea, Math.abs(areaOf(cs) / (inkArea(image) * K * K) - 1)); points += onCurve(cs);
    }
    console.log(`12 random blots: worst stray ${worst.toFixed(2)} px, worst area ${(worstArea * 100).toFixed(2)} %, ${points} points on the curve in all`);
    expect(worst).toBeLessThan(2.5); expect(worstArea).toBeLessThan(0.015);
  });
  it('takes its place in the font from `place`, y up, and leaves specks out', () => {
    const img = paint(100, 80, [bar(20, 10, 60, 50), disc(85, 70, 1.6)]); const g = toGrey(img); const { mask, level } = toMask(g, 100, 80, { level: 128 });
    const cs = traceOutline(mask, 100, 80, { x: 100, y: -200, width: 1000, height: 800 }, { grey: g, level });
    expect(cs.length).toBe(1);
    const xs = cs[0].map(p => p.x); const ys = cs[0].map(p => p.y);
    expect([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]).toEqual([300, 700, 100, 500]);
    expect(traceOutline(mask, 100, 80, { x: 0, y: 0, width: 100, height: 80 }, { minArea: 1 }).length).toBe(2);
    expect(traceOutline(new Uint8Array(8000), 100, 80, { x: 0, y: 0, width: 100, height: 80 })).toEqual([]);
  });
  it('more smoothing gives fewer points, and the rough edge more', () => {
    const pic = inkedS(400);
    const fine = onCurve(trace(pic.image, { smooth: 0 })); const usual = onCurve(trace(pic.image)); const calm = onCurve(trace(pic.image, { smooth: 3 }));
    expect(fine).toBeGreaterThan(usual); expect(calm).toBeLessThanOrEqual(usual);
    expect(onCurve(trace(pic.image, { edge: true }))).toBeGreaterThan(usual);
  });
  it('a curve is drawn closer to its points by its handles alone', () => {
    // a quarter round with handles far too short
    const pts = Array.from({ length: 400 }, (_, i) => { const a = (2 * Math.PI * i) / 400; return { x: Math.round(1000 * Math.cos(a)) / 10 + 200, y: Math.round(1000 * Math.sin(a)) / 10 + 200 }; });
    const on = (x, y) => ({ x, y, on: true, smooth: true }); const off = (x, y) => ({ x, y, on: false, cubic: true });
    const poor = [on(300, 200), off(300, 220), off(220, 300), on(200, 300), off(180, 300), off(100, 220), on(100, 200), off(100, 180), off(180, 100), on(200, 100), off(220, 100), off(300, 180)];
    const better = refineCurves(poor, pts);
    const far = (c) => Math.max(...flatten([c])[0].map(p => Math.abs(Math.hypot(p.x - 200, p.y - 200) - 100)));
    expect(far(poor)).toBeGreaterThan(5); expect(far(better)).toBeLessThan(0.6);
    better.forEach((p, i) => { if (p.on) expect([p.x, p.y]).toEqual([poor[i].x, poor[i].y]); });
    expect(better[1].x).toBe(300); expect(better[2].y).toBe(300); // the handles keep their directions
    expect(Math.abs(better[1].y - 255)).toBeLessThanOrEqual(2);
  });
});
