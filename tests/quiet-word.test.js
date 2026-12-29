import { describe, expect, it } from 'vitest';
import { oddPen, quietWord } from '../src/fontlab/engine/quietWord';
import { oddPlaces } from '../src/fontlab/engine/oddOnes';

const box = (x0, y0, x1, y1, lean = 0) => [[x0, y0], [x0 + lean, y1], [x1 + lean, y1], [x1, y0]].map(([x, y]) => ({ x, y, on: true }));
const round = (cx, lo, hi, rx) => { const k = 0.5523; const cy = (lo + hi) / 2; const ry = (hi - lo) / 2; const P = (x, y, on = true) => ({ x, y, on, ...(on ? {} : { cubic: true }) }); return [P(cx, hi), P(cx + rx * k, hi, false), P(cx + rx, cy + ry * k, false), P(cx + rx, cy), P(cx + rx, cy - ry * k, false), P(cx + rx * k, lo, false), P(cx, lo), P(cx - rx * k, lo, false), P(cx - rx, cy - ry * k, false), P(cx - rx, cy), P(cx - rx, cy + ry * k, false), P(cx - rx * k, hi, false)]; };
const font = (first) => ({ upm: 1000, os2: {}, post: { italicAngle: 0 }, raw: {}, design: {}, glyphs: [{ name: 'x', unicodes: [105], advance: 300, ...first }, ...[...'lhnmrku'].map((ch, i) => ({ name: ch, unicodes: [ch.codePointAt(0)], advance: 300, contours: [box(50, 0, 130, i % 2 ? 500 : 700)] })), ...[...'oecs'].map(ch => ({ name: ch, unicodes: [ch.codePointAt(0)], advance: 500, contours: [round(250, -10, 510, 200)] }))] });
const say = (contours, more = {}) => quietWord(font({ contours, ...more }), 0);

describe('one quiet word about a letter that does not agree with the others', () => {
  it('is silent about a letter like the others, and where there is nothing to measure by', () => {
    expect(say([box(50, 0, 130, 500)])).toBe(null); expect(say([])).toBe(null);
    expect(quietWord({ ...font({ contours: [box(50, 0, 137, 500)] }), glyphs: font({ contours: [box(50, 0, 137, 500)] }).glyphs.slice(0, 3) }, 0)).toBe(null);
    expect(say([box(50, 0, 137, 500)], { unicodes: [0x31] })).toBe(null); // (a figure is no letter)
  });
  it('says a stem a little off, a flat and a round end a little off, and a stem that leans', () => {
    expect(say([box(50, 0, 137, 500)])).toMatchObject({ kind: 'stem', label: 'Stem {n} thicker than the others', vars: { n: 7 } });
    expect(say([box(50, 0, 74 + 50, 500)])).toMatchObject({ label: 'Stem {n} thinner than the others', vars: { n: 6 } });
    expect(say([box(50, 6, 130, 500)])).toMatchObject({ kind: 'height', label: 'Flat foot {n} short of the others', vars: { n: 6 } });
    expect(say([round(250, -10, 502, 200)])).toMatchObject({ kind: 'round', label: 'Round top {n} short of the others', vars: { n: 8 } });
    expect(say([box(50, 0, 130, 500, 20)])).toMatchObject({ kind: 'lean', vars: { n: 2.3, side: 'right' } });
  });
  it('takes a clear difference for meant, and what another letter does as well', () => {
    expect(say([box(50, 0, 250, 500)])).toBe(null); expect(say([box(50, 0, 130, 540)])).toBe(null);
    const p = font({ contours: [box(50, 0, 137, 500)] }); p.glyphs[3] = { ...p.glyphs[3], contours: [box(50, 0, 137, 500)] }; expect(quietWord(p, 0)).toBe(null);
    expect(oddPlaces(p, 0, p.glyphs[0].contours).filter(q => q.kind === 'stem')).toEqual([]); // (nor is it marked as a weak spot)
  });
  it('says when the pen is held another way than in the other letters', () => {
    const pen = (angle) => ({ design: undefined, meta: { live: [{ id: 'a', kind: 'stroke', brush: { nib: { shape: 'rect', thinness: 0.2, angle } } }] } });
    const p = font({ contours: [box(50, 0, 130, 500)], ...pen(45) }); p.glyphs = p.glyphs.map((g, i) => (i ? { ...g, ...pen(30) } : g));
    expect(oddPen(p, 0)).toEqual({ deg: 45, usual: 30 }); expect(quietWord(p, 0)).toMatchObject({ kind: 'pen', vars: { n: 45, m: 30 } }); expect(oddPen(p, 1)).toBe(null);
  });
});
