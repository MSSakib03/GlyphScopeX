import { beforeAll, describe, expect, it } from 'vitest';
import { loadPathOps } from '../src/fontlab/engine/pathops';
import { stemAt } from '../src/fontlab/engine/stems';
import { BENDS, bendBox, bendShape, copiesRound, crossedBy, cutLines, evenStems, heldWay, knifeMore, roundedCorners } from '../src/fontlab/engine/toolMore';
import { BOXED, isShape, moveShapeHandle, shapeContours, shapeHandles, shapeRecipe } from '../src/fontlab/engine/liveShapes';
import { FORMS, formOf, recipeFromDrag, squarerOf, squareness } from '../src/studio/shapeLive';

const rect = (x0, y0, x1, y1) => [{ x: x0, y: y0, on: true }, { x: x0, y: y1, on: true }, { x: x1, y: y1, on: true }, { x: x1, y: y0, on: true }];
const box = (c) => { const xs = c.map(p => p.x); const ys = c.map(p => p.y); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
const area = (c) => c.reduce((s, p, i) => { const q = c[(i + 1) % c.length]; return s + p.x * q.y - q.x * p.y; }, 0) / 2;
beforeAll(() => loadPathOps());

describe('The Knife with its settings', () => {
  const stem = rect(0, 0, 80, 700); const other = rect(300, 0, 380, 700); const L = [{ x: -20, y: 350 }, { x: 120, y: 350 }];
  it('cuts as before without them', () => { const out = knifeMore([stem, other], ...L); expect(out).toHaveLength(3); expect(out).toContain(other); });
  it('takes a gap out along the cut', () => { const out = knifeMore([stem, other], ...L, { gap: 40 }); expect(out).toContain(other); expect(out.filter(c => c !== other).map(box).sort((a, b) => a[1] - b[1])).toEqual([[0, 0, 80, 330], [0, 370, 80, 700]]); });
  it('makes several cuts side by side', () => { expect(cutLines(...L, { count: 3, apart: 50 }).map(l => l.a.y)).toEqual([300, 350, 400]); expect(knifeMore([stem], ...L, { count: 3, apart: 50, gap: 10 })).toHaveLength(4); });
  it('keeps one side, and leaves what was not cut', () => {
    const up = knifeMore([stem, other], ...L, { keep: 'above' }); expect(up).toHaveLength(2); expect(up).toContain(other); expect(box(up.find(c => c !== other))).toEqual([0, 350, 80, 700]);
    expect(box(knifeMore([stem], L[1], L[0], { keep: 'below' })[0])).toEqual([0, 0, 80, 350]); // (whichever way the line was drawn)
    expect(box(knifeMore([stem], { x: 40, y: 800 }, { x: 40, y: -20 }, { keep: 'above' })[0])).toEqual([0, 0, 40, 700]); // (upright: the left side)
  });
  it('gives the same drawing back when it cuts nothing', () => { const cs = [stem]; expect(knifeMore(cs, { x: 200, y: 0 }, { x: 200, y: 500 }, { gap: 20, keep: 'above' })).toBe(cs); });
});

describe('Copies all round', () => {
  it('lie evenly about the place, the first one where it was', () => {
    const p = rect(-10, 0, 10, 100); const out = copiesRound([p], [0], { count: 4, x: 0, y: 0 });
    expect(out).toHaveLength(4); expect(out[0]).toBe(p); expect(out.slice(1).map(box)).toEqual([[-100, -10, 0, 10], [-10, -100, 10, 0], [0, -10, 100, 10]]);
    expect(out.every(c => Math.sign(area(c)) === Math.sign(area(p)))).toBe(true);
  });
  it('need a shape', () => { const cs = [rect(0, 0, 1, 1)]; expect(copiesRound(cs, [], {})).toBe(cs); });
});

describe('Ready bends', () => {
  const bar = rect(0, 0, 600, 100); const B = bendBox([bar]);
  it('are named, and each does something both ways', () => { BENDS.forEach(([id, name, about]) => { expect(name && about.length > 20).toBeTruthy(); const a = bendShape([bar], null, B, id, 50); expect(a).not.toEqual([bar]); expect(a).not.toEqual(bendShape([bar], null, B, id, -50)); }); });
  it('an arch lifts the middle and keeps the sides', () => {
    const [c] = bendShape([bar], null, B, 'arch', 100); expect(c.filter(p => p.on && (p.x === 0 || p.x === 600)).map(p => p.y).sort((a, b) => a - b)).toEqual([0, 0, 100, 100]);
    expect(c.some(p => !p.on)).toBe(true); expect(Math.max(...shapePoints(c).map(p => p.y))).toBeGreaterThan(147);
  });
  it('a straight side that stays straight stays a line', () => { const [c] = bendShape([bar], null, B, 'top', 50); expect(c).toHaveLength(4); expect(c.every(p => p.on)).toBe(true); });
  it('keeps smooth points smooth', () => {
    const [o] = shapeContours({ kind: 'ellipse', x: 0, y: 0, w: 500, h: 700 }); const [c] = bendShape([o], null, bendBox([o]), 'wave', 60); const n = c.length;
    c.forEach((p, i) => { if (!p.on || !p.smooth) return; const a = c[(i + n - 1) % n]; const b = c[(i + 1) % n]; if (a.on || b.on) return; const d = Math.atan2(p.y - a.y, p.x - a.x) - Math.atan2(b.y - p.y, b.x - p.x); expect(Math.abs(Math.sin(d))).toBeLessThan(0.01 + 0.75 / Math.hypot(p.x - a.x, p.y - a.y) + 0.75 / Math.hypot(b.x - p.x, b.y - p.y)); }); // (whole units: a short handle turns a little)
  });
  it('0 is no bend', () => { const cs = [bar]; expect(bendShape(cs, null, B, 'arch', 0)).toBe(cs); });
});
const shapePoints = (c) => { const out = []; for (let i = 0; i < c.length; i++) { const p = c[i]; if (!p.on) continue; const q = c[(i + 1) % c.length]; if (q.on) { out.push(p); continue; } const r = c[(i + 2) % c.length]; const e = c[(i + 3) % c.length]; for (let k = 0; k <= 20; k++) { const t = k / 20; const u = 1 - t; out.push({ x: u ** 3 * p.x + 3 * u * u * t * q.x + 3 * u * t * t * r.x + t ** 3 * e.x, y: u ** 3 * p.y + 3 * u * u * t * q.y + 3 * u * t * t * r.y + t ** 3 * e.y }); } } return out; };

describe('The new shapes', () => {
  it('fill their box, run as outer contours do and stay shapes', () => BOXED.forEach((kind) => {
    const s = shapeRecipe({ kind, x: 10, y: 20, w: 300, h: 200 }); const cs = shapeContours(s); expect(cs).toHaveLength(1); expect(box(shapePoints(cs[0])).map(Math.round)).toEqual([10, 20, 310, 220]); expect(area(cs[0])).toBeLessThan(0); expect(isShape(cs, s)).toBe(true);
  }));
  it('an arrow and a cross are pulled thicker by their handle', () => ['arrow', 'cross'].forEach((kind) => {
    const s = shapeRecipe({ kind, x: 0, y: 0, w: 400, h: 400 }); const h = shapeHandles(s).find(p => p.id === 'inner'); expect(moveShapeHandle(s, 'inner', h).inner).toBeCloseTo(s.inner, 5);
    expect(moveShapeHandle(s, 'inner', kind === 'arrow' ? { x: 0, y: 300 } : { x: 300, y: 0 }).inner).toBeCloseTo(0.5, 5);
  }));
  it('are chosen in the Polygon tool; Squarer goes there and back', () => {
    expect(FORMS.map(f => f[0])).toEqual(['polygon', ...BOXED]); expect(formOf({})).toBe('polygon'); expect(formOf({ form: 'drop' })).toBe('drop'); expect(formOf({ form: 'x' })).toBe('polygon');
    [0, 40, 100].forEach(v => expect(squarerOf(squareness(v))).toBe(v));
    expect(recipeFromDrag({ kind: 'cross', a: { x: 0, y: 0 }, b: { x: 100, y: 100 } }, { formThick: 20 }).inner).toBe(0.2); expect(recipeFromDrag({ kind: 'ellipse', a: { x: 0, y: 0 }, b: { x: 100, y: 100 } }, {}).tension).toBeCloseTo(0.5523, 6);
  });
});

describe('A line held to its way', () => { it('level, upright or free', () => { const a = { x: 0, y: 0 }; const b = { x: 50, y: 30 }; expect(heldWay(a, b, 'level')).toEqual({ x: 50, y: 0 }); expect(heldWay(a, b, 'upright')).toEqual({ x: 0, y: 30 }); expect(heldWay(a, b)).toBe(b); }); });

describe('What a line crosses, and the other stems', () => {
  const H = [rect(0, 0, 80, 700), rect(300, 0, 390, 700)];
  it('ink and white one by one', () => { expect(crossedBy(H, { x: -50, y: 300 }, { x: 500, y: 300 })).toEqual([{ w: 80, ink: true }, { w: 220, ink: false }, { w: 90, ink: true }]); expect(crossedBy(H, { x: 100, y: 0 }, { x: 200, y: 500 })).toEqual([]); });
  it('shapes that lie on one another are one stretch of ink', () => expect(crossedBy([rect(0, 0, 80, 700), rect(50, 0, 120, 700)], { x: -50, y: 300 }, { x: 500, y: 300 })).toEqual([{ w: 120, ink: true }]));
  it('the others become as thick as this one', () => { const st = stemAt(H, 40, 350); const got = evenStems(H, st, st.width); expect(got.n).toBe(1); expect(box(got.contours[0])).toEqual([0, 0, 80, 700]); expect(box(got.contours[1])).toEqual([305, 0, 385, 700]); expect(box(evenStems(H, st, 80, 'lo').contours[1])).toEqual([300, 0, 380, 700]); });
});
describe('Rounded corners of the Rapid pen', () => {
  it('arcs between straight sides, never more than half of one', () => { const sq = rect(0, 0, 200, 200); const c = roundedCorners(sq, 50); expect(c.filter(p => p.on)).toHaveLength(8); expect(box(c)).toEqual([0, 0, 200, 200]); expect(roundedCorners(sq, 0)).toBe(sq); expect(box(roundedCorners(sq, 5000))).toEqual([0, 0, 200, 200]); expect(Math.abs(area(shapePoints(c)))).toBeCloseTo(40000 - (4 - Math.PI) * 2500, -2); });
});
