import { describe, it, expect, beforeAll } from 'vitest';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { PAUSE, cornersAtRests, pausedNow, plantCorner, restsIn } from '../src/fontlab/engine/pauseCorners.js';
import { isHeld, restsAt } from '../src/fontlab/engine/assist.js';
import { cornersIn, fitLine, steady } from '../src/fontlab/engine/curveFit.js';
import { fitSkeleton, paintNib } from '../src/fontlab/engine/strokeOutline.js';
import { brushById, readBrush } from '../src/fontlab/engine/brushSet.js';
import { drawPiece, openLine, packLine, strokePiece } from '../src/fontlab/engine/live.js';
import { inkArea } from './brush2-lines.js';
import { asLines } from '../src/fontlab/engine/outline.js';

// A pause plants a corner (D25).

// a hand that goes right, round a soft bend (radius 60) and down; `pause` ms of rest at the top of the bend
const bend = (pause = 0, jitter = 1.2) => {
  const pts = []; let t = 0; const add = (x, y, dt = 8) => { t += dt; pts.push({ x, y, t }); };
  for (let x = 0; x <= 200; x += 5) add(x, 0);
  for (let a = 5; a <= 45; a += 5) add(200 + 60 * Math.sin((a * Math.PI) / 180), -60 + 60 * Math.cos((a * Math.PI) / 180));
  const at = pts.length - 1; const top = pts[at];
  // the hand stands: a pen still sends samples, a few to a tenth of a second, a little off the place
  if (pause) for (let k = 1; k * 40 < pause; k++) add(top.x + Math.sin(k * 2.1) * jitter, top.y + Math.cos(k * 1.7) * jitter, 40);
  if (pause) t = top.t + pause - 8;
  for (let a = 50; a <= 90; a += 5) add(200 + 60 * Math.sin((a * Math.PI) / 180), -60 + 60 * Math.cos((a * Math.PI) / 180));
  for (let y = -65; y >= -260; y -= 5) add(260, y);
  return { pts, at, top };
};
const pen = readBrush(brushById('round'));
/** How far the ink reaches towards the outside of the bend's top (the curves followed, not their handles). */
const reachOf = (cs) => Math.max(...cs.flatMap(c => asLines(c)).map(q => (q.x - 200) * Math.SQRT1_2 + (q.y + 60) * Math.SQRT1_2));
const breaks = (pieces) => pieces.slice(1).map((P, i) => { const Q = pieces[i]; const a = Q[Q.length - 1]; const o = Q[Q.length - 2]; const b = P[1]; const u = Math.hypot(a.x - o.x, a.y - o.y); const v = Math.hypot(b.x - a.x, b.y - a.y); return { x: a.x, y: a.y, cos: ((a.x - o.x) * (b.x - a.x) + (a.y - o.y) * (b.y - a.y)) / (u * v) }; });

