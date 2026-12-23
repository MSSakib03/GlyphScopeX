import { describe, it, expect } from 'vitest';
import { outlineProblems, fixOutline } from '../src/fontlab/engine/outlineChecks.js';

const on = (x, y) => ({ x, y, on: true });
const off = (x, y) => ({ x, y, on: false });
const kinds = (c) => outlineProblems(c).map(p => p.kind);

describe('outline checks', () => {
  it('finds nothing in a clean square', () => {
    expect(outlineProblems([[on(0, 0), on(0, 100), on(100, 100), on(100, 0)]])).toEqual([]);
  });

  it('finds a line that leans slightly and straightens it', () => {
    const c = [[on(0, 0), on(0, 100), on(200, 103), on(200, 0)]];
    expect(kinds(c)).toContain('straight');
    const fixed = fixOutline(c, 'straight');
    expect(kinds(fixed)).not.toContain('straight');
    expect(fixed[0][1].y).toBe(fixed[0][2].y);
  });

  it('finds points too close and merges them', () => {
    const c = [[on(0, 0), on(0, 100), on(1, 100), on(100, 100), on(100, 0)]];
    expect(kinds(c)).toContain('close');
    const fixed = fixOutline(c, 'close');
    expect(kinds(fixed)).not.toContain('close');
    expect(fixed[0].length).toBe(4);
  });

  it('finds a curve that is really a line and makes it one', () => {
    const c = [[on(0, 0), off(0, 50), on(0, 100), on(100, 100), on(100, 0)]];
    expect(kinds(c)).toContain('flat');
    const fixed = fixOutline(c, 'flat');
    expect(fixed[0].every(p => p.on)).toBe(true);
  });

  it('leaves a short piece of a round curve alone', () => {
    // the handle is only half a unit from the chord, but the chord is 16 units long
    expect(kinds([[on(0, 0), on(0, 100), off(8, 100.5), on(16, 100), on(100, 60), on(100, 0)]])).not.toContain('flat');
  });

  it('measures a TrueType curve whole, not by its pieces', () => {
    // four handles in a row: each piece is nearly straight, the curve is not
    const bow = [on(0, 0), off(20, 2), off(60, 8), off(100, 8), off(140, 2), on(160, 0), on(160, -200), on(0, -200)];
    expect(kinds([bow])).not.toContain('flat');
    const line = [on(0, 0), off(20, 0), off(60, 0), off(100, 0), off(140, 0), on(160, 0), on(160, -200), on(0, -200)];
    expect(kinds([line]).filter(k => k === 'flat')).toHaveLength(1);
    expect(fixOutline([line], 'flat')[0]).toHaveLength(4);
  });

  it('finds a missing extreme and adds it', () => {
    // a bowl whose top is between two points
    const c = [[on(0, 0), off(0, 200), on(100, 100), on(100, 0)]];
    expect(kinds(c)).toContain('extrema');
    const fixed = fixOutline(c, 'extrema');
    expect(kinds(fixed)).not.toContain('extrema');
    expect(fixed[0].length).toBeGreaterThan(c[0].length);
  });

  it('finds a slight kink at a smooth point and lines the handles up', () => {
    const c = [[on(0, 0), off(0, 100), on(100, 200), off(200, 202), on(300, 100), on(300, 0)]];
    // handles at (0,100)→(100,200) and (100,200)→(200,202): not a kink, a corner; make one that nearly lines up
    const k = [[on(0, 0), off(0, 100), on(100, 200), off(200, 297), on(300, 100), on(300, 0)]];
    expect(kinds(c)).not.toContain('kink');
    expect(kinds(k)).toContain('kink');
    expect(kinds(fixOutline(k, 'kink'))).not.toContain('kink');
  });

  it('finds tiny contours and removes them', () => {
    const c = [[on(0, 0), on(0, 100), on(100, 100), on(100, 0)], [on(500, 500), on(501, 501), on(502, 500)]];
    expect(kinds(c)).toContain('tiny');
    expect(fixOutline(c, 'tiny').length).toBe(1);
  });

  it('skips kinds that are turned off', () => {
    const c = [[on(0, 0), on(0, 100), on(200, 103), on(200, 0)]];
    expect(outlineProblems(c, new Set(['straight']))).toEqual([]);
  });

  it('returns the same contours when there is nothing to fix', () => {
    const c = [[on(0, 0), on(0, 100), on(100, 100), on(100, 0)]];
    expect(fixOutline(c, 'straight')).toBe(c);
  });
});
