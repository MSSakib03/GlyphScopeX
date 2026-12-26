import { describe, it, expect } from 'vitest';
import { BRUSH_SET, brushById, cleanRecord, readBrush } from '../src/fontlab/engine/brushSet.js';
import { isSimple, paintNib, stampSpans, strokeHulls } from '../src/fontlab/engine/strokeOutline.js';
import { asLines, signedArea } from '../src/fontlab/engine/outline.js';
import { LINES, STEADY, compare, edgeLength, hand, pointsIn, polysOf, pressed } from './brush2-lines.js';

// Every brush of the set on every line: a stem, a bar, an S, a circle, the bowl of ব, and a long
// shaky S as a hand draws it. What comes out must be an outline one can ship: closed, not crossing
// itself, wound the right way, no slivers, the nib's own shape (measured against what the nib
// covers), found without falling back to the hull join, with few points, quickly.

const ALL = { ...LINES, hand: hand(420) }; const STILL = { ...STEADY, hand: 39 }; const NAMES = Object.keys(ALL);
const paint = (b, name, size = 80, more = {}) => { const line = more.line || ALL[name]; return paintNib(line, size, readBrush(b), { raw: line, steadyBy: STILL[name] ?? 0, ...more }).parts; };
const contours = (parts) => parts.flatMap(p => p.contours || []);
/** A brush whose ink is meant to differ from what the whole nib covers: a hollow line, stamps, a chipped edge, parted hairs. */
const special = (b) => !!(b.hollow || b.stamp != null || b.rough || b.hairs);
const across = (cs, at, level = true) => { const xs = []; cs.forEach((c) => { const l = asLines(c); l.forEach((a, i) => { const b = l[(i + 1) % l.length]; const [u0, u1, v0, v1] = level ? [a.y, b.y, a.x, b.x] : [a.x, b.x, a.y, b.y]; if ((u0 - at) * (u1 - at) < 0) xs.push(v0 + ((at - u0) / (u1 - u0)) * (v1 - v0)); }); }); return xs.length ? Math.max(...xs) - Math.min(...xs) : 0; };
const areaOf = (c) => signedArea(asLines(c));
const shipshape = (parts) => {
  contours(parts).forEach((c) => {
    expect(c.length).toBeGreaterThanOrEqual(3);
    expect(c.filter(p => p.on).length).toBeGreaterThanOrEqual(2);
    c.forEach((p) => { expect(Number.isFinite(p.x)).toBe(true); expect(Number.isFinite(p.y)).toBe(true); expect(Number.isInteger(p.x) && Number.isInteger(p.y)).toBe(true); });
    // never three points off the curve in a row, never two points on one spot
    c.forEach((p, i) => { const q = c[(i + 1) % c.length]; const r = c[(i + 2) % c.length]; expect(!p.on && !q.on && !r.on).toBe(false); if (p.on && q.on) expect(p.x === q.x && p.y === q.y).toBe(false); });
    expect(isSimple(asLines(c))).toBe(true);
    expect(Math.abs(areaOf(c))).toBeGreaterThanOrEqual(4);
  });
  parts.forEach(p => (p.hulls || []).forEach(h => h.forEach((q) => { expect(Number.isFinite(q.x)).toBe(true); expect(Number.isFinite(q.y)).toBe(true); })));
};

