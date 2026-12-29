import { describe, it, expect, beforeAll } from 'vitest';
import { loadPathOps, removeOverlaps } from '../src/fontlab/engine/pathops.js';
import { BRUSHES, PATTERNS, brushById, cleanBrush, paintStroke, readBrush } from '../src/fontlab/engine/brushes.js';
import { nibStops, stopSteps, strokeHulls } from '../src/fontlab/engine/strokeOutline.js';
import { asLines, exactBounds, signedArea } from '../src/fontlab/engine/outline.js';
import { openLine, strokePiece } from '../src/fontlab/engine/live.js';
import { cutStroke, goOn, nibLine, partsOf, transformStroke } from '../src/fontlab/engine/strokeEdit.js';
import { trimEnd } from '../src/fontlab/engine/regions.js';
import { erase } from '../src/fontlab/engine/eraser.js';
import { harmonize } from '../src/fontlab/engine/contourOps.js';
import { nudgeTension, setTension, smoothIt } from '../src/fontlab/engine/curveOps.js';
import { strokeGroups } from '../src/fontlab/engine/strokeTune.js';
import { compare, polysOf, pressed, spanArea, spansOf } from './brush2-lines.js';

/** A smooth line through a few places, as a hand draws it. */
const curve = (k) => k.slice(1).flatMap((b, i) => { const a = k[i]; const o = k[i - 1] || a; const z = k[i + 2] || b; return Array.from({ length: i + 2 === k.length ? 25 : 24 }, (_, j) => { const t = j / 24; const f = (n) => 0.5 * (2 * a[n] + (b[n] - o[n]) * t + (2 * o[n] - 5 * a[n] + 4 * b[n] - z[n]) * t * t + (3 * a[n] - o[n] - 3 * b[n] + z[n]) * t * t * t); return { x: f(0), y: f(1) }; }); });
const straight = (a, b, n = 40, ms = 8) => Array.from({ length: n }, (_, i) => ({ x: a[0] + ((b[0] - a[0]) * i) / (n - 1), y: a[1] + ((b[1] - a[1]) * i) / (n - 1), t: i * ms }));
const P = (x, y, k = 1, smooth = false) => ({ x, y, on: k === 1, ...(k === 3 ? { cubic: true } : {}), ...(smooth ? { smooth: true } : {}) });
const box = (x, y, w, h, hole = false) => { const c = [P(x, y), P(x, y + h), P(x + w, y + h), P(x + w, y)]; return hole ? c.reverse() : c; };
/** What the nib covers along a line, as pieces that all run one way. */
const covered = (line, size, b, o = {}) => strokeHulls(line, size, readBrush(b), o).map(h => (signedArea(h) > 0 ? h : [...h].reverse()));
/** The heights at which an outline is crossed at x. */
const cutAt = (cs, x) => cs.flatMap((c) => { const l = asLines(c); return l.flatMap((p, i) => { const q = l[(i + 1) % l.length]; return (p.x > x) !== (q.x > x) ? [p.y + ((q.y - p.y) * (x - p.x)) / (q.x - p.x)] : []; }); }).sort((a, b) => a - b);
const inkOf = (cs) => spanArea(spansOf(polysOf(cs)));

beforeAll(() => loadPathOps());

