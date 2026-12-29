import { describe, it, expect, beforeAll } from 'vitest';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { brushById, cleanBrush, paintStroke, readBrush } from '../src/fontlab/engine/brushes.js';
import { strokeHulls } from '../src/fontlab/engine/strokeOutline.js';
import { asLines, exactBounds, pointInPolygon, signedArea } from '../src/fontlab/engine/outline.js';
import { addKnot, bendStroke, drawPiece, openLine, strokeKnots, strokePiece } from '../src/fontlab/engine/live.js';
import { cutStroke, drawnAgain, endFollows, eraseStroke, goOn, partsOf, transformStroke } from '../src/fontlab/engine/strokeEdit.js';
import { balance, harmonize } from '../src/fontlab/engine/contourOps.js';
import { withEnd } from '../src/studio/brushMore.js';
import { sidesOf } from '../src/studio/canvasRules.js';
import { graphNibs } from '../src/studio/strokeWidth.js';
import { pullCurl } from '../src/studio/strokeCurve.js';
import { circle, compare, polysOf, spanApart, spanArea, spansOf } from './brush2-lines.js';

const curve = (k) => k.slice(1).flatMap((b, i) => { const a = k[i]; const o = k[i - 1] || a; const z = k[i + 2] || b; return Array.from({ length: i + 2 === k.length ? 25 : 24 }, (_, j) => { const t = j / 24; const f = (n) => 0.5 * (2 * a[n] + (b[n] - o[n]) * t + (2 * o[n] - 5 * a[n] + 4 * b[n] - z[n]) * t * t + (3 * a[n] - o[n] - 3 * b[n] + z[n]) * t * t * t); return { x: f(0), y: f(1) }; }); });
const straight = (a, b, n = 40, ms = 8) => Array.from({ length: n }, (_, i) => ({ x: a[0] + ((b[0] - a[0]) * i) / (n - 1), y: a[1] + ((b[1] - a[1]) * i) / (n - 1), t: i * ms }));
const P = (x, y, k = 1) => ({ x, y, on: k === 1, ...(k === 3 ? { cubic: true } : {}) });
const inkOf = (cs) => spanArea(spansOf(polysOf(cs)));
/** Where an outline has ink along the upright line at x: [[from, to], …], by the way its contours wind. */
const inkAt = (cs, x) => { const hits = cs.flatMap((c) => { const l = asLines(c); return l.flatMap((p, i) => { const q = l[(i + 1) % l.length]; return (p.x > x) !== (q.x > x) ? [[p.y + ((q.y - p.y) * (x - p.x)) / (q.x - p.x), q.x > p.x ? 1 : -1]] : []; }); }).sort((a, b) => a[0] - b[0]); const out = []; let w = 0; hits.forEach(([y, d], i) => { const was = w; w += d; if (!was && w) out.push([y]); else if (was && !w) out[out.length - 1].push(y); if (i === hits.length - 1 && w) out.pop(); }); return out; };
const draw = (it) => drawPiece({ glyphs: [] }, it);
const flatLine = straight([100, 500], [900, 500]);
const mk = (id, more = {}, size = 100, line = flatLine) => strokePiece({ line, size, brush: { ...brushById(id), ...more } });

beforeAll(() => loadPathOps());

describe('a hollow stroke', () => {
  it('cut with the knife, has a wall at the cut and an even one round its other end', () => {
    const [a, b] = cutStroke(mk('tube'), { x: 500, y: 300 }, { x: 500, y: 700 });
    expect(inkAt(draw(a), 490)[0]).toHaveLength(2); expect(inkAt(draw(a), 490)).toHaveLength(1); expect(inkAt(draw(b), 510)).toHaveLength(1); // (solid just beside the cut)
    expect(inkAt(draw(a), 460)).toHaveLength(2); expect(inkAt(draw(b), 540)).toHaveLength(2);
    expect(Math.abs(inkOf(draw(b)) - inkOf(draw(a)))).toBeLessThan(inkOf(draw(a)) * 0.03);
    expect(inkAt(draw(b), 910)).toHaveLength(2); // (the round end is as hollow as it was)
  });
  it.each(['left', 'right'])('to the %s of the line has two walls alike', (side) => {
    const at = inkAt(draw(mk('tube', { side })), 500); expect(at).toHaveLength(2); expect(Math.abs((at[0][1] - at[0][0]) - (at[1][1] - at[1][0]))).toBeLessThan(2);
  });
  it('that is a ring is hollow all the way round, with square ends too', () => { ['technical', 'ribbon', 'broad'].forEach((id) => { const cs = draw(mk(id, { hollow: 0.6 }, 100, circle)); expect(cs).toHaveLength(4); }); });
  it('has no hairs in its empty inside', () => { expect(draw(mk('tube', { hairs: { count: 4, spread: 0.8, drop: 0.5, seed: 1 } }))).toHaveLength(2); });
  it('is hollow in every dash and every piece of a stencil', () => { expect(inkOf(draw(mk('dashed', { hollow: 0.6 }, 60)))).toBeLessThan(inkOf(draw(mk('dashed', {}, 60))) * 0.75); expect(inkOf(draw(mk('stencil', { hollow: 0.6 })))).toBeLessThan(inkOf(draw(mk('stencil'))) * 0.75); });
  it('leaves no ink outside the solid stroke, however its edge is chipped and its end cut', () => {
    const rough = mk('tube', { rough: 1, hollow: 0.9 }); const solid = draw(mk('tube', { rough: 1, hollow: 0 })); const A = spansOf(polysOf(solid)); const B = spansOf(polysOf(draw(rough))); expect((spanApart(A, B) - spanArea(A) + spanArea(B)) / 2).toBeLessThan(150);
    const line = curve([[449, 285], [229, 261], [685, 520], [800, 673]]); const b = cleanBrush({ version: 2, id: 'x', nib: { shape: 'ellipse' }, ends: { exit: { kind: 'cut', angle: 60 } } }); const C = spansOf(polysOf(paintStroke(line, 76, b, {}))); const D = spansOf(polysOf(paintStroke(line, 76, { ...b, hollow: 0.8 }, {})));
    expect((spanApart(C, D) - spanArea(C) + spanArea(D)) / 2).toBeLessThan(300);
  });
});