describe('every brush of the set on every line', () => {
  const table = []; const times = [];

  it.each(BRUSH_SET.map(b => b.id))('%s: a sound outline on all six lines, with no fallback', (id) => {
    const b = brushById(id); const row = [id.padEnd(13)];
    NAMES.forEach((name) => {
      paint(b, name); let best = Infinity; let parts;
      for (let k = 0; k < 3; k++) { const t = performance.now(); parts = paint(b, name); best = Math.min(best, performance.now() - t); }
      expect(parts.length).toBeGreaterThan(0);
      expect(parts.map(p => p.why || '').join('')).toBe(''); // (the reason, when a part had to be joined from hulls)
      expect(parts.every(p => p.contours?.length)).toBe(true);
      shipshape(parts);
      // the outer edge runs clockwise (y up), holes the other way
      const cs = contours(parts); const big = cs.reduce((m, c) => (Math.abs(areaOf(c)) > Math.abs(areaOf(m)) ? c : m), cs[0]);
      expect(areaOf(big)).toBeLessThan(0);
      expect(cs.reduce((s, c) => s + areaOf(c), 0)).toBeLessThan(0);
      times.push(best); row.push(`${name} ${String(pointsIn(cs)).padStart(3)}p ${best.toFixed(1).padStart(5)}ms`);
    });
    table.push(row.join(' | '));
  });

  it.each(BRUSH_SET.filter(b => !special(b)).map(b => b.id))('%s: inks what its nib covers', (id) => {
    const b = brushById(id); const rec = readBrush(b);
    NAMES.forEach((name) => {
      const line = ALL[name]; const mine = polysOf(contours(paint(b, name))); const truth = strokeHulls(line, 80, rec, { raw: line, steadyBy: STILL[name] });
      const got = compare(mine, truth);
      // within 1.5 % of the area, or within what whole units cost (half a unit along the edge)
      expect(Math.abs(got.area) < 0.015 || Math.abs(got.area) * got.ink < 0.6 * edgeLength(truth)).toBe(true);
      // the edges lie about a unit apart at most, on average
      expect(got.off).toBeLessThan(1.2);
    });
  });

  it('paints quickly and prints what it made', () => {
    console.log(`points and time for each brush at size 80\n${table.join('\n')}`);
    const sorted = [...times].sort((a, c) => a - c);
    expect(sorted.length).toBe(BRUSH_SET.length * NAMES.length);
    expect(sorted[Math.floor(sorted.length / 2)]).toBeLessThan(25);
    expect(sorted[sorted.length - 1]).toBeLessThan(250);
  });

  it('needs few points for plain strokes', () => {
    const n = (id, name) => pointsIn(contours(paint(brushById(id), name)));
    // a flat edge on a straight line: its four corners, or six where the line's ends show both ends of the edge
    ['kufic', 'technical', 'ribbon'].forEach((id) => { expect(n(id, 'stem')).toBe(4); expect(n(id, 'bar')).toBe(4); });
    // (a stencil's stem is two such pieces with a bridge between them: tests/extras-stencil.test.js)
    expect(n('stencil', 'stem')).toBe(8); expect(n('stencil', 'bar')).toBe(8);
    ['bangla-reed', 'deva-reed', 'broad', 'italic', 'uncial', 'blackletter'].forEach((id) => { expect(n(id, 'stem')).toBe(6); expect(n(id, 'bar')).toBe(6); });
    expect(n('round', 'stem')).toBeLessThanOrEqual(14); expect(n('round', 'circle')).toBeLessThanOrEqual(24);
    expect(n('marker', 'stem')).toBeLessThanOrEqual(16); expect(n('ruling', 'stem')).toBeLessThanOrEqual(22); expect(n('brush', 'stem')).toBeLessThanOrEqual(28);
    expect(n('bangla-reed', 'ess')).toBeLessThanOrEqual(46); expect(n('bangla-reed', 'bowl')).toBeLessThanOrEqual(82);
    // the whole set on the five lines, against what it needed when this was written (a few more would be a step back)
    const total = BRUSH_SET.filter(b => !special(b)).reduce((s, b) => s + Object.keys(LINES).reduce((t, name) => t + pointsIn(contours(paint(b, name))), 0), 0);
    expect(total).toBeLessThan(TOTAL_POINTS * 1.04);
  });

  // other sizes too: a hairline, a text weight, a bold, a poster
  const fell = [];
  it.each([30, 50, 110, 140])('holds at size %i', (size) => {
    BRUSH_SET.forEach(b => NAMES.forEach((name) => {
      const parts = paint(b, name, size);
      expect(parts.length).toBeGreaterThan(0);
      shipshape(parts);
      parts.forEach((p) => { if (!p.contours) { expect(p.hulls.length).toBeGreaterThan(0); fell.push(`${b.id} ${name} ${size}: ${p.why}`); } });
    }));
  });
  it('hardly ever needs the hull join at those sizes', () => {
    // it is still there for the stroke that cannot be walked; it should be a rare thing
    if (fell.length) console.log(`joined from hulls: ${fell.join('; ')}`);
    expect(fell.length, fell.join('; ')).toBeLessThanOrEqual(3);
  });
});

