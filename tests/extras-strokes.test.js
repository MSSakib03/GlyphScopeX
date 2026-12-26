import { describe, it, expect, beforeAll } from 'vitest';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { BRUSHES, paintStroke } from '../src/fontlab/engine/brushes.js';
import { brushById, END_KINDS } from '../src/fontlab/engine/brushSet.js';
import { snapEnd, TAPERS, TAPER_DEFAULTS, taperedBrush, taperOf, withTaper, profileNibs } from '../src/fontlab/engine/strokeEnds.js';
import { rubWidth, rubbedSpans, nibAt, thinAtJoins } from '../src/fontlab/engine/strokeWidths.js';
import { paintAddPatch } from '../src/fontlab/engine/paintAdd.js';
import { applyErasePatch } from '../src/fontlab/engine/eraser.js';
import { JOBS, unwire, wireArgs, wireResult } from '../src/fontlab/engine/shapeJobs.js';
import { addPiece, changePieces, drawPiece, livePieces, strokePiece } from '../src/fontlab/engine/live.js';
import { exactBounds, asLines } from '../src/fontlab/engine/outline.js';
import { inkArea } from './brush2-lines.js';
import { inkIn, windsAt } from './extras-ink.js';

// Four small tools for strokes: an end that snaps onto another stroke (D108), taper presets (D112),
// thicker or thinner where it is rubbed (D110), and "paint to add" (D109).

const line = (a, b, n = 20) => Array.from({ length: n + 1 }, (_, i) => ({ x: a[0] + ((b[0] - a[0]) * i) / n, y: a[1] + ((b[1] - a[1]) * i) / n, t: i * 9 }));
const font = () => ({ upm: 1000, os2: {}, hhea: {}, rules: [], raw: {}, glyphs: [{ name: 'g0', unicodes: [], advance: 600, contours: [], components: [] }] });
const box = (x0, y0, x1, y1) => [{ x: x0, y: y0, on: true }, { x: x0, y: y1, on: true }, { x: x1, y: y1, on: true }, { x: x1, y: y0, on: true }];
const STEM = { line: line([300, 0], [300, 600]), size: 60 };

describe('an end dropped near another stroke', () => {
  it('stops short: it is drawn on to the other stroke’s middle line, straight on', () => {
    // a bar from the left that ends 8 units before the stem's ink (which begins at 270)
    const bar = line([50, 300], [262, 300]); const got = snapEnd(bar, [STEM], { reach: 10 });
    expect(got.snaps).toEqual([{ end: 'end', to: 0, x: 300, y: 300, moved: 38 }]);
    expect(got.pts).toHaveLength(bar.length + 1); expect(got.pts[got.pts.length - 1]).toMatchObject({ x: 300, y: 300, t: bar[bar.length - 1].t }); expect(got.pts.slice(0, bar.length)).toEqual(bar);
    // now a brush that thins its joins finds the end in the stem
    expect(thinAtJoins([STEM, { line: got.pts, size: 40 }], 0.5)[1].length).toBeGreaterThan(0); expect(thinAtJoins([STEM, { line: bar, size: 40 }], 0.5)[1]).toEqual([]);
  });
  it('runs through: it is cut back to the middle line', () => {
    const bar = line([50, 300], [338, 300], 36); const got = snapEnd(bar, [STEM], { reach: 10 });
    expect(got.snaps[0]).toMatchObject({ end: 'end', x: 300, y: 300, moved: -38 }); const z = got.pts[got.pts.length - 1]; expect([z.x, z.y]).toEqual([300, 300]);
    expect(Math.max(...got.pts.map(p => p.x))).toBe(300); expect(got.pts.length).toBeLessThan(bar.length);
  });
  it('too far away, running alongside, or with nothing there: left exactly as drawn', () => {
    const far = line([50, 300], [250, 300]); expect(snapEnd(far, [STEM], { reach: 10 }).pts).toBe(far); expect(snapEnd(far, [STEM], { reach: 10 }).snaps).toEqual([]);
    expect(snapEnd(far, [STEM], { reach: 25 }).snaps).toHaveLength(1);
    const along = line([292, 620], [292, 900]); expect(snapEnd(along, [STEM], { reach: 30 }).pts).toBe(along);
    expect(snapEnd(far, [], { reach: 10 }).pts).toBe(far); expect(snapEnd(far, null).pts).toBe(far); expect(snapEnd([], [STEM]).pts).toEqual([]);
    // an end that already lies on the middle line is a join as it is: said, not moved
    const on = line([50, 300], [300, 300]); const got = snapEnd(on, [STEM]); expect(got.pts).toBe(on); expect(got.snaps[0]).toMatchObject({ moved: 0 });
  });
  it('the start snaps like the end; each can be asked for alone; the nearer of two strokes wins', () => {
    const bar = line([335, 300], [560, 300]); const other = { line: [[600, 0], [600, 600]], size: 60 };
    const both = snapEnd(bar, [STEM, other], { reach: 12 });
    expect(both.snaps.map(s => [s.end, s.to, s.x])).toEqual([['start', 0, 300], ['end', 1, 600]]);
    expect(both.pts[0]).toMatchObject({ x: 300, y: 300 }); expect(both.pts[both.pts.length - 1]).toMatchObject({ x: 600, y: 300 });
    expect(snapEnd(bar, [STEM, other], { reach: 12, ends: 'start' }).snaps.map(s => s.end)).toEqual(['start']);
    expect(snapEnd(bar, [STEM, other], { reach: 12, ends: 'end' }).snaps.map(s => s.end)).toEqual(['end']);
  });
  it('at a slant it goes on its own way, and can end on either edge instead of the middle', () => {
    const slant = line([100, 100], [255, 255]); const got = snapEnd(slant, [STEM], { reach: 20 });
    expect(got.snaps[0].x).toBeCloseTo(300, 6); expect(got.snaps[0].y).toBeCloseTo(300, 6);
    const bar = line([50, 300], [262, 300]);
    expect(snapEnd(bar, [STEM], { reach: 10, to: 'near' }).snaps[0].x).toBeCloseTo(270, 6); expect(snapEnd(bar, [STEM], { reach: 10, to: 'far' }).snaps[0].x).toBeCloseTo(330, 6);
    // live strokes (their packed lines) are read as they are
    const item = strokePiece({ line: STEM.line, size: 60, brush: brushById('round') });
    expect(snapEnd(bar, [item], { reach: 10 }).snaps[0]).toMatchObject({ x: 300, y: 300 });
  });
});

