import { describe, it, expect } from 'vitest';
import { arrowOn, carryTo, cursorOn, nameSpot, settled, spun, standsUpright, stepTurn, turnView, turnedAt, twist, wholeTurn } from '../src/studio/viewTurn';

const size = { w: 787, h: 461 }; const near = (p, q, by = 6) => { expect(p.x).toBeCloseTo(q.x, by); expect(p.y).toBeCloseTo(q.y, by); };
const ANGLES = [15, 37, 90, 135, 180, -90, -45, 0.5];
// what a browser makes of `translate(…) rotate(…) …`
const run = (css, p) => [...css.matchAll(/(\w+)\(([^)]*)\)/g)].reverse().reduce((q, [, name, args]) => {
  const v = args.split(/[ ,]+/).map(parseFloat); if (name === 'translate') return { x: q.x + v[0], y: q.y + v[1] }; if (name === 'scale') return { x: q.x * v[0], y: q.y * v[0] };
  const a = v[0] * Math.PI / 180; return { x: q.x * Math.cos(a) - q.y * Math.sin(a), y: q.x * Math.sin(a) + q.y * Math.cos(a) };
}, p);

describe('the canvas turned like paper', () => {
  it('leaves everything alone at 0', () => {
    const T = turnView(0, size); expect(T.on).toBe(false); expect(T.page).toBe(size); expect(T.frame).toBeUndefined(); expect(T.back).toBeUndefined(); near(T.toPage(12, 34), { x: 12, y: 34 }); expect(turnView(360, size).on).toBe(false);
  });
  it('leads to the page and back at any angle, turns clockwise, and covers the window', () => {
    ANGLES.forEach((deg) => {
      const T = turnView(deg, size);
      [[0, 0], [787, 0], [787, 461], [0, 461], [120, 77]].forEach(([x, y]) => { const p = T.toPage(x, y); near(T.toWin(p.x, p.y), { x, y }); expect(p.x).toBeGreaterThan(-0.01); expect(p.y).toBeGreaterThan(-0.01); expect(p.x).toBeLessThan(T.page.w + 0.01); expect(p.y).toBeLessThan(T.page.h + 0.01); near(run(T.back, { x, y }), p); near(run(T.forth, p), { x, y }); });
      near(T.toView(size.w / 2, size.h / 2), { x: size.w / 2, y: size.h / 2 });
    });
    near(turnView(90, size).way(0, 1), { x: 1, y: 0 }); // down on the screen is along the line: Mongolian is read so
  });
  it('the way the browser turns the page is the way the pointer is turned back', () => {
    ANGLES.forEach((deg) => { const T = turnView(deg, size); const p = T.toPage(200, 90); const m = { x: T.page.w / 2, y: T.page.h / 2 }; const q = run(T.frame.transform, { x: p.x - m.x, y: p.y - m.y }); near({ x: q.x + m.x + T.frame.left, y: q.y + m.y + T.frame.top }, { x: 200, y: 90 }); });
  });
  it('brings a number in that the edge would cut, and leaves one far outside', () => {
    const T = turnView(90, size); const p = T.toPage(4, 200); const q = T.within(p.x, p.y, 24, 10); near(T.toWin(q.x, q.y), { x: 24, y: 200 }); const far = T.toPage(-300, 200); near(T.within(far.x, far.y, 24, 10), far); near(turnView(0, size).within(-5, 9, 24, 10), { x: -5, y: 9 });
  });
  it('carries the drawn page to where it will be drawn', () => {
    const from = { s: 0.4, ox: 100, oy: 300, turn: 20 };
    [{ s: 0.4, ox: 130, oy: 280, turn: 20 }, { s: 0.7, ox: 40, oy: 350, turn: 20 }, { s: 0.55, ox: 60, oy: 310, turn: 75 }, { s: 0.4, ox: 100, oy: 300, turn: 0 }].forEach((to) => {
      const u = { x: 210, y: 480 }; const place = (v) => { const T = turnView(v.turn, size); return { T, p: { x: v.ox + T.pad.x + u.x * v.s, y: v.oy + T.pad.y - u.y * v.s } }; };
      const a = place(from); const b = place(to); const c = run(carryTo(from, to, size), a.p); near(a.T.toWin(c.x, c.y), b.T.toWin(b.p.x, b.p.y));
    });
    expect(carryTo({ s: 1, ox: 5, oy: 6 }, { s: 1, ox: 9, oy: 4 }, size)).toBe('translate(4px,-2px)'); // (as it was before there was a turn)
  });
  it('keeps the place between two fingers under them', () => {
    const v = { s: 0.4, ox: 100, oy: 300, turn: 10 }; const mid = { x: 500, y: 120 }; const at = turnView(10, size).toView(mid.x, mid.y); const to = turnedAt(v, 50, at, { x: 520, y: 140 }, size);
    const T = turnView(50, size); const back = T.toView(520, 140); near({ x: (back.x - to.ox) / 0.4, y: (back.y - to.oy) / 0.4 }, { x: (at.x - v.ox) / 0.4, y: (at.y - v.oy) / 0.4 });
  });
  it('a pinch that turns a little does not turn the page; a clear twist does, without a jump, and lies down at a quarter', () => {
    let t = twist(null, 10, 0); [12, 18, 6, 22].forEach((a) => { t = twist(t, a, 0); }); expect(t.turn).toBe(0);
    t = twist(t, 26, 0); expect(Math.abs(t.turn)).toBeLessThanOrEqual(3); t = twist(t, 54, 0); expect(t.turn).toBeCloseTo(30); t = twist(t, 112, 0); expect(t.turn).toBe(90);
    let c = twist(null, 0, 0, 40); c = twist(c, 60, 0, 40); expect(c.turn).toBe(0); // (fingers close together say little of an angle)
    let r = twist(null, 175, 0); r = twist(r, -165, 0); r = twist(r, -145, 0); expect(r.turn).toBeCloseTo(26); // over the half turn
  });
  it('the hand round the middle, steps, and quarters', () => {
    const m = { x: size.w / 2, y: size.h / 2 }; expect(spun(0, { x: m.x + 100, y: m.y }, { x: m.x, y: m.y + 100 }, size)).toBe(90); expect(spun(0, { x: m.x + 100, y: m.y }, { x: m.x + 100, y: m.y + 60 }, size, 15)).toBe(30);
    expect(settled(88)).toBe(90); expect(settled(80)).toBe(80); expect(stepTurn(0, 1)).toBe(15); expect(stepTurn(20, 1)).toBe(30); expect(stepTurn(20, -1)).toBe(15); expect(stepTurn(-170, -1)).toBe(180); expect(wholeTurn(-180)).toBe(180); expect(wholeTurn(405)).toBe(45);
  });
  it('arrows and cursors go by the screen', () => {
    expect(arrowOn([1, 0], 0)).toEqual([1, 0]); expect(arrowOn([0, -1], 90)).toEqual([1, 0]); expect(arrowOn([1, 0], 90)).toEqual([0, 1]); expect(arrowOn([1, 0], 180)).toEqual([-1, 0]); expect(arrowOn([1, 0], -90)).toEqual([0, -1]); expect(arrowOn([1, 0], 30)).toEqual([1, 0]);
    expect(cursorOn('ns-resize', 90)).toBe('ew-resize'); expect(cursorOn('ns-resize', 45)).toBe('nesw-resize'); expect(cursorOn('alias', 45)).toBe('alias');
  });
  it('a name stands inside the window where its line leaves it', () => {
    const p = nameSpot({ x: -500, y: 100 }, { x: 900, y: 100 }, size); near(p, { x: 6, y: 100 }); expect(nameSpot({ x: -500, y: -40 }, { x: 900, y: -40 }, size)).toBe(null); near(nameSpot({ x: 50, y: 900 }, { x: 50, y: -900 }, size), { x: 50, y: 14 });
  });
  it('knows the scripts that stand upright', () => {
    expect(standsUpright('ᠮᠣᠩᠭᠣᠯ', null)).toBe(true); expect(standsUpright('/?', { name: 'uni1820', unicodes: [0x1820] })).toBe(true); expect(standsUpright('/?', { name: 'uni1820.init', unicodes: [] })).toBe(true);
    expect(standsUpright('/?', { name: 'n', unicodes: [0x6E] })).toBe(false); expect(standsUpright('Hamburg', { name: 'uni1820', unicodes: [0x1820] })).toBe(false); expect(standsUpright('', null)).toBe(false);
  });
});