describe('the reed pens of Bangla and Devanagari', () => {
  // the nib runs along its own edge on these curves: the case the engine was made for
  it.each(['bangla-reed', 'deva-reed'])('%s walks every curve at every size, with no fallback', (id) => {
    const b = brushById(id); const rec = readBrush(b);
    [40, 60, 80, 100, 120].forEach(size => ['ess', 'circle', 'bowl', 'hand'].forEach((name) => {
      const line = ALL[name]; const parts = paint(b, name, size);
      expect(parts.map(p => p.why || '').join(''), `${name} at ${size}`).toBe('');
      shipshape(parts);
      const got = compare(polysOf(contours(parts)), strokeHulls(line, size, rec, { raw: line, steadyBy: STILL[name] }));
      expect(Math.abs(got.area), `${name} at ${size}`).toBeLessThan(0.02);
      expect(got.off, `${name} at ${size}`).toBeLessThan(1.2);
    }));
  });

  it('turned to any angle, they still walk the S and the bowl', () => {
    [100, 115, 125, 135, 150, 165].forEach((angle) => {
      const b = cleanRecord({ ...brushById('bangla-reed'), nib: { ...brushById('bangla-reed').nib, angle } });
      ['ess', 'bowl', 'circle'].forEach((name) => { const parts = paint(b, name); expect(parts.map(p => p.why || '').join(''), `${name} at ${angle}°`).toBe(''); shipshape(parts); });
    });
  });

  it('a headline is as heavy as the brush says when it has a weight of its own', () => {
    const reed = brushById('bangla-reed'); const lined = cleanRecord({ ...reed, matra: 0.5 });
    const plain = across(contours(paint(reed, 'bar')), 400.3, false); const held = across(contours(paint(lined, 'bar')), 400.3, false);
    expect(plain).toBeGreaterThan(55); expect(Math.abs(held - 40)).toBeLessThan(1.6);
    // only a level straight stroke is a headline: the stem stays as the nib makes it
    expect(across(contours(paint(lined, 'stem')), 400.3)).toBeCloseTo(across(contours(paint(reed, 'stem')), 400.3), 5);
    shipshape(paint(lined, 'bar'));
  });
});

