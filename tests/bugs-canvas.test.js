import { describe, it, expect, beforeAll } from 'vitest';
import { loadPathOps, hasOverlaps, eraseAlong, removeOverlaps, removeOverlapsIn } from '../src/fontlab/engine/pathops.js';
import { knifeCut, simplifyLine, fitFreehand } from '../src/fontlab/engine/drawTools.js';
import { addKnot, addPiece, bendStroke, changePieces, followLive, livePieces, openLine, packLine, partPiece, strokeKnots, strokePiece } from '../src/fontlab/engine/live.js';
import { putEnds, findEnds } from '../src/fontlab/engine/stemEnds.js';
import { roundedRectContour, alignShapes, scaleByHandle, selectionBox, shapeAt } from '../src/fontlab/engine/canvasOps.js';
import { alignPoints } from '../src/fontlab/engine/contourOps.js';
import { strokeOrder, guidesOf } from '../src/fontlab/engine/writingGuides.js';
import { letterSpan } from '../src/fontlab/engine/pictureFit.js';
import { inkSpans as spansOf, stemAt } from '../src/fontlab/engine/stems.js';
import { allKeys, insertPoint, keepSmooth, nearestSegment, segmentsOf } from '../src/fontlab/editorOps.js';
import { correctDirections, exactBounds, signedArea } from '../src/fontlab/engine/outline.js';
import { setOutline } from '../src/fontlab/engine/edits.js';
import { BRUSHES, listOwnBrushes, ownBrushNamed, saveOwnBrush } from '../src/fontlab/engine/brushes.js';
import { hasStartWidth, setOwnWidth } from '../src/studio/ghost.js';
import { rect, circle } from '../src/fontlab/engine/shapes.js';
import { parseEditText, plainText } from '../src/editor/textLine.js';
import { readNumber } from '../src/editor/numberMath.js';
import { matches } from '../src/editor/glyphSearch.js';

const R = (a, b, c, d) => correctDirections([rect(a, b, c, d)])[0];
const P = (x, y, more) => ({ x, y, on: true, ...more });
const font = (...gl) => ({ upm: 1000, os2: {}, hhea: {}, rules: [], raw: {}, glyphs: gl.map((contours, i) => ({ name: `g${i}`, unicodes: [], advance: 600, contours, components: [] })) });
const boxes = (cs) => cs.map(c => { const b = exactBounds([c]); return [b.xMin, b.yMin, b.xMax, b.yMax].map(Math.round); }).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
const total = (cs) => cs.reduce((s, c) => s + signedArea(c), 0);
const wave = (y) => ({ line: Array.from({ length: 30 }, (_, i) => ({ x: i * 10, y: y + 50 * Math.sin(i / 4) })), size: 50 });
beforeAll(loadPathOps);

describe('text line, search and numbers', () => {
  const text = (s) => parseEditText(s, new Map());
  it('reads \\u with four digits, \\u{…} for more, and leaves what is no character', () => {
    expect(text('\\u0995ab')).toEqual([{ type: 'text', text: 'কab' }]);
    expect(text('\\u{1F600}')).toEqual([{ type: 'text', text: '😀' }]);
    for (const s of ['\\u{FFFFFF}', '\\uD800', '\\u12']) expect(text(s)).toEqual([{ type: 'text', text: s }]);
    expect(() => text('\\u1F60A0 \\uFFFFFF')).not.toThrow();
  });
  it('finds by name before letters, tags with spaces and colons, and spaced widths', () => {
    const gl = [['one', 0x31], ['o', 0x6f], ['n', 0x6e], ['e', 0x65], ['T', 9]].map(([name, u], i) => ({ name, unicodes: [u], advance: i === 4 ? 400 : 500, meta: i === 4 ? { tags: ['a:b', 'to do'] } : undefined }));
    const find = (q) => gl.filter((_, i) => matches({ glyphs: gl }, i, q)).map(g => g.name);
    expect(find('one')).toEqual(['one']);
    expect(find('on')).toEqual(['one', 'o', 'n']);
    expect(find('tag:a:b')).toEqual(['T']);
    expect(find('tag:"to do"')).toEqual(['T']);
    expect(find('width < 450')).toEqual(['T']);
    expect(find('width<450 tag:a:b')).toEqual(['T']);
  });
  it('takes 500. as 500', () => { expect(readNumber('500.')).toBe(500); expect(readNumber('.5+1.')).toBe(1.5); expect(readNumber('1.2.3')).toBeNaN(); });
});

describe('points and shapes', () => {
  it('finds the nearest place on a long line and on a curve exactly', () => {
    for (const x of [512, 13, 987]) expect(nearestSegment([R(0, 0, 1000, 20)], x, 20).dist).toBeCloseTo(0, 6);
    const c = circle(0, 0, 500);
    for (let a = 0.03; a < 6; a += 0.31) expect(nearestSegment([c], 500 * Math.cos(a), 500 * Math.sin(a)).dist).toBeLessThan(2); // the circle itself is 1.6 off
  });
  it('a point added on a curve is smooth, on a line a corner', () => {
    const c = roundedRectContour({ x: 0, y: 0 }, { x: 200, y: 200 }, 60);
    const added = (kind) => { const { contours, key } = insertPoint([c], 0, segmentsOf(c).find(s => s.kind === kind), 0.5); return contours[0][+key.split(':')[1]]; };
    expect(added('cubic').smooth).toBe(true);
    expect(added('line').smooth).toBeUndefined();
  });
  it('a pill has no doubled points', () => {
    const c = roundedRectContour({ x: 0, y: 0 }, { x: 200, y: 100 }, 50);
    expect(c.filter(p => p.on)).toHaveLength(6);
    expect(roundedRectContour({ x: 0, y: 0 }, { x: 100, y: 100 }, 50).filter(p => p.on)).toHaveLength(4);
  });
  it('aligns shapes by their ink', () => {
    const bow = [P(0, 0), { x: -100, y: 50, on: false, cubic: true }, { x: -100, y: 150, on: false, cubic: true }, P(0, 200)];
    const o = [bow, R(100, 0, 200, 100)];
    const n = alignShapes(o, allKeys(o), 'left');
    expect(exactBounds([n[1]]).xMin).toBe(exactBounds([n[0]]).xMin);
  });
  it('a shape drawn through itself keeps its direction', () => {
    const o = [R(0, 0, 300, 300), R(200, 0, 500, 300)]; const keys = new Set(['1:0', '1:1', '1:2', '1:3']);
    const n = scaleByHandle(o, keys, selectionBox(o, keys), 'e', -100, 0).contours;
    expect(Math.sign(signedArea(n[1]))).toBe(Math.sign(signedArea(o[1])));
  });
  it('a click in the counter of a ring on a box means the ring', () => {
    const o = [R(0, 0, 1000, 1000), ...correctDirections([rect(200, 200, 500, 500), rect(300, 300, 400, 400)])];
    expect(shapeAt(o, 350, 350).sort()).toEqual([1, 2]);
    expect(shapeAt(o.slice(1), 350, 350)).toEqual([]);
  });
  it('aligned points take their handles along', () => {
    const c = roundedRectContour({ x: 0, y: 0 }, { x: 200, y: 200 }, 60); // 0,1 on, 2,3 off, 4 on
    const n = alignPoints([c], new Set(['0:1', '0:4']), 'left')[0];
    expect(n[4].x - n[3].x).toBe(c[4].x - c[3].x);
    expect(n[4].x).toBe(n[1].x);
  });
});

describe('directions, stems and ends', () => {
  it('a bar that only starts inside a shape is no hole', () => {
    const big = R(0, 0, 300, 300); const small = R(250, 50, 400, 150);
    expect(correctDirections([big, small]).every(c => signedArea(c) < 0)).toBe(true);
    const ring = correctDirections([rect(0, 0, 300, 300), rect(0, 100, 200, 200)]); // the hole touches the edge
    expect(Math.sign(signedArea(ring[1]))).toBe(1);
  });
  it('spans follow the winding, so overlapping and touching shapes are one stretch', () => {
    const inkSpans = (...a) => spansOf(...a).map(s => s.map(v => Math.round(v) + 0));
    expect(inkSpans([R(0, 0, 100, 700), R(60, 0, 300, 700)], 'x', 350)).toEqual([[0, 300]]);
    expect(inkSpans([R(0, 0, 100, 700), R(100, 0, 300, 700)], 'x', 350)).toEqual([[0, 300]]);
    expect(inkSpans(correctDirections([rect(0, 0, 300, 300), rect(100, 100, 200, 200)]), 'x', 150)).toEqual([[0, 100], [200, 300]]);
    expect(stemAt([R(0, 0, 100, 700), R(60, 300, 400, 380)], 80, 340)).not.toBeNull();
  });
  it('an end from a glyph with quadratic curves stays quadratic', () => {
    const c = R(0, 0, 100, 700); const motif = [[P(0, 0), { x: 0, y: 100, on: false }, P(50, 100), { x: 100, y: 100, on: false }, P(100, 0)]];
    const made = putEnds(c, [{ i: findEnds([c])[0][1], end: 'glyph:x', size: 100 }], () => motif);
    expect(made.filter(p => !p.on)).toHaveLength(2);
    expect(made.some(p => p.cubic)).toBe(false);
  });
});

describe('knife, pencil and eraser', () => {
  const n = [[P(0, 0), P(0, 700), P(500, 700), P(500, 0), P(400, 0), P(400, 600), P(100, 600), P(100, 0)]];
  it('cuts only the leg the line is drawn across', () => {
    expect(boxes(knifeCut(n, { x: -20, y: 300 }, { x: 120, y: 300 }))).toEqual([[0, 0, 100, 300], [0, 0, 500, 700]]);
    expect(boxes(knifeCut(n, { x: -20, y: 300 }, { x: 520, y: 300 }))).toEqual([[0, 0, 100, 300], [0, 300, 500, 700], [400, 0, 500, 300]]);
    expect(knifeCut(n, { x: 40, y: 300 }, { x: 60, y: 300 })).toBe(n);
  });
  it('halves a ring, leaves it whole when only one side is crossed, and keeps the ink', () => {
    const ring = correctDirections([circle(0, 0, 200), circle(0, 0, 100)]);
    const half = knifeCut(ring, { x: -300, y: 7 }, { x: 300, y: 7 });
    expect(half).toHaveLength(2);
    expect(Math.abs(total(half) - total(ring)) / Math.abs(total(ring))).toBeLessThan(0.08);
    expect(half.every(c => signedArea(c) < 0)).toBe(true);
    expect(knifeCut(ring, { x: -300, y: 7 }, { x: 0, y: 7 })).toBe(ring);
  });
  it('cuts slanted, through corners and through overlapping shapes', () => {
    const box = [R(0, 0, 100, 100)];
    expect(knifeCut(box, { x: -10, y: -10 }, { x: 110, y: 110 }).map(c => Math.round(signedArea(c)))).toEqual([-5000, -5000]);
    const cross = [R(0, 40, 300, 60), R(100, 0, 200, 100)];
    expect(boxes(knifeCut(cross, { x: 150, y: -10 }, { x: 150, y: 110 }))).toEqual([[0, 0, 150, 100], [150, 0, 300, 100]]);
    const far = R(900, 0, 950, 100); expect(knifeCut([...box, far], { x: 50, y: -10 }, { x: 50, y: 110 })[0]).toBe(far);
  });
  it('a line is thinned by its own stretches', () => {
    expect(simplifyLine([{ x: 0, y: 0 }, { x: 300, y: 0 }, { x: 100, y: 0 }], 2)).toHaveLength(3);
    expect(fitFreehand([[0, 0], [100, 0], [200, 100], [100, 200], [0, 100], [0, 0]].map(([x, y]) => ({ x, y })), { tolerance: 3 })).not.toBeNull();
  });
  it('the eraser leaves alone what it does not reach, and keeps smooth points', () => {
    const o = [roundedRectContour({ x: 0, y: 0 }, { x: 200, y: 200 }, 60), R(400, 0, 500, 200)];
    expect(eraseAlong(o, [{ x: 900, y: 900 }, { x: 950, y: 950 }], 40)).toBe(o);
    expect(eraseAlong(correctDirections([rect(0, 0, 300, 300), rect(100, 100, 200, 200)]), [{ x: 150, y: 150 }], 20)).toHaveLength(2);
    const cut = eraseAlong(o, [{ x: 450, y: -50 }, { x: 450, y: 250 }], 40);
    expect(cut[0]).toBe(o[0]); expect(cut).toHaveLength(3);
    expect(removeOverlaps([...o, R(180, 80, 420, 120)])[0].some(p => p.smooth)).toBe(true);
  });
  it('small dots stay, and a contour over itself is found and joined', () => {
    expect(boxes(removeOverlaps([R(0, 0, 3, 3), R(20, 0, 60, 60)]))[0]).toEqual([0, 0, 3, 3]);
    const over = [P(0, 0), P(0, 300), P(300, 300), P(300, 100), P(-100, 100), P(-100, 200), P(100, 200), P(100, 0)];
    expect(hasOverlaps([over])).toBe(true);
    expect(hasOverlaps([R(0, 0, 100, 100)])).toBe(false);
    expect(hasOverlaps([circle(0, 0, 100)])).toBe(false);
    const { project, changed } = removeOverlapsIn(font([over]), [0]);
    expect(changed).toEqual([0]); expect(hasOverlaps(project.glyphs[0].contours)).toBe(false);
  });
});

describe('live strokes and parts', () => {
  it('a pressure or turn of 0 is kept', () => {
    expect(openLine(packLine([{ x: 0, y: 0, p: 0, t: 0 }, { x: 50, y: 9, p: 0.6, t: 20, turn: 0 }]))).toEqual([{ x: 0, y: 0, p: 0, t: 0 }, { x: 50, y: 9, p: 0.6, t: 20, turn: 0 }]);
    expect(openLine([[1, 2], [3, 4, 0.5]])).toEqual([{ x: 1, y: 2, t: 0 }, { x: 3, y: 4, p: 0.5, t: 0 }]);
  });
  it('a ring has knots, and stays a ring when its start is moved', () => {
    const item = { line: Array.from({ length: 21 }, (_, i) => [Math.round(100 * Math.cos(i * Math.PI / 10)), Math.round(100 * Math.sin(i * Math.PI / 10))]) };
    const knots = strokeKnots(item); expect(knots.length).toBeGreaterThan(3);
    const l = bendStroke(item, knots, 0, 40, 0).line;
    expect(l[0]).toEqual([140, 0]); expect(l[20]).toEqual([140, 0]);
    expect(l[1][0]).toBeGreaterThan(item.line[1][0]); expect(l[19][0]).toBeGreaterThan(item.line[19][0]);
    const last = knots.length - 1; expect(bendStroke(item, knots, last, 0, -40).line[20][0]).toBe(100);
  });
  it('a bend is added on the line', () => { expect(addKnot({ line: [[0, 0], [200, 0]] }, 100, 30).line.map(q => q.slice(0, 2))).toEqual([[0, 0], [100, 0], [200, 0]]); });
  it('a moved stroke that is not changed is not painted again', () => {
    const a = strokePiece({ ...wave(100), brush: BRUSHES[0] }); const b = strokePiece({ ...wave(400), brush: BRUSHES[0] });
    let p = addPiece(addPiece(font([]), 0, a), 0, b);
    p = setOutline(p, 0, { contours: p.glyphs[0].contours.map(c => c.map(q => ({ ...q, x: q.x + 37 }))) });
    expect(changePieces(p, [0], it => it)).toBe(p);
    const i = livePieces(p.glyphs[0]).find(x => x.item.id === b.id).idx[0];
    const q = changePieces(p, [0], it => (it.id === a.id ? { ...it, size: 60 } : it));
    expect(q.glyphs[0].contours).toContain(p.glyphs[0].contours[i]);
    expect(strokeOrder(p.glyphs[0])[0].x).toBe(37);
    expect(strokeOrder({ ...p.glyphs[0], contours: [] })).toEqual([]);
  });
  it('parts made of parts follow, whatever their order, also in a circle', () => {
    // g0 uses g1, g1 uses g2
    let p = font([], [], [R(0, 0, 100, 100)]);
    p = addPiece(p, 1, partPiece(p, 'g2')); p = addPiece(p, 0, partPiece(p, 'g1'));
    const q = followLive(p, setOutline(p, 2, { contours: [R(0, 0, 100, 50), R(0, 60, 100, 100)] }));
    expect(q.glyphs.map(g => g.contours.length)).toEqual([2, 2, 2]);
    let c = font([R(0, 0, 100, 100)], [], [R(0, 0, 50, 50)]);
    c = addPiece(c, 1, partPiece(c, 'g0')); c = addPiece(c, 0, partPiece(c, 'g1')); c = addPiece(c, 1, partPiece(c, 'g2'));
    expect(() => followLive(c, setOutline(c, 2, { contours: [R(0, 0, 50, 20)] }))).not.toThrow();
  });
});

