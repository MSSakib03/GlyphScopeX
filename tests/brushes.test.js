import { describe, it, expect, beforeAll } from 'vitest';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { exactBounds } from '../src/fontlab/engine/outline.js';
import { inkSpans } from '../src/fontlab/engine/stems.js';
import { BRUSHES, cleanBrush, paintStroke, brushPreview, saveOwnBrush, listOwnBrushes, removeOwnBrush, keepBrush, lastBrush } from '../src/fontlab/engine/brushes.js';

const by = (id, more = {}) => ({ ...BRUSHES.find(b => b.id === id), ...more });
const curve = Array.from({ length: 80 }, (_, i) => ({ x: 100 + i * 7, y: 350 + 200 * Math.sin(i / 11), p: 0.2 + 0.7 * Math.sin((i / 79) * Math.PI), t: i * 12 }));
const down = Array.from({ length: 31 }, (_, i) => ({ x: 300, y: 700 - i * 20 }));
const across = Array.from({ length: 31 }, (_, i) => ({ x: 100 + i * 20, y: 300 }));
const widthAt = (cs, axis, at) => { const s = inkSpans(cs, axis, at); return s.length ? s[0][1] - s[0][0] : 0; };

describe('calligraphy brushes', () => {
  beforeAll(() => loadPathOps());

  it('paints every brush as one shape with few points, quickly', () => {
    BRUSHES.forEach((b) => {
      const t = performance.now(); const out = paintStroke(curve, 90, b, { raw: curve, steadyBy: 10 });
      expect(out.length, b.id).toBe(1);
      expect(out[0].length, b.id).toBeLessThan(b.rough ? 420 : 110);
      expect(performance.now() - t, b.id).toBeLessThan(1500);
      const box = exactBounds(out); expect(box.xMax - box.xMin, b.id).toBeGreaterThan(520);
      expect(brushPreview(curve, 90, b, { raw: curve })).toMatch(/^M.*Z$/);
    });
  });
  it('a broad pen and a reed pen are heavy in different directions', () => {
    const thick = (id) => [widthAt(paintStroke(down, 100, by(id)), 'x', 400), widthAt(paintStroke(across, 100, by(id)), 'y', 400)];
    const [bd, ba] = thick('broad'); const [rd, ra] = thick('reed');
    expect(bd).toBeGreaterThan(ba * 1.3); expect(ra).toBeGreaterThan(rd * 1.3);
  });
  it('pressing harder paints wider, and sensitivity 0 ignores it', () => {
    const soft = down.map(q => ({ ...q, p: 0.15 })); const hard = down.map(q => ({ ...q, p: 0.95 }));
    const w = (raw, more) => widthAt(paintStroke(down, 100, by('round', more), { raw }), 'x', 400);
    expect(w(hard, { pressure: 100 })).toBeGreaterThan(w(soft, { pressure: 100 }) * 2);
    expect(w(soft, { pressure: 0 })).toBe(w(hard, { pressure: 0 }));
    // a mouse has no pressure: the stroke keeps its size
    expect(w(down, { pressure: 100 })).toBeGreaterThan(90);
    expect(w(soft, { pressure: 100, feel: -80 })).toBeGreaterThan(w(soft, { pressure: 100, feel: 80 }));
  });
  it('tapers the ends, swells going down, and gives sharp corners at edge 0', () => {
    const t = paintStroke(down, 100, by('round', { end: 100 }));
    expect(widthAt(t, 'x', 120)).toBeLessThan(widthAt(t, 'x', 600) * 0.6);
    const up = widthAt(paintStroke(across, 100, by('pointed', { start: 0, end: 0 })), 'y', 400); const dn = widthAt(paintStroke(down, 100, by('pointed', { start: 0, end: 0 })), 'x', 400);
    expect(dn).toBeGreaterThan(up * 4);
    expect(paintStroke([{ x: 0, y: 0 }], 100, by('ribbon'))[0]).toHaveLength(4);
  });
  it('makes a broken brush whole, and keeps brushes of one’s own', () => {
    expect(cleanBrush({ thin: 'x', angle: 400, turn: 'odd' })).toMatchObject({ thin: 100, angle: 90, turn: 'stay' });
    const m = new Map(); const store = { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
    saveOwnBrush('My qalam', by('reed', { angle: 70 }), store); saveOwnBrush('My qalam', by('reed', { angle: 55 }), store);
    expect(listOwnBrushes(store)).toHaveLength(1); expect(listOwnBrushes(store)[0]).toMatchObject({ name: 'My qalam', angle: 55 });
    keepBrush(by('brush'), 0.1, store); expect(lastBrush(store)).toMatchObject({ size: 0.1, brush: { id: 'brush' } });
    expect(removeOwnBrush('own-my qalam', store)).toEqual([]);
    m.set('gsx-brushes', '{bad'); expect(listOwnBrushes(store)).toEqual([]);
  });
});