describe('what the parts of a brush do', () => {
  it('a pointed pen swells going down and leaves a hairline across', () => {
    const b = brushById('pointed');
    const down = across(contours(paint(b, 'stem')), 400.3); const level = across(contours(paint(b, 'bar')), 400.3, false);
    expect(down).toBeGreaterThan(level * 4); expect(level).toBeGreaterThanOrEqual(b.least * 80 - 1);
    // with a pressure pen the weight of a downstroke follows the hand (light at both ends of this one, firm in its middle)
    const line = pressed(LINES.stem); const cs = contours(paint(b, 'stem', 80, { line }));
    expect(across(cs, 400.3)).toBeGreaterThan(across(cs, 640.3) * 1.3); expect(across(cs, 400.3)).toBeGreaterThan(across(cs, 160.3) * 1.3);
  });

  it('never gets thinner than its least width', () => {
    const b = cleanRecord({ id: 't', nib: { shape: 'ellipse', thinness: 1 }, moves: [{ from: 'pressure', to: 'size', curve: { x0: 0, x1: 1, y0: 0, y1: 1, ease: 'line' } }], least: 0.1 });
    const line = LINES.stem.map(p => ({ ...p, p: 0.001 })); const parts = paint(b, 'stem', 80, { line });
    shipshape(parts);
    expect(across(contours(parts), 400.3)).toBeGreaterThanOrEqual(0.1 * 80 - 1.05);
    expect(across(contours(parts), 400.3)).toBeLessThan(0.1 * 80 + 3);
  });

  it('stamps end on a whole stamp', () => {
    ['stem', 'bar', 'ess', 'bowl'].forEach((name) => {
      const dots = contours(paint(brushById('dotted'), name)).map(c => Math.abs(areaOf(c))); const mid = [...dots].sort((a, c) => a - c)[Math.floor(dots.length / 2)];
      expect(dots.length).toBeGreaterThan(4); dots.forEach(a => expect(Math.abs(a / mid - 1)).toBeLessThan(0.03));
      const dashes = contours(paint(brushById('dashed'), name)).map(c => Math.abs(areaOf(c))); const usual = [...dashes].sort((a, c) => a - c)[Math.floor(dashes.length / 2)];
      expect(dashes.length).toBeGreaterThan(1); dashes.forEach(a => expect(a).toBeGreaterThan(usual * 0.6));
    });
    // the first dot and the last sit on the ends of the line
    const cs = contours(paint(brushById('dotted'), 'stem')); const ys = cs.map(c => c.reduce((s, p) => s + p.y, 0) / c.length);
    expect(Math.abs(Math.max(...ys) - 700)).toBeLessThan(3); expect(Math.abs(Math.min(...ys) - 100)).toBeLessThan(3);
  });

  it('a hollow line is its edge only, a stencil line has its bridges', () => {
    const tube = contours(paint(brushById('tube'), 'stem'));
    expect(tube.some(c => areaOf(c) > 0)).toBe(true); // (a hole)
    expect(Math.abs(tube.reduce((s, c) => s + areaOf(c), 0))).toBeLessThan(80 * 600 * 0.8);
    // round a closed line the tube is two rings, one inside the other: about 150 and about 110 units across at this size
    const rings = contours(paint(brushById('tube'), 'circle'));
    expect(rings.length).toBe(4); expect(rings.filter(c => areaOf(c) > 0).length).toBe(2);
    const ink = (cs) => Math.abs(cs.reduce((s, c) => s + areaOf(c), 0)); const full = ink(contours(paint(brushById('technical'), 'circle')));
    expect(ink(rings)).toBeGreaterThan(full * 0.25); expect(ink(rings)).toBeLessThan(full * 0.55);
    const stencil = paint(brushById('stencil'), 'circle'); shipshape(stencil);
  });

  it('gives the same points at two widths on a straight stroke, so that weights can be blended', () => {
    ['kufic', 'broad', 'bangla-reed', 'deva-reed', 'round', 'technical', 'pointed', 'slant'].forEach(id => ['stem', 'bar'].forEach((name) => {
      // (points on the curve and off it, in order; where the contour begins is free)
      const shapes = [60, 80, 100].map(size => contours(paint(brushById(id), name, size)).map(c => c.map(p => (p.on ? 'o' : '.')).join('')));
      [shapes[1], shapes[2]].forEach((s) => { expect(s.length, `${id} ${name}`).toBe(shapes[0].length); s.forEach((c, k) => { expect(c.length, `${id} ${name}`).toBe(shapes[0][k].length); expect((shapes[0][k] + shapes[0][k]).includes(c), `${id} ${name}`).toBe(true); }); });
    }));
  });

  it('paints a dot for a tap and nothing for no line', () => {
    BRUSH_SET.forEach((b) => {
      const dot = paintNib([{ x: 300, y: 300, t: 0 }], 80, readBrush(b), { raw: [{ x: 300, y: 300, t: 0 }] }).parts;
      shipshape(dot);
      expect(paintNib([], 80, readBrush(b), { raw: [] }).parts).toEqual([]);
      expect(paintNib(LINES.stem, 0, readBrush(b), { raw: LINES.stem }).parts).toEqual([]);
    });
    expect(contours(paintNib([{ x: 300, y: 300, t: 0 }], 80, readBrush(brushById('round')), { raw: [] }).parts)).toHaveLength(1);
  });
});

// what the judged brushes needed on the five lines when this was written
const TOTAL_POINTS = 6659;

