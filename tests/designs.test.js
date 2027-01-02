// Designs: looks a whole font takes on, made from the drawings and taken back to them.
import { describe, it, expect, beforeAll } from 'vitest';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { boundsOfContours } from '../src/fontlab/engine/outline.js';
import { inkSpans } from '../src/fontlab/engine/stems.js';
import { META_KEYS } from '../src/fontlab/engine/source.js';
import { headlineBand, headlineIn, headlineNow, setHeadline } from '../src/fontlab/engine/headline.js';
import { drawnOf } from '../src/fontlab/engine/headStyle.js';
import * as ops from '../src/fontlab/engine/designOps.js';
import { DESIGNS, DESIGN_BY_ID, defaultsOf, cleanSettings, designGroups, scriptsOf, useDesign, dropDesign, dropAllDesigns, designsOn, designedBase, designedCount, drawnBefore, previewDesign, designNow, linesWithGuides, noteDesign, designMaker, guidesOfDesign, showsDesign, hasStrokes, designsCount } from '../src/fontlab/engine/designs.js';
import { FONTS, letter, fontOf } from './designs-hand.js';

beforeAll(async () => { await loadPathOps(); });

const box = (cs) => boundsOfContours(cs);
const square = (x0, y0, x1, y1) => [[{ x: x0, y: y0, on: true }, { x: x1, y: y0, on: true }, { x: x1, y: y1, on: true }, { x: x0, y: y1, on: true }]];
const near = (a, b, by) => expect(Math.abs(a - b)).toBeLessThanOrEqual(by);
const holes = (cs) => { const ls = ops.dense(ops.joined(cs), 8); const way = Math.sign(ls.reduce((s, l) => s + ops.areaOf(l), 0)); return ls.filter(l => Math.sign(ops.areaOf(l)) !== way).length; };
const stemAt = (cs, y) => inkSpans(ops.joined(cs), 'x', y).map(([a, b]) => Math.round(b - a));

describe('stroke ends', () => {
  it('finds both ends of a stroke, the way they point and how wide they are', () => {
    const l = letter('l'); const ends = ops.strokeEnds(ops.dense(ops.joined(l.contours), 5), { widest: 250 }).sort((a, b) => b.deg - a.deg);
    expect(ends.length).toBe(2); near(ends[0].deg, 90, 3); near(ends[1].deg, -90, 3); near(ends[0].t, 80, 4); near(ends[0].tip.y, 790, 3); near(ends[1].tip.y, -40, 3);
  });
  it('finds no end in a ring, and none in its counter', () => { expect(ops.strokeEnds(ops.dense(ops.joined(letter('oo').contours), 5), { widest: 250 })).toEqual([]); });
  it('cuts round ends flat: the stroke keeps its length and gains its corners', () => {
    const l = letter('l'); const flat = ops.shapeEnds(l.contours, { shape: 'flat' }); const a = box(l.contours); const b = box(flat);
    near(b.yMax, a.yMax, 2); near(b.yMin, a.yMin, 2); near(b.xMin, a.xMin, 2); near(b.xMax, a.xMax, 2);
    near(ops.inkArea(flat) - ops.inkArea(ops.joined(l.contours)), 2 * (40 * 80 - (Math.PI * 40 * 40) / 2), 260); // two half discs become two blocks
  });
  it('puts a ball on an end, wider than the stroke', () => { const l = letter('l'); const b = box(ops.shapeEnds(l.contours, { shape: 'ball', size: 150 })); near(b.xMax - b.xMin, 120, 6); // one and a half stroke widths
    near(box(ops.shapeEnds(l.contours, { shape: 'ball', size: 400 })).xMax - 190, 28, 4); }); // never more than 1.7 widths, however much is asked
  it('shapes only the ends that point the way asked for', () => {
    const l = letter('l'); const feet = ops.shapeEnds(l.contours, { shape: 'slab', where: ['down'], reach: 50, thick: 30 }); const a = box(l.contours); const b = box(feet);
    near(b.xMax - b.xMin, (a.xMax - a.xMin) + 80, 6); // half a stroke width to each side
    expect(stemAt(feet, 600)).toEqual(stemAt(l.contours, 600)); near(stemAt(feet, a.yMin + 10)[0], 160, 6);
    near(box(ops.shapeEnds(l.contours, { shape: 'slab', where: ['left'] })).xMax, a.xMax, 0); // no end points left: as it was
  });
  it('with bodies only, an accent keeps its ends while the stem under it gets its serif', () => {
    const a = letter('alpha'); const all = ops.strokeEnds(ops.dense(ops.joined(a.contours), 5), { widest: 250 }); expect(all.filter(e => e.deg > 60 && e.deg < 120).length).toBe(1); // the accent's top; the stem's top stands in the joint with the bowl and is no end
    const marks = (cs) => { const j = ops.joined(cs); const small = j.map(c => box([c])).sort((p, q) => (p.yMax - p.yMin) - (q.yMax - q.yMin))[0]; return small; };
    const plain = ops.shapeEnds(a.contours, { shape: 'slab', where: ['up', 'down'], within: 24, bodies: true }); expect(marks(plain)).toEqual(marks(a.contours)); expect(ops.inkArea(plain)).toBeGreaterThan(ops.inkArea(ops.joined(a.contours)) + 2000);
    const every = ops.shapeEnds(a.contours, { shape: 'slab', where: ['up', 'down'], within: 24 }); expect(marks(every)).not.toEqual(marks(a.contours));
  });
  it('leaves a letter without ends alone', () => { const o = letter('oo'); expect(ops.shapeEnds(o.contours, { shape: 'flat' })).toBe(o.contours); });
});

