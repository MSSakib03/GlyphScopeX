// D22: a stroke that comes back to where it began closes without a seam.
import { beforeAll, describe, expect, it } from 'vitest';
import { closeRing, isRing } from '../src/fontlab/engine/closeRing';
import { drawPiece, strokePiece } from '../src/fontlab/engine/live';
import { modelled, modelLine } from '../src/fontlab/engine/modelLine';
import { loadPathOps } from '../src/fontlab/engine/pathops';
import { brushById } from '../src/fontlab/engine/brushes';
import { readyStroke, ringsClose } from '../src/studio/brushLine';

/** A hand's round: `turns` of it, its radius growing by `drift` on the way. */
const round = (turns, drift, n = 90, from = -90) => Array.from({ length: n }, (_, i) => { const a = (from * Math.PI) / 180 - (i / (n - 1)) * Math.PI * 2 * turns; const r = 135 + 4 * Math.sin(i * 2.1) + 2 * Math.sin(i * 3.7) + (drift * i) / (n - 1); return { x: 300 + r * Math.cos(a), y: 300 + r * Math.sin(a) }; });
beforeAll(async () => { await loadPathOps(); });

describe('a ring drawn by hand', () => {
  it.each([[1, 0], [1.03, 6], [0.97, -8]])('%s turns, %s off: two smooth closed lines, no corner', (turns, drift) => {
    [-90, 0, 45, 135].forEach((from) => { const id = 'round';
      const line = closeRing(round(turns, drift, 90, from), 80, 39); expect(isRing(line)).toBe(true);
      const out = drawPiece({ glyphs: [] }, strokePiece({ line: modelled(line), raw: line, size: 80, brush: brushById(id), steadyBy: 25, tolerance: 3 }), null);
      expect(out).toHaveLength(2); expect(out.flat().filter(p => p.on && !p.smooth)).toHaveLength(0);
    });
  });
  it('is steadied across its seam and stays closed', () => { const line = modelLine(closeRing(round(1, 0), 80, 39), 25); expect(isRing(line)).toBe(true); line.forEach(p => expect(Math.abs(Math.hypot(p.x - 300, p.y - 300) - 135)).toBeLessThan(6)); });
  it('leaves what is no ring as it is', () => {
    const c = round(0.7, 0); expect(closeRing(c, 80, 39)).toBe(c);
    const spiral = round(1, 90); expect(closeRing(spiral, 80, 39)).toBe(spiral);
    const back = Array.from({ length: 60 }, (_, i) => ({ x: i < 30 ? i * 12 : (59 - i) * 12, y: 100 })); expect(closeRing(back, 40, 20)).toBe(back);
  });
  it('closes only when asked, and not for ends with a shape of their own', () => { expect(isRing(readyStroke(round(1, 0), 0.5))).toBe(false); expect(isRing(readyStroke(round(1, 0), 0.5, { size: 80 }))).toBe(true); expect(ringsClose(brushById('round'))).toBe(true); expect(ringsClose(brushById('ball'))).toBe(false); });
});
