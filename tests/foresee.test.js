import { describe, expect, it } from 'vitest';
import { comingShape, lookAgainIn, waitingAids } from '../src/fontlab/engine/foresee';
import { AIDS, lineFor } from '../src/fontlab/engine/aids';

const plain = (pts) => ({ straight: false, pts });
const round = Array.from({ length: 80 }, (_, i) => ({ x: 300 + 200 * Math.cos(i / 79 * 2 * Math.PI) + (i % 3), y: 300 + 200 * Math.sin(i / 79 * 2 * Math.PI) }));
const nearlyUp = Array.from({ length: 30 }, (_, i) => ({ x: 100 + i * 0.6, y: i * 20 }));
const as = (pts, aids) => comingShape(lineFor(pts, { aids: { ...AIDS, ...aids }, width: 60, lifted: true, plain }), { ...AIDS, ...aids });

describe('what an aid is about to do, said before it does it', () => {
  it('names the aids that wait when a stroke begins, and is silent when none is on', () => {
    expect(waitingAids(AIDS, 'brush')).toBe(null);
    expect(waitingAids({ ...AIDS, tidy: 'gentle' }, 'brush')).toEqual(['Tidy shapes']);
    expect(waitingAids({ ...AIDS, tidy: 'exact', square: 'both' }, 'pencil')).toEqual(['Tidy shapes', 'Upright and level']);
    expect(waitingAids({ ...AIDS, steps: true, tidy: 'exact' }, 'brush')).toEqual(['Steps of 15°']);
    expect(waitingAids({ ...AIDS, steps: true }, 'pencil')).toBe(null); // the steps are the Brush's
    expect(waitingAids({ ...AIDS, tidy: 'exact' }, 'eraser')).toBe(null);
  });
  it('says the shape the lift will make, the same one the lift makes', () => {
    expect(as(round, { tidy: 'gentle' })).toMatch(/Circle|Ellipse/);
    expect(as(nearlyUp, { square: 'stems' })).toBe('Upright line');
    expect(as(nearlyUp.map(p => ({ x: p.y, y: p.x })), { square: 'level' })).toBe('Level line');
    expect(as(nearlyUp, { tidy: 'gentle' })).toMatch(/line/i);
  });
  it('is silent when the line stays as it is drawn, and on a ruler, which speaks for itself', () => {
    expect(as(round, {})).toBe(null);
    expect(comingShape({ on: { length: 10 }, straight: true, pts: nearlyUp })).toBe(null);
  });
  it('looks seldom, and more seldom on a slow machine', () => {
    expect(lookAgainIn(1)).toBe(120); expect(lookAgainIn(12)).toBe(300); expect(lookAgainIn(500)).toBe(1000);
  });
});
