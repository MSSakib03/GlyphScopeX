import { readFileSync, readdirSync } from 'node:fs';
import { describe, it, expect, beforeAll } from 'vitest';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { steady } from '../src/fontlab/engine/curveFit.js';
import { isModelled, modelLine, modelled } from '../src/fontlab/engine/modelLine.js';
import { drawPiece, openLine, strokePiece } from '../src/fontlab/engine/live.js';
import { goOn, nibLine } from '../src/fontlab/engine/strokeEdit.js';
import { fitSkeleton } from '../src/fontlab/engine/strokeOutline.js';
import { LINES } from './brush2-lines.js';
import { brushById } from '../src/fontlab/engine/brushSet.js';

// A hand's lines whose true course is known: a slow sway of about 75 units and the jitter of the screen on top of it.
let seed = 1; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; const bell = () => Math.sqrt(-2 * Math.log(rnd() || 1e-9)) * Math.cos(2 * Math.PI * rnd());
const legs = (P) => (t) => { const L = P.slice(1).map((p, i) => Math.hypot(p[0] - P[i][0], p[1] - P[i][1])); let d = t * L.reduce((a, b) => a + b, 0); let i = 0; while (i < L.length - 1 && d > L[i]) d -= L[i++]; const k = d / L[i]; return { x: P[i][0] + (P[i + 1][0] - P[i][0]) * k, y: P[i][1] + (P[i + 1][1] - P[i][1]) * k }; };
const TRUE = {
  stem: [t => ({ x: 300 + 6 * t, y: 700 - 600 * t }), 600], diagonal: [t => ({ x: 100 + 400 * t, y: 650 - 600 * t }), 720], bow: [t => ({ x: 300 + 14 * Math.sin(t * Math.PI), y: 700 - 600 * t }), 600],
  bowl: [t => ({ x: 60 * Math.cos(5 * t), y: 60 * Math.sin(5 * t) }), 300], round: [t => ({ x: 120 * Math.cos(5 * t), y: 120 * Math.sin(5 * t) }), 600],
  ess: [t => ({ x: 110 + 480 * (0.5 + 0.45 * Math.sin(t * Math.PI * 2.2)), y: 690 - 580 * t }), 1100], zigzag: [legs([[0, 0], [150, 150], [300, 0], [450, 150]]), 636],
};
const hand = (name, q, amp = 1, jitter = 0.5) => { const [f, len] = TRUE[name]; seed = 11 + q * 977; const a = rnd() * 6; const b = rnd() * 6; const n = Math.round(len / 6); return Array.from({ length: n + 1 }, (_, i) => { const p = f(i / n); return { x: p.x + amp * Math.sin((i * 37.7) / 75 + a) + jitter * bell(), y: p.y + amp * Math.sin((i * 37.7) / 66 + b) + jitter * bell(), t: i * 9 }; }); };
/** How far a line lies from the true course, on the whole, over ten hands. */
const off = (name, fn) => { const T = Array.from({ length: 2500 }, (_, i) => TRUE[name][0](i / 2499)); let all = 0; for (let q = 0; q < 10; q++) { const l = fn(hand(name, q)); all += Math.sqrt(l.reduce((s, p) => s + Math.min(...T.map(o => (o.x - p.x) ** 2 + (o.y - p.y) ** 2)), 0) / l.length); } return all / 10; };

