import { describe, it, expect } from 'vitest';
import { toGrey, grainOf, calm, flattenLight, otsuLevel, histogramOf, toMask, labelMask, despeckle, findSkew, turnGrey, inkBox, cropTo, fourPointMap, mapPoint, warpFour, scanQuality, preparePicture, dropRules } from '../src/fontlab/engine/tracePrep.js';
import { paint, disc, ring, bar, sheet, turned, seenAt, inkOf, rand } from './trace-bitmaps.js';

const count = (m) => m.reduce((s, v) => s + v, 0);
/** How much two masks share: the ink in both over the ink in either. */
const share = (a, b) => { let both = 0; let any = 0; for (let i = 0; i < a.length; i++) { both += a[i] & b[i]; any += a[i] | b[i]; } return both / any; };
const differ = (a, b) => { let n = 0; for (let i = 0; i < a.length; i++) n += a[i] ^ b[i]; return n; };
const maskOf = (image, o) => { const g = toGrey(image); return toMask(g, image.width, image.height, o).mask; };

describe('grey levels', () => {
  it('reads colours, turns light letters dark, and takes see-through parts for paper', () => {
    const data = new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255, 255, 0, 0, 255, 0, 0, 0, 0, 0, 0, 0, 128]);
    expect([...toGrey({ data, width: 5, height: 1 })]).toEqual([255, 0, 77, 255, 127]);
    expect([...toGrey({ data, width: 5, height: 1 }, { invert: true })].slice(0, 2)).toEqual([0, 255]);
  });
  it('takes a grey picture as it is', () => {
    const g = new Uint8Array([1, 2, 3, 4]);
    expect(toGrey({ data: g, width: 2, height: 2 })).toBe(g);
    expect([...toGrey({ data: g, width: 2, height: 2 }, { invert: true })]).toEqual([254, 253, 252, 251]);
  });
  it('measures grain, and calming takes most of it away', () => {
    const clean = toGrey(paint(200, 200, [disc(100, 100, 60)]));
    const noisy = toGrey(paint(200, 200, [disc(100, 100, 60)], { noise: 15 }));
    expect(grainOf(clean, 200, 200)).toBeLessThan(1);
    const g = grainOf(noisy, 200, 200);
    expect(g).toBeGreaterThan(10); expect(g).toBeLessThan(20);
    expect(grainOf(calm(noisy, 200, 200, 2), 200, 200)).toBeLessThan(g / 4);
    expect(calm(noisy, 200, 200, 0)).toBe(noisy);
  });
});

describe('uneven light', () => {
  const shapes = [ring(150, 150, 70, 20), bar(300, 60, 330, 240), ring(480, 150, 70, 20)];
  const truth = inkOf(paint(640, 300, shapes));
  // darker towards the right, with a soft shadow in the lower left corner
  const light = (x, y) => (1 - 0.65 * (x / 640)) * (1 - 0.35 * Math.max(0, 1 - Math.hypot(x - 40, y - 280) / 260));
  const photo = paint(640, 300, shapes, { light });
  it('fools a single grey level', () => {
    expect(differ(maskOf(photo), truth)).toBeGreaterThan(count(truth) * 0.3);
  });
  it('is taken out, and the ink is found as on an evenly lit page', () => {
    const g = toGrey(photo); const flat = flattenLight(g, 640, 300);
    expect(flat).not.toBe(g);
    const m = toMask(flat, 640, 300).mask;
    expect(differ(m, truth)).toBeLessThan(count(truth) * 0.03);
    expect(share(m, truth)).toBeGreaterThan(0.97);
  });
  it('does not take a fat letter that fills the picture for a shadow', () => {
    const g = toGrey(paint(200, 160, [bar(40, 30, 150, 120)]));
    expect(flattenLight(g, 200, 160)).toBe(g);
    const lit = toGrey(paint(200, 160, [bar(40, 30, 150, 120)], { light: (x) => 1 - 0.4 * (x / 200) }));
    const m = toMask(flattenLight(lit, 200, 160), 200, 160).mask;
    expect(differ(m, inkOf(paint(200, 160, [bar(40, 30, 150, 120)])))).toBeLessThan(60);
  });
  it('leaves an evenly lit picture alone', () => {
    const g = toGrey(paint(640, 300, shapes));
    expect(flattenLight(g, 640, 300)).toBe(g);
    const grainy = toGrey(paint(640, 300, shapes, { noise: 6 }));
    expect(flattenLight(grainy, 640, 300)).toBe(grainy);
  });
});

