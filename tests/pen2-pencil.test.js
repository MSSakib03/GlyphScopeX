import { describe, it, expect } from 'vitest';
import { cornersMeant, redrawPiece, refitLine, willClose } from '../src/fontlab/engine/pencilFit';
import { curveProblems } from '../src/fontlab/engine/curveOps';
import { addPoint } from '../src/fontlab/engine/penOps';
import { dist, flatten, nearestOnPieces, piecesOf } from '../src/fontlab/engine/curveMath';
import { arcPath, byHand, circlePath, linePath, pathOf, sOutline, sPath } from './pen2-hand';

const K = 0.5522847498; const D = Math.PI / 180;
const on = (x, y, smooth) => ({ x, y, on: true, ...(smooth ? { smooth: true } : {}) });
const h = (x, y) => ({ x, y, on: false, cubic: true });
const circle = (R = 200) => [
  on(0, R, true), h(Math.round(R * K), R), h(R, Math.round(R * K)), on(R, 0, true), h(R, -Math.round(R * K)), h(Math.round(R * K), -R),
  on(0, -R, true), h(-Math.round(R * K), -R), h(-R, -Math.round(R * K)), on(-R, 0, true), h(-R, Math.round(R * K)), h(-Math.round(R * K), R),
];
const nodes = (c) => c.filter(p => p.on);
const corners = (c) => c.filter(p => p.on && !p.smooth);
/** How far the hand's places lie from the fitted curve: { worst, mean }. */
const strays = (raw, contour, closed) => { const pieces = piecesOf(contour, closed); let worst = 0; let sum = 0; raw.forEach((p) => { const d = nearestOnPieces(pieces, p).d; worst = Math.max(worst, d); sum += d; }); return { worst, mean: sum / raw.length }; };
/** The furthest a contour goes from a circle about the origin. */
const offCircle = (contour, R) => { const f = flatten(piecesOf(contour, true), 16); let far = 0; f.xs.forEach((x, i) => { far = Math.max(far, Math.abs(Math.hypot(x, f.ys[i]) - R)); }); return far; };
const timed = (fn, times = 200) => { for (let i = 0; i < 30; i++) fn(); const t = performance.now(); for (let i = 0; i < times; i++) fn(); return (performance.now() - t) / times; };

const S = sPath(); const sLine = byHand(S.at, S.length, 300);
const O = sOutline(); const sInk = byHand(O.at, O.length, 300, { closed: true });
const zed = pathOf([linePath({ x: 60, y: 620 }, { x: 520, y: 620 }), linePath({ x: 520, y: 620 }, { x: 90, y: 90 }), linePath({ x: 90, y: 90 }, { x: 560, y: 90 })]);
const dee = pathOf([linePath({ x: 120, y: 60 }, { x: 120, y: 640 }), linePath({ x: 120, y: 640 }, { x: 260, y: 640 }), arcPath(260, 350, 290, 90 * D, -180 * D), linePath({ x: 260, y: 60 }, { x: 124, y: 60 })]);

