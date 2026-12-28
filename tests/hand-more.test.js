import { describe, it, expect, beforeAll } from 'vitest';
import { AIDS, isRaw, setRaw } from '../src/fontlab/engine/aids';
import { fingerMoves, HANDS, penSeen, sawPen } from '../src/studio/hands';
import { brushById, forgetBarrel, handOf, knowsBarrel, paintStroke } from '../src/fontlab/engine/brushes';
import { exactBounds } from '../src/fontlab/engine/outline';
import { forBarrel, withPenWay } from '../src/studio/brushList';
import { DOT_NIBS, dotNib, nibLines } from '../src/studio/strokeWidth';
import { MANY_POINTS, pointsOf } from '../src/studio/brushMore';
import { loadPathOps } from '../src/fontlab/engine/pathops';

const box = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k) }; };
describe('a pen that was used here', () => {
  it('is remembered on the device for a month, and forgotten when asked', () => {
    const store = box(); const day = 864e5; const at = 1e12; sawPen(null); expect(penSeen(at, store)).toBe(false);
    sawPen(true, at, store); sawPen(null); expect(penSeen(at + day, store)).toBe(true); expect(fingerMoves(HANDS)).toBe(true);
    sawPen(null); expect(penSeen(at + 40 * day, store)).toBe(false); sawPen(true, at, store); sawPen(false, at, store); sawPen(null); expect(penSeen(at, store)).toBe(false); sawPen(false);
  });
});
describe('the barrel of a pen', () => {
  const pen = (o) => ({ pointerType: 'pen', pressure: 0.5, timeStamp: 1, tiltX: 0, tiltY: 0, twist: 0, ...o });
  it('turns the flat tip once it is known to tell; a pen that always says 0 changes nothing', () => {
    forgetBarrel(); expect(handOf(pen()).turn).toBeUndefined(); expect(handOf(pen({ tiltX: 30 })).turn).toBe(90);
    // the nib lies at its own angle where the pen first touches, whatever the barrel says there, and turns with it from then on
    expect(handOf(pen({ twist: 30, type: 'pointermove', buttons: 0 }), 40).turn).toBe(40); expect(handOf(pen({ twist: 200, type: 'pointerdown', buttons: 1 }), 40).turn).toBe(40);
    expect(handOf(pen({ twist: 230, tiltX: 30, buttons: 1 }), 40).turn).toBe(10); expect(handOf(pen({ twist: 170 }), 40).turn).toBe(70); expect(handOf(pen({ twist: 200 }), 20).turn).toBe(20); expect(handOf(pen({ twist: 0 }), 0).turn).toBe(-160);
    expect(knowsBarrel()).toBe(true); expect(handOf({ pointerType: 'mouse', pressure: 0.5 }).turn).toBeUndefined(); forgetBarrel(); expect(knowsBarrel()).toBe(false);
  });
  it('is followed by every flat nib that keeps its angle, and by no other', () => {
    const at = (b, turn) => { const pts = Array.from({ length: 30 }, (_, i) => ({ x: i * 10, y: 0, t: i * 8, turn })); const bx = exactBounds(paintStroke(pts, 80, b, { steadyBy: 0 })); return bx.yMax - bx.yMin; };
    const broad = brushById('broad'); const held = forBarrel(broad, true);
    expect(forBarrel(broad, false)).toBe(broad); expect(Math.abs(at(broad, 90) - at(broad, 0))).toBeLessThan(1); // (without such a pen as before)
    expect(at(held, 90)).toBeGreaterThan(at(held, 0) + 40); expect(at(held, undefined)).toBeCloseTo(at(broad, undefined), 0); // upright edge: a thick level stroke; a mouse: its set angle
    const line = withPenWay(broad, 'line'); expect(forBarrel(line, true)).toBe(line); const round = { ...broad, nib: { ...broad.nib, shape: 'ellipse', thinness: 1 } }; expect(forBarrel(round, true)).toBe(round);
  });
});
describe('one switch for what is done to a line', () => {
  it('turns all of it off, and brings back what was set', () => {
    const aids = { ...AIDS, tidy: 'gentle', follow: false }; const tab = { brushSteady: 6 }; expect(isRaw(aids, tab)).toBe(false); const on = setRaw(true, aids, tab); const a2 = { ...aids, ...on.aids }; const t2 = { ...tab, ...on.tab };
    expect(isRaw(a2, t2)).toBe(true); const off = setRaw(false, a2, t2); expect({ ...a2, ...off.aids }).toEqual(aids); expect({ ...t2, ...off.tab }).toMatchObject({ brushSteady: 6, brushStraight: true });
  });
});
describe('the nib at one dot, and how it is held', () => {
  const line = Array.from({ length: 30 }, (_, i) => [i * 10, 0, null, i * 8, null]);
  const of = (id) => ({ id: 's', kind: 'stroke', line, size: 80, brush: brushById(id) });
  it('the first brushes show it too', () => { const l = nibLines({ ...of('broad'), brush: { id: 'old', name: 'Old', thin: 14, angle: 30, edge: 10, turn: 'stay' } }, 40); expect(l.length).toBeGreaterThan(4); expect((Math.atan2(l[1].y2 - l[1].y1, l[1].x2 - l[1].x1) * 180) / Math.PI).toBeCloseTo(30, 3); });
  it('named kinds set a size, a thickness or an angle', () => { const it0 = of('broad'); if (!it0.brush) throw new Error('no such brush'); expect(DOT_NIBS.every(([id]) => Object.keys(dotNib(it0, id)).length === 1)).toBe(true); expect(dotNib(it0, 'heavy').size).toBeGreaterThan(80); expect(dotNib(it0, 'slanted')).toEqual({ angle: 30 }); expect(dotNib(it0, 'none')).toBe(null); });
  it('a flat nib is shown by short lines at its angle, a round one by none', () => {
    const l = nibLines(of('broad'), 40); expect(l.length).toBeGreaterThan(4); const angle = (q) => ((Math.atan2(q.y2 - q.y1, q.x2 - q.x1) * 180) / Math.PI + 180) % 180; const want = ((of('broad').brush.nib.angle % 180) + 180) % 180; l.forEach(q => expect(Math.abs(angle(q) - want)).toBeLessThan(12));
    expect(nibLines(of('technical'), 40)).toEqual([]);
  });
});
describe('many points, said beforehand', () => {
  beforeAll(() => loadPathOps());
  it('a plain brush makes few, a rough one many', () => { const b = brushById('broad'); expect(pointsOf(b, 80, 1000)).toBeLessThan(MANY_POINTS); expect(pointsOf({ ...b, rough: 0.8 }, 80, 1000)).toBeGreaterThan(MANY_POINTS); });
});
