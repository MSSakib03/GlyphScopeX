// What the kits of the styles brought to the brushes: serifs a stroke sets by itself, an edge as ink leaves it, filled shapes, and which brush
// is in hand for which script.
import * as opentype from 'opentype.js';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { loadPathOps, removeOverlaps } from '../src/fontlab/engine/pathops';
import { paintStroke, BRUSH_SET } from '../src/fontlab/engine/brushes';
import { cleanRecord } from '../src/fontlab/engine/brushSet';
import { cleanSerif, serifAmong, serifFor, serifsOf } from '../src/fontlab/engine/serifEnds';
import { inkEdge, seedOf } from '../src/fontlab/engine/inkEdge';
import HEIGHTS from '../src/data/modelHeights.json';
import { kitForStroke } from '../src/studio/kitNow';
import { kitBrush, kitOf } from '../src/fontlab/engine/styleKits';
import { brushAsMade, brushKey } from '../src/studio/brushList';
import { withSerif, withWorn } from '../src/studio/brushMore';
import { forLetter, brushInHand, kitLeads, kitUnits, noteBrush, openKit } from '../src/studio/kitHand';
import { compileProject, openProject, resolveContours } from '../src/fontlab/engine/project';
import { addGlyph } from '../src/fontlab/engine/edits';
import { makeStyle } from '../src/fontlab/engine/family';
import { addMaster, glyphMasterStatus } from '../src/fontlab/engine/masters';
import { withEffects } from '../src/fontlab/engine/effectShapes';
import { makeTestFontBuffer } from './fixture';

const line = (x0, y0, x1, y1, n = 20) => Array.from({ length: n + 1 }, (_, i) => ({ x: x0 + ((x1 - x0) * i) / n, y: y0 + ((y1 - y0) * i) / n }));
const box = (cs) => { const l = cs.flat(); return [Math.min(...l.map(p => p.x)), Math.min(...l.map(p => p.y)), Math.max(...l.map(p => p.x)), Math.max(...l.map(p => p.y))]; };
const nib = { shape: 'ellipse', thinness: 1, angle: 0 };
const pen = (o) => cleanRecord({ id: 'x', name: 'x', version: 2, nib, ends: { entry: { kind: 'flat' }, exit: { kind: 'flat' } }, ...o });
const flat = (l) => l.map(p => [p.x, p.y]); // (as the lines of a letter are kept)
const SLAB = { style: 'slab', reach: 1, thick: 0.5, head: 'both', foot: 'both' };
const stem = line(200, 600, 200, 0); const bar = line(0, 300, 500, 300);
const painted = (l, b, size = 100) => removeOverlaps(paintStroke(l, size, b, {}));

beforeAll(() => loadPathOps());

describe('serifs a stroke sets by itself', () => {
  it('a stem gets a head and a foot as wide as asked, and a level stroke none', () => {
    const [x0, , x1] = box(painted(stem, pen({ serif: SLAB }))); expect(x0).toBeCloseTo(50, -1); expect(x1).toBeCloseTo(350, -1);
    const [, y0, , y1] = box(painted(bar, pen({ serif: SLAB }))); expect(y1 - y0).toBeLessThan(106);
  });
  it('a ring has none', () => { const ring = Array.from({ length: 49 }, (_, i) => ({ x: 300 + 200 * Math.cos((i * Math.PI) / 24), y: 300 + 200 * Math.sin((i * Math.PI) / 24) })); expect(serifsOf(ring, cleanSerif(SLAB), () => 100, { size: 100 }).feet).toEqual([]); });
  it('an end that stands inside another stroke has none: the arch of an n where it leaves the stem', () => {
    const brush = pen({ serif: SLAB }); const a = { id: 1, kind: 'stroke', line: flat(stem), size: 100, brush }; const b = { id: 2, kind: 'stroke', line: flat([...line(200, 350, 210, 420, 4), ...line(230, 480, 380, 500, 6), ...line(450, 400, 450, 0, 10)]), size: 100, brush };
    expect(serifAmong(b, [a, b]).serif.bare).toEqual([true, false]);
  });
  it('small letters and capitals have their own: both sides on an H, the left at the head of an n', () => {
    const s = cleanSerif({ ...SLAB, letter: true, low: 'left' }); expect(serifFor(s, 'H').head).toBe('both'); expect(serifFor(s, 'n').head).toBe('left'); expect(serifFor(cleanSerif({ ...SLAB, letter: true }), 'n').head).toBe('flag');
  });
  it('the brushes of the set have neither serifs nor a worn edge, so what was drawn stays as it was', () => { BRUSH_SET.forEach((b) => { expect(b.serif, b.id).toBeUndefined(); expect(b.worn, b.id).toBeUndefined(); expect(b.filled, b.id).toBeFalsy(); }); });
});