describe('Pencil 2: one fitter, one value from Faithful to Clean', () => {
  it('draws an S with few points: at most 45, 20 and 12 on the curve at clean 0, 0.5 and 1', () => {
    const line = [0, 0.5, 1].map(c => refitLine(sLine, c));
    const ink = [0, 0.5, 1].map(c => refitLine(sInk, c, { close: 'always' }));
    console.log(`a drawn S, 300 places, clean 0 / 0.5 / 1. Points ON the curve: the middle line (open) ${line.map(r => r.nodes).join(' / ')}, the outline (ink, closed) ${ink.map(r => r.nodes).join(' / ')}. With the handles: ${line.map(r => r.points).join(' / ')} and ${ink.map(r => r.points).join(' / ')}`);
    [line, ink].forEach((set) => { expect(set[0].nodes).toBeLessThanOrEqual(45); expect(set[1].nodes).toBeLessThanOrEqual(20); expect(set[2].nodes).toBeLessThanOrEqual(12); });
    expect(line.map(r => r.nodes)).toEqual([18, 8, 6]);
    expect(ink.map(r => r.nodes)).toEqual([30, 16, 12]);
    line.forEach((r) => { expect(r.closed).toBe(false); expect(r.nodes).toBe(nodes(r.contour).length); expect(r.points).toBe(r.contour.length); });
    ink.forEach(r => expect(r.closed).toBe(true));
  });

  it('never has more points at a cleaner setting, and stays near the hand', () => {
    const seen = [];
    [[sLine, {}], [sInk, { close: 'always' }]].forEach(([raw, opts]) => {
      let last = Infinity; const far = [];
      for (let k = 0; k <= 10; k++) { const r = refitLine(raw, k / 10, opts); expect(r.nodes).toBeLessThanOrEqual(last); last = r.nodes; far.push(strays(raw, r.contour, r.closed)); }
      // the hand wobbles 2.5 units to either side of a letter 600 high
      expect(far[0].worst).toBeLessThan(2); expect(far[0].mean).toBeLessThan(0.6);
      expect(far[5].worst).toBeLessThan(4.5); expect(far[10].worst).toBeLessThan(12); expect(far[10].mean).toBeLessThan(2.5);
      seen.push([0, 5, 10].map(k => `${far[k].worst.toFixed(1)} (mean ${far[k].mean.toFixed(1)})`).join(', '));
    });
    console.log(`the hand's places off the fitted curve, worst (mean), at clean 0, 0.5, 1: S line ${seen[0]}; S outline ${seen[1]} units`);
  });

  it('gives curves with no loops and no kinks at any setting', () => {
    [[sLine, {}], [sInk, { close: 'always' }], [byHand(dee.at, dee.length, 300), {}]].forEach(([raw, opts]) => {
      for (let k = 0; k <= 4; k++) {
        const r = refitLine(raw, k / 4, opts);
        expect(curveProblems(r.contour, { closed: r.closed, most: 9 }).filter(f => f.kind === 'loop' || f.kind === 'kink')).toEqual([]);
      }
    });
  });

  it('keeps the raw line: the same line gives the same curve again, whatever was asked in between', () => {
    const copy = sLine.map(p => ({ ...p }));
    const first = refitLine(sLine, 0.3); refitLine(sLine, 1); refitLine(sLine, 0);
    expect(refitLine(sLine, 0.3)).toEqual(first);
    expect(sLine).toEqual(copy); // the line itself is not touched
    expect(refitLine(copy, 0.3)).toEqual(first);
  });

  it('keeps the corners the hand meant, at every setting', () => {
    const raw = byHand(zed.at, zed.length, 300);
    expect(cornersMeant(raw).length).toBe(2);
    for (let k = 0; k <= 10; k++) {
      const r = refitLine(raw, k / 10); const sharp = corners(r.contour);
      expect(r.closed).toBe(false);
      [{ x: 520, y: 620 }, { x: 90, y: 90 }].forEach((c) => { expect(Math.min(...sharp.map(p => dist(p, c)))).toBeLessThan(6); });
      expect(sharp.length).toBe(4); // the two corners and the two ends
    }
    expect(refitLine(raw, 1).contour.length).toBe(4); // a Z of three straight lines when clean
    // a D: two corners on the left, round on the right; an outline of an S: the four corners of its two ends
    const d = byHand(dee.at, dee.length, 300);
    for (let k = 0; k <= 10; k++) {
      const r = refitLine(d, k / 10); const sharp = corners(r.contour);
      expect(r.closed).toBe(true);
      [{ x: 120, y: 60 }, { x: 120, y: 640 }].forEach((c) => { expect(Math.min(...sharp.map(p => dist(p, c)))).toBeLessThan(8); });
      const s = corners(refitLine(sInk, k / 10, { close: 'always' }).contour);
      [0, O.length - 70, O.length / 2 - 70, O.length / 2].forEach((at) => { expect(Math.min(...s.map(p => dist(p, O.at(at))))).toBeLessThan(6); });
    }
  });

  it('puts the points of a round shape at its leftmost, rightmost, highest and lowest places, handles level and upright', () => {
    const c = circlePath(200); const raw = byHand(c.at, c.length * 0.99, 300);
    const r = refitLine(raw, 1);
    expect(r.closed).toBe(true); expect(r.nodes).toBe(4); expect(r.points).toBe(12);
    const n = r.contour.length;
    r.contour.forEach((p, i) => {
      if (!p.on) return;
      expect(p.smooth).toBe(true);
      const before = r.contour[(i - 1 + n) % n]; const after = r.contour[(i + 1) % n];
      const upright = before.x === p.x && after.x === p.x; const level = before.y === p.y && after.y === p.y;
      expect(upright || level).toBe(true);
      expect(Math.abs(Math.hypot(p.x, p.y) - 200)).toBeLessThan(4);
    });
    const far = offCircle(r.contour, 200);
    console.log(`a circle of radius 200 drawn by hand (wobble 2.5), clean 1: 4 points, the curve within ${far.toFixed(2)} units of the true circle (${(far / 2).toFixed(2)} %)`);
    expect(far).toBeLessThan(5);
    // a steady hand gives the four points at every setting
    const calm = byHand(c.at, c.length, 300, { wobble: 0, shake: 0, closed: true });
    [0, 0.5, 1].forEach((v) => { const q = refitLine(calm, v, { close: 'always' }); expect(q.nodes).toBe(4); expect(offCircle(q.contour, 200)).toBeLessThan(1); });
  });

  it('closes a shape whose ends are near each other and leaves other lines open', () => {
    const c = circlePath(200);
    expect(willClose(byHand(c.at, c.length * 0.98, 200))).toBe(true);
    expect(willClose(byHand(c.at, c.length * 0.75, 200))).toBe(false);
    expect(refitLine(byHand(c.at, c.length * 0.75, 200), 0.5).closed).toBe(false);
    // ink is always closed; a sketch line may be kept open whatever its ends do
    expect(refitLine(byHand(c.at, c.length * 0.75, 200), 0.5, { close: 'always' }).closed).toBe(true);
    const whole = byHand(c.at, c.length * 0.98, 200);
    const open = refitLine(whole, 0.5, { close: 'never' });
    expect(open.closed).toBe(false); expect(dist(open.contour[0], whole[0])).toBeLessThan(1.5); expect(dist(open.contour[open.contour.length - 1], whole[whole.length - 1])).toBeLessThan(1.5);
    // a hand that ran on past its start: the ends are cut where they meet, and the circle is whole
    const over = refitLine(byHand(c.at, c.length * 1.06, 300), 1);
    expect(over.closed).toBe(true); expect(over.nodes).toBe(4); expect(offCircle(over.contour, 200)).toBeLessThan(5);
    // the gap can be given: 10 units is not enough for a gap of 25
    expect(refitLine(whole, 0.5, { gap: 10 }).closed).toBe(false);
    // the setting does not change whether it closes
    for (let k = 0; k <= 10; k++) expect(refitLine(whole, k / 10).closed).toBe(true);
  });

  it('takes the shortest lines', () => {
    expect(refitLine([], 0.5)).toBe(null);
    expect(refitLine([{ x: 1, y: 1 }], 0.5)).toBe(null);
    expect(refitLine([{ x: 1, y: 1 }, { x: 1, y: 1 }], 0.5)).toBe(null);
    expect(refitLine([{ x: 0, y: 0 }, { x: 100, y: 0 }], 0.5)).toEqual({ contour: [on(0, 0), on(100, 0)], closed: false, nodes: 2, points: 2 });
    const straight = Array.from({ length: 60 }, (_, i) => ({ x: i * 5, y: 40 + Math.sin(i) * 0.6 }));
    expect(refitLine(straight, 1).contour).toEqual([on(0, 40), on(295, 40)]);
    expect(refitLine(straight, 0.5, { round: false }).contour[0]).toEqual({ x: 0, y: 40, on: true });
  });

  it('is quick: 300 places well under 5 ms, and a slider on a kept line quicker still', () => {
    const fresh = (raw) => raw.map(p => ({ ...p }));
    const coldLine = timed(() => refitLine(fresh(sLine), 0.5)); const coldInk = timed(() => refitLine(fresh(sInk), 0.5, { close: 'always' }));
    let k = 0; const warmLine = timed(() => refitLine(sLine, (k++ % 11) / 10), 600); const warmInk = timed(() => refitLine(sInk, (k++ % 11) / 10, { close: 'always' }), 600);
    console.log(`pencil timings, 300 places: first fit of a new line ${coldLine.toFixed(2)} ms (S line), ${coldInk.toFixed(2)} ms (S outline); each step of the slider on the kept line ${warmLine.toFixed(2)} ms and ${warmInk.toFixed(2)} ms`);
    expect(coldLine).toBeLessThan(5); expect(coldInk).toBeLessThan(5); expect(warmLine).toBeLessThan(5); expect(warmInk).toBeLessThan(5);
    const long = byHand(O.at, O.length, 1500, { closed: true });
    const t = timed(() => refitLine(fresh(long), 0.5, { close: 'always' }), 50);
    console.log(`  1,500 places: ${t.toFixed(2)} ms`);
    expect(t).toBeLessThan(15);
  });
});

