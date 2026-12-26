// A traced outline in its glyph: the sides proposed for it, and the layer it goes into.
import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { createFont } from '../src/fontlab/engine/newFont.js';
import { layersOf, addLayer, onGlyph, setLayer } from '../src/fontlab/engine/layers';
import { strokePiece, livePieces } from '../src/fontlab/engine/live';
import { putTraced, addTraced, sidesFor } from '../src/studio/tracedGlyph';

const box = (x1, y1, x2, y2) => [{ x: x1, y: y1, on: true }, { x: x1, y: y2, on: true }, { x: x2, y: y2, on: true }, { x: x2, y: y1, on: true }];
const font = (text) => createFont({ family: 'T', metrics: { ascender: 800, descender: -200, lineGap: 0, xHeight: 500, capHeight: 700 }, cps: [...text].map(c => c.codePointAt(0)), opentype });
const of = (p, ch) => p.glyphs.findIndex(g => !g.removed && g.unicodes.includes(ch.codePointAt(0)));
const xs = (g) => g.contours.flat().map(q => q.x);

describe('the sides of a traced letter', () => {
  it('are the ones proposed, never 0', async () => {
    const p = await font('ab'); const a = of(p, 'a');
    expect(sidesFor(p, 0x61, { lsb: 31.4, rsb: 44.6 })).toEqual({ lsb: 31, rsb: 45 });
    expect(sidesFor(p, 0x61, { lsb: 0, rsb: 0.2 })).toEqual({ lsb: 60, rsb: 60 }); // nothing usable was proposed: the script's usual sides
    expect(sidesFor(p, 0x61, null)).toEqual({ lsb: 60, rsb: 60 });
    const q = putTraced(p, a, [box(200, 0, 500, 500)], { cp: 0x61, added: true, sides: { lsb: 40, rsb: 70 } });
    expect(Math.min(...xs(q.glyphs[a]))).toBe(40); expect(q.glyphs[a].advance).toBe(40 + 300 + 70);
    const usual = putTraced(p, a, [box(200, 0, 500, 500)], { cp: 0x61, added: true });
    expect(Math.min(...xs(usual.glyphs[a]))).toBe(60); expect(usual.glyphs[a].advance).toBe(420);
  });

  it('are none where a headline joins its neighbours, and on the side cut out of a joined word', async () => {
    const p = await font('কa');
    expect(sidesFor(p, 0x995, { lsb: 30, rsb: 30 })).toEqual({ lsb: 0, rsb: 0 });
    expect(sidesFor(p, 0x61, { lsb: 0, rsb: 25, touch: [true, false] })).toEqual({ lsb: 0, rsb: 25 });
  });
});

describe('a traced outline added to a letter', () => {
  it('goes into an empty letter with its sides', async () => {
    const p = await font('ab'); const a = of(p, 'a');
    const q = addTraced(p, a, [box(300, 0, 600, 500)], { sides: { lsb: 50, rsb: 50 } });
    expect(q.glyphs[a].contours).toHaveLength(1); expect(Math.min(...xs(q.glyphs[a]))).toBe(50); expect(q.glyphs[a].advance).toBe(400);
  });

  it('leaves the width of a letter that is drawn already', async () => {
    let p = await font('ab'); const a = of(p, 'a');
    p = addTraced(p, a, [box(300, 0, 600, 500)], {}); const advance = p.glyphs[a].advance;
    const q = addTraced(p, a, [box(700, 0, 800, 500)], {});
    expect(q.glyphs[a].contours).toHaveLength(2); expect(q.glyphs[a].advance).toBe(advance); expect(Math.max(...xs(q.glyphs[a]))).toBe(800); // where it was traced
  });

  it('makes a new layer called Traced when asked, and the first layer keeps its own', async () => {
    let p = await font('ab'); const a = of(p, 'a');
    p = addTraced(p, a, [box(60, 0, 300, 500)], {});
    const q = addTraced(p, a, [box(100, 100, 200, 200)], { into: 'new' });
    const layers = layersOf(q.glyphs[a]).filter(l => l.kind === 'ink');
    expect(layers.map(l => l.name).sort()).toEqual(['Drawing', 'Traced']);
    const traced = layers.find(l => l.name === 'Traced'); expect(traced.end - traced.start).toBe(1); expect(q.glyphs[a].contours).toHaveLength(2);
  });

  it('goes into the layer in hand of a letter with layers, and not into one that is locked', async () => {
    let p = await font('ab'); const a = of(p, 'a');
    p = addTraced(p, a, [box(60, 0, 300, 500)], {});
    p = onGlyph(p, a, g => addLayer(g, { kind: 'ink', name: 'Top' }));
    const top = layersOf(p.glyphs[a]).find(l => l.name === 'Top');
    const q = addTraced(p, a, [box(100, 100, 200, 200)], { hand: top.id });
    const now = layersOf(q.glyphs[a]).find(l => l.name === 'Top'); expect(now.end - now.start).toBe(1);
    const locked = onGlyph(p, a, g => setLayer(g, top.id, { lock: true }));
    expect(addTraced(locked, a, [box(100, 100, 200, 200)], { hand: top.id })).toBe(locked);
  });

  it('takes the place of what is drawn when asked, with new sides', async () => {
    let p = await font('ab'); const a = of(p, 'a');
    p = addTraced(p, a, [box(60, 0, 300, 500)], {});
    const q = addTraced(p, a, [box(400, 0, 500, 500)], { into: 'replace', sides: { lsb: 30, rsb: 30 } });
    expect(q.glyphs[a].contours).toHaveLength(1); expect(Math.min(...xs(q.glyphs[a]))).toBe(30); expect(q.glyphs[a].advance).toBe(160);
  });

  it('keeps the strokes of a centre-line trace live beside the outline', async () => {
    const p = await font('ab'); const a = of(p, 'a');
    const item = strokePiece({ line: [{ x: 100, y: 0 }, { x: 100, y: 500 }], size: 60, brush: { kind: 'round' } }); const band = [box(70, 0, 130, 500)];
    const q = addTraced(p, a, band, { pieces: [{ item, band }] });
    const pieces = livePieces(q.glyphs[a]); expect(pieces).toHaveLength(1); expect(pieces[0].item.kind).toBe('stroke'); expect(pieces[0].idx).toEqual([0]);
    expect(Math.min(...xs(q.glyphs[a]))).toBe(60); // moved to its side, and the stroke is still found
    const r = addTraced(p, a, band, { pieces: [{ item, band }], into: 'new' }); expect(livePieces(r.glyphs[a])).toHaveLength(1);
  });
});
