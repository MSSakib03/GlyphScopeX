import { beforeAll, describe, expect, it } from 'vitest';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { addPiece, changePieces, drawPiece, livePieces, openLine, strokePiece } from '../src/fontlab/engine/live.js';
import { brushById, readBrush } from '../src/fontlab/engine/brushSet.js';
import { cleanBrush } from '../src/fontlab/engine/brushes.js';
import { poolScale, restsOf } from '../src/fontlab/engine/inkPool.js';
import { asleepCount, asleepIn, keepAsleep, wakeStrokes } from '../src/fontlab/engine/asleep.js';
import { earlierStrokes, smoothOf, smoothOfAll, smoothed, strokePatch, updated } from '../src/fontlab/engine/strokeSets.js';
import { setOutline } from '../src/fontlab/engine/edits.js';
import { applySourceData, encodeSourceData } from '../src/fontlab/engine/source.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { exactBounds } from '../src/fontlab/engine/outline.js';
import { leansWithPen, turning, withLean, withTurning } from '../src/studio/brushMore.js';
import { strokeGrower } from '../src/studio/draft.js';

beforeAll(async () => { await loadPathOps(); });
const round = brushById('round');
/** A stem from 700 down to 0 at 1 unit a ms, with a rest of so many ms halfway. */
const stem = (rest = 0, x = 200) => { let t = 0; return Array.from({ length: 71 }, (_, i) => { if (i) t += 10; if (i === 36) t += rest; return { x, y: 700 - i * 10, t }; }); };
const wide = (cs, y) => { const xs = []; cs.forEach(c => c.forEach((p, i) => { const q = c[(i + 1) % c.length]; if (Math.abs(p.y - y) < 14 && p.on) xs.push(p.x); void q; })); const b = exactBounds([cs.flat()]); return { b, xs }; };
const project = () => ({ upm: 1000, glyphs: [{ name: '.notdef', unicodes: [], advance: 500, contours: [], components: [] }, { name: 'l', unicodes: [108], advance: 400, contours: [], components: [] }], os2: {}, design: {} });
const withStroke = (o = {}) => addPiece(project(), 1, strokePiece({ line: stem(), size: 80, brush: round, steadyBy: 18, ...o }));

describe('ink pools where the pen rests (D106)', () => {
  it('a rest is a place where the time ran on; an even hand, a slow one and a line without times have none', () => {
    expect(restsOf(stem(), 80)).toEqual([]); const r = restsOf(stem(600), 80); expect(r).toHaveLength(1); expect(r[0].at).toBeCloseTo(0.5, 1); expect(r[0].much).toBeGreaterThan(0.6);
    expect(restsOf(stem(100), 80)).toEqual([]); expect(restsOf(stem().map(({ x, y }) => ({ x, y })), 80)).toEqual([]);
    expect(restsOf(stem().map(p => ({ ...p, t: p.t * 3 })), 80)).toEqual([]);
    expect(restsOf(stem(1500), 80)[0].much).toBeGreaterThan(r[0].much);
  });
  it('the stroke swells there and nowhere else, more with a longer rest; also after it was saved', () => {
    const made = (rest, pool) => { const it2 = strokePiece({ line: stem(rest), size: 80, brush: cleanBrush({ ...round, pool }), steadyBy: 18 }); return drawPiece(project(), JSON.parse(JSON.stringify(it2))); };
    const w = (cs) => { const b = exactBounds(cs); return b.xMax - b.xMin; };
    expect(w(made(0, 1))).toBeLessThan(82); expect(w(made(900, 0))).toBeLessThan(82); const a = w(made(500, 1)); const b = w(made(1500, 1)); expect(a).toBeGreaterThan(100); expect(b).toBeGreaterThan(a); expect(b).toBeLessThan(80 * 1.75);
    expect(made(900, 1).flat().filter(p => p.on).length).toBeLessThan(18);
    const far = made(900, 1).flat().filter(p => p.on && Math.abs(p.y - 345) > 90); far.forEach(p => expect(Math.abs(p.x - 200)).toBeLessThan(42)); void wide;
  });
  it('is kept in the brush, is 0 for every brush of the set, and shows while the stroke is drawn', () => {
    expect(readBrush({ ...round, pool: 0.4 }).pool).toBe(0.4); expect(readBrush(round).pool).toBeUndefined(); expect(readBrush({ ...round, pool: 9 }).pool).toBe(1); expect(poolScale([0, 10], 80, stem(900), 0)).toBeNull();
    const brush = cleanBrush({ ...round, pool: 1 }); const g = strokeGrower(80, brush, { steadyBy: 18 }); const pts = stem(900); const polys = []; let last = [];
    for (let i = 1; i <= pts.length; i++) { const got = g.step(pts.slice(0, i)); polys.push(...got.settle); last = got.tail; }
    const all = [...polys, ...last].flat(); const whole = exactBounds(drawPiece(project(), strokePiece({ line: pts, size: 80, brush, steadyBy: 18 }))); expect(Math.abs(Math.max(...all.map(p => p.x)) - whole.xMax)).toBeLessThan(4);
  });
});