describe('Replace a piece: draw over an outline', () => {
  /** A circle of radius 200 with a dent on its right: points at 45° and −45° beside it. */
  const dented = () => { let c = addPoint(circle(200), 3, 0.5).contour; c = addPoint(c, 0, 0.5).contour; return c.map((p, i) => (i >= 5 && i <= 7 ? { ...p, x: p.x - 60 } : p)); };
  const over = arcPath(0, 0, 200, 50 * D, -100 * D); // the hand draws the circle again where the dent is

  it('a circle with a dent, redrawn, loses the dent and keeps the far side exactly', () => {
    const dent = dented(); const before = dent.map(p => ({ ...p }));
    expect(offCircle(dent, 200)).toBeGreaterThan(55);
    const raw = byHand(over.at, over.length, 80, { wobble: 1.5 });
    const res = redrawPiece(dent, raw);
    expect(res.way).toBe('short');
    const far = offCircle(res.contour, 200);
    console.log(`a circle of radius 200 with a dent of 60, redrawn by hand: ${nodes(dent).length} → ${res.nodes} points on the curve, now within ${far.toFixed(2)} units of the circle`);
    expect(far).toBeLessThan(3);
    // the far side: the very same points, in the same order
    const farSide = dent.slice(12); // (0, −200), its handles, (−200, 0), its handles
    expect(farSide.every(p => res.contour.includes(p))).toBe(true);
    expect(res.contour.includes(dent[0])).toBe(true); // (0, 200), where the contour begins, still first
    expect(res.contour[0]).toBe(dent[0]);
    expect(res.contour.slice(-6)).toEqual(before.slice(12));
    expect(dent).toEqual(before); // the old contour is not touched
    // the dent's own points are gone
    expect(res.contour.some(p => p.on && p.x === 140 && p.y === 0)).toBe(false);
    // the joins: on the old curve, smooth as it was there
    const a = res.contour[res.from]; const b = res.contour[res.to];
    expect(dist(a, { x: 200 * Math.cos(50 * D), y: 200 * Math.sin(50 * D) })).toBeLessThan(3); expect(dist(b, { x: 200 * Math.cos(50 * D), y: -200 * Math.sin(50 * D) })).toBeLessThan(3);
    expect(a.smooth).toBe(true); expect(b.smooth).toBe(true);
    expect(curveProblems(res.contour, { most: 9 }).filter(f => f.kind === 'kink' || f.kind === 'loop')).toEqual([]);
    // what stays of the two cut curves still lies on the old curve
    const old = piecesOf(dent); const f = flatten(piecesOf(res.contour).filter(s => s.P[0] === dent[0] || s.P[s.P.length - 1] === dent[12]), 12);
    f.xs.forEach((x, i) => expect(nearestOnPieces(old, { x, y: f.ys[i] }).d).toBeLessThan(1));
  });

  it('gives the same whichever way the line was drawn, and at every setting keeps the far side', () => {
    const dent = dented(); const raw = byHand(over.at, over.length, 80, { wobble: 1.5 });
    expect(redrawPiece(dent, [...raw].reverse()).contour).toEqual(redrawPiece(dent, raw).contour);
    [0, 0.5, 1].forEach((clean) => { const res = redrawPiece(dent, raw, { clean }); expect(dent.slice(12).every(p => res.contour.includes(p))).toBe(true); expect(offCircle(res.contour, 200)).toBeLessThan(3); });
  });

  it('begins at a point of the contour when the line begins near one, so nothing is cut there', () => {
    const dent = dented(); const near = arcPath(0, 0, 200, 46 * D, -92 * D);
    const res = redrawPiece(dent, byHand(near.at, near.length, 80, { wobble: 1 }));
    expect(res.contour[res.from]).toBe(dent[3]); expect(res.contour[res.to]).toBe(dent[9]);
    expect(res.contour.slice(0, 4)).toEqual(dent.slice(0, 4)); // the curve before the join: its handles too
    expect(dent.slice(9).every(p => res.contour.includes(p))).toBe(true);
    expect(offCircle(res.contour, 200)).toBeLessThan(3);
  });

  it('goes the long way round when the new line does', () => {
    const dent = dented(); const big = arcPath(0, 0, 215, 50 * D, 260 * D); // from the same two places, round the left
    const res = redrawPiece(dent, byHand(big.at, big.length, 200, { wobble: 1.5 }));
    expect(res.way).toBe('long');
    // the dent stays, with its points; the left side is the new, wider one
    [dent[6], dent[5], dent[7]].forEach(p => expect(res.contour.includes(p)).toBe(true));
    expect(res.contour.some(p => p.on && Math.abs(p.x + 215) < 12 && Math.abs(p.y) < 25)).toBe(true);
    expect(res.contour.includes(dent[15])).toBe(false); // (−200, 0) is gone
  });

  it('leaves a corner where the new line leaves the old curve at an angle, and a smooth join where it runs on', () => {
    // up and away from the top of the circle (51° off its direction there), then straight down into its right side (along it)
    const spike = pathOf([linePath({ x: 0, y: 200 }, { x: 200, y: 450 }), linePath({ x: 200, y: 450 }, { x: 200, y: 0 })]);
    const res = redrawPiece(circle(200), byHand(spike.at, spike.length, 120, { wobble: 1 }));
    const a = res.contour[res.from]; const b = res.contour[res.to];
    expect([a.x, a.y, !!a.smooth]).toEqual([0, 200, false]); expect([b.x, b.y, !!b.smooth]).toEqual([200, 0, true]);
    expect(corners(res.contour).some(p => dist(p, { x: 200, y: 450 }) < 6)).toBe(true); // the tip the hand meant
    expect(res.contour.slice(-9)).toEqual(circle(200).slice(3)); // the other three quarters as they were
  });

  it('works on an open line, and says no when the new line is not on the contour', () => {
    const open = [on(0, 0), on(300, 0), on(600, 0)]; const bump = arcPath(300, 0, 100, 180 * D, -180 * D);
    const res = redrawPiece(open, byHand(bump.at, bump.length, 80, { wobble: 1 }), { closed: false });
    expect(res.contour[0]).toBe(open[0]); expect(res.contour[res.contour.length - 1]).toBe(open[2]);
    expect([res.contour[res.from].x, res.contour[res.to].x]).toEqual([200, 400]);
    expect(res.contour.some(p => p.on && p.x === 300 && p.y === 0)).toBe(false);
    expect(res.contour.some(p => p.on && Math.abs(p.x - 300) < 8 && Math.abs(p.y - 100) < 4)).toBe(true); // the top of the bump
    const dent = dented(); const raw = byHand(over.at, over.length, 80);
    expect(redrawPiece(dent, raw.map(p => ({ x: p.x + 300, y: p.y })))).toBe(null);
    expect(redrawPiece(dent, raw.map((p, i) => (i > 60 ? { x: p.x + 80, y: p.y } : p)))).toBe(null); // it must END on the contour too
    expect(redrawPiece(dent, [raw[0]])).toBe(null); expect(redrawPiece([], raw)).toBe(null);
  });

  it('is quick', () => {
    const dent = dented(); const raw = byHand(over.at, over.length, 80, { wobble: 1.5 });
    const t = timed(() => redrawPiece(dent, raw), 300);
    console.log(`replace a piece: ${t.toFixed(2)} ms (a line of 80 places on a contour of 6 curves)`);
    expect(t).toBeLessThan(5);
  });
});