describe('outline designs, one by one', () => {
  it('leans by the tangent of the angle, about the baseline', () => {
    const out = ops.lean(square(0, 0, 100, 200), { angle: Math.atan(0.5) * 180 / Math.PI });
    expect(out[0].map(p => [p.x, p.y])).toEqual([[0, 0], [100, 0], [200, 200], [100, 200]]);
    expect(ops.lean(square(0, 0, 100, 200), { angle: 0 })).toEqual(square(0, 0, 100, 200));
  });
  it('makes letters narrower with stems as thick as they were', () => {
    const H = letter('H'); const { contours, grew } = ops.widen(H.contours, { width: 80 }); const a = box(H.contours); const b = box(contours);
    near((b.xMax - b.xMin) / (a.xMax - a.xMin), 0.82, 0.05); near(grew, -(a.xMax - a.xMin) * 0.19, 12); expect(grew).toBeLessThan(0);
    const was = stemAt(H.contours, 600); const now = stemAt(contours, 600); expect(now.length).toBe(2); near(now[0], was[0], 4); near(now[1], was[1], 4);
    expect(ops.widen(H.contours, { width: 100 }).grew).toBe(0);
  });
  it('moves heights between knots and keeps what is outside them', () => {
    const out = ops.moveHeights(square(0, 0, 100, 500), [[250, 250], [500, 600]]); expect(box(out)).toMatchObject({ yMin: 0, yMax: 600 });
    const mid = ops.moveHeights([[{ x: 0, y: 100, on: true }, { x: 50, y: 375, on: true }, { x: 100, y: 100, on: true }]], [[250, 250], [500, 600]]); expect(mid[0].map(p => p.y)).toEqual([100, 425, 100]);
  });
  it('keeps a dot whole when the bowl under it goes deeper', () => {
    const beh = letter('beh'); const out = ops.moveHeights(beh.contours, [[-400, -480], [0, 0]], { rigid: 140 }); const dotWas = ops.findDots(ops.joined(beh.contours)); const dotNow = ops.findDots(ops.joined(out));
    expect(dotWas.length).toBe(1); expect(dotNow.length).toBe(1); near(dotNow[0].size, dotWas[0].size, 3); expect(dotNow[0].cy).toBeLessThan(dotWas[0].cy - 15);
  });
  it('soft corners: nothing at zero, and a square loses about (4 − π)·r² of ink', () => {
    const sq = square(0, 0, 400, 400); expect(ops.softenCorners(sq, { radius: 0 })).toBe(sq);
    const out = ops.softenCorners(sq, { radius: 40 }); near(160000 - ops.inkArea(out), (4 - Math.PI) * 1600, 450); expect(box(out)).toMatchObject({ xMin: 0, yMin: 0, xMax: 400, yMax: 400 });
    expect(out[0].some(p => p.on && (p.x === 0 || p.x === 400) && (p.y === 0 || p.y === 400))).toBe(false);
  });
  it('thick and thin: nothing at zero, less ink with more contrast, the same box', () => {
    const o = letter('oo'); expect(ops.penContrast(o.contours, { amount: 0 })).toBe(o.contours);
    const out = ops.penContrast(o.contours, { angle: 0, amount: 20 }); const a = box(ops.joined(o.contours)); const b = box(out);
    expect(ops.inkArea(out)).toBeLessThan(ops.inkArea(ops.joined(o.contours)) * 0.95); near(b.xMin, a.xMin, 3); near(b.xMax, a.xMax, 3); near(b.yMin, a.yMin, 3); near(b.yMax, a.yMax, 3);
    // a pen held level thins the level strokes (top and bottom of the ring) and keeps the upright ones
    const top = (cs) => { const s = inkSpans(cs, 'y', 310); return s[s.length - 1][1] - s[s.length - 1][0]; }; const side = (cs) => stemAt(cs, 250)[0];
    expect(top(out)).toBeLessThan(top(ops.joined(o.contours)) - 10); near(side(out), side(o.contours), 12);
  });
  it('squareness: nothing at zero, a ring fills out towards its box', () => {
    const o = letter('oo'); expect(ops.squareness(o.contours, { amount: 0 })).toBe(o.contours); const out = ops.squareness(o.contours, { amount: 60 }); const a = box(o.contours); const b = box(out);
    near(b.xMin, a.xMin, 3); near(b.xMax, a.xMax, 3); near(b.yMax, a.yMax, 3);
    const outer = (cs) => Math.max(...ops.dense(cs, 8).map(l => Math.abs(ops.areaOf(l)))); expect(outer(out)).toBeGreaterThan(outer(o.contours) * 1.06);
  });
  it('wear is the same every time for the same seed, and stays near the outline', () => {
    const H = letter('H'); const a = ops.wear(H.contours, { amount: 6, grain: 40, seed: 3 }); expect(ops.wear(H.contours, { amount: 6, grain: 40, seed: 3 })).toEqual(a); expect(ops.wear(H.contours, { amount: 6, grain: 40, seed: 4 })).not.toEqual(a);
    const was = box(H.contours); const now = box(a); near(now.xMin, was.xMin, 8); near(now.yMax, was.yMax, 8); near(ops.inkArea(a) / ops.inkArea(ops.joined(H.contours)), 1, 0.08);
  });
  it('hollow, a line inside, a shadow', () => {
    const o = letter('oo'); const ink = ops.inkArea(ops.joined(o.contours));
    const hollow = ops.hollow(o.contours, { width: 14 }); expect(holes(hollow)).toBe(2); expect(ops.inkArea(hollow)).toBeLessThan(ink * 0.6); expect(box(hollow)).toEqual(box(ops.joined(o.contours)));
    const lined = ops.inlined(o.contours, { inset: 20, width: 10 }); expect(holes(lined)).toBe(3); expect(ops.inkArea(lined)).toBeGreaterThan(ink * 0.7);
    const sh = ops.shadowed(o.contours, { dx: 30, dy: 40, kind: 'block' }); const a = box(ops.joined(o.contours)); const b = box(sh); near(b.xMax, a.xMax + 30, 2); near(b.yMin, a.yMin - 40, 2); near(b.xMin, a.xMin, 2); near(b.yMax, a.yMax, 2);
  });
  it('stencil opens every counter, and leaves a letter without one alone', () => {
    const o = letter('oo'); expect(holes(o.contours)).toBe(1); const out = ops.stencil(o.contours, { bridge: 30 }); expect(holes(out)).toBe(0); expect(ops.joined(out).length).toBe(2);
    const l = letter('l'); expect(ops.stencil(l.contours, { bridge: 30 })).toBe(l.contours);
  });
  it('finds the dots of a letter and gives them one shape and size', () => {
    const teh = letter('teh'); const dots = ops.findDots(ops.joined(teh.contours)); expect(dots.length).toBe(2); near(dots[0].size, 84, 2); near(dots[0].cx, 270.5, 1); near(dots[1].cx, 390.5, 1);
    const sq = ops.shapeDots(teh.contours, { shape: 'square' }); const made = ops.findDots(ops.joined(sq)); expect(made.length).toBe(2);
    made.forEach((d, i) => { const c = ops.joined(sq)[d.contour]; expect(c.length).toBe(4); near(d.cx, dots[i].cx, 2); near(d.cy, dots[i].cy, 2); near(d.area, dots[i].area, dots[i].area * 0.06); });
    const far = ops.findDots(ops.joined(ops.shapeDots(teh.contours, { shape: 'round', spacing: 150 }))).map(d => d.cx).sort((a, b) => a - b); const was = dots.map(d => d.cx).sort((a, b) => a - b);
    near((far[1] - far[0]) / (was[1] - was[0]), 1.5, 0.06); near((far[0] + far[1]) / 2, (was[0] + was[1]) / 2, 2);
    expect(ops.findDots(ops.joined(letter('l').contours))).toEqual([]); expect(ops.shapeDots(letter('l').contours, { shape: 'square' })).toEqual(letter('l').contours);
  });
  it('a sign fills more or less of its square, with strokes as thick as they were', () => {
    const ten = letter('ten'); const out = ops.fillFace(ten.contours, { size: 90, cx: 500, cy: 380 }); const a = box(ten.contours); const b = box(out);
    expect(b.xMax - b.xMin).toBeLessThan((a.xMax - a.xMin) * 0.94); near((b.xMin + b.xMax) / 2, (a.xMin + a.xMax) / 2, 6); near(stemAt(out, 700)[0], stemAt(ten.contours, 700)[0], 6);
  });
  it('the headline reaches past the letter by what was asked', () => {
    const p = FONTS.Beng(); const band = headlineBand(p); expect(band).toEqual({ lo: 490, hi: 550, thick: 60 }); const ba = p.glyphs[1]; const head = headlineIn(ba.contours, band); expect(head).toBeTruthy();
    const out = ops.headOverhang(ba.contours, head, { left: 40, right: 25 }); const a = box(ops.joined(ba.contours)); const b = box(out); near(b.xMin, a.xMin - 40, 1); near(b.xMax, a.xMax + 25, 1); expect(b.yMax).toBe(a.yMax); expect(b.yMin).toBe(a.yMin); // the round ends themselves have moved out
    near(inkSpans(out, 'y', a.xMin - 2).map(([lo, hi]) => hi - lo)[0] ?? 0, 60, 6); // and out there the headline is as thick as it is
  });
});