describe('the edge as ink leaves it', () => {
  const clean = () => painted(stem, pen({})); const o = (seed) => ({ amount: 9, grain: 50, fill: 20, soft: 15, seed });
  it('is the same each time, another one for another seed, and stays near the clean edge', () => {
    const a = inkEdge(clean(), o(seedOf(110))); expect(inkEdge(clean(), o(seedOf(110)))).toEqual(a); expect(inkEdge(clean(), o(seedOf(111)))).not.toEqual(a);
    const p = box(clean()); const q = box(a); p.forEach((v, i) => expect(Math.abs(v - q[i])).toBeLessThan(24));
  });
  it('takes no more points than its waves need: under three for each wave', () => { const n = inkEdge(clean(), o(1)).flat().filter(p => p.on).length; expect(n).toBeGreaterThan(10); expect(n).toBeLessThan((3 * 1400) / 50); });
  it('a worn brush paints so too, the same each time', () => { const b = pen({ worn: { amount: 0.1, grain: 0.5, fill: 0.4, soft: 0.3 } }); expect(painted(stem, b)).toEqual(painted(stem, b)); expect(painted(stem, b)).not.toEqual(painted(stem, pen({}))); });
});

it('a filled pen closes the curve it is given and fills it', () => { const arc = Array.from({ length: 25 }, (_, i) => ({ x: 300 - 200 * Math.sin((i * Math.PI) / 24), y: 300 + 200 * Math.cos((i * Math.PI) / 24) })); const cs = painted(arc, pen({ filled: true }), 20); expect(cs).toHaveLength(1); });

describe('the settings of a brush', () => {
  it('serifs and a worn edge are put on and taken off any brush, and a kit’s brush can be put back', () => {
    const b = withSerif(pen({}), { style: 'bracket' }); expect(b.serif).toMatchObject({ style: 'bracket', letter: true }); expect(withSerif(b, { reach: 1.2 }).serif).toMatchObject({ style: 'bracket', reach: 1.2 }); expect(withSerif(b, { style: '' }).serif).toBeUndefined();
    expect(withWorn(b, 0.1).worn.amount).toBe(0.1); expect(withWorn(withWorn(b, 0.1), 0).worn).toBeUndefined();
    const k = kitOf('Latn', 'serif')[0].brush; expect(kitBrush(k.id)).toBe(k); expect(brushKey(brushAsMade(withWorn(k, 0.1)))).toBe(brushKey(k)); expect(kitBrush('kit-Latn-nothing-main')).toBeNull();
  });
});

describe('the brush in hand', () => {
  const font = (latn, deva = 'sans') => ({ upm: 1000, os2: { sxHeight: 500, sCapHeight: 700 }, glyphs: [], design: { settings: { scripts: ['Latn', 'Deva'], types: { Latn: latn, Deva: deva } } } });
  const n = { name: 'n', unicodes: [0x6E], contours: [], components: [] };
  beforeEach(() => { try { localStorage.clear(); } catch { /* none here */ } });
  it('is the kit’s, of the style of the letter’s script, and follows a change of style', () => {
    openKit('a', true); expect(brushInHand({}, font('serif'), n).brush.id).toBe('kit-Latn-serif-main'); expect(brushInHand({}, font('sans'), n).brush.id).toBe('kit-Latn-sans-main');
  });
  it('is never taken from one who chose another by hand, also when the style changes', () => {
    openKit('b', true); const own = BRUSH_SET[0]; noteBrush({}, { brushTip: own, brush: 50 }, font('serif'), n); expect(brushInHand({}, font('serif'), n)).toMatchObject({ size: 50 }); expect(brushInHand({}, font('sans'), n).brush.id).toBe(own.id);
  });
  it('a pressed step belongs to its style: with another style that one’s kit leads', () => { openKit('c', true); const s = kitOf('Latn', 'serif')[1]; noteBrush({}, { brushTip: s.brush, brush: 30 }, font('serif'), n); expect(brushInHand({}, font('serif'), n).brush.id).toBe(s.brush.id); expect(brushInHand({}, font('modern'), n).brush.id).toBe('kit-Latn-modern-main'); });
  it('an older font keeps the brush it was drawn with until its style is chosen anew', () => { openKit('d', false); const own = BRUSH_SET[2]; expect(brushInHand({ brushTip: own, brush: 60 }, font('serif'), n).brush.id).toBe(own.id); kitLeads(); expect(brushInHand({}, font('serif'), n).brush.id).toBe('kit-Latn-serif-main'); });
  it('is offered for a stroke that is drawn as well: pressing a pen writes that stroke with it, with the serifs of a small letter', () => {
    const p = font('serif'); const told = []; const kit = kitForStroke({ project: p, g: n, item: { id: 1, brush: BRUSH_SET[0], size: 40 }, onChange: q => told.push(q), t: (s) => s });
    expect(kit.steps.map(s => s.id)).toEqual(kitOf('Latn', 'serif').filter(s => s.brush).map(s => s.id)); expect(kit.steps.some(s => s.on)).toBe(false);
    kit.steps[0].press(); expect(told[0].brush.id).toBe(kitOf('Latn', 'serif')[0].brush.id); expect(told[0].brush).toEqual(forLetter(kitOf('Latn', 'serif')[0].brush, n)); expect(told[0].brush).not.toEqual(forLetter(kitOf('Latn', 'serif')[0].brush, { ...n, unicodes: [0x48] })); expect(told[0].size).toBeGreaterThan(40);
  });
  it('goes on with the letters in its width until one sets it: wider for a capital where the style has it so', () => {
    openKit('e', true); const H = { ...n, name: 'H', unicodes: [0x48] }; const p = font('oldbook'); const s = kitOf('Latn', 'oldbook')[0]; const small = brushInHand({}, p, n).size; const big = brushInHand({}, p, H).size; const [x, cap] = HEIGHTS.Latn.oldbook; expect(big / small).toBeCloseTo((s.caps * 700 * x) / (500 * cap), 1);
    noteBrush({}, { brushTip: s.brush, brush: small }, p, n); expect(brushInHand({}, p, H).size).toBe(big); noteBrush({}, { brush: 77 }, p, n); expect(brushInHand({}, p, H).size).toBe(77);
  });
  it('is as wide as the pale letter’s stems: the x-height of the font against that of the model', () => { const p = font('serif'); expect(kitUnits(0.08, p, 'Latn', { id: 'serif' })).toBe(Math.round((0.08 * 500) / 0.405)); });
});