describe('the outline of a stroke is what its nib covers', () => {
  const covered = (line, size, b) => strokeHulls(line, size, readBrush(b), {}).map(h => (signedArea(h) > 0 ? h : [...h].reverse()));
  it('a slanting cut nearly along the stroke does not take a whole side of it away', () => {
    const line = [...curve([[255, 555], [291, 602], [488, 722], [581, 156], [297, 458]]), { x: 251, y: 548 }]; const bad = [];
    for (let angle = 0; angle < 180; angle += 5) { const b = cleanBrush({ version: 2, id: 'x', nib: { shape: 'rect', thinness: 0.12, round: 0, angle: 30 }, follow: 0, ends: { entry: { kind: 'cut', angle }, exit: { kind: 'ball', size: 1.6 } } }); if (Math.abs(compare(polysOf(paintStroke(line, 69, b, {})), covered(line, 69, b)).area) > 0.08) bad.push(angle); }
    expect(bad).toEqual([]);
  });
  it('a round end of a flat nib is half a disc, where the stroke is joined from pieces too', () => {
    const b = withEnd(cleanBrush({ version: 2, id: 'x', name: 'x', nib: { shape: 'rect', thinness: 0.12, round: 0, angle: 30 } }), 'entry', 'round'); const l = straight([300, 300], [600, 500]);
    expect(Math.abs(compare(polysOf(paintStroke(l, 110, b, {})), covered(l, 110, b)).area)).toBeLessThan(0.03);
  });
  it('ink beside the line fills the outside of a corner in the pieces as well', () => {
    const b = cleanBrush({ version: 2, id: 'x', nib: { shape: 'ellipse' }, side: 'left' }); const l = [...straight([300, 300], [300, 700]), ...straight([300, 700], [440, 300]).slice(1)];
    // (just outside the corner, between where the nib stood before it and where it stands after it)
    expect(covered(l, 90, b).some(h => pointInPolygon(296, 725, h))).toBe(true); expect(Math.abs(compare(polysOf(paintStroke(l, 90, b, {})), covered(l, 90, b)).area)).toBeLessThan(0.05);
  });
});