describe('the outline of a stroke is what its nib covers', () => {
  // (a place marked "straight from here on" drew a chord across the bend when the next place had gone)
  it.each([
    ['folded', 40, [[110, 630], [430, 510], [490, 380]]],
    ['blackletter', 80, [[120, 230], [480, 320], [260, 440], [400, 620], [270, 660]]],
    ['reverse', 40, [[260, 590], [270, 400], [380, 390], [160, 350], [130, 460]]],
    ['thuluth', 40, [[150, 480], [580, 260], [620, 570], [670, 660], [160, 340]]],
  ])('%s: no chord across a bend', (id, size, k) => {
    const l = curve(k); expect(Math.abs(compare(polysOf(paintStroke(l, size, brushById(id), {})), covered(l, size, brushById(id))).area)).toBeLessThan(0.04);
  });
  it.each([
    ['nib', 80, { thinness: 0.1, pinch: 0.5, angle: 90 }, [[450, 620], [310, 300], [700, 530], [700, 690], [500, 290]]],
    ['round', 40, { thinness: 0.3, pinch: 0.5, angle: 135 }, [[480, 470], [560, 580], [440, 650], [640, 240]]],
    ['nib', 40, { thinness: 0.6, pinch: 1, slant: 20, angle: 45 }, [[380, 640], [610, 480], [660, 550], [490, 500]]],
  ])('a counter is not filled (a wedge, its end %s, size %d)', (kind, size, nib, k) => {
    const l = curve(k); const b = cleanBrush({ version: 2, id: 'x', nib: { shape: 'rect', round: 0, ...nib }, ends: { exit: { kind } } }); expect(Math.abs(compare(polysOf(paintStroke(l, size, b, {})), covered(l, size, b)).area)).toBeLessThan(0.04);
  });
  it('a short stroke of the Ball tip has both its balls', () => {
    const l = straight([300, 300], [366, 300]); const b = exactBounds(paintStroke(l, 80, brushById('ball'), {}));
    expect(300 - b.xMin).toBeGreaterThan(65); expect(b.xMax - 366).toBeGreaterThan(65);
  });
  it.each(['blob', 'flare', 'taper', 'point'])('ink to one side of the line stays there, and its %s ends are whole', (kind) => {
    const b = cleanBrush({ version: 2, id: 'x', nib: { shape: 'ellipse' }, side: 'left', ends: { entry: { kind, length: 1, size: 1.5 }, exit: { kind, length: 1, size: 1.5 } } });
    const l = straight([200, 300], [700, 300]); const cs = paintStroke(l, 80, b, {}); expect(Math.abs(exactBounds(cs).yMin - 300)).toBeLessThan(2.5);
    expect(Math.abs(compare(polysOf(cs), covered(l, 80, b)).area)).toBeLessThan(0.02);
  });
  it('a line that turns back at a flat end keeps what it had painted before', () => {
    const b = cleanBrush({ version: 2, id: 'x', nib: { shape: 'rect', thinness: 0.2, round: 0, angle: 0 }, ends: { exit: { kind: 'flat' } } }); const l = [...straight([320, 700], [310, 300], 40), ...straight([300, 310], [295, 380], 8)];
    spansOf(covered(l, 160, b)).slice(390, 690).forEach((at) => { expect(at.length).toBe(1); expect(at[0][1] - at[0][0]).toBeGreaterThan(150); });
  });
  it('a very short stroke with flared ends has something under the eraser', () => { expect(covered(straight([300, 300], [340, 340]), 120, brushById('flare')).length).toBeGreaterThan(0); });
  it('a cut end is the same where the stroke is joined from pieces', () => {
    const b = cleanBrush({ version: 2, id: 'x', nib: { shape: 'ellipse' }, ends: { exit: { kind: 'cut', angle: 45 } } }); const l = straight([200, 300], [700, 300]);
    const [a, z] = [exactBounds(paintStroke(l, 80, b, {})), exactBounds(removeOverlaps(covered(l, 80, b).map(h => h.map(p => ({ x: Math.round(p.x), y: Math.round(p.y), on: true })))))]; expect(a.xMax).toBeGreaterThan(735); expect(Math.abs(a.xMax - z.xMax)).toBeLessThan(2);
  });
});