describe('ink and paper', () => {
  it('finds the level between them, takes a level by hand, and makes strokes heavier or lighter', () => {
    const img = paint(240, 240, [ring(120, 120, 70, 24)], { blur: 2, paper: 220, ink: 60 });
    const g = toGrey(img);
    const level = otsuLevel(histogramOf(g));
    expect(level).toBeGreaterThan(110); expect(level).toBeLessThan(170);
    const auto = toMask(g, 240, 240); expect(auto.level).toBe(level);
    expect(toMask(g, 240, 240, { level: 90 }).level).toBe(90);
    const light = count(toMask(g, 240, 240, { weight: -30 }).mask); const heavy = count(toMask(g, 240, 240, { weight: 30 }).mask);
    expect(light).toBeLessThan(count(auto.mask)); expect(heavy).toBeGreaterThan(count(auto.mask));
    // the ring's line is about 24 thick: 30 levels move each edge by about one pixel
    expect((heavy - light) / (2 * Math.PI * 70)).toBeGreaterThan(1.5); expect((heavy - light) / (2 * Math.PI * 70)).toBeLessThan(6);
    expect(otsuLevel(histogramOf(new Uint8Array(50).fill(200)))).toBe(128);
  });
  it('numbers the pieces in reading order with their boxes', () => {
    const w = 12; const m = new Uint8Array(w * 6);
    [[1, 1], [2, 2], [8, 1], [9, 1], [8, 2]].forEach(([x, y]) => { m[y * w + x] = 1; });
    const eight = labelMask(m, w, 6);
    expect(eight.count).toBe(2);
    expect([eight.x0[1], eight.y0[1], eight.x1[1], eight.y1[1], eight.area[1]]).toEqual([1, 1, 3, 3, 2]);
    expect([eight.x0[2], eight.y0[2], eight.x1[2], eight.y1[2], eight.area[2]]).toEqual([8, 1, 10, 3, 3]);
    expect(labelMask(m, w, 6, false).count).toBe(3);
    expect(labelMask(new Uint8Array(12), 4, 3).count).toBe(0);
  });
  it('takes out specks and pinholes, and leaves a clean mask as it is', () => {
    const clean = inkOf(paint(200, 200, [ring(100, 100, 60, 30)]));
    expect(despeckle(clean, 200, 200)).toBe(clean);
    const dirty = clean.slice(); const rnd = rand(5);
    for (let k = 0; k < 60; k++) { const i = Math.floor(rnd() * dirty.length); dirty[i] ^= 1; }
    expect(labelMask(dirty, 200, 200).count).toBeGreaterThan(10);
    const out = despeckle(dirty, 200, 200);
    expect(labelMask(out, 200, 200).count).toBe(1);
    expect(differ(out, clean)).toBeLessThan(12); // only flips on the very edge stay
  });
});

