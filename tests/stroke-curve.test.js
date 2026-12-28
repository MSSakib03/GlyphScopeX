import { describe, it, expect } from 'vitest';
import { curlHandles, curveOf, pullCurl } from '../src/studio/strokeCurve';
import { strokeKnots } from '../src/fontlab/engine/live';

const arch = Array.from({ length: 41 }, (_, i) => { const a = Math.PI * (1 - i / 40); return [300 + 200 * Math.cos(a), 200 * Math.sin(a), 0.5, i * 8, null]; });
const item = { id: 's', kind: 'stroke', line: arch, size: 60, brush: {} };
const top = (it) => { const ks = strokeKnots(it); const k = ks.reduce((b, q, i) => (q.y > ks[b].y ? i : b), 0); return { ks, k }; };

describe('the handles of a stroke’s own line', () => {
  it('are read off the line: a curve is found again from its places', () => {
    const c = [[0, 0], [100, 300], [300, 300], [400, 0]]; const l = Array.from({ length: 60 }, (_, i) => { const t = i / 59; const u = 1 - t; return [0, 1].map(k => u ** 3 * c[0][k] + 3 * u * u * t * c[1][k] + 3 * u * t * t * c[2][k] + t ** 3 * c[3][k]); });
    const got = curveOf(l); got.forEach((p, i) => expect(Math.hypot(p[0] - c[i][0], p[1] - c[i][1])).toBeLessThan(5)); expect(curveOf([[0, 0], [30, 60]])[1]).toEqual([10, 20]);
  });
  it('stand at both sides of a dot within the line, at one side of an end', () => {
    const { ks, k } = top(item); expect(curlHandles(item, ks, k).map(h => h.side)).toEqual([-1, 1]); expect(curlHandles(item, ks, 0).map(h => h.side)).toEqual([1]); expect(curlHandles(item, ks, ks.length - 1).map(h => h.side)).toEqual([-1]);
  });
  it('pulled, one bends its stretch and the other turns with it; the dots and what lies further off stay', () => {
    const { ks, k } = top(item); const h = curlHandles(item, ks, k).find(q => q.side === 1); const { item: next, i } = pullCurl(item, ks, k, 1, h.x, h.y + 60); const z = next.line[i];
    expect([z[0], z[1]]).toEqual([arch[ks[k].i][0], arch[ks[k].i][1]]); expect(next.line[0]).toEqual(arch[0]); expect(next.line.at(-1)).toEqual(arch.at(-1)); expect(next.bends).toContain(i);
    const ks2 = strokeKnots(next); expect(next.curled.length).toBe(2); next.curled.forEach(([a, z]) => expect(ks2.some(q => q.i > a && q.i < z)).toBe(false)); const both = curlHandles(next, ks2, ks2.findIndex(q => q.i === i)); expect(both).toHaveLength(2); expect(Math.hypot(both[1].x - h.x, both[1].y - h.y - 60)).toBeLessThan(3);
    const [a, b] = both.map(q => Math.atan2(q.y - z[1], q.x - z[0])); expect(Math.abs(Math.abs(a - b) - Math.PI)).toBeLessThan(0.2); expect(Math.max(...next.line.map(p => p[1]))).toBeGreaterThan(205);
  });
  it('with a corner asked for, the other side stays as the hand drew it', () => {
    const { ks, k } = top(item); const h = curlHandles(item, ks, k).find(q => q.side === 1); const { item: next, i } = pullCurl(item, ks, k, 1, h.x, h.y + 60, { corner: true }); expect(next.line.slice(0, i + 1)).toEqual(arch.slice(0, ks[k].i + 1));
  });
  it('a line of two places can be bent too, and what the pen said is carried along', () => {
    const two = { ...item, line: [[0, 0, 0.2, 0, null], [0, 400, 0.8, 90, null]] }; const ks = strokeKnots(two); const { item: next } = pullCurl(two, ks, 0, 1, 80, 130); expect(next.line.length).toBeGreaterThan(15); expect(Math.max(...next.line.map(p => p[0]))).toBeGreaterThan(20); expect(next.line[8][2]).toBeCloseTo(0.5, 1);
  });
});