describe('hollow, broken and dotted lines', () => {
  it('the inside of a tube follows the width set by hand', () => {
    const cs = paintStroke(straight([0, 0], [600, 0]), 100, brushById('tube'), { nibs: [{ at: 0, size: 100 }, { at: 0.5, size: 40 }, { at: 1, size: 100 }] }); const [a, b, c, d] = cutAt(cs, 300);
    expect(a).toBeCloseTo(-20, 0); expect(d).toBeCloseTo(20, 0); expect(b).toBeGreaterThan(-14); expect(c).toBeLessThan(14); expect(b).toBeLessThan(-10);
  });
  it('the inside of a hollow line reaches as far as its ends run on', () => {
    const b = cleanBrush({ version: 2, id: 'x', nib: { shape: 'ellipse' }, hollow: 0.5, ends: { entry: { kind: 'flat', out: 1 }, exit: { kind: 'flat', out: 1 } } }); const [o, i] = paintStroke(straight([0, 0], [600, 0]), 100, b, {}).map(c => exactBounds([c]));
    expect(o.xMax).toBe(700); expect(i.xMax).toBe(675); expect(i.xMin).toBe(-75);
  });
  it('a tube that crosses itself is hollow too', () => {
    const lines = [[[150, 200], [700, 600], [700, 200], [150, 600]], [[200, 200], [600, 300], [250, 400], [600, 500], [200, 250]], [[300, 300], [320, 420], [330, 290], [600, 600]]];
    lines.forEach((k) => { const l = curve(k); const [full, hole, got] = [paintStroke(l, 60, brushById('round'), {}), paintStroke(l, 60 * 0.62, brushById('round'), {}), paintStroke(l, 60, brushById('tube'), {})].map(inkOf); expect(Math.abs(got - (full - hole))).toBeLessThan(full * 0.02); });
  });
  it.each(['stencil', 'dashed', 'dotted'])('%s: pressure counts in every piece', (id) => {
    const l = pressed(straight([0, 0], [900, 0], 90)); const b = cleanBrush({ ...brushById(id), moves: [{ from: 'pressure', to: 'size', curve: { x0: 0, x1: 1, y0: 0.2, y1: 1 } }] });
    const tall = paintStroke(l, 60, b, { raw: l }).map(c => exactBounds([c])).sort((a, z) => a.xMin - z.xMin).map(q => q.yMax - q.yMin); const mid = tall[Math.floor(tall.length / 2)]; expect(mid).toBeGreaterThan(tall[0] * 1.2); expect(mid).toBeGreaterThan(tall.at(-1) * 1.2);
  });
  it('a pace is measured by the whole stroke, not by its piece', () => {
    let t = 0; const l = straight([0, 0], [900, 0], 91).map((p, i) => { t += i > 45 ? 4 : 16; return { ...p, t }; }); const b = cleanBrush({ ...brushById('dashed'), moves: [{ from: 'speed', to: 'size', curve: [[0.6, 1.05], [2.4, 0.35]] }] });
    const tall = paintStroke(l, 60, b, { raw: l }).map(c => exactBounds([c])).sort((a, z) => a.xMin - z.xMin).map(q => q.yMax - q.yMin); expect(Math.abs(tall[0] - tall.at(-1))).toBeGreaterThan(12);
  });
  it('dots keep one size, whatever width was set along the stroke before', () => {
    const l = straight([0, 0], [600, 0]); expect(paintStroke(l, 60, brushById('dotted'), { nibs: [{ at: 0, size: 20 }, { at: 1, size: 60 }] })).toEqual(paintStroke(l, 60, brushById('dotted'), {}));
  });
});