describe('the table of designs', () => {
  it('names every design once, with words and controls that are in range', () => {
    expect(new Set(DESIGNS.map(d => d.id)).size).toBe(DESIGNS.length); expect(DESIGNS.length).toBeGreaterThanOrEqual(36);
    DESIGNS.forEach((d) => {
      expect(d.name.length).toBeGreaterThan(3); expect(d.about.length).toBeGreaterThan(20); expect(['outline', 'pen', 'guided', 'make', 'link']).toContain(d.how);
      if (d.how === 'guided') expect(d.about).toMatch(/guided setting/i); if (d.how === 'outline') expect(typeof d.run).toBe('function'); if (d.how === 'link') expect(d.page).toBeTruthy();
      (d.controls || []).forEach((c) => { if (c.kind === 'range') { expect(c.value).toBeGreaterThanOrEqual(c.min); expect(c.value).toBeLessThanOrEqual(c.max); } else expect(c.options.map(o => o[0])).toContain(c.value); });
      Object.values(d.presets || {}).flat().forEach(([name, s]) => { expect(name).toBeTruthy(); expect(cleanSettings(d, s)).toMatchObject(s); });
    });
    expect(META_KEYS).toContain('designed');
  });
  it('cleans settings: unknown choices and wild numbers fall back or are held in range', () => {
    const d = DESIGN_BY_ID.ends; expect(cleanSettings(d, { shape: 'star', angle: 400 })).toMatchObject({ shape: 'round', angle: 50 }); expect(defaultsOf(DESIGN_BY_ID.contrast, { angle: 135 }).angle).toBe(135); expect(defaultsOf(DESIGN_BY_ID.contrast).angle).toBe(30);
  });
  const idsFor = (script) => { const p = FONTS[script] ? FONTS[script]() : fontOf(['l'], script); const groups = designGroups({ ...p, design: { settings: { scripts: [script] } } }, [script]); return { all: groups[0].designs.map(d => d.id), own: groups[1]?.designs.map(d => d.id) || [] }; };
  it('offers the same designs to every script, and to each script its own', () => {
    expect(idsFor('Latn').all).toEqual(['ends', 'corners', 'contrast', 'pen', 'slant', 'width', 'weight', 'round', 'traps', 'finish', 'dots', 'wear', 'inline', 'hollow', 'shadow', 'stencil']);
    expect(idsFor('Beng').all).not.toContain('stencil'); expect(idsFor('Thai').all).not.toContain('stencil'); expect(idsFor('Arab').all).toContain('stencil'); // left out where it was seen not to look right
    expect(idsFor('Latn').own).toEqual(['serifs', 'x-height', 'extenders', 'latn-forms', 'slant']);
    expect(idsFor('Beng').own).toEqual(['head-reach', 'head-cut', 'head-brush', 'knots', 'head-styles']); expect(idsFor('Deva').own).toEqual([...idsFor('Beng').own, 'deva-forms']); expect(idsFor('Guru').own).toEqual(idsFor('Beng').own);
    expect(idsFor('Gujr').own).toEqual(['knots', 'loop-size', 'round']); // no headline: none of the headline designs
    expect(idsFor('Taml').own).toEqual(['knots', 'loop-size', 'round']); expect(idsFor('Telu').own).toEqual(['knots', 'top-height', 'loop-size', 'tick', 'round']); expect(idsFor('Orya').own).toEqual(['knots', 'top-height', 'loop-size', 'round']);
    expect(idsFor('Arab').own).toEqual(['hand', 'bowl-depth', 'tooth-height', 'sin-teeth', 'kashida-link', 'cascade-link', 'tail-link', 'arab-forms', 'pen', 'round', 'dots']);
    expect(idsFor('Cyrl').own).toEqual(['serifs', 'x-height', 'extenders', 'cyrl-forms', 'slant']); expect(idsFor('Grek').own).toEqual(['serifs', 'x-height', 'extenders', 'tonos', 'slant']);
    expect(idsFor('Hebr').own).toEqual(['crowns', 'contrast', 'pen', 'dots']); expect(idsFor('Thai').own).toEqual(['loop-size', 'loops']); expect(idsFor('Laoo').own).toEqual(['loop-size', 'loops']);
    expect(idsFor('Khmr').own).toEqual(['stack-gap', 'round']); expect(idsFor('Mymr').own).toEqual(['loop-size', 'stack-gap', 'round']); expect(idsFor('Tibt').own).toEqual(['stack-gap']);
    expect(idsFor('Ethi').own).toEqual(['feet', 'contrast']); expect(idsFor('Hani').own).toEqual(['brush-ends', 'gravity', 'face']); expect(idsFor('Kana').own).toEqual(['brush-ends', 'gravity', 'face']); expect(idsFor('Hang').own).toEqual(['brush-ends', 'gravity', 'face', 'blocks']);
  });
  it('lists the scripts of a font, the main one first', () => { expect(scriptsOf(FONTS.Arab())).toEqual(['Arab']); const two = { ...FONTS.Latn(), glyphs: [...FONTS.Latn().glyphs, letter('ba')] }; expect(scriptsOf(two)).toEqual(['Latn', 'Beng']); });
});