describe('a crooked page', () => {
  const page = (deg, o = {}) => sheet(900, 600, { rows: 3, cols: 7, size: 70, view: deg ? turned(deg, 450, 300) : null, ...o });
  it('finds the turn within 0.3 degrees', () => {
    const found = [-12, -7.3, -2, 0.8, 3.4, 9.6].map((deg) => { const { image } = page(deg); return [deg, findSkew(maskOf(image), 900, 600)]; });
    console.log('skew found:', found.map(([d, s]) => `${d} -> ${s.angle.toFixed(2)} (sure ${s.sure.toFixed(2)})`).join(', '));
    found.forEach(([deg, s]) => { expect(Math.abs(s.angle - deg)).toBeLessThan(0.3); expect(s.sure).toBeGreaterThan(0.3); });
  });
  it('finds it on a grainy, unevenly lit photo too', () => {
    const { image } = page(4.2, { noise: 12, light: (x) => 1 - 0.3 * (x / 900) });
    const p = preparePicture(image, { straighten: false });
    expect(Math.abs(findSkew(p.mask, p.width, p.height).angle - 4.2)).toBeLessThan(0.3);
  });
  it('says 0 for a straight page, and for a picture with no line to go by', () => {
    expect(findSkew(maskOf(page(0).image), 900, 600).angle).toBe(0);
    const round = findSkew(inkOf(paint(300, 300, [ring(150, 150, 100, 30)])), 300, 300);
    expect(round.angle).toBe(0); expect(round.sure).toBeLessThan(0.12);
    expect(findSkew(new Uint8Array(100), 10, 10)).toEqual({ angle: 0, sure: 0 });
  });
  it('turns it straight: the letters land where they are on a straight page', () => {
    const straight = toGrey(page(0).image); const g = toGrey(page(6).image);
    const { angle } = findSkew(toMask(g, 900, 600).mask, 900, 600);
    const t = turnGrey(g, 900, 600, -angle);
    expect(t.width).toBeGreaterThan(900);
    // the middle of the picture stays the middle
    const ox = Math.round((t.width - 900) / 2); const oy = Math.round((t.height - 600) / 2);
    const cut = cropTo(t.grey, t.width, t.height, { x0: ox, y0: oy, x1: ox + 900, y1: oy + 600 });
    expect(share(toMask(cut.data, 900, 600, { level: 128 }).mask, toMask(straight, 900, 600, { level: 128 }).mask)).toBeGreaterThan(0.9);
    expect(Math.abs(findSkew(toMask(t.grey, t.width, t.height).mask, t.width, t.height).angle)).toBeLessThan(0.3);
    // `back` says where a place came from
    const [a, b, c, d, e, f] = t.back; const mid = { x: a * (t.width / 2 - 0.5) + b * (t.height / 2 - 0.5) + c, y: d * (t.width / 2 - 0.5) + e * (t.height / 2 - 0.5) + f };
    expect(mid.x).toBeCloseTo(449.5, 3); expect(mid.y).toBeCloseTo(299.5, 3);
  });
  it('does nothing for no turn, and quarter turns move the pixels as they are', () => {
    const g = toGrey(paint(60, 40, [bar(5, 5, 30, 12), disc(45, 28, 8)]));
    expect(turnGrey(g, 60, 40, 0).grey).toBe(g);
    expect(turnGrey(g, 60, 40, 360).grey).toBe(g);
    const q = turnGrey(g, 60, 40, 90);
    expect([q.width, q.height]).toEqual([40, 60]);
    expect(q.grey[0 * 40 + 39]).toBe(g[0]); // the top-left corner goes to the top-right
    let r = { grey: g, width: 60, height: 40 };
    for (let k = 0; k < 4; k++) r = turnGrey(r.grey, r.width, r.height, 90);
    expect([...r.grey]).toEqual([...g]);
    const half = turnGrey(g, 60, 40, 180); expect(half.grey[40 * 60 - 1]).toBe(g[0]);
    const back = turnGrey(turnGrey(g, 60, 40, 270).grey, 40, 60, 90); expect([...back.grey]).toEqual([...g]);
  });
});