describe('taper presets for a stroke', () => {
  beforeAll(() => loadPathOps());
  const wideAt = (cs, x) => { const ys = []; cs.forEach((c) => { const l = asLines(c); l.forEach((a, i) => { const b = l[(i + 1) % l.length]; if ((a.x - x) * (b.x - x) < 0) ys.push(a.y + ((x - a.x) / (b.x - a.x)) * (b.y - a.y)); }); }); return ys.length ? Math.max(...ys) - Math.min(...ys) : 0; };
  const bar = line([100, 300], [700, 300], 40);

  it('four presets with plain names, made of the brush’s own kinds of end', () => {
    expect(TAPERS.map(t => t.id)).toEqual(['none', 'in', 'out', 'both']); TAPERS.forEach((t) => { expect(t.name).toBeTruthy(); expect(t.about).toBeTruthy(); });
    const b = taperedBrush(brushById('round'), 'both');
    expect(b.ends).toEqual({ entry: { kind: 'taper', ...TAPER_DEFAULTS.in }, exit: { kind: 'taper', ...TAPER_DEFAULTS.out } }); expect(END_KINDS).toContain(b.ends.entry.kind);
    expect(taperedBrush(brushById('round'), 'in').ends.exit).toEqual({ kind: 'nib' }); expect(taperedBrush(brushById('technical'), 'out').ends.entry).toEqual({ kind: 'flat' });
    // the brush itself is not changed, and the preset can be read back
    expect(brushById('round').ends.entry.kind).toBe('nib');
    ['none', 'in', 'out', 'both'].forEach(id => expect(taperOf(taperedBrush(brushById('round'), id))).toBe(id));
    expect(taperOf(taperedBrush(taperedBrush(brushById('round'), 'both'), 'none'))).toBe('none');
    // a brush of the first engine keeps its form
    const old = taperedBrush(BRUSHES[0], 'both'); expect(old.start).toBe(30); expect(old.end).toBe(55); expect(taperOf(old)).toBe('both'); expect(taperOf(taperedBrush(old, 'in'))).toBe('in'); expect('ends' in old).toBe(false);
    expect(taperedBrush(brushById('round'), 'out', { out: { length: 4, tip: 0.2 } }).ends.exit).toEqual({ kind: 'taper', length: 4, tip: 0.2 });
  });

  it('painted: a wedge is thin where the stroke begins, a taper where it ends, and the middle is the brush’s own width', () => {
    const paint = (id) => paintStroke(bar, 60, taperedBrush(brushById('round'), id));
    const none = paint('none'); const wedge = paint('in'); const tail = paint('out'); const both = paint('both');
    [none, wedge, tail, both].forEach(cs => expect(wideAt(cs, 400)).toBeGreaterThan(58));
    expect(wideAt(none, 112)).toBeGreaterThan(40); expect(wideAt(wedge, 112)).toBeLessThan(30); expect(wideAt(wedge, 688)).toBeGreaterThan(40);
    expect(wideAt(tail, 688)).toBeLessThan(25); expect(wideAt(tail, 112)).toBeGreaterThan(40);
    expect(wideAt(both, 112)).toBeLessThan(30); expect(wideAt(both, 688)).toBeLessThan(25);
    expect(inkArea(both)).toBeLessThan(inkArea(wedge)); expect(inkArea(wedge)).toBeLessThan(inkArea(none));
  });

  it('on a live stroke: only that stroke changes, and it stays live', () => {
    let p = font(); p = addPiece(p, 0, strokePiece({ line: bar, size: 60, brush: brushById('round') })); p = addPiece(p, 0, strokePiece({ line: line([100, 100], [700, 100]), size: 60, brush: brushById('round') }));
    const [a, b] = livePieces(p.glyphs[0]); const q = changePieces(p, [0], it => (it.id === a.item.id ? withTaper(it, 'out') : it));
    const [a2, b2] = livePieces(q.glyphs[0]); expect(taperOf(a2.item.brush)).toBe('out'); expect(taperOf(b2.item.brush)).toBe('none');
    expect(q.glyphs[0].contours[b2.idx[0]]).toEqual(p.glyphs[0].contours[b.idx[0]]);
    expect(wideAt([q.glyphs[0].contours[a2.idx[0]]], 688)).toBeLessThan(25);
    expect(withTaper({ kind: 'part' }, 'out')).toEqual({ kind: 'part' });
  });

  it('a width graph becomes places along the stroke', () => {
    expect(profileNibs([[1, 0.2], [0, 0.5], [0.5, 1], ['x', 1], [2, 9]], 80)).toEqual([{ at: 0, size: 40 }, { at: 0.5, size: 80 }, { at: 1, size: 16 }, { at: 1, size: 320 }]);
    const cs = paintStroke(bar, 60, brushById('round'), { nibs: profileNibs([[0, 0.3], [0.5, 1], [1, 0.3]], 60) });
    expect(wideAt(cs, 401.3)).toBeGreaterThan(55); expect(wideAt(cs, 150.3)).toBeLessThan(35);
  });
});