describe('putting designs on a font and taking them back', () => {
  const outlines = (p) => p.glyphs.map(g => [g.contours, g.advance]);
  it('one design goes on every letter, and comes off to exactly the drawing', () => {
    const p = FONTS.Latn(); const on = useDesign(p, 'slant', { angle: 12 }); expect(on.changed).toBe(5); expect(designNow(on.project, 'slant')).toEqual({ angle: 12 });
    on.project.glyphs.slice(1).forEach((g, i) => { expect(designedBase(g).contours).toEqual(p.glyphs[i + 1].contours); expect(g.contours).toEqual(ops.lean(p.glyphs[i + 1].contours, { angle: 12 })); expect(g.meta.live).toBe(p.glyphs[i + 1].meta.live); });
    expect(designedCount(on.project)).toEqual({ shown: 5, stale: 0 }); expect(outlines(drawnBefore(on.project))).toEqual(outlines(p));
    const off = dropDesign(on.project, 'slant'); expect(off.changed).toBe(5); expect(outlines(off.project)).toEqual(outlines(p)); expect(off.project.glyphs.some(g => g.meta?.designed)).toBe(false); expect(designNow(off.project, 'slant')).toBe(null); expect(off.project.design.settings.designs).toBeUndefined();
  });
  it('several designs are on at once, in one order whatever order they were chosen in, and each comes off alone', () => {
    const p = FONTS.Latn(); const a = useDesign(useDesign(p, 'slant', { angle: 10 }).project, 'ends', { shape: 'flat' }).project; const b = useDesign(useDesign(p, 'ends', { shape: 'flat' }).project, 'slant', { angle: 10 }).project;
    expect(outlines(a)).toEqual(outlines(b)); expect(designsOn(a).map(x => x.design.id)).toEqual(['ends', 'slant']);
    expect(outlines(dropDesign(a, 'slant').project)).toEqual(outlines(useDesign(p, 'ends', { shape: 'flat' }).project)); expect(outlines(dropDesign(a, 'ends').project)).toEqual(outlines(useDesign(p, 'slant', { angle: 10 }).project));
    expect(outlines(dropAllDesigns(a).project)).toEqual(outlines(p));
  });
  it('changing a setting works from the drawing again, not from the design', () => {
    const p = FONTS.Latn(); const twice = useDesign(useDesign(p, 'slant', { angle: 20 }).project, 'slant', { angle: 5 }).project; expect(outlines(twice)).toEqual(outlines(useDesign(p, 'slant', { angle: 5 }).project));
    expect(useDesign(twice, 'slant', { angle: 5 }).changed).toBe(0);
  });
  it('a width design moves the advance with the letter and gives it back', () => {
    const p = FONTS.Latn(); const on = useDesign(p, 'width', { width: 80 }).project; const H = p.glyphs[4]; const now = on.glyphs[4]; expect(now.advance).toBeLessThan(H.advance - 40);
    const a = box(H.contours); const b = box(now.contours); expect(now.advance - b.xMax).toBe(H.advance - a.xMax); expect(b.xMin).toBe(a.xMin); expect(dropDesign(on, 'width').project.glyphs[4].advance).toBe(H.advance);
  });
  it('a design for small letters leaves capitals, and a design for one script leaves the others', () => {
    const p = FONTS.Latn(); const on = useDesign(p, 'x-height', { height: 120 }); expect(on.changed).toBe(4); expect(on.project.glyphs[4]).toBe(p.glyphs[4]); near(box(on.project.glyphs[1].contours).yMax, box(p.glyphs[1].contours).yMax + 100, 8);
    near(box(on.project.glyphs[1].contours).yMin, box(p.glyphs[1].contours).yMin, 2);
    const two = { ...p, glyphs: [...p.glyphs, letter('ba')] }; const res = useDesign(two, 'serifs', {}); expect(res.project.glyphs[6]).toBe(two.glyphs[6]); expect(res.changed).toBeGreaterThan(0);
  });
  it('a letter drawn on after a design keeps the new drawing: that is what the next design works from', () => {
    const p = FONTS.Latn(); const on = useDesign(p, 'slant', { angle: 12 }).project; const glyphs = on.glyphs.slice(); const drawn = square(100, 0, 200, 700); glyphs[3] = { ...glyphs[3], contours: drawn };
    const edited = { ...on, glyphs }; expect(designedBase(edited.glyphs[3])).toBe(null); expect(designedCount(edited)).toEqual({ shown: 4, stale: 1 });
    const again = useDesign(edited, 'slant', { angle: 12 }).project; expect(designedBase(again.glyphs[3]).contours).toEqual(drawn); expect(again.glyphs[3].contours).toEqual(ops.lean(drawn, { angle: 12 }));
    const off = dropDesign(edited, 'slant').project; expect(off.glyphs[3].contours).toEqual(drawn); expect(off.glyphs[3].meta?.designed).toBeUndefined(); expect(off.glyphs[1].contours).toEqual(p.glyphs[1].contours);
  });
  it('a letter moved after a design still knows its drawing', () => {
    const p = FONTS.Latn(); const on = useDesign(p, 'slant', { angle: 12 }).project; const g = on.glyphs[2]; const moved = { ...g, contours: g.contours.map(c => c.map(q => ({ ...q, x: q.x + 30, y: q.y - 7 }))), advance: g.advance + 30 };
    const base = designedBase(moved); expect(base.contours).toEqual(p.glyphs[2].contours.map(c => c.map(q => ({ ...q, x: q.x + 30, y: q.y - 7 })))); expect(base.advance).toBe(p.glyphs[2].advance + 30);
  });
  it('built letters, empty glyphs and the dotted circle are left', () => {
    const p = FONTS.Latn(); const glyphs = [...p.glyphs, { name: 'space', unicodes: [32], advance: 250, contours: [], components: [] }, { name: 'dottedcircle', unicodes: [0x25CC], advance: 600, contours: square(100, 0, 500, 400), components: [] }, { name: 'ncopy', unicodes: [0x146], advance: 600, contours: [], components: [{ glyph: 1, dx: 0, dy: 0 }] }]; const q = { ...p, glyphs };
    const on = useDesign(q, 'slant', {}).project; expect(on.glyphs[6]).toBe(glyphs[6]); expect(on.glyphs[7]).toBe(glyphs[7]); expect(on.glyphs[8]).toBe(glyphs[8]); expect(on.glyphs[0]).toBe(glyphs[0]);
  });
  it('writes brush strokes again with another pen, and leaves the strokes themselves as they were', () => {
    const p = FONTS.Latn(); const on = useDesign(p, 'pen', { pen: 'flat', thin: 15, angle: 30 }); expect(on.changed).toBe(5); const l = on.project.glyphs[4];
    expect(l.meta.live).toBe(p.glyphs[4].meta.live); const up = stemAt(l.contours, 600)[0]; const level = (() => { const s = inkSpans(ops.joined(l.contours), 'y', 350); return s[0][1] - s[0][0]; })();
    near(up, 80 * Math.cos(Math.PI / 6), 8); expect(level).toBeLessThan(up * 0.75); // a pen at 30°: uprights cos 30° of its width, level strokes sin 30°
    const round = useDesign(p, 'pen', { pen: 'round', size: 50 }).project.glyphs[4]; near(stemAt(round.contours, 600)[0], 40, 4);
    expect(outlines(dropDesign(on.project, 'pen').project)).toEqual(outlines(p));
    const bare = { ...p, glyphs: p.glyphs.map(g => ({ ...g, meta: undefined })) }; expect(useDesign(bare, 'pen', {}).changed).toBe(0); // outlines with no strokes kept: nothing to write again
  });
  it('a headline design works on the font’s headline and comes off', () => {
    const p = FONTS.Beng(); const on = useDesign(p, 'head-reach', { left: 40, right: 40 }); expect(on.changed).toBe(5);
    on.project.glyphs.slice(1).forEach((g, i) => { const a = box(ops.joined(p.glyphs[i + 1].contours)); const b = box(g.contours); near(b.xMin, a.xMin - 40, 1); near(b.xMax, a.xMax + 40, 1); });
    expect(outlines(dropDesign(on.project, 'head-reach').project)).toEqual(outlines(p)); expect(useDesign(FONTS.Latn(), 'head-reach', {}).changed).toBe(0);
  });
  it('a preview shows a design on sample letters without touching the font', () => {
    const p = FONTS.Latn(); const items = [{ contours: p.glyphs[5].contours, advance: 600, g: p.glyphs[5], gid: 5 }]; const out = previewDesign(p, items, 'extenders', { up: 100, down: 140 });
    near(box(out[0].contours).yMin, box(p.glyphs[5].contours).yMin - 80, 3); // the descender line goes from −200 to −280, and what is below it goes along near(box(out[0].contours).yMax, box(p.glyphs[5].contours).yMax, 3); expect(previewDesign(p, items, 'hand', {})).toBe(items);
  });
});