describe('a page seen at an angle', () => {
  const quad = [{ x: 70, y: 40 }, { x: 830, y: 85 }, { x: 870, y: 560 }, { x: 30, y: 520 }];
  it('is pulled square from its four corners', () => {
    const straight = sheet(900, 600, { rows: 3, cols: 7, size: 70 });
    const seen = sheet(900, 600, { rows: 3, cols: 7, size: 70, view: seenAt(900, 600, quad.map(p => [p.x, p.y])) });
    const g = toGrey(seen.image);
    expect(share(toMask(g, 900, 600, { level: 128 }).mask, inkOf(straight.image))).toBeLessThan(0.5);
    const r = warpFour(g, 900, 600, quad, { width: 900, height: 600 });
    const m = toMask(r.grey, 900, 600, { level: 128 }).mask;
    expect(share(m, inkOf(straight.image))).toBeGreaterThan(0.93);
    // every letter's box within two pixels of where it was drawn
    const parts = labelMask(m, 900, 600);
    straight.boxes.flat().forEach(([x0, y0, x1, y1]) => {
      let near = false;
      for (let i = 1; i <= parts.count && !near; i++) near = Math.abs(parts.x0[i] - x0) <= 2 && Math.abs(parts.x1[i] - x1) <= 2 && (Math.abs(parts.y0[i] - y0) <= 2 || Math.abs(parts.y1[i] - y1) <= 2);
      expect(near).toBe(true);
    });
    const p = mapPoint(r.back, 0, 0); expect(p.x).toBeCloseTo(70, 6); expect(p.y).toBeCloseTo(40, 6);
  });
  it('takes the size of the page as seen, and leaves a square page alone', () => {
    const g = toGrey(paint(200, 100, [bar(20, 20, 180, 80)]));
    expect(warpFour(g, 200, 100, [{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 100 }, { x: 0, y: 100 }]).grey).toBe(g);
    const r = warpFour(g, 200, 100, [{ x: 20, y: 20 }, { x: 180, y: 20 }, { x: 180, y: 80 }, { x: 20, y: 80 }]);
    expect([r.width, r.height]).toEqual([160, 60]);
    expect(Math.max(...r.grey)).toBeLessThan(60); // all ink
    expect(fourPointMap([{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 2 }, { x: 3, y: 3 }], [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }])).toBeNull();
  });
});

describe('cutting to the ink', () => {
  it('finds the box of the ink and cuts to it', () => {
    const m = inkOf(paint(100, 80, [bar(20, 30, 61, 55)]));
    expect(inkBox(m, 100, 80)).toEqual({ x0: 20, y0: 30, x1: 61, y1: 55 });
    expect(inkBox(new Uint8Array(20), 5, 4)).toBeNull();
    const c = cropTo(m, 100, 80, inkBox(m, 100, 80), 3);
    expect([c.width, c.height, c.x, c.y]).toEqual([47, 31, 17, 27]);
    expect(count(c.data)).toBe(count(m));
    expect(cropTo(m, 100, 80, { x0: 0, y0: 0, x1: 100, y1: 80 }).data).toBe(m);
    expect(cropTo(m, 100, 80, { x0: 2, y0: 2, x1: 98, y1: 78 }, 5).data).toBe(m);
  });
});

describe('a weak scan is named', () => {
  const shapes = [ring(100, 100, 60, 18), bar(200, 40, 218, 160)];
  const ask = (o, sh = shapes, w = 280, h = 200) => { const g = toGrey(paint(w, h, sh, o)); return scanQuality(g, w, h); };
  it('passes a clean scan', () => {
    const q = ask({});
    expect(q.ok).toBe(true); expect(q.reason).toBeNull();
    expect(q.contrast).toBeGreaterThan(200); expect(q.edge).toBeLessThan(4); expect(q.pen).toBeGreaterThan(12); expect(q.pen).toBeLessThan(20);
  });
  it('says why a weak one is weak', () => {
    expect(ask({ paper: 200, ink: 165 }).problems.map(p => p.id)).toEqual(['pale']);
    expect(ask({ blur: 6 }).problems.map(p => p.id)).toContain('blurred');
    expect(ask({ noise: 40, paper: 190, ink: 90 }).problems.map(p => p.id)).toContain('grainy');
    expect(ask({}, [ring(20, 20, 6, 2), bar(40, 12, 42, 28)], 80, 40).problems.map(p => p.id)).toEqual(['small']);
    expect(ask({}, []).problems.map(p => p.id)).toEqual(['empty']);
    expect(ask({ paper: 20, ink: 235 }).problems.map(p => p.id)).toContain('dark');
    const pale = ask({ paper: 200, ink: 165 });
    expect(pale.ok).toBe(false); expect(pale.reason).toMatch(/too pale/);
  });
});

