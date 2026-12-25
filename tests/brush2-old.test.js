import { describe, it, expect, beforeAll } from 'vitest';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { BRUSHES, cleanBrush, paintStroke, paintStrokeNew, paintStrokeOld, paintsNew } from '../src/fontlab/engine/brushes.js';
import { isSimple } from '../src/fontlab/engine/strokeOutline.js';
import { asLines } from '../src/fontlab/engine/outline.js';
import { LINES, STEADY, inkArea, pointsIn, pressed } from './brush2-lines.js';

// The brushes of the first engine, painted by the second. A brush goes over to the second engine
// only when that costs nothing: on each of the five lines the same area (within 1.5 %) and never
// more points. This file measures that, holds the switch to it, and keeps what is already won.

const NAMES = Object.keys(LINES);
/** Both engines on one line, as a pressure pen draws it. */
const both = (b, name) => { const line = pressed(LINES[name]); const o = { raw: line, steadyBy: STEADY[name] }; return { was: paintStrokeOld(line, 80, b, o), now: paintStrokeNew(line, 80, b, o) }; };
/** A chipped edge is cut by chance in each engine: its area cannot be held to a percent and a half. */
const smooth = BRUSHES.filter(b => !b.rough);

describe('the brushes of the first engine in the second', () => {
  beforeAll(() => loadPathOps());
  const rows = []; const passes = new Map();

  it.each(BRUSHES.map(b => b.id))('%s: measured against the first engine', (id) => {
    const b = cleanBrush(BRUSHES.find(x => x.id === id)); let ok = true;
    NAMES.forEach((name) => {
      const { was, now } = both(b, name); const area = inkArea(now) / inkArea(was) - 1; const more = pointsIn(now) - pointsIn(was);
      // whatever the count, what the second engine makes is an outline one can ship
      expect(now.length).toBeGreaterThan(0);
      now.forEach((c) => { expect(c.every(p => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true); expect(isSimple(asLines(c))).toBe(true); });
      if (Math.abs(area) > 0.015 || more > 0) ok = false;
      rows.push(`${id.padEnd(8)} ${name.padEnd(6)} points ${String(pointsIn(was)).padStart(4)} -> ${String(pointsIn(now)).padStart(4)}   area ${(area * 100).toFixed(2).padStart(6)} %${Math.abs(area) > 0.015 ? '  AREA' : ''}${more > 0 ? '  MORE' : ''}`);
    });
    passes.set(id, ok);
  });

  it('switches a brush over only when it passed on all five lines', () => {
    console.log(`first engine -> second engine, size 80\n${rows.join('\n')}\npass on all five lines: ${[...passes].filter(([, ok]) => ok).map(([id]) => id).join(', ') || 'none yet'}`);
    BRUSHES.forEach((x) => { const b = cleanBrush(x); if (paintsNew(b)) expect(passes.get(b.id), `${b.id} is painted by the second engine`).toBe(true); });
    // and `paintStroke` goes where the switch says
    const b = cleanBrush(BRUSHES[2]); const line = pressed(LINES.ess); const o = { raw: line, steadyBy: STEADY.ess };
    expect(paintStroke(line, 80, b, o)).toEqual(paintsNew(b) ? paintStrokeNew(line, 80, b, o) : paintStrokeOld(line, 80, b, o));
  });

  it('inks the same area as the first engine with every smooth brush', () => {
    smooth.forEach((x) => {
      const b = cleanBrush(x);
      NAMES.forEach((name) => {
        const { was, now } = both(b, name); const area = inkArea(now) / inkArea(was) - 1;
        // (a hairline bar of the pointed pen is a few units thick: whole units are percents of it; the brushes that taper differ a little in their tips)
        const loose = b.id === 'pointed' && name === 'bar' ? 0.12 : b.pressure ? 0.025 : 0.015;
        expect(Math.abs(area), `${b.id} ${name}`).toBeLessThan(loose);
      });
    });
  });

  it('already needs fewer points where the first engine needed most: on the S', () => {
    smooth.forEach((x) => { const b = cleanBrush(x); const { was, now } = both(b, 'ess'); expect(pointsIn(now), b.id).toBeLessThanOrEqual(pointsIn(was)); });
    // and on the five lines together for the round, slanted and broad pens, the pointed pen, the ink brush and the marker
    ['round', 'slant', 'broad', 'pointed', 'brush', 'marker'].forEach((id) => {
      const b = cleanBrush(BRUSHES.find(x => x.id === id)); let was = 0; let now = 0;
      NAMES.forEach((name) => { const got = both(b, name); was += pointsIn(got.was); now += pointsIn(got.now); });
      expect(now, id).toBeLessThanOrEqual(was);
    });
    // never more on a straight stroke with a pen that has no taper
    ['round', 'slant', 'broad', 'ribbon'].forEach(id => ['stem', 'bar'].forEach((name) => { const got = both(cleanBrush(BRUSHES.find(x => x.id === id)), name); expect(pointsIn(got.now), `${id} ${name}`).toBeLessThanOrEqual(pointsIn(got.was)); }));
  });

  it('paints the rough brushes with far fewer points', () => {
    BRUSHES.filter(b => b.rough).forEach((x) => { const b = cleanBrush(x); NAMES.forEach((name) => { const { was, now } = both(b, name); expect(pointsIn(now), `${b.id} ${name}`).toBeLessThan(pointsIn(was) * 0.8); expect(Math.abs(inkArea(now) / inkArea(was) - 1), `${b.id} ${name}`).toBeLessThan(0.12); }); });
  });
});