describe('strokes changed as strokes', () => {
  const ruling = () => strokePiece({ line: straight([0, 0], [600, 0]), size: 60, brush: brushById('ruling') });
  it('gone on with before its start, the hand’s time runs on', () => {
    const on = goOn(ruling(), 'start', straight([0, 0], [-300, 0], 20)); const times = on.line.map(q => q[3] || 0); expect(times.every((v, i) => !i || v >= times[i - 1])).toBe(true);
    // one pace all the way: one width all the way
    const cs = paintStroke(openLine(on.line), 60, on.brush, {}); const thick = [-150, 20, 300].map((x) => { const c = cutAt(cs, x); return c.at(-1) - c[0]; }); expect(Math.max(...thick) - Math.min(...thick)).toBeLessThan(3);
  });
  it('a steadied stroke of a mouse keeps its pace when it is cut', () => {
    let t = 0; const line = straight([0, 0], [600, 0], 61).map((p, i) => { t += i > 30 ? 4 : 16; return { ...p, y: Math.sin(i) * 0.6, t }; }); const it0 = strokePiece({ line, size: 60, brush: brushById('ruling'), steadyBy: 10 });
    expect(nibLine(it0).at(-1).t).toBeGreaterThan(500); const [a] = cutStroke(it0, { x: 500, y: -100 }, { x: 500, y: 100 }); expect(openLine(a.line).at(-1).t).toBeGreaterThan(300);
  });
  it('turned, the straight cut of an end, the nib set at a place and the lean of the pen turn along', () => {
    const [a] = cutStroke({ ...strokePiece({ line: straight([0, 0], [600, 0]).map(p => ({ ...p, turn: 20 })), size: 60, brush: brushById('round') }), nibs: [{ at: 0.2, angle: 30 }] }, { x: 250, y: -100 }, { x: 350, y: 100 });
    const quarter = transformStroke(a, [0, 1, -1, 0, 0, 0], { turn: 90 }); const was = exactBounds(paintStroke(openLine(a.line), 60, a.brush)); const now = exactBounds(paintStroke(openLine(quarter.line), 60, quarter.brush));
    expect([now.yMin, now.yMax].map(Math.round)).toEqual([was.xMin, was.xMax].map(Math.round)); expect(quarter.nibs[0].angle).toBe(a.nibs[0].angle + 90); expect(openLine(quarter.line)[0].turn).toBe(110);
    const follow = transformStroke({ ...a, brush: { ...a.brush, follow: 0 } }, [0, 1, -1, 0, 0, 0], { turn: 90 }); expect(follow.brush.ends.exit.angle).toBeCloseTo((a.brush.ends.exit.angle + 90) % 180);
  });
  it('a ring parted once keeps the widths set along it', () => {
    const ring = Array.from({ length: 61 }, (_, i) => ({ x: 300 + 200 * Math.cos((i / 60) * 2 * Math.PI), y: 300 + 200 * Math.sin((i / 60) * 2 * Math.PI), t: i * 8 })); ring[60] = { ...ring[0], t: 480 };
    const it0 = { ...strokePiece({ line: ring, size: 60, brush: brushById('round') }), nibs: [{ at: 0.3, size: 60 }, { at: 0.5, size: 100 }, { at: 0.7, size: 60 }] }; const total = nibLine(it0).reduce((s, p, i, l) => (i ? s + Math.hypot(p.x - l[i - 1].x, p.y - l[i - 1].y) : 0), 0);
    const [one] = partsOf(it0, [[0, total * 0.2], [total * 0.25, total]]); const high = one.nibs.reduce((a, b) => ((b.size || 0) > (a.size || 0) ? b : a)); expect(high.size).toBeCloseTo(100, 0); expect(high.at).toBeCloseTo(0.25 / 0.95, 1);
  });
  it('a lean read between 175° and −175° does not lie across', () => {
    const s = strokePiece({ line: [{ x: 0, y: 0, t: 0, turn: 175 }, { x: 600, y: 0, t: 80, turn: -175 }], size: 60, brush: brushById('sign-brush') }); const [a] = cutStroke(s, { x: 150, y: -100 }, { x: 150, y: 100 }); expect(Math.abs(Math.cos((openLine(a.line).at(-1).turn * Math.PI) / 180))).toBeGreaterThan(0.98);
  });
  it('the end of a pattern is not taken back to a crossing as a plain line', () => {
    const s = strokePiece({ line: straight([0, 0], [600, 0]), size: 60, brush: PATTERNS[0] }); const o = strokePiece({ line: straight([500, -200], [500, 200]), size: 60, brush: BRUSHES[0] }); expect(trimEnd(s, 'end', [o, s])).toBeNull(); expect(trimEnd({ ...s, brush: BRUSHES[0] }, 'end', [o, s])).not.toBeNull();
  });
});