describe('a pause plants a corner', () => {
  beforeAll(() => loadPathOps());

  it('finds a rest of 300 ms inside a stroke, and none in a stroke drawn through', () => {
    expect(restsIn(bend(0).pts)).toEqual([]);
    const { pts, at, top } = bend(360); const rests = restsIn(pts);
    expect(rests).toHaveLength(1); expect(rests[0].from).toBe(at); expect(rests[0].ms).toBeGreaterThanOrEqual(300);
    expect(Math.hypot(rests[0].x - top.x, rests[0].y - top.y)).toBeLessThan(1.3);
    // shorter than the time: none; exactly the time: one
    expect(restsIn(bend(220).pts)).toEqual([]); expect(restsIn(bend(PAUSE.ms).pts)).toHaveLength(1);
    // a finger that rests sends nothing at all: the time runs on until it leaves
    expect(restsIn(bend(400, 0).pts.filter((p, i, l) => i === 0 || Math.hypot(p.x - l[i - 1].x, p.y - l[i - 1].y) > 0.01))).toHaveLength(1);
  });

  it('measures a rest as the hold at the end of a line is measured', () => {
    const { pts } = bend(360); const r = restsIn(pts)[0];
    // the line up to the rest's last sample, looked at when the hand leaves: held; one sample earlier in time: not yet
    expect(isHeld(pts.slice(0, r.to + 1), pts[r.to + 1].t, { ms: 300, px: 4 })).toBe(true);
    expect(pausedNow(pts.slice(0, r.to + 1), pts[r.to + 1].t)).toBe(true);
    expect(pausedNow(pts.slice(0, r.to + 1), pts[r.from].t + 200)).toBe(false);
    // while drawing, the page's own way of asking (with its looks) says the same of the newest place
    const now = pts[r.to + 1].t - 1; const line = pts.slice(0, r.to + 1); const looks = [now - 240, now - 160, now - 80, now].map(at => ({ at, n: line.length }));
    expect(restsAt(line, looks, { ms: 300, px: 4 })).toBe(true);
    expect(plantCorner(line.map(p => ({ ...p })))).toEqual({ x: line[line.length - 1].x, y: line[line.length - 1].y });
  });

  it('a slow crawl, a wait before setting off and a hold at the end are no pauses; zoom counts', () => {
    const crawl = Array.from({ length: 80 }, (_, i) => ({ x: i * 1.2, y: 0, t: i * 30 })); expect(restsIn(crawl)).toEqual([]);
    const late = [{ x: 0, y: 0, t: 0 }, { x: 0.5, y: 0.2, t: 200 }, { x: 0.2, y: 0.5, t: 600 }, ...Array.from({ length: 30 }, (_, i) => ({ x: 6 + i * 5, y: 0, t: 620 + i * 8 }))]; expect(restsIn(late)).toEqual([]);
    const held = [...Array.from({ length: 30 }, (_, i) => ({ x: i * 5, y: 0, t: i * 8 })), { x: 146, y: 0.5, t: 500 }, { x: 145.5, y: 0, t: 900 }]; expect(restsIn(held)).toEqual([]);
    // zoomed far out, 4 px are many units: the jitter of a rest is inside them; zoomed far in they are few, and a jitter of 3 units is a move
    const { pts } = bend(360, 3); expect(restsIn(pts, { scale: 0.5 })).toHaveLength(1); expect(restsIn(pts, { scale: 3 })).toEqual([]);
    // two rests give two
    const two = [...bend(360).pts]; const end = two[two.length - 1]; const more = bend(360).pts.map(p => ({ x: end.x + p.y, y: end.y - p.x, t: end.t + 8 + p.t }));
    expect(restsIn([...two, ...more.slice(1)])).toHaveLength(2);
    expect(restsIn([])).toEqual([]); expect(restsIn(null)).toEqual([]);
  });

  it('the rest becomes one marked place, and a line without rests is given back as it is', () => {
    const plain = bend(0).pts; expect(cornersAtRests(plain).pts).toBe(plain);
    const { pts, at } = bend(360); const got = cornersAtRests(pts);
    expect(got.corners).toHaveLength(1); expect(got.corners[0].i).toBe(at); expect(got.pts[at].corner).toBe(true);
    expect(got.pts.filter(p => p.corner)).toHaveLength(1); expect(got.pts.length).toBe(bend(0).pts.length);
    for (let i = 1; i < got.pts.length; i++) expect(got.pts[i].t).toBeGreaterThan(got.pts[i - 1].t);
    // the strongest pressure of the rest stays
    const pressed = pts.map((p, i) => ({ ...p, p: i === at + 3 ? 0.9 : 0.4 })); expect(cornersAtRests(pressed).pts[at].p).toBe(0.9);
  });

  it('the fitters keep the corner: without the pause the bend is one smooth curve, with it the line breaks there', () => {
    const smooth = fitSkeleton(bend(0).pts); const { pts, top } = bend(360); const marked = cornersAtRests(pts).pts; const sharp = fitSkeleton(marked);
    // no piece of the smooth line ends at the top of the bend with a break in direction
    expect(breaks(smooth).filter(b => b.cos < 0.995)).toEqual([]);
    const br = breaks(sharp).filter(b => Math.hypot(b.x - top.x, b.y - top.y) < 1.5); expect(br).toHaveLength(1);
    // the pencil's fitter cuts there too
    expect(breaks(fitLine(marked)).filter(b => b.cos < 0.995 && Math.hypot(b.x - top.x, b.y - top.y) < 1.5)).toHaveLength(1);
    expect(breaks(fitLine(bend(0).pts)).filter(b => b.cos < 0.995)).toEqual([]);
    // unmarked lines are cut exactly as before
    expect(cornersIn(bend(0).pts, 7.5)).toEqual([]); expect(cornersIn(marked, 7.5)).toEqual([marked.findIndex(p => p.corner)]);
  });

  it('Steady leaves the planted corner where it is and steadies each side', () => {
    const marked = cornersAtRests(bend(360).pts).pts; const c = marked.find(p => p.corner);
    for (let reach = 5; reach <= 120; reach += 23) {
      const out = steady(marked, reach); const kept = out.filter(p => p.corner === true);
      expect(kept).toHaveLength(1); expect(kept[0]).toBe(c);
      // without the mark the top of the bend is pulled inwards
      const loose = steady(marked.map(({ corner: _c, ...p }) => p), reach); const near = Math.min(...loose.map(p => Math.hypot(p.x - c.x, p.y - c.y)));
      if (reach > 30) expect(near).toBeGreaterThan(1);
    }
    // and the painted stroke has ink at the corner at every strength
    [0, 20, 60, 120].forEach((steadyBy) => {
      const cs = paintNib(marked, 30, pen, { raw: marked, steadyBy }).parts.flatMap(p => p.contours || []);
      expect(cs.length).toBeGreaterThan(0);
      // the line's corner is 60 from the bend's middle, and the pen is 15 thick beyond it
      expect(reachOf(cs)).toBeGreaterThan(60 + 13);
      if (steadyBy >= 60) expect(reachOf(paintNib(marked.map(({ corner: _c, ...p }) => p), 30, pen, { steadyBy }).parts.flatMap(p => p.contours || []))).toBeLessThan(60 + 12);
    });
  });

  it('a pause on a straight line changes nothing that is seen', () => {
    const line = (pause) => { const pts = []; let t = 0; for (let x = 0; x <= 300; x += 5) { t += 8; pts.push({ x, y: 0, t }); if (x === 150 && pause) t += pause; } return pts; };
    const a = paintNib(line(0), 30, pen, { raw: line(0) }).parts.flatMap(p => p.contours); const m = cornersAtRests(line(400)).pts; expect(m.filter(p => p.corner)).toHaveLength(1);
    const b = paintNib(m, 30, pen, { raw: m }).parts.flatMap(p => p.contours);
    expect(Math.abs(inkArea(b) - inkArea(a))).toBeLessThan(inkArea(a) * 0.005);
  });

  it('the kept line of a live stroke remembers the corner, and is painted again with it', () => {
    const marked = cornersAtRests(bend(360).pts).pts; const packed = packLine(marked); const c = marked.find(p => p.corner);
    const kept = packed.filter(a => a[5] === 1); expect(kept).toHaveLength(1); expect(kept[0][0]).toBeCloseTo(c.x, 0); expect(kept[0][1]).toBeCloseTo(c.y, 0);
    expect(openLine(packed).filter(p => p.corner)).toHaveLength(1);
    // a line without corners is packed exactly as before: no sixth value anywhere
    expect(packLine(bend(0).pts).every(a => a.length <= 5)).toBe(true);
    const p = { upm: 1000, glyphs: [] }; const it0 = strokePiece({ line: marked, size: 30, brush: brushById('round'), steadyBy: 90 });
    const again = drawPiece(p, it0); const loose = drawPiece(p, strokePiece({ line: marked.map(({ corner: _c, ...q }) => q), size: 30, brush: brushById('round'), steadyBy: 90 }));
    expect(reachOf(again)).toBeGreaterThan(reachOf(loose) + 2);
  });
});