describe('guided settings and made glyphs', () => {
  it('the Arabic hand is noted and lays its guides, and is taken back', () => {
    const p = FONTS.Arab(); const on = useDesign(p, 'hand', { kind: 'kufi' }); expect(on.changed).toBe(0); expect(on.guided).toBe(true); expect(on.project.glyphs).toBe(p.glyphs);
    expect(on.project.design.settings.hands).toEqual({ Arab: 'kufi' }); const guides = on.project.design.guides; expect(guides.map(g => g.id)).toEqual(['design-hand-alif', 'design-hand-dot']); expect(guides[0].y).toBe(700); expect(guides[0].locked).toBe(true);
    expect(linesWithGuides(on.project, 'Arab').filter(l => l.own).length).toBe(2);
    const off = dropDesign(on.project, 'hand').project; expect(off.design.guides).toEqual([]); expect(off.design.settings.hands).toBeUndefined();
  });
  it('guides of two guided settings stand together, and the font’s own guides stay', () => {
    const p0 = FONTS.Arab(); const p = { ...p0, design: { ...p0.design, guides: [{ id: 'mine', y: 123, name: 'Mine' }] } }; const both = useDesign(useDesign(p, 'hand', { kind: 'naskh' }).project, 'tooth-height', { height: 50 }).project;
    expect(both.design.guides.map(g => g.id)).toEqual(['mine', 'design-hand-alif', 'design-hand-dot', 'design-tooth-height-tooth']); expect(both.design.guides[3].y).toBe(225);
    expect(dropDesign(both, 'hand').project.design.guides.map(g => g.id)).toEqual(['mine', 'design-tooth-height-tooth']);
  });
  it('loops or loopless is a note for the script, nothing more', () => { const on = useDesign(FONTS.Thai(), 'loops', { kind: 'loopless' }).project; expect(on.design.settings.hands).toEqual({ Thai: 'loopless' }); expect(on.design.guides).toEqual([]); });
  it('Bulgarian forms are made as copies with a stylistic set, and the untouched ones go again', () => {
    const p = FONTS.Cyrl(); const on = useDesign(p, 'cyrl-forms', { which: 'bulgarian' }); expect(on.made).toBe(0); // н has no Bulgarian form
    const q = { ...p, glyphs: [...p.glyphs, { ...letter('en'), name: 'uni043A', unicodes: [0x43A] }, { ...letter('en'), name: 'uni0432', unicodes: [0x432] }] }; const made = useDesign(q, 'cyrl-forms', { which: 'bulgarian' }); expect(made.made).toBe(2);
    expect(made.project.glyphs.slice(-2).map(g => g.name).sort()).toEqual(['uni0432.bgr', 'uni043A.bgr']); expect(made.project.rules).toEqual(['uni0432', 'uni043A'].flatMap(n => [{ kind: 'sub', feature: 'ss01', input: [n], output: `${n}.bgr` }, { kind: 'sub', feature: 'locl', lang: 'BGR', input: [n], output: `${n}.bgr` }]));
    expect(useDesign(made.project, 'cyrl-forms', { which: 'bulgarian' }).project.glyphs.filter(g => !g.removed).length).toBe(made.project.glyphs.length);
    const glyphs = made.project.glyphs.slice(); const k = glyphs.findIndex(g => g.name === 'uni043A.bgr'); glyphs[k] = { ...glyphs[k], contours: square(0, 0, 300, 500) }; const off = dropDesign({ ...made.project, glyphs }, 'cyrl-forms').project;
    expect(off.rules).toEqual([]); expect(off.glyphs.filter(g => !g.removed).map(g => g.name)).toContain('uni043A.bgr'); expect(off.glyphs.filter(g => !g.removed).map(g => g.name)).not.toContain('uni0432.bgr');
  });
});

