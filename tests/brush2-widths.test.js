import { describe, it, expect } from 'vitest';
import { addOverride, cleanNibs, nibAt, thinAtJoins } from '../src/fontlab/engine/strokeWidths.js';
import { paintNib } from '../src/fontlab/engine/strokeOutline.js';
import { brushById, readBrush } from '../src/fontlab/engine/brushSet.js';
import { asLines } from '../src/fontlab/engine/outline.js';
import { stem } from './brush2-lines.js';

// Width along a stroke after it is drawn: the places where the nib is set by hand.

const base = { size: 80, thinness: 0.1, angle: 135 };
const wide = (contours, y) => { const xs = []; contours.forEach((c) => { const l = asLines(c); l.forEach((a, i) => { const b = l[(i + 1) % l.length]; if ((a.y - y) * (b.y - y) < 0) xs.push(a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x)); }); }); return Math.max(...xs) - Math.min(...xs); };

describe('width along a stroke', () => {
  it('cleans the places: in order, in range, nothing where nothing is said', () => {
    const got = cleanNibs([{ at: 0.8, size: 90 }, { at: 0.2, thinness: 5, angle: 30 }, { at: 0.5 }, null, { at: 'x', size: 3 }, { at: 2, size: 1e9 }]);
    expect(got.map(o => o.at)).toEqual([0.2, 0.8, 1]);
    expect(got[0]).toEqual({ at: 0.2, thinness: 1, angle: 30 });
    expect(got[2].size).toBe(4000);
    expect(cleanNibs('no')).toEqual([]); expect(cleanNibs(undefined)).toEqual([]);
  });

  it('goes smoothly from one place to the next and stays beyond the last', () => {
    const list = cleanNibs([{ at: 0.2, size: 40 }, { at: 0.6, size: 120 }]);
    expect(nibAt(list, 0, base).size).toBe(40); expect(nibAt(list, 0.2, base).size).toBe(40);
    expect(nibAt(list, 0.4, base).size).toBeCloseTo(80, 6);
    expect(nibAt(list, 0.6, base).size).toBeCloseTo(120, 6); expect(nibAt(list, 1, base).size).toBe(120);
    // never beyond the two values, and never backwards
    let before = 40; for (let t = 0.2; t <= 0.6; t += 0.02) { const v = nibAt(list, t, base).size; expect(v).toBeGreaterThanOrEqual(before - 1e-9); expect(v).toBeLessThanOrEqual(120 + 1e-9); before = v; }
    // what is not set is the brush's own
    expect(nibAt(list, 0.4, base).thinness).toBe(0.1); expect(nibAt(list, 0.4, base).angle).toBe(135);
    expect(nibAt([], 0.4, base)).toEqual(base); expect(nibAt(null, 0.4, base)).toEqual(base);
  });

  it('keeps a change at one place local', () => {
    const list = addOverride([], 0.5, { size: 30 }, { base });
    expect(nibAt(list, 0.5, base).size).toBe(30);
    // a neighbour on each side holds what the stroke had
    expect(list.map(o => o.at)).toEqual([0.42, 0.5, 0.58]);
    expect(nibAt(list, 0.42, base).size).toBe(80); expect(nibAt(list, 0.58, base).size).toBe(80);
    expect(nibAt(list, 0.1, base).size).toBe(80); expect(nibAt(list, 0.9, base).size).toBe(80);
    // only what was set is stored
    expect(list.find(o => o.at === 0.5)).toEqual({ at: 0.5, size: 30 });
    // the reach can be chosen
    expect(addOverride([], 0.5, { size: 30 }, { base, reach: 0.2 }).map(o => o.at)).toEqual([0.3, 0.5, 0.7]);
    // at an end there is only one neighbour
    expect(addOverride([], 0, { size: 30 }, { base }).map(o => o.at)).toEqual([0, 0.08]);
    // nothing to set: nothing changes
    expect(addOverride(list, 0.2, {}, { base })).toEqual(list);
  });

  it('sets a second place without undoing the first', () => {
    let list = addOverride([], 0.5, { size: 30 }, { base });
    list = addOverride(list, 0.2, { angle: 100 }, { base });
    expect(nibAt(list, 0.5, base).size).toBe(30); expect(nibAt(list, 0.2, base).angle).toBe(100);
    expect(nibAt(list, 0.2, base).size).toBe(80);
    // the angle goes back to the brush's own beside the place
    expect(nibAt(list, 0.28, base).angle).toBe(135); expect(nibAt(list, 0.9, base).angle).toBe(135);
    // set once more at the same place: one entry there, both values kept
    list = addOverride(list, 0.5, { thinness: 0.4 }, { base });
    expect(list.filter(o => o.at === 0.5)).toEqual([{ at: 0.5, size: 30, thinness: 0.4 }]);
    // a place set close by holds the value itself: no neighbour is put between the two
    const near = addOverride(addOverride([], 0.5, { size: 30 }, { base }), 0.54, { size: 50 }, { base });
    expect(nibAt(near, 0.5, base).size).toBe(30); expect(nibAt(near, 0.54, base).size).toBe(50);
    expect(nibAt(near, 0.52, base).size).toBeGreaterThan(30); expect(nibAt(near, 0.52, base).size).toBeLessThan(50);
  });

  it('paints the stroke thinner where it was set, and as before elsewhere', () => {
    const rec = readBrush(brushById('round')); const plain = paintNib(stem, 80, rec, { raw: stem }).parts.flatMap(p => p.contours || []);
    const nibs = addOverride([], 0.5, { size: 30 }, { base: { size: 80, thinness: 1, angle: 0 } });
    const parts = paintNib(stem, 80, rec, { raw: stem, nibs }).parts; const set = parts.flatMap(p => p.contours || []);
    expect(parts.every(p => p.contours)).toBe(true);
    expect(wide(plain, 400.3)).toBeCloseTo(80, 0);
    expect(wide(set, 400.3)).toBeCloseTo(30, 0);
    expect(wide(set, 650.3)).toBeCloseTo(80, 0); expect(wide(set, 150.3)).toBeCloseTo(80, 0);
    set.forEach(c => c.forEach((p) => { expect(Number.isFinite(p.x)).toBe(true); expect(Number.isFinite(p.y)).toBe(true); }));
    // the angle of a reed can be set at a place too
    const reed = readBrush(brushById('bangla-reed')); const turned = paintNib(stem, 80, reed, { raw: stem, nibs: [{ at: 0.3, angle: 135 }, { at: 0.7, angle: 90 }] }).parts.flatMap(p => p.contours || []);
    expect(wide(turned, 600.3)).toBeGreaterThan(wide(turned, 150.3) * 3);
  });

  it('thins a stroke where it leaves another, and only there', () => {
    const upright = { line: [{ x: 100, y: 0 }, { x: 100, y: 500 }], size: 80 };
    const arch = { line: [{ x: 100, y: 300 }, { x: 200, y: 420 }, { x: 320, y: 300 }, { x: 320, y: 0 }], size: 60 };
    const far = { line: [[600, 0], [600, 500]], size: 80 };
    const [a, b, c] = thinAtJoins([upright, arch, far], 0.5);
    expect(a).toEqual([]); expect(c).toEqual([]);
    expect(b[0]).toEqual({ at: 0, size: 30 });
    expect(b).toHaveLength(2); expect(b[1].size).toBe(60); expect(b[1].at).toBeGreaterThan(0.05); expect(b[1].at).toBeLessThanOrEqual(0.5);
    // painted through the engine's own reading of the places
    expect(nibAt(b, 0, { size: 60 }).size).toBe(30); expect(nibAt(b, 1, { size: 60 }).size).toBe(60);
    // 1 leaves every stroke alone; a stroke that runs along another is no join
    expect(thinAtJoins([upright, arch], 1)).toEqual([[], []]);
    const along = { line: [{ x: 100, y: 100 }, { x: 100, y: 400 }], size: 40 };
    expect(thinAtJoins([upright, along], 0.5)[1]).toEqual([]);
    // an end inside the other stroke is thinned as well, the far end stays
    const bowl = { line: [{ x: 400, y: 250 }, { x: 250, y: 250 }, { x: 100, y: 250 }], size: 50 };
    const got = thinAtJoins([upright, bowl], 0.4)[1];
    expect(got[got.length - 1]).toEqual({ at: 1, size: 20 }); expect(got[0].at).toBeGreaterThan(0.5);
    expect(thinAtJoins([], 0.5)).toEqual([]);
  });
});