describe('all the steps for one picture', () => {
  it('reads a grainy, crooked, unevenly lit photo as the clean page', () => {
    const clean = sheet(900, 600, { rows: 3, cols: 7, size: 70 });
    const photo = sheet(900, 600, { rows: 3, cols: 7, size: 70, view: turned(-3.5, 450, 300), noise: 14, light: (x, y) => 1 - 0.4 * (x / 900) * (y / 600) });
    const p = preparePicture(photo.image);
    expect(Math.abs(p.angle + 3.5)).toBeLessThan(0.3);
    expect(p.even).toBe(false); expect(p.calmed).toBeGreaterThan(0);
    const ox = Math.round((p.width - 900) / 2); const oy = Math.round((p.height - 600) / 2);
    const cut = cropTo(p.mask, p.width, p.height, { x0: ox, y0: oy, x1: ox + 900, y1: oy + 600 });
    expect(share(cut.data, inkOf(clean.image))).toBeGreaterThan(0.88);
    expect(labelMask(p.mask, p.width, p.height).count).toBe(labelMask(inkOf(clean.image), 900, 600).count);
  });
  it('changes nothing on a clean, straight page, and cuts to the ink when asked', () => {
    const { image } = sheet(900, 600, { rows: 3, cols: 7, size: 70 });
    const p = preparePicture(image);
    expect([p.angle, p.calmed, p.even, p.width, p.height]).toEqual([0, 0, true, 900, 600]);
    expect([...p.mask]).toEqual([...maskOf(image)]);
    expect(p.quality.ok).toBe(true);
    const c = preparePicture(image, { crop: 4 });
    expect(c.box).toEqual({ x0: 4, y0: 4, x1: c.width - 4, y1: c.height - 4 });
    expect([c.x, c.y]).toEqual([p.box.x0 - 4, p.box.y0 - 4]);
  });
  it('is quick on a large sheet', () => {
    const { image } = sheet(2000, 1400, { noise: 10, view: turned(2, 1000, 700) });
    const t = performance.now(); const p = preparePicture(image); const ms = performance.now() - t;
    console.log(`preparePicture 2000x1400 (grain, turned 2 degrees): ${ms.toFixed(0)} ms, angle ${p.angle.toFixed(2)}, calmed ${p.calmed}`);
    expect(Math.abs(p.angle - 2)).toBeLessThan(0.3);
    expect(ms).toBeLessThan(1500);
  });

  it('takes the lines of ruled paper out, and leaves the letters', () => {
    const letters = [bar(60, 60, 78, 140), disc(160, 100, 40), bar(240, 60, 258, 140), bar(60, 200, 78, 280), disc(160, 240, 40)];
    const lines = [bar(10, 160, 390, 163), bar(10, 300, 390, 303), bar(0, 20, 30, 22)]; // two ruled lines and the end of a third at the rim
    const clean = preparePicture(paint(400, 320, letters), { straighten: false });
    const ruled = preparePicture(paint(400, 320, [...letters, ...lines]), { straighten: false });
    expect(labelMask(ruled.mask, 400, 320).count).toBe(5);
    let differ = 0; for (let i = 0; i < clean.mask.length; i++) if (clean.mask[i] !== ruled.mask[i]) differ++;
    expect(differ).toBeLessThan(30);
    expect(labelMask(preparePicture(paint(400, 320, [...letters, ...lines]), { straighten: false, rules: false }).mask, 400, 320).count).toBe(8);
    // nothing to take out: the mask as it was
    const m = clean.mask; expect(dropRules(m, 400, 320)).toBe(m);
    expect(dropRules(new Uint8Array(100), 10, 10).length).toBe(100);
  });
});