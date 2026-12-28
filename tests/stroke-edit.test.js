import { describe, it, expect, beforeAll } from 'vitest';
import { loadPathOps } from '../src/fontlab/engine/pathops';
import { strokePiece, addPiece, changePieces, livePieces, drawPiece, joinStrokes, partStrokes, removePiece, strokesOf, hasJoined, followLive } from '../src/fontlab/engine/live';
import { openTurns } from '../src/fontlab/engine/openTurns';
import { cleanRecord } from '../src/fontlab/engine/brushSet';
import { cutStroke, drawnAgain, endNear, eraseStroke, goOn, nibLine, transformStroke } from '../src/fontlab/engine/strokeEdit';
import { brushById } from '../src/fontlab/engine/brushes';
import { exactBounds } from '../src/fontlab/engine/outline';
import { erase } from '../src/fontlab/engine/eraser';

const broad = brushById('broad'); const line = (a, b, n = 20) => Array.from({ length: n + 1 }, (_, i) => ({ x: a[0] + ((b[0] - a[0]) * i) / n, y: a[1] + ((b[1] - a[1]) * i) / n, t: i * 12 }));
const PLAIN = { nib: { shape: 'ellipse', thinness: 1, round: 1, angle: 0 }, version: 2, id: 'r', name: 'Round' };
const stem = (o = {}) => strokePiece({ line: line([100, 0], [100, 700]), raw: line([100, 0], [100, 700]), size: 80, brush: PLAIN, ...o });
const project = () => ({ upm: 1000, glyphs: [{ name: 'l', contours: [], unicodes: [108], advance: 300 }], raw: {}, design: {} });
const sq = (v) => v * v; const inkAt = (cs, x, y) => { let w = 0; cs.forEach((c) => { const p = c.flatMap((q, i) => { if (q.on) return [q]; const a = c[(i + c.length - 1) % c.length]; if (!a.on) return []; const h2 = c[(i + 1) % c.length]; const b = c[(i + 2) % c.length]; return Array.from({ length: 12 }, (_, k) => { const t = (k + 1) / 13; const u = 1 - t; return { x: u ** 3 * a.x + 3 * sq(u) * t * q.x + 3 * u * sq(t) * h2.x + t ** 3 * b.x, y: u ** 3 * a.y + 3 * sq(u) * t * q.y + 3 * u * sq(t) * h2.y + t ** 3 * b.y }; }); }); for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i].y > y) !== (p[j].y > y) && x < ((p[j].x - p[i].x) * (y - p[i].y)) / (p[j].y - p[i].y) + p[i].x) w ^= 1; }); return !!w; };
beforeAll(() => loadPathOps());

describe('a stroke rubbed through the middle', () => {
  const rub = [line([20, 350], [180, 350])];
  it('becomes two strokes, each still live, with the gap the eraser made', () => {
    const got = eraseStroke(stem(), rub, 40); expect(got).toHaveLength(2); expect(new Set(got.map(x => x.id)).size).toBe(2); expect(got.every(x => x.kind === 'stroke' && x.size === 80)).toBe(true);
    const [low, high] = got.map(x => exactBounds(drawPiece(project(), x))).sort((a, b) => a.yMin - b.yMin);
    expect(low.yMin).toBeCloseTo(-40, -0.5); expect(high.yMax).toBeCloseTo(740, -0.5);
    expect(low.yMax).toBeLessThanOrEqual(332); expect(low.yMax).toBeGreaterThan(315); expect(high.yMin).toBeGreaterThanOrEqual(368); expect(high.yMin).toBeLessThan(385);
  });
  it('is no matter for the centre line when only its edge was rubbed', () => { expect(eraseStroke(stem(), [line([50, 200], [50, 400])], 30)).toBeNull(); });
  it('nor when the tip made a hole in it, or never came near', () => { expect(eraseStroke(stem(), [[{ x: 100, y: 300 }]], 30)).toBeNull(); const it0 = stem(); expect(eraseStroke(it0, [line([400, 0], [500, 0])], 30)).toBe(it0); expect(eraseStroke(it0, [line([190, 0], [190, 200])], 30)).toBe(it0); });
  it('is shorter when its end was rubbed off, and gone when all of it was', () => {
    const short = eraseStroke(stem(), [line([0, 680], [200, 680])], 140); expect(short).toHaveLength(1); expect(exactBounds(drawPiece(project(), short[0])).yMax).toBeLessThanOrEqual(612);
    expect(eraseStroke(stem(), [line([100, -60], [100, 760])], 120)).toEqual([]);
  });
  it('keeps the widths set by hand where they were, and the taper of the end that is left', () => {
    const it0 = { ...stem({ brush: { ...PLAIN, ends: { entry: { kind: 'taper', length: 1 }, exit: { kind: 'taper', length: 2 } } } }), nibs: [{ at: 0, size: 80 }, { at: 0.9, size: 160 }] };
    const [a, b] = eraseStroke(it0, rub, 40); expect(a.brush.ends.entry.kind).toBe('taper'); expect(a.brush.ends.exit.kind).toBe('cut'); expect(b.brush.ends.entry.kind).toBe('cut'); expect(b.brush.ends.exit.kind).toBe('taper');
    expect(b.nibs.at(-1).size).toBeCloseTo(160, 0); expect(a.nibs[0].size).toBeCloseTo(80, 0);
  });
  it('a ring rubbed once is one open stroke', () => {
    const O = Array.from({ length: 61 }, (_, i) => ({ x: 300 + 200 * Math.cos((i / 60) * 2 * Math.PI), y: 300 + 200 * Math.sin((i / 60) * 2 * Math.PI), t: i * 10 }));
    const got = eraseStroke(strokePiece({ line: O, raw: O, size: 60, brush: PLAIN }), [line([300, 440], [300, 560])], 40); expect(got).toHaveLength(1); expect(got[0].line.length).toBeGreaterThan(8);
  });
  it('takes the place of the old one in the letter', () => {
    let p = addPiece(project(), 0, stem()); const n0 = p.glyphs[0].contours.length; p = changePieces(p, [0], x => eraseStroke(x, rub, 40) || x);
    expect(n0).toBe(1); expect(p.glyphs[0].contours).toHaveLength(2); expect(livePieces(p.glyphs[0])).toHaveLength(2);
    expect(changePieces(p, [0], () => []).glyphs[0].contours).toHaveLength(0);
  });
  it('leaves the ink the outline eraser would leave, with a round pen and a broad one, rubbed level or aslant', () => {
    [PLAIN, broad].forEach((brush) => [rub, [line([20, 300], [180, 400])]].forEach((way) => {
      const it0 = stem({ brush }); const parts = eraseStroke(it0, way, 40); expect(parts).toHaveLength(2); const left = parts.flatMap(x => drawPiece(project(), x)); const plain = erase(drawPiece(project(), it0), way[0], 40).contours; let off = 0; let ink = 0;
      for (let x = 56; x <= 144; x += 4) for (let y = -50; y <= 750; y += 5) { const a = inkAt(plain, x, y); if (a) ink++; if (a !== inkAt(left, x, y)) off++; }
      expect(off / ink).toBeLessThan(0.01);
    }));
  });
});

describe('a stroke cut with the knife', () => {
  it('becomes two strokes that meet along the cut, with no gap', () => {
    [PLAIN, broad].filter(Boolean).forEach((brush) => {
      const got = cutStroke(stem({ brush }), { x: 0, y: 300 }, { x: 200, y: 400 }); expect(got).toHaveLength(2);
      const cs = got.map(x => drawPiece(project(), x)); const both = cs.flat(); const whole = drawPiece(project(), stem({ brush }));
      for (const x of [72, 88, 100, 112, 128]) { const y = 300 + x / 2; if (!inkAt(whole, x, y)) continue; expect(inkAt(both, x, y - 4)).toBe(true); expect(inkAt(both, x, y + 4)).toBe(true); expect(inkAt(cs[0], x, y + 5)).toBe(false); expect(inkAt(cs[1], x, y - 5)).toBe(false); }
    });
  });
  it('is left to the outline when the line does not go right through', () => { expect(cutStroke(stem(), { x: 100, y: 300 }, { x: 200, y: 300 })).toBeNull(); expect(cutStroke(stem(), { x: 200, y: 300 }, { x: 400, y: 300 })).toBeNull(); });
});

describe('going on from an end, and drawing again', () => {
  it('finds an end of a stroke of the same brush and width, and no other', () => {
    const it0 = stem(); expect(endNear([it0], { x: 104, y: 696 }, 10, { brush: PLAIN, size: 80 })).toMatchObject({ end: 'end', x: 100, y: 700 });
    expect(endNear([it0], { x: 104, y: 696 }, 10, { brush: PLAIN, size: 60 })).toBeNull(); expect(endNear([it0], { x: 100, y: 350 }, 10, { brush: PLAIN, size: 80 })).toBeNull();
  });
  it('one line of both, whichever end it was', () => {
    const it0 = { ...stem(), nibs: [{ at: 1, size: 40 }] }; const on = goOn(it0, 'end', line([100, 700], [400, 700])); expect(on.id).toBe(it0.id); expect(on.line[0].slice(0, 2)).toEqual([100, 0]); expect(on.line.at(-1).slice(0, 2)).toEqual([400, 700]); expect(on.nibs[0].at).toBeCloseTo(0.7);
    const back = goOn(it0, 'start', line([100, 0], [400, 0])); expect(back.line[0].slice(0, 2)).toEqual([400, 0]); expect(back.line.at(-1).slice(0, 2)).toEqual([100, 700]);
  });
  it('drawn again: the same stroke with a new line; ends let go near the old ones take their places', () => {
    const it0 = stem(); const next = drawnAgain(it0, line([106, -5], [140, 640]), { reach: 12 }); expect(next.id).toBe(it0.id); expect(next.line[0].slice(0, 2)).toEqual([100, 0]); expect(next.line.at(-1).slice(0, 2)).toEqual([140, 640]);
    expect(drawnAgain(it0, line([103, 703], [98, 4]), { reach: 12 }).line[0].slice(0, 2)).toEqual([100, 700]);
  });
  it('the line the nib runs along keeps the pressure of the hand', () => { const pts = line([0, 0], [300, 0]).map((p, i) => ({ ...p, p: i / 20 })); const it0 = strokePiece({ line: pts, raw: pts, size: 40, brush: PLAIN, steadyBy: 30 }); const l = nibLine(it0); expect(l[0].p).toBeCloseTo(0, 1); expect(l.at(-1).p).toBeCloseTo(1, 1); });
});

describe('strokes joined into one shape', () => {
  const bar = () => strokePiece({ line: line([0, 350], [300, 350]), raw: line([0, 350], [300, 350]), size: 80, brush: PLAIN });
  const cross = () => addPiece(addPiece(project(), 0, stem()), 0, bar());
  it('show as one contour and stay strokes', () => {
    const p = joinStrokes(cross(), 0); const g = p.glyphs[0]; expect(g.contours).toHaveLength(1); expect(livePieces(g)).toHaveLength(1); expect(strokesOf(g)).toHaveLength(2); expect(hasJoined(g)).toBe(true);
    for (const [x, y] of [[100, 100], [250, 350], [100, 350], [5, 350]]) expect(inkAt(g.contours, x, y)).toBe(true); expect(inkAt(g.contours, 250, 100)).toBe(false);
  });
  it('one of them bent or thickened: the shape is made again', () => {
    let p = joinStrokes(cross(), 0); const id = strokesOf(p.glyphs[0])[1].item.id; p = changePieces(p, [0], it => (it.id === id ? { ...it, size: 160 } : it));
    expect(p.glyphs[0].contours).toHaveLength(1); expect(inkAt(p.glyphs[0].contours, 250, 415)).toBe(true); expect(strokesOf(p.glyphs[0])).toHaveLength(2);
  });
  it('one of them taken out: the other is a stroke by itself again', () => { let p = joinStrokes(cross(), 0); p = removePiece(p, 0, strokesOf(p.glyphs[0])[1].item.id); expect(livePieces(p.glyphs[0])[0].item.kind).toBe('stroke'); expect(inkAt(p.glyphs[0].contours, 250, 350)).toBe(false); });
  it('one of them rubbed in two: three strokes in the shape', () => { let p = joinStrokes(cross(), 0); p = changePieces(p, [0], it => (it.kind === 'stroke' ? eraseStroke(it, [line([20, 550], [180, 550])], 40) || it : it)); expect(strokesOf(p.glyphs[0])).toHaveLength(3); expect(p.glyphs[0].contours).toHaveLength(2); });
  it('come apart again, and move with the shape', () => {
    const p = joinStrokes(cross(), 0); const g = p.glyphs[0]; const moved = { ...p, glyphs: [{ ...g, contours: g.contours.map(c => c.map(q => ({ ...q, x: q.x + 50 }))) }] }; expect(strokesOf(moved.glyphs[0])[0].item.line[0][0]).toBe(150);
    const apart = partStrokes(moved, 0); expect(apart.glyphs[0].contours).toHaveLength(2); expect(hasJoined(apart.glyphs[0])).toBe(false); expect(strokesOf(apart.glyphs[0])).toHaveLength(2);
  });
  it('take plain shapes with them, and give them back', () => { const box = [[80, 100], [260, 100], [260, 160], [80, 160]].map(([x, y]) => ({ x, y, on: true })).reverse(); const q = cross(); const p0 = { ...q, glyphs: [{ ...q.glyphs[0], contours: [...q.glyphs[0].contours, box] }] }; const p = joinStrokes(p0, 0); expect(p.glyphs[0].contours).toHaveLength(1); expect(inkAt(p.glyphs[0].contours, 240, 130)).toBe(true); expect(partStrokes(p, 0).glyphs[0].contours).toHaveLength(3); });
  it('nothing to join: nothing changes', () => { const p = addPiece(project(), 0, stem()); expect(joinStrokes(p, 0)).toBe(p); expect(followLive(p, p)).toBe(p); });
});

describe('tight turns', () => {
  const loop = Array.from({ length: 41 }, (_, i) => [200 + 48 * Math.cos((i / 40) * Math.PI), 48 * Math.sin((i / 40) * Math.PI)]); const u = [[248, -300], ...loop, [152, -300]];
  const it0 = { kind: 'stroke', size: 90, brush: { ...PLAIN, openTurns: 1 }, line: u };
  it('are thinned so that their inside stays open, and only they', () => {
    const nibs = openTurns(it0); const mid = nibs.reduce((a, b) => (b.size < a.size ? b : a)); expect(mid.size).toBeLessThan(75); expect(Math.abs(mid.at - 0.5)).toBeLessThan(0.15); expect(nibs[0].size).toBe(90); expect(nibs.at(-1).size).toBe(90);
    const area = (brush) => { let n = 0; const cs = drawPiece(project(), strokePiece({ line: u.map(([x, y]) => ({ x, y })), raw: [], size: 90, brush })); for (let x = 152; x <= 248; x += 3) for (let y = -60; y <= 48; y += 3) if (!inkAt(cs, x, y)) n++; return n; };
    expect(area({ ...PLAIN, openTurns: 1 })).toBeGreaterThan(area(PLAIN) + 20);
  });
  it('a corner and a wide bow are left alone', () => { expect(openTurns({ ...it0, line: [[0, 0], [0, 300], [300, 300]] })).toBeNull(); expect(openTurns({ ...it0, line: loop.map(([x, y]) => [x * 5, y * 5]) })).toBeNull(); });
  it('the brush keeps the choice', () => { expect(cleanRecord({ ...PLAIN, openTurns: 0.5 }).openTurns).toBe(0.5); expect(cleanRecord(PLAIN).openTurns).toBeUndefined(); });
});

describe('round tops', () => {
  const ring = Array.from({ length: 49 }, (_, i) => [300 + 220 * Math.sin(i / 48 * 2 * Math.PI + 1.6), 300 + 220 * Math.cos(i / 48 * 2 * Math.PI + 1.6)]);
  const it0 = { kind: 'stroke', size: 80, brush: { ...PLAIN, thinTops: 0.1 }, line: ring };
  const at = (brush) => { const cs = drawPiece(project(), strokePiece({ line: ring.map(([x, y]) => ({ x, y })), raw: [], size: 80, brush })); const run = (f) => { let n = 0; for (let d = 100; d <= 400; d += 0.5) if (inkAt(cs, ...f(d))) n++; return n / 2; }; return { top: run(d => [300, 300 + d]), side: run(d => [300 - d, 300]) }; };
  it('are a tenth narrower than the sides', () => { const a = at(PLAIN); const b = at(it0.brush); expect(Math.abs(a.top - a.side)).toBeLessThan(2); expect(b.side).toBeGreaterThan(77); expect(b.top / b.side).toBeGreaterThan(0.87); expect(b.top / b.side).toBeLessThan(0.93); });
  it('a bar and a flat nib that is thin there already are left alone', () => { expect(openTurns({ ...it0, line: [[0, 0], [150, 0], [300, 0], [500, 0]] })).toBeNull(); expect(openTurns({ ...it0, brush: { ...broad, nib: { ...broad.nib, angle: 0 }, thinTops: 0.1 } })).toBeNull(); });
  it('the brush keeps the choice', () => { expect(cleanRecord({ ...PLAIN, thinTops: 0.1 }).thinTops).toBe(0.1); expect(cleanRecord(PLAIN).thinTops).toBeUndefined(); });
});

describe('a stroke sized by its line', () => {
  it('keeps the pen, or lets it grow', () => {
    const it0 = { ...stem(), nibs: [{ at: 0.5, size: 100 }] }; const half = [0.5, 0, 0, 0.5, 0, 0];
    const same = transformStroke(it0, half); expect(same.size).toBe(80); expect(same.line.at(-1).slice(0, 2)).toEqual([50, 350]); expect(same.nibs[0].size).toBe(100);
    const thin = transformStroke(it0, half, { keepPen: false }); expect(thin.size).toBe(40); expect(thin.nibs[0].size).toBe(50);
  });
});