describe('the eraser takes only what it is on', () => {
  // two rings that meet, and a bar that runs across the hole of the first: the rub goes through the second and the side of the first
  const all = [box(100, 100, 400, 400), box(180, 180, 240, 240, true), box(20, 20, 260, 200), box(60, 60, 180, 120, true), box(20, 160, 560, 60)]; const rub = [{ x: 120, y: 0 }, { x: 120, y: 560 }];
  it('a bar across the counter of a ring stays where the rub did not come', () => {
    const got = erase(all, rub, 40); expect(got.changed).toBe(true); expect(cutAt(got.contours, 300)).toContain(220);
    const gone = inkOf(all) - inkOf(got.contours); const under = 40 * (40 + 400); expect(Math.abs(gone - under)).toBeLessThan(under * 0.03); // (the foot of the second ring and the side of the first)
  });
  it('shapes that lie over one another stay shapes of their own', () => { const tall = erase(all, rub, 40).contours.map(c => exactBounds([c])).filter(b => b.xMax === 580); expect(tall).toHaveLength(1); expect(tall[0].yMax - tall[0].yMin).toBe(60); });
  it('up to a crossing: the counter goes with its ring, also where a neighbour lies over the corner it begins at', () => {
    // the hole begins at its lower left corner, and a tall narrow stroke with a wide foot lies there
    const hook = [P(150, 40), P(150, 560), P(200, 560), P(200, 90), P(480, 90), P(480, 40)]; const bar2 = box(400, 20, 60, 600); const hole = box(180, 180, 200, 150, true); const start = hole.findIndex(q => q.x === 180 && q.y === 180); const first = [...hole.slice(start), ...hole.slice(0, start)];
    const ink = [box(100, 100, 400, 400), first, hook, bar2]; const got = erase(ink, [{ x: 300, y: 430 }, { x: 300, y: 460 }], 20, { mode: 'to-crossing' }); expect(got.changed).toBe(true);
    const A = spansOf(polysOf(ink)); const B = spansOf(polysOf(got.contours)); expect(B[300].some(([a, b]) => a <= 300 && b >= 300)).toBe(false); expect(spanArea(B)).toBeLessThan(spanArea(A));
  });
});

describe('help with curves', () => {
  it('a tip whose two handles go one way is a corner: evening the curves leaves it', () => {
    const c = [P(0, 0, 1, true), P(50, 0, 3), P(200, 100, 3), P(300, 200), P(300, -200), P(250, -100, 3), P(100, 0, 3)]; expect(harmonize([c]).moved).toBe(0);
  });
  it('squarer leaves a curve whose handles run almost alike', () => {
    const c = [P(339, 135), P(351, 223, 3), P(433, 193, 3), P(541, 223), P(541, 500), P(233, 320), P(224, 339, 3), P(302, 213, 3)];
    [nudgeTension(c, 1), nudgeTension(c, -1), setTension(c, 0.6)].forEach((got) => { const b = exactBounds([got.contour]); expect(b.yMax).toBeLessThan(700); expect(b.yMin).toBeGreaterThan(0); });
  });
  it('smooth it moves nothing further than it says', () => {
    const c = [P(576, 400), P(445, 407, 3), P(425, 491, 3), P(253, 654, 1, true), P(316, 508, 3), P(277, 316, 3), P(254, 148, 1, true), P(381, 299, 3), P(540, 326, 3)];
    const got = smoothIt(c, { most: 4 }); got.contour.forEach((p, i) => expect(Math.hypot(p.x - c[i].x, p.y - c[i].y)).toBeLessThan(6)); expect(got.left).toBeGreaterThan(0);
  });
  it('a hole belongs to the smallest shape it lies in', () => {
    const wide = [P(0, 0), P(0, 600), P(700, 600), P(700, 500), P(100, 500), P(100, 0)]; const g = { contours: [wide, box(200, 100, 200, 200), box(250, 150, 100, 100, true)], meta: {} }; expect(strokeGroups(g)).toEqual([[0], [1, 2]]);
  });
});