describe('what the pen said stays with a stroke', () => {
  const press = straight([100, 400], [685, 400]).map((p, i) => ({ ...p, p: 0.2 + 0.75 * Math.sin((i / 39) * Math.PI) })); const ends = [{ x: 100, y: 400 }, { x: 685, y: 400 }];
  const one = (raw = press) => strokePiece({ line: ends, raw, size: 90, brush: brushById('brush') }); const light = press.map(p => ({ ...p, p: 0.25 }));
  it('a straight stroke cut in two keeps the thickness it had in its middle', () => { const whole = inkOf(draw(one())); const cut = cutStroke(one(), { x: 400, y: 200 }, { x: 400, y: 600 }); expect(cut).toHaveLength(2); expect(Math.abs(cut.reduce((s, x) => s + inkOf(draw(x)), 0) / whole - 1)).toBeLessThan(0.05); });
  it('a straight stroke that is bent, given a dot, pulled into a curve or moved with a join stays as light as it was', () => {
    const it0 = one(light); const was = inkOf(draw(it0)); const other = { id: 'w', kind: 'stroke', size: 50, line: [[100, 300], [100, 500]] }; const dotted = addKnot(it0, 400, 400); const knots = strokeKnots(dotted);
    [bendStroke(it0, strokeKnots(it0), 1, 0, 6), dotted, pullCurl(dotted, knots, 1, 1, 500, 410).item, endFollows(it0, other, { ...other, line: [[95, 300], [95, 500]] })].forEach((x) => { expect(Math.abs(inkOf(draw(x)) / was - 1)).toBeLessThan(0.06); });
  });
  it('a straight stroke drawn again, gone on with or drawn on both sides of a mirror is as light as the hand was', () => {
    const was = inkOf(draw(one(light)));
    expect(Math.abs(inkOf(draw(drawnAgain(one(), ends, { raw: light }))) / was - 1)).toBeLessThan(0.03);
    const more = light.map(p => ({ ...p, x: p.x + 585 })); const on = inkOf(draw(goOn(one(light), 'end', [more[0], more[39]].map(({ x, y }) => ({ x, y })), { raw: more }))); expect(on / was).toBeGreaterThan(1.7); expect(on / was).toBeLessThan(2.4);
    const sides = sidesOf(ends, light, { x: 900, y: null }, 5); expect(sides).toHaveLength(2); sides.forEach(l => expect(Math.abs(inkOf(draw(strokePiece({ line: l.pts, raw: l.raw, size: 90, brush: brushById('brush') }))) / was - 1)).toBeLessThan(0.03));
    const joined = sidesOf([{ x: 100, y: 400 }, { x: 685, y: 500 }], light, { x: 685, y: null }, 5); expect(joined).toHaveLength(1); expect(joined[0].pts.every(p => p.p > 0.2 && p.p < 0.3)).toBe(true);
    expect(sidesOf(ends, light.map(p => ({ ...p, turn: 30 })), { x: 900, y: null }, 5)[1].raw[0].turn).toBe(150); // (a flat tip leans the other way there)
  });
  it('the pieces of a stroke are measured by the pace of the whole', () => {
    let t = 0; const l = straight([100, 400], [900, 400], 80).map((p, i) => { t += i < 40 ? 20 : 5; return { ...p, t }; }); const it0 = strokePiece({ line: l, raw: l, size: 70, brush: brushById('ruling') });
    const cut = cutStroke(it0, { x: 500, y: 100 }, { x: 500, y: 700 }); const whole = draw(it0); const wide = (cs, x) => inkAt(cs, x).reduce((s, [a, b]) => s + b - a, 0);
    [250, 700].forEach((x, i) => { expect(Math.abs(wide(draw(cut[i]), x) - wide(whole, x))).toBeLessThan(6); });
    const again = partsOf(cut[1], [[0, 200]])[0]; expect(openLine(again.line)[0].pace).toBeCloseTo(openLine(cut[1].line)[0].pace, 3);
    const big = transformStroke(cut[1], [2, 0, 0, 2, 0, 0], { keepPen: true }); expect(Math.abs(wide(draw(big), 1400) - wide(whole, 700))).toBeLessThan(6);
  });
  it('a nib set at a dot keeps its angle through many turns, and through the width graph', () => {
    let x = { ...mk('broad'), nibs: [{ at: 0.5, angle: 30 }] }; for (let i = 0; i < 12; i++) x = transformStroke(x, [0, 1, -1, 0, 0, 0], { turn: 90 }); expect(((x.nibs[0].angle % 180) + 180) % 180).toBe(30);
    expect(graphNibs({ ...x, nibs: [{ at: 0.5, angle: 30, size: 40 }] }, [[0, 1], [1, 0.5]])).toEqual([{ at: 0, size: 100 }, { at: 0.5, angle: 30 }, { at: 1, size: 50 }]);
  });
});

describe('the eraser and a line of dots or dashes', () => {
  it('leaves it to be rubbed as an outline: the dots that are not touched stay where they are', () => { ['dotted', 'dashed', 'stitches'].forEach((id) => { expect(eraseStroke(mk(id, {}, 60), [[{ x: 500, y: 300 }, { x: 560, y: 700 }]], 80)).toBe(null); expect(eraseStroke(mk(id, {}, 60), [[{ x: 500, y: 900 }, { x: 560, y: 950 }]], 10)).toMatchObject({ kind: 'stroke' }); }); });
});

describe('handles made even', () => {
  it('"Balance handles" leaves a curve whose one handle runs far past the crossing', () => { const c = [P(380, 95), P(398, 82, 3), P(445, 76, 3), P(445, 48), P(300, 0)]; expect(balance([c]).contours[0]).toEqual(c); const far = [P(0, 0), P(10, 30, 3), P(200, 1, 3), P(300, 0), P(150, -200)]; expect(exactBounds(balance([far]).contours)).toEqual(exactBounds([far])); });
  it('"Harmonize" does not put a point on the end of its handle where the curve runs straight into it', () => { const c = [P(0, 0), P(0, 200, 3), P(20, 200, 3), P(100, 200), P(160, 200, 3), P(200, 160, 3), P(200, 0)]; expect(harmonize([c]).contours[0]).toEqual(c); });
});