describe('working a font out a few letters at a time', () => {
  const outlines = (p) => p.glyphs.map(g => [g.contours, g.advance]);
  it('letters made beforehand give the same font as making them all at once', () => {
    const p = FONTS.Latn(); const next = noteDesign(p, 'slant', { angle: 9 }); expect(next.glyphs).toBe(p.glyphs); expect(designNow(next, 'slant')).toEqual({ angle: 9 });
    const put = designMaker(drawnBefore(next), designsOn(next)); const ready = new Map(); [[1, 2], [3], [4, 5]].forEach(part => { const got = new Map(put(part)); part.forEach(k => ready.set(k, got.get(k) || null)); });
    const whole = useDesign(p, 'slant', { angle: 9 }); const steps = useDesign(p, 'slant', { angle: 9 }, ready); expect(steps.changed).toBe(5); expect(outlines(steps.project)).toEqual(outlines(whole.project));
    // a letter changed meanwhile is left out of what was made, and is worked out from what it is now
    const fresh = new Map([...ready].filter(([k]) => k !== 3)); expect(outlines(useDesign(p, 'slant', { angle: 9 }, fresh).project)).toEqual(outlines(whole.project));
    const off = noteDesign(whole.project, 'slant', null); expect(designNow(off, 'slant')).toBe(null); const back = designMaker(off, designsOn(off)); const undone = new Map(back([1, 2, 3, 4, 5])); expect(undone.size).toBe(5);
    expect(outlines(dropDesign(whole.project, 'slant', undone).project)).toEqual(outlines(p));
  });
  it('everything as drawn takes back outlines, guides, notes and made glyphs in one step', () => {
    let p = FONTS.Arab(); const start = p; p = useDesign(p, 'contrast', { amount: 30, angle: 55 }).project; p = useDesign(p, 'hand', { kind: 'nastaliq' }).project; p = useDesign(p, 'dots', { shape: 'square' }).project;
    expect(designsOn(p).map(x => x.design.id)).toEqual(['contrast', 'dots']); expect(designsCount(p)).toBe(3); const off = dropAllDesigns(p); expect(off.changed).toBe(4); expect(outlines(off.project)).toEqual(outlines(start)); expect(off.project.design.guides).toEqual([]); expect(off.project.design.settings).toEqual({ scripts: ['Arab'] });
    expect(dropAllDesigns(start).project).toBe(start);
  });
  it('tells which guides a guided setting would lay, and which letters can show a design', () => {
    expect(guidesOfDesign(FONTS.Arab(), 'hand', { kind: 'thuluth' }).map(g => [g.key, g.y])).toEqual([['alif', 700], ['dot', 100]]); expect(guidesOfDesign(FONTS.Arab(), 'slant', {})).toEqual([]);
    const p = FONTS.Latn(); expect(showsDesign(p, p.glyphs[1], 'x-height')).toBe(true); expect(showsDesign(p, p.glyphs[4], 'x-height')).toBe(false); expect(showsDesign(p, p.glyphs[1], 'slant', 'Beng')).toBe(false); expect(showsDesign(p, p.glyphs[1], 'head-reach')).toBe(false);
    expect(hasStrokes(p.glyphs[1])).toBe(true); expect(showsDesign(p, { ...p.glyphs[1], meta: undefined }, 'pen')).toBe(false);
  });
  it('a headline style stays on top of a design, and both come off', () => {
    const p = FONTS.Beng(); const styled = setHeadline(p, { style: 'none' }).project; expect(headlineNow(styled)).toBe('none'); const on = useDesign(styled, 'slant', { angle: 10 }); expect(on.changed).toBe(5); expect(headlineNow(on.project)).toBe('none');
    const drawn = drawnBefore(drawnOf(on.project)); expect(outlines(drawn)).toEqual(outlines(p)); // under the style and the design, the drawing
    const off = dropDesign(on.project, 'slant').project; expect(outlines(off)).toEqual(outlines(styled)); expect(outlines(drawnOf(off))).toEqual(outlines(p));
  });
});