describe('a line that ends where it began', () => {
  it('carries its dots and dashes evenly round, none lying on another where the ends meet', () => {
    // an open line: the first piece at its start, the last at its end; a closed one: as many gaps as pieces
    expect(stampSpans(1000, 100, 0, 1.5)).toEqual([[0, 0], [250, 250], [500, 500], [750, 750], [1000, 1000]]);
    expect(stampSpans(1000, 100, 0, 1.5, true)).toEqual([[0, 0], [250, 250], [500, 500], [750, 750]]);
    expect(stampSpans(1200, 100, 2, 1, true)).toEqual([[0, 200], [300, 500], [600, 800], [900, 1100]]);
    // (where a piece's weight lies)
    const middle = (c) => { const l = asLines(c); let a = 0; let x = 0; let y = 0; l.forEach((p, i) => { const q = l[(i + 1) % l.length]; const w = p.x * q.y - q.x * p.y; a += w; x += (p.x + q.x) * w; y += (p.y + q.y) * w; }); return { x: x / (3 * a), y: y / (3 * a) }; };
    ['dotted', 'dashed', 'stitches'].forEach((id) => {
      const at = contours(paint(brushById(id), 'circle')).map(middle);
      expect(at.length, id).toBeGreaterThan(3);
      // each piece's middle is as far from the next as any other: no pair where the line closes
      const gaps = at.map((p, i) => Math.hypot(p.x - at[(i + 1) % at.length].x, p.y - at[(i + 1) % at.length].y));
      expect(Math.max(...gaps) - Math.min(...gaps), id).toBeLessThan(6);
    });
  });

  it('leaves no slit where two straight ends meet', () => {
    // the flare pen, the technical pen, the ribbon: their ends are cut straight, and on a closed line they lie on each other
    ['flare', 'technical', 'ribbon', 'kufic'].forEach((id) => {
      [60, 80, 140].forEach((size) => {
        const cs = contours(paint(brushById(id), 'circle', size));
        expect(cs.length, `${id} ${size}`).toBe(2);
        // a ring: an outside and a hole, and no point of the outside dips to the middle of the stroke where the ends meet
        const [out, hole] = areaOf(cs[0]) < 0 ? cs : [cs[1], cs[0]]; expect(areaOf(out)).toBeLessThan(0); expect(areaOf(hole)).toBeGreaterThan(0);
        if (id !== 'kufic') out.forEach((p) => { expect(Math.hypot(p.x - 400, p.y - 400), `${id} ${size}`).toBeGreaterThan(220 + size * 0.3); });
      });
    });
  });
});

describe('a pen with corners that lifts to a point', () => {
  // As the nib shrinks, each of its corners goes a way of its own: the stroke's edge is the corner that has the whole nib on its other side.
  // (Seen on the contact sheet: the folded pen's stem had lost a wedge of ink beside its point.)
  const edges = (polys, y) => { let lo = Infinity; let hi = -Infinity; polys.forEach((l) => { l.forEach((a, i) => { const b = l[(i + 1) % l.length]; if ((a.y - y) * (b.y - y) < 0) { const x = a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x); lo = Math.min(lo, x); hi = Math.max(hi, x); } }); }); return [lo, hi]; };
  it.each(['folded', 'nastaliq', 'thuluth', 'reed', 'blackletter'])('%s: the end of a stem is as wide as the nib made it, row by row', (id) => {
    [60, 80, 120].forEach((size) => {
      const rec = readBrush(brushById(id)); const o = { raw: LINES.stem, steadyBy: 0 };
      const got = contours(paintNib(LINES.stem, size, rec, o).parts).map(asLines); const truth = strokeHulls(LINES.stem, size, rec, o);
      for (let y = 100.3 + size * 0.5; y < 100 + size * 2.5; y += size / 8) {
        const [a0, a1] = edges(got, y); const [b0, b1] = edges(truth, y);
        // (measured along the row, across an edge that slants: the fit's tolerance and whole units make up to two units of it; the lost wedge was six)
        expect(Math.abs(a0 - b0), `${id} ${size} left at ${y}`).toBeLessThan(2.3); expect(Math.abs(a1 - b1), `${id} ${size} right at ${y}`).toBeLessThan(2.3);
      }
    });
  });
});