describe('sizes', () => {
  it('signs and marks get their usual place', () => {
    const p = { upm: 1000, os2: { sCapHeight: 700, sxHeight: 500 }, hhea: { ascender: 900, descender: -250 }, glyphs: [] };
    for (const cp of [0xC02, 0xC82, 0xD02, 0x982]) expect(letterSpan(p, cp).bottom).toBe(0);
    expect(letterSpan(p, 0x902).bottom).toBeGreaterThan(700);
    expect(letterSpan(p, 0x22).bottom).toBeGreaterThan(400);
    expect(letterSpan(p, 0x3A)).toEqual({ bottom: 0, top: 500 });
  });
  it('the pen of the guides goes by the UPM', () => { expect(guidesOf({}, 2048).nib).toBe(164); expect(guidesOf({ nib: 60 }, 2048).nib).toBe(60); expect(guidesOf(null).nib).toBe(80); });
});

describe('drawing window', () => {
  it('a handle of a smooth point stays in line with a straight side, and with both neighbours', () => {
    const c = [P(0, 0), P(100, 0, { smooth: true }), { x: 150, y: 0, on: false, cubic: true }, { x: 200, y: 50, on: false, cubic: true }, P(200, 100)];
    expect(keepSmooth([c.map((p, i) => (i === 2 ? { ...p, x: 160, y: 40 } : p))], new Set(['0:2']))[0][2]).toMatchObject({ x: 160, y: 0 });
    const q = [{ x: 50, y: 0, on: false }, P(100, 0, { smooth: true }), { x: 150, y: 30, on: false }, P(200, 0, { smooth: true }), { x: 250, y: 0, on: false }, P(300, -50), P(0, -50)];
    const [out] = keepSmooth([q], new Set(['0:2']));
    expect(out[0].y).toBeLessThan(0); expect(out[4].y).toBeLessThan(0);
  });
  it('the column of vertical text reads \\u, \\n and names', () => {
    const p = font([], []); p.glyphs[0].unicodes = [0x4E00];
    expect(plainText(parseEditText('\\u4E8C\\n/g0 x/none', new Map([['g0', 0]])), p)).toBe('二\n一x/none');
  });
  it('a brush that could not be stored is not said to be saved', () => {
    const full = { getItem: () => null, setItem: () => { throw new Error('full'); } }; const m = new Map(); const store = { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
    expect(saveOwnBrush('Reed', BRUSHES[0], full)).toBe(null);
    expect(ownBrushNamed('Reed', store)).toBe(null); saveOwnBrush('Reed', BRUSHES[0], store);
    expect(ownBrushNamed(' reed ', store)?.name).toBe('Reed'); expect(listOwnBrushes(store)).toHaveLength(1);
  });
  it('a width given by hand is not taken for the one new glyphs start with', () => {
    const p = font([]); p.glyphs[0].advance = 500;
    expect(hasStartWidth(p, p.glyphs[0])).toBe(true); expect(hasStartWidth(p, { ...p.glyphs[0], meta: { widthSet: true } })).toBe(false);
    expect(setOwnWidth(p, 0, 620).glyphs[0].advance).toBe(620);
  });
});