describe('thicker or thinner where a finished stroke is rubbed', () => {
  beforeAll(() => loadPathOps());
  const item = () => strokePiece({ line: line([100, 300], [700, 300], 40), size: 60, brush: brushById('round'), exact: true });
  const widthAt = (it, x) => { const cs = drawPiece(font(), it); return inkIn([cs], [x - 2, 200, x + 2, 400], 1) / 4; };

  it('finds the stretch the hand went over', () => {
    const spans = rubbedSpans(item(), line([300, 310], [400, 290], 10), 10);
    expect(spans).toHaveLength(1); expect(spans[0][0]).toBeGreaterThan(0.24); expect(spans[0][0]).toBeLessThan(0.34); expect(spans[0][1]).toBeGreaterThan(0.5); expect(spans[0][1]).toBeLessThan(0.6);
    // the hand beside the stroke, further than its tip reaches: nothing; back and forth over two places: two stretches
    expect(rubbedSpans(item(), line([300, 400], [400, 400]), 10)).toEqual([]);
    expect(rubbedSpans(item(), [...line([200, 300], [240, 300], 4), ...line([240, 500], [560, 500], 4), ...line([560, 300], [600, 300], 4)], 5)).toHaveLength(2);
    expect(rubbedSpans(item(), [], 10)).toEqual([]);
  });

  it('thickens the stretch, fades beside it, and leaves the rest of the stroke as it was', () => {
    const it0 = item(); const got = rubWidth(it0, line([340, 300], [460, 300], 12), { by: 0.25, radius: 4 });
    expect(got.changed).toBe(true); expect(got.item).not.toBe(it0); expect(it0.nibs).toBe(undefined);
    const about = (v, want) => expect(Math.abs(v - want)).toBeLessThan(1.6); // (ink is counted on a grid of whole units)
    about(widthAt(got.item, 400), 75); about(widthAt(it0, 400), 60); about(widthAt(got.item, 150), 60); about(widthAt(got.item, 650), 60);
    // twice over the same place: thicker again by the same share
    const twice = rubWidth(got.item, line([340, 300], [460, 300], 12), { by: 0.25, radius: 4 }); expect(nibAt(twice.item.nibs, 0.5, { size: 60 }).size).toBeCloseTo(60 * 1.25 * 1.25, 4);
    // thinner, and never beyond the limits
    const thin = rubWidth(it0, line([340, 300], [460, 300], 12), { by: -0.25, radius: 4 }); about(widthAt(thin.item, 400), 45);
    let it1 = it0; for (let k = 0; k < 30; k++) it1 = rubWidth(it1, line([340, 300], [460, 300], 12), { by: -0.3, radius: 4 }).item; expect(nibAt(it1.nibs, 0.5, { size: 60 }).size).toBeCloseTo(9, 6);
    for (let k = 0; k < 60; k++) it1 = rubWidth(it1, line([340, 300], [460, 300], 12), { by: 0.3, radius: 4 }).item; expect(nibAt(it1.nibs, 0.5, { size: 60 }).size).toBeCloseTo(180, 6);
    expect(it1.nibs.length).toBeLessThan(12); // rubbing again and again does not pile places up
  });

  it('a dab changes what the tip covers; a width set by hand elsewhere stays; a miss changes nothing', () => {
    const it0 = item(); const dab = rubWidth(it0, [{ x: 400, y: 300 }], { by: 0.2 });
    expect(dab.spans).toHaveLength(1); expect(dab.spans[0][1] - dab.spans[0][0]).toBeLessThan(0.15); expect(dab.item.nibs.length).toBeLessThanOrEqual(4);
    expect(nibAt(dab.item.nibs, 0.5, { size: 60 }).size).toBeCloseTo(72, 4); expect(nibAt(dab.item.nibs, 0.2, { size: 60 }).size).toBe(60); expect(nibAt(dab.item.nibs, 0.8, { size: 60 }).size).toBe(60);
    // a tip as fine as a needle on a long stroke: one place, held on each side
    const long = strokePiece({ line: line([0, 300], [4000, 300], 40), size: 8, brush: brushById('round'), exact: true }); const prick = rubWidth(long, [{ x: 2000, y: 300 }], { by: 0.5 });
    expect(prick.item.nibs.map(n => n.size)).toEqual([8, 12, 8]);
    const hand = { ...it0, nibs: [{ at: 0.9, size: 100 }, { at: 0.8, size: 60 }, { at: 0.1, angle: 30 }] };
    const got = rubWidth(hand, line([220, 300], [340, 300], 12), { by: 0.25, radius: 4 });
    expect(nibAt(got.item.nibs, 0.9, { size: 60 }).size).toBe(100); expect(got.item.nibs.find(n => n.at === 0.1).angle).toBe(30); expect(nibAt(got.item.nibs, 0.3, { size: 60 }).size).toBeCloseTo(75, 4);
    const miss = rubWidth(it0, line([300, 600], [400, 600]), { by: 0.25, radius: 4 }); expect(miss.changed).toBe(false); expect(miss.item).toBe(it0);
    expect(rubWidth(it0, line([340, 300], [460, 300]), { by: 0 }).item).toBe(it0);
  });
});

