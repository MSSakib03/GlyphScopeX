import { describe, it, expect } from 'vitest';
import { penStart, penAdd, penPull, penShift, penSharp, penBack, penClose, penOn, levelHandle, penNext } from '../src/fontlab/engine/penTool';

const at = (x, y) => ({ x, y });
/** A pen that clicks (or drags to `h`) at each place. */
const draw = (steps, from = []) => steps.reduce((s, [p, h]) => {
  let q = s.pen ? penAdd(s.contours, s.pen, p) : penStart(s.contours, p);
  if (h) q = { ...q, ...penPull(q.contours, q.pen, q, h) };
  return q;
}, { contours: from, pen: null });

describe('the pen', () => {
  it('clicks make corners, and closing them adds nothing', () => {
    const s = draw([[at(0, 0)], [at(100, 0)], [at(100, 100)]]);
    expect(s.contours[0].map(p => p.on)).toEqual([true, true, true]);
    expect(penClose(s.contours, s.pen)[0]).toHaveLength(3);
  });
  it('a drag makes a smooth point with handles on both sides', () => {
    const s = draw([[at(0, 0)], [at(100, 0), at(130, 40)]]);
    expect(s.contours[0]).toHaveLength(2); // the stretch before it began at a corner without a handle
    const t = draw([[at(0, 0), at(0, 50)], [at(100, 100), at(150, 100)]]);
    expect(t.contours[0][2]).toMatchObject({ x: 50, y: 100, on: false });
    expect(t.contours[0][3].smooth).toBe(true);
  });
  it('Alt leaves the handle behind and bends the one ahead', () => {
    const s = draw([[at(0, 0), at(0, 50)], [at(100, 100), at(150, 100)]]);
    const b = penPull(s.contours, s.pen, { at: 3, inIndex: 2 }, at(100, 20), { broken: true, last: at(150, 100) });
    expect(b.contours[0][2]).toMatchObject({ x: 50, y: 100 });
    expect(b.contours[0][3].smooth).toBeUndefined();
    expect(b.pen.handle).toEqual({ x: 100, y: 20 });
  });
  it('taking a point back gives the handle back too', () => {
    const s = draw([[at(0, 0), at(0, 50)], [at(100, 100), at(150, 100)], [at(200, 0)]]);
    const b = penBack(s.contours, s.pen);
    expect(b.contours[0]).toHaveLength(4);
    expect(b.pen.handle).toEqual({ x: 150, y: 100 });
    expect(penBack(...Object.values(penBack(b.contours, b.pen)))).toEqual({ contours: [], pen: null });
  });
  it('closing keeps a dragged first point smooth', () => {
    const s = draw([[at(0, 0), at(0, 50)], [at(100, 100), at(150, 100)], [at(200, 0), at(200, -50)]]);
    const c = penClose(s.contours, s.pen)[0];
    expect(c[c.length - 1]).toMatchObject({ x: 0, y: -50, on: false });
    expect(c[c.length - 2]).toMatchObject({ x: 200, y: -50, on: false });
  });
  it('moves the point being placed with its handles, and makes a corner of it', () => {
    const s = draw([[at(0, 0), at(0, 50)], [at(100, 100), at(150, 100)]]);
    const m = penShift(s.contours, s.pen, { at: 3, inIndex: 2 }, 10, -10);
    expect(m.contours[0][3]).toMatchObject({ x: 110, y: 90 });
    expect(m.contours[0][2]).toMatchObject({ x: 60, y: 90 });
    expect(m.pen.handle).toEqual({ x: 160, y: 90 });
    expect(penSharp(m.contours, m.pen).pen.handle).toBeNull();
  });
  it('knows when its shape is gone, levels a handle, and shows the next stretch', () => {
    const s = draw([[at(0, 0)], [at(50, 0)]]);
    expect(penOn([], s.pen)).toBeNull();
    expect(levelHandle(at(0, 0), at(100, 3))).toEqual({ x: 100, y: 0 });
    expect(levelHandle(at(0, 0), at(100, 30))).toEqual({ x: 100, y: 30 });
    expect(penNext(s.contours, s.pen, at(9, 9))).toBe('M50 0L9 9');
  });
});