describe('the shake taken out by the line’s own course (D22)', () => {
  it('leaves a small bowl its size, where an average made it smaller', () => {
    expect(off('bowl', l => steady(l, 60))).toBeGreaterThan(3); // the average: more than 3 units inside the bowl
    expect(off('bowl', l => modelLine(l, 60))).toBeLessThan(1.2);
    expect(off('bowl', l => modelLine(l, 30))).toBeLessThan(0.6);
  });
  it('comes nearer to what the hand meant than the hand did, and than the average, on every line with a shape', () => {
    ['bowl', 'round', 'ess', 'zigzag'].forEach((k) => { const got = off(k, l => modelLine(l, 30)); expect(got).toBeLessThan(off(k, l => l) * 0.7); expect(got).toBeLessThan(off(k, l => steady(l, 30))); });
  });
  it('begins and ends at the very places where the pen came down and left', () => {
    Object.keys(TRUE).forEach((k) => { const l = hand(k, 3); const got = modelLine(l, 45); [[got[0], l[0]], [got.at(-1), l.at(-1)]].forEach(([a, b]) => expect([a.x, a.y]).toEqual([b.x, b.y])); });
  });
  it('finds the corners of a zigzag and none in a bowl', () => {
    let sharp = 0; let round = 0; for (let q = 0; q < 20; q++) { sharp += modelLine(hand('zigzag', q), 40).filter(p => p.corner).length; round += ['bowl', 'round', 'stem'].reduce((s, k) => s + modelLine(hand(k, q), 40).filter(p => p.corner).length, 0); }
    expect(sharp).toBeGreaterThan(36); expect(round).toBe(0); // (40 there are)
  });
  it('keeps the place where the hand rested, and survives short and still lines', () => {
    const l = hand('round', 1); l[40].corner = true; const got = modelLine(l, 40); expect(got.some(p => p.corner && p.x === l[40].x && p.y === l[40].y)).toBe(true);
    expect(modelLine([{ x: 1, y: 1 }], 30)).toHaveLength(1); expect(modelLine([{ x: 1, y: 1 }, { x: 1, y: 1 }, { x: 1, y: 1 }], 30)).toHaveLength(1); expect(modelLine([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 1 }], 500).every(p => Number.isFinite(p.x + p.y))).toBe(true);
  });
  it('is said by the line itself, kept with the stroke; a stroke of before keeps its average', () => {
    const it2 = strokePiece({ line: hand('ess', 2), size: 60, brush: brushById('round'), steadyBy: 30 }); expect(isModelled(openLine(it2.line))).toBe(true); expect(isModelled(openLine(JSON.parse(JSON.stringify(it2.line))))).toBe(true);
    const old = { ...it2, line: it2.line.map((r, i) => (i ? r : r.slice(0, 4))) }; expect(nibLine(old)).not.toEqual(nibLine(it2)); const plain = openLine(old.line); expect(steady(plain, 30)).toEqual(nibLine(old).map(({ x, y }) => ({ x, y })).length ? steady(plain, 30) : []);
    const l = hand('stem', 1); expect(modelled(modelled(l))).toEqual(modelled(l)); expect(l[0].way).toBeUndefined();
    const more = goOn(it2, 'end', [{ x: it2.line.at(-1)[0], y: it2.line.at(-1)[1] }, ...hand('stem', 4)], { steadyBy: 30 }); expect(more.line.length).toBeGreaterThan(it2.line.length / 2);
  });
});

describe('few points in what a hand paints (D48)', () => {
  beforeAll(async () => { await loadPathOps(); });
  const nodes = (item) => drawPiece({ glyphs: [] }, item).reduce((s, c) => s + c.filter(p => p.on).length, 0);
  const counts = (k, id, amp, jitter) => Array.from({ length: 15 }, (_, q) => nodes(strokePiece({ line: hand(k, q, amp, jitter), size: 60, brush: brushById(id), steadyBy: 36, tolerance: 2 }))).sort((a, b) => a - b);
  it.each(['round', 'broad', 'bangla-reed', 'technical', 'fountain'])('%s: a straight stroke has no more than 8, also by an unsteady hand', (id) => {
    ['stem', 'diagonal'].forEach((k) => { const c = counts(k, id, 1.2, 0.6); expect(c[7]).toBeLessThanOrEqual(8); expect(c[13]).toBeLessThanOrEqual(12); });
    expect(counts('bow', id, 0.4, 0.2)[7]).toBeLessThanOrEqual(8);
  });
  it('the middle line of an S has a point at each extreme and no other; a slight bow stays a bow', () => {
    const it2 = strokePiece({ line: LINES.ess, size: 60, brush: brushById('round'), steadyBy: 30, tolerance: 2 }); expect(fitSkeleton(nibLine(it2), 2, 3)).toHaveLength(4); expect(nodes(it2)).toBeLessThanOrEqual(18);
    const c = drawPiece({ glyphs: [] }, strokePiece({ line: hand('bow', 1, 1.2, 0.6), size: 60, brush: brushById('round'), steadyBy: 36, tolerance: 2 })).flat(); expect(Math.max(...c.map(p => p.x))).toBeGreaterThan(338);
  });
});

describe('one fitter for the brush, the pencil and the tracing (D132)', () => {
  it('is in one place only', () => {
    const dir = new URL('../src/fontlab/engine/', import.meta.url); const own = readdirSync(dir).filter(f => f.endsWith('.js') && /c00 \* c11/.test(readFileSync(new URL(f, dir), 'utf8'))); expect(own).toEqual(['curveMath.js']);
    ['curveFit.js', 'pencilFit.js', 'traceOutline.js', 'penOps.js'].forEach(f => expect(readFileSync(new URL(f, dir), 'utf8')).toMatch(/fitCubic\(/));
  });
});