describe('strokes changed together', () => {
  it('a letter is smoothed at once and put back as drawn (D30)', () => {
    let p = withStroke(); p = addPiece(p, 1, strokePiece({ line: stem(0, 320), size: 60, brush: round })); const items = () => livePieces(p.glyphs[1]).map(x => x.item);
    expect(smoothOfAll(items(), 1000)).toEqual({ n: 2, level: 2, mixed: true });
    p = changePieces(p, [1], it2 => smoothed(it2, 9, 1000)); expect(items().map(x => smoothOf(x, 1000))).toEqual([9, 9]);
    p = changePieces(p, [1], it2 => smoothed(it2, 0, 1000)); expect(items().every(x => !x.steady)).toBe(true); expect(changePieces(p, [1], it2 => smoothed(it2, 0, 1000))).toBe(p);
    const straight = strokePiece({ line: [{ x: 0, y: 0 }, { x: 0, y: 500 }], size: 50, brush: round }); expect(smoothed(straight, 5, 1000)).toBe(straight);
  });
  it('the Brush’s own sliders mean something for the stroke that is there (D82)', () => {
    expect(strokePatch({ brush: 90 }, () => 0)).toEqual({ size: 90 }); expect(strokePatch({ brushTip: round }, () => 0)).toEqual({ brush: round }); expect(strokePatch({ brushSteady: 5 }, l => l * 6)).toEqual({ steady: 30 }); expect(strokePatch({ brushSteady: 0 }, l => l * 6)).toEqual({ steady: undefined });
    expect(strokePatch({ brushSnap: true }, () => 0)).toBeNull();
  });
  it('strokes painted with an earlier form of a brush are found and updated only when asked (D81)', () => {
    const p = withStroke(); const now = cleanBrush({ ...round, nib: { ...round.nib, thinness: 0.4 } }); expect(earlierStrokes(p, round, 1)).toEqual({ here: 0, all: 0, gids: [] }); expect(earlierStrokes(p, cleanBrush({ ...round }), 1).all).toBe(0);
    expect(earlierStrokes(p, now, 1)).toEqual({ here: 1, all: 1, gids: [1] }); expect(earlierStrokes(p, brushById('broad'), 1).all).toBe(0);
    const q = changePieces(p, [1], updated(now)); expect(earlierStrokes(q, now, 1).all).toBe(0); expect(livePieces(q.glyphs[1])[0].item.size).toBe(80);
  });
  it('one slider from keeping the angle to following the stroke, a stylus beside it (D78)', () => {
    const b = brushById('broad'); expect(turning(b)).toBe(0); const half = cleanBrush(withTurning(b, 0.5)); expect(turning(half)).toBe(0.5); expect(half.follow).toBe(0.5); expect(turning(withTurning(b, 1))).toBe(1);
    const lean = cleanBrush(withLean(half, true)); expect(leansWithPen(lean)).toBe(true); expect(turning(lean)).toBe(0.5); expect(leansWithPen(withLean(lean, false))).toBe(false);
    const w = (v) => { const bar = drawPiece(project(), strokePiece({ line: [{ x: 0, y: 0 }, { x: 400, y: 0 }], size: 100, brush: cleanBrush(withTurning(withLean(b, false), v)) })); const e = exactBounds(bar); return e.yMax - e.yMin; }; const all = [0, 0.5, 1].map(w); expect(all[0]).toBeLessThan(all[1]); expect(all[1]).toBeLessThan(all[2]);
  });
});

describe('a stroke changed by hand sleeps (D119)', () => {
  const pull = (p, i = 0) => setOutline(p, 1, { contours: p.glyphs[1].contours.map((c, k) => (k === i ? c.map((q, j) => (j === 0 ? { ...q, x: q.x + 30 } : q)) : c)) });
  const step = (p, fn) => followAll(p, fn(p));
  it('keeps what it was made from through further changes, a move, saving and opening, and is a stroke again', () => {
    const p = withStroke(); const before = p.glyphs[1].contours; let q = step(p, pull); expect(livePieces(q.glyphs[1])).toHaveLength(0); expect(asleepCount(q.glyphs[1])).toBe(1);
    q = step(q, pull); expect(asleepCount(q.glyphs[1])).toBe(1);
    q = step(q, x => setOutline(x, 1, { contours: x.glyphs[1].contours.map(c => c.map(o => ({ ...o, x: o.x + 50 }))) })); expect(asleepIn(q.glyphs[1])[0].dx).toBe(50);
    const { meta: _m, ...bare } = q.glyphs[1]; const opened = applySourceData({ ...q, glyphs: [q.glyphs[0], bare] }, JSON.parse(JSON.stringify(encodeSourceData(q)))); expect(asleepCount(opened.glyphs[1])).toBe(1);
    const w = wakeStrokes(opened, 1); expect(livePieces(w.glyphs[1])).toHaveLength(1); expect(asleepCount(w.glyphs[1])).toBe(0); expect(exactBounds(w.glyphs[1].contours).xMin).toBeCloseTo(exactBounds(before).xMin + 50, 0);
  });
  it('a stroke that is only given another width, or taken away, leaves nothing asleep; others beside it stay live', () => {
    let p = withStroke(); p = addPiece(p, 1, strokePiece({ line: stem(0, 320), size: 60, brush: round }));
    const wider = step(p, x => changePieces(x, [1], (it2) => ({ ...it2, size: 90 }))); expect(asleepCount(wider.glyphs[1])).toBe(0);
    const q = step(p, x => pull(x, 1)); expect(livePieces(q.glyphs[1])).toHaveLength(1); expect(asleepCount(q.glyphs[1])).toBe(1); expect(livePieces(wakeStrokes(q, 1).glyphs[1])).toHaveLength(2); expect(wakeStrokes(q, 1, i => i === 0)).toBe(q);
    const gone = step(q, x => setOutline(x, 1, { contours: [] })); expect(gone.glyphs[1].meta?.asleep).toBeUndefined(); expect(keepAsleep(p, p)).toBe(p);
  });
});