describe('a bold made from letters with serifs and worn edges', () => {
  it('stands in the font as it was drawn, and made heavier for another master it keeps every point, so the two go into one variable font', async () => {
    let p = await openProject(makeTestFontBuffer(), { parseCff: (b) => opentype.parse(b) }); const glyphs = [];
    for (const style of ['serif', 'letterpress', 'typewriter']) { const { brush, size } = kitOf('Latn', style)[0]; const b = { ...brush, serif: serifFor(brush.serif, 'n') }; const S = size * 1000; const items = [{ id: 1, line: flat(line(100, 430, 100, 0)) }, { id: 2, line: flat([...line(105, 300, 150, 400, 5), ...line(200, 440, 290, 440, 5), ...line(340, 380, 340, 0, 15)]) }].map(x => ({ ...x, kind: 'stroke', size: S, brush: b })); const cs = removeOverlaps(items.flatMap(it => paintStroke(it.line.map(([x, y]) => ({ x, y })), S, serifAmong(it, items), {}))); p = addGlyph(p, { name: `n.${style}`, advance: 460, contours: cs }); glyphs.push(p.glyphs.length - 1); }
    let q = addMaster(p, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', default: 400 } }).project;
    q = { ...q, glyphs: q.glyphs.map((g, i) => { if (!glyphs.includes(i)) return g; const contours = withEffects(g.contours, { weight: 24 }, { same: true }); expect(contours.length, g.name).toBe(g.contours.length); return { ...g, meta: { ...g.meta, masters: { ...g.meta?.masters, Bold: { contours, advance: 490 } } } }; }) };
    glyphs.forEach((g) => { expect(glyphMasterStatus(q, g), p.glyphs[g].name).toEqual({ Bold: 'same' }); });
    const bold = (await makeStyle(p, { weight: 700, italic: false })).project; glyphs.forEach((g) => { const wide = (c) => { const [x0, , x1] = box(c); return x1 - x0; }; expect(wide(bold.glyphs[g].contours), p.glyphs[g].name).toBeGreaterThan(wide(p.glyphs[g].contours)); });
    const again = await openProject(compileProject(p), { parseCff: (b) => opentype.parse(b) }); glyphs.forEach((g) => { const at = again.glyphs.findIndex(x => x.name === p.glyphs[g].name); expect(at, p.glyphs[g].name).toBeGreaterThan(0); expect(resolveContours(again, at).length).toBe(p.glyphs[g].contours.length); });
  });
});

describe('a style of one width', () => {
  it('the first letter drawn keeps the width of the others, where a letter of another font is given sides of its own', async () => {
    const { createFont, makeMonospaced, METRIC_PRESETS } = await import('../src/fontlab/engine/newFont'); const { proposeSides } = await import('../src/fontlab/engine/sidesAfterStroke');
    const box = [[120, 0], [120, 500], [200, 500], [200, 0]].map(([x, y]) => ({ x, y, on: true }));
    const drawn = (p) => { const at = p.glyphs.findIndex(g => g.unicodes.includes(0x6E)); return [{ ...p, glyphs: p.glyphs.map((g, i) => (i === at ? { ...g, contours: [box] } : g)) }, at]; };
    const opentype = await import('opentype.js');
    const plain = await createFont({ family: 'A', metrics: METRIC_PRESETS.latin, cps: Array.from({ length: 94 }, (_, i) => 0x21 + i), opentype });
    expect(proposeSides(...drawn(plain))).not.toBeNull(); expect(proposeSides(...drawn(makeMonospaced(plain, 600)))).toBeNull();
  });
});