describe('paint to add', () => {
  beforeAll(() => loadPathOps());
  const SQUARE = box(100, 100, 300, 300); const FAR = box(600, 100, 700, 200); const HOLE = [...box(150, 150, 250, 250)].reverse();
  const stroke = (a, b, size = 40) => paintStroke(line(a, b), size, brushById('round'));
  const put = (contours, patch) => applyErasePatch(contours, patch);

  it('a stroke that touches a shape becomes one shape with it; what it does not touch is the very contour it was', () => {
    const contours = [FAR, SQUARE]; const s = stroke([250, 200], [450, 200]); const patch = paintAddPatch(contours, s);
    expect(patch).toMatchObject({ changed: true, joined: [1], inside: false }); expect(patch.order[0]).toBe(0);
    const now = put(contours, patch); expect(now).toHaveLength(2); expect(now[0]).toBe(FAR);
    // one outline that holds the square and the stroke's far end
    const l = [asLines(now[1])]; expect(windsAt(l, 120, 120)).not.toBe(0); expect(windsAt(l, 440, 200)).not.toBe(0); expect(windsAt(l, 440, 120)).toBe(0);
    expect(inkArea(now)).toBeCloseTo(100 * 100 + 200 * 200 + inkArea(s) - inkIn([s], [220, 170, 300, 230], 0.5), -2.3);
  });

  it('in the white it is simply added; wholly in ink it adds nothing', () => {
    const contours = [SQUARE, FAR]; const s = stroke([400, 400], [500, 500]); const patch = paintAddPatch(contours, s);
    expect(patch).toMatchObject({ changed: true, joined: [], order: [0, 1, -1] }); expect(put(contours, patch)).toEqual([SQUARE, FAR, ...s]);
    const inside = paintAddPatch([box(0, 0, 800, 800)], stroke([300, 300], [500, 300])); expect(inside).toMatchObject({ changed: false, inside: true, made: [] });
    expect(paintAddPatch(contours, [])).toMatchObject({ changed: false, order: [0, 1] });
  });

  it('a counter: a stroke inside it stands alone; one across it is joined with the letter and the counter together', () => {
    const contours = [SQUARE, HOLE];
    // a dot in the counter: the letter and its counter are not touched
    const dot = stroke([195, 200], [205, 200], 20); const alone = paintAddPatch(contours, dot); expect(alone).toMatchObject({ changed: true, joined: [] }); expect(put(contours, alone).slice(0, 2)).toEqual([SQUARE, HOLE]);
    // a bar across the counter from ink to ink: both go into the new shape, and the counter is now two
    const bar = stroke([120, 200], [280, 200], 20); const across = paintAddPatch(contours, bar); expect(across.joined).toEqual([0, 1]);
    const now = put(contours, across); const l = now.map(c => asLines(c)); expect(windsAt(l, 200, 200)).not.toBe(0); expect(windsAt(l, 200, 170)).toBe(0); expect(windsAt(l, 200, 230)).toBe(0); expect(now).toHaveLength(3);
    // a stroke over a corner of the letter only: the counter it does not reach still goes along, for it lies in the letter
    const corner = paintAddPatch(contours, stroke([80, 80], [120, 120], 30)); expect(corner.joined).toEqual([0]);
    const cs = put(contours, corner); expect(cs[1]).toBe(HOLE); expect(windsAt(cs.map(c => asLines(c)), 200, 200)).toBe(0);
  });

  it('a stroke that covers a small shape whole swallows it, and joins two shapes it bridges', () => {
    const speck = box(390, 190, 410, 210); const right = box(500, 100, 700, 300); const contours = [SQUARE, speck, right, FAR.map(p => ({ ...p, y: p.y + 500 }))];
    const patch = paintAddPatch(contours, stroke([250, 200], [550, 200], 60)); expect(patch.joined).toEqual([0, 1, 2]);
    const now = put(contours, patch); expect(now).toHaveLength(2); expect(now[1]).toBe(contours[3]);
    const b = exactBounds([now[0]]); expect([b.xMin, b.xMax]).toEqual([100, 700]);
  });

  it('as a job: the same patch, with the stroke painted in the same step, and it goes over the wire', () => {
    const contours = [FAR, SQUARE]; const args = { contours, points: line([250, 200], [450, 200]), size: 40, brush: brushById('round') };
    const got = JOBS.paintAdd.run(args); const s = stroke([250, 200], [450, 200]);
    expect(got.stroke).toEqual(s); expect({ ...got, stroke: undefined }).toEqual({ ...paintAddPatch(contours, s), stroke: undefined });
    expect(JOBS.paintAdd.run({ contours, stroke: s }).made).toEqual(got.made);
    const sent = wireArgs('paintAdd', { ...args, contours: [FAR, SQUARE, ...s] }, 4); expect(unwire(sent.data).contours).toEqual([FAR, SQUARE, ...s]);
    const back = wireResult('paintAdd', got, 4); expect(back.transfer.length).toBe(2); expect(unwire(back.data)).toEqual(got);
  });
});
