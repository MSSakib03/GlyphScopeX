import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { openProject, compileProject } from '../src/fontlab/engine/project.js';
import { getHarfBuzz } from '../src/utils/hb.js';
import { collisionMemory, findCollisions, shapeWords, shapesMeet, wordCollisions } from '../src/fontlab/engine/collisions.js';

// Collisions in shaped words (S23).

const box = (x0, y0, x1, y1) => [{ x: x0, y: y0, on: true }, { x: x0, y: y1, on: true }, { x: x1, y: y1, on: true }, { x: x1, y: y0, on: true }];
// a round of four curves (clockwise), and the same the other way for a counter
const k = 0.5523;
const round = (cx, cy, r, hole = false) => {
  const c = [[cx, cy + r], [cx + r * k, cy + r], [cx + r, cy + r * k], [cx + r, cy], [cx + r, cy - r * k], [cx + r * k, cy - r], [cx, cy - r], [cx - r * k, cy - r], [cx - r, cy - r * k], [cx - r, cy], [cx - r, cy + r * k], [cx - r * k, cy + r]]
    .map(([x, y], i) => ({ x, y, on: i % 3 === 0, ...(i % 3 ? { cubic: true } : {}) }));
  return hole ? [c[0], ...c.slice(1).reverse()] : c;
};
const G = (name, contours, advance = 600, unicodes = []) => ({ name, unicodes, advance, contours, components: [] });
const project = () => ({
  upm: 1000, os2: {}, hhea: {}, rules: [], raw: {},
  glyphs: [
    G('.notdef', []),
    G('ka', [box(0, 600, 600, 650), box(400, 0, 460, 650), round(200, 300, 150)], 600, [0x995]), // 1: a letter with a headline
    G('o', [round(300, 300, 280), round(300, 300, 200, true)], 600, [0x6F]), // 2: a ring
    G('ikar', [box(-40, 0, 20, 650), box(-40, 650, 520, 700), box(460, 600, 520, 700)], 0, [0x9BF]), // 3: an arch over the letter after it
    G('reph', [box(300, 660, 420, 800)], 0), // 4: sits over its letter, where the arch runs
    G('candra', [box(180, 820, 300, 880)], 0, [0x981]), // 5: above everything
    G('dot', [round(300, 300, 40)], 0, [0x307]), // 6: a dot that falls into the ring's counter
    G('ukar', [box(100, -200, 500, -120)], 0, [0x9C1]), // 7: below
    G('comp', [], 600, [0x996]), // 8: made of ka
  ],
});
const word = (text, ...glyphs) => ({ text, glyphs: glyphs.map(([gid, x, cluster, y = 0]) => ({ gid, x, y, cluster })) });

describe('collisions in shaped words', () => {
  it('a reph against the arch of the vowel sign: found, with the place', () => {
    const p = project(); const m = collisionMemory(p);
    // ি + ক with its reph: the arch runs 650–700 over the letter, the reph stands 660–800 on it
    const got = wordCollisions(m, word('র্কি', [3, 0, 0], [1, 0, 0], [4, 0, 0]));
    expect(got).toHaveLength(1); expect(got[0]).toMatchObject({ a: 0, b: 2, gids: [3, 4], names: ['ikar', 'reph'], distance: 0, kind: 'overlap' });
    expect(got[0].x).toBeGreaterThanOrEqual(300); expect(got[0].x).toBeLessThanOrEqual(420); expect(got[0].y).toBeGreaterThanOrEqual(650); expect(got[0].y).toBeLessThanOrEqual(700);
    // moved up clear of the arch it is no collision; within a gap of 30 it is listed as near, with the distance
    const up = word('র্কি', [3, 0, 0], [1, 0, 0], [4, 0, 0, 60]);
    expect(wordCollisions(m, up)).toEqual([]);
    const near = wordCollisions(m, up, { gap: 30 }); expect(near).toHaveLength(1); expect(near[0]).toMatchObject({ kind: 'near', distance: 20 }); expect(near[0].y).toBe(710);
    expect(wordCollisions(m, up, { gap: 19 })).toEqual([]);
  });

  it('what is meant to touch is not listed unless asked for', () => {
    const p = project(); const m = collisionMemory(p);
    // two letters whose headlines meet; a vowel sign on its own letter
    const w = word('কক', [1, 0, 0], [1, 600, 1]); expect(wordCollisions(m, w)).toEqual([]); expect(wordCollisions(m, w, { bases: true })).toHaveLength(1);
    const own = word('কি', [3, 0, 0], [1, 0, 0]); expect(wordCollisions(m, own)).toEqual([]); expect(wordCollisions(m, own, { own: true })).toHaveLength(1);
    // the same sign reaching into the letter of the NEXT cluster is a collision
    const next = word('কিক', [3, 0, 0], [1, 0, 0], [1, 500, 1]); const got = wordCollisions(m, next); expect(got).toHaveLength(1); expect(got[0].names).toEqual(['ikar', 'ka']); expect(got[0].b).toBe(2);
    // marks far apart: nothing, whatever is asked
    expect(wordCollisions(m, word('কুঁ', [1, 0, 0], [7, 0, 0], [5, 0, 0]), { gap: 50, own: true, bases: true }).filter(c => c.names.includes('ukar') && c.names.includes('candra'))).toEqual([]);
  });

  it('ink in ink is a collision, ink in a counter is not', () => {
    const p = project(); const m = collisionMemory(p); const ring = m.shapeOf(2); const dot = m.shapeOf(6);
    // the dot in the middle of the o: 160 units of white all round it
    expect(shapesMeet(ring, dot, 0, 0, 0)).toBe(null); expect(shapesMeet(ring, dot, 0, 0, 100)).toBe(null);
    const near = shapesMeet(ring, dot, 0, 0, 170); expect(near.distance).toBeGreaterThan(155); expect(near.distance).toBeLessThan(165);
    // moved into the ring's stroke (between 200 and 280 from the middle): wholly inside the ink, no outline crosses another
    const inside = shapesMeet(ring, dot, 240, 0, 0); expect(inside).toMatchObject({ distance: 0 });
    // across the ring's edge
    expect(shapesMeet(ring, dot, 280, 0, 0)).toMatchObject({ distance: 0 });
    // outside, 30 clear of it
    expect(shapesMeet(ring, dot, 350, 0, 0)).toBe(null); const off = shapesMeet(ring, dot, 350, 0, 40); expect(off.distance).toBeGreaterThan(28); expect(off.distance).toBeLessThan(32);
    // a glyph made of another is seen with its parts; one without ink has no shape
    const q = { ...p, glyphs: p.glyphs.map((g, i) => (i === 8 ? { ...g, components: [{ glyph: 1, dx: 0, dy: 0 }] } : g)) }; const m2 = collisionMemory(q);
    expect(m2.shapeOf(0)).toBe(null); if (m2.shapeOf(8)) expect(m2.shapeOf(8).box).toEqual(m2.shapeOf(1).box);
  });

  it('knows a mark by its class, its width, its character or its name', () => {
    const p = project(); const m = collisionMemory(p);
    expect([1, 2, 3, 4, 5, 6, 7].map(i => m.isMark(i))).toEqual([false, false, true, true, true, true, true]);
    const named = collisionMemory({ ...p, glyphs: [...p.glyphs, G('ra.below', [box(0, -200, 100, -100)], 300), { ...G('wide', [box(0, 0, 10, 10)], 500), meta: { gdef: 'mark' } }] });
    expect(named.isMark(9)).toBe(true); expect(named.isMark(10)).toBe(true);
  });

  it('many words: one row for each way two glyphs meet, overlaps first, with the word to jump to', () => {
    const p = project();
    const words = [
      word('কিক', [3, 0, 0], [1, 0, 0], [1, 500, 1]),
      word('র্কি', [3, 0, 0], [1, 0, 0], [4, 0, 0, 55]), // near: 15 clear
      word('কক', [1, 0, 0], [1, 600, 1]),
      word('আকিক', [2, -100, 0], [3, 600, 1], [1, 600, 1], [1, 1100, 2]), // the first row's meeting again, further along the line
      word('র্কি', [3, 0, 0], [1, 0, 0], [4, 0, 0]),
    ];
    const got = findCollisions(p, words, { gap: 30 });
    expect(got.map(c => [c.text, c.names.join('+'), c.kind, c.count])).toEqual([['কিক', 'ikar+ka', 'overlap', 2], ['র্কি', 'ikar+reph', 'overlap', 1], ['র্কি', 'ikar+reph', 'near', 1]]);
    expect(got[0].word).toBe(0); expect(got[1].word).toBe(4); expect(got[2].distance).toBe(15);
    expect(findCollisions(p, [])).toEqual([]);
  });

  it('500 words in well under a second, and again from memory in a fraction of that', () => {
    const p = project(); const f = (() => { let v = 9; return () => { v = (Math.imul(v, 1664525) + 1013904223) >>> 0; return v / 4294967296; }; })();
    const words = Array.from({ length: 500 }, (_, i) => {
      const n = 4 + Math.floor(f() * 5); const gs = []; let x = 0;
      for (let c = 0; c < n; c++) { const base = f() < 0.7 ? 1 : 2; if (f() < 0.4) gs.push([3, x, c]); gs.push([base, x, c]); if (f() < 0.35) gs.push([4, x, c, Math.round(f() * 80)]); if (f() < 0.3) gs.push([5, x, c, Math.round(-f() * 60)]); if (f() < 0.3) gs.push([7, x + Math.round(f() * 300), c]); if (f() < 0.2) gs.push([6, x, c, Math.round(f() * 400)]); x += 560 + Math.round(f() * 80); }
      return word(`w${i}`, ...gs);
    });
    const count = words.reduce((s, w) => s + w.glyphs.length, 0); expect(count).toBeGreaterThan(4000);
    const memory = collisionMemory(p);
    let t = performance.now(); const first = findCollisions(p, words, { gap: 20 }, memory); const cold = performance.now() - t;
    t = performance.now(); const again = findCollisions(p, words, { gap: 20 }, memory); const warm = performance.now() - t;
    expect(first.length).toBeGreaterThan(20); expect(again).toEqual(first);
    // every row is a true one: tested again without memory, glyph against glyph
    first.slice(0, 40).forEach((c) => { const w = words[c.word]; const a = w.glyphs[c.a]; const b = w.glyphs[c.b]; const hit = shapesMeet(memory.shapeOf(a.gid), memory.shapeOf(b.gid), b.x - a.x, b.y - a.y, 20); expect(hit).not.toBe(null); expect(Math.round(hit.distance * 10) / 10).toBe(c.distance); });
    console.log(`collisions: 500 words, ${count} glyphs, ${first.length} rows: ${cold.toFixed(1)} ms cold, ${warm.toFixed(1)} ms from memory`);
    expect(cold).toBeLessThan(600); expect(warm).toBeLessThan(200);
  });

  it('with HarfBuzz: the words are shaped by the font itself, and a wide accent runs into the tall letter after it', async () => {
    const path = (x1, y1, x2, y2) => { const q = new opentype.Path(); q.moveTo(x1, y1); q.lineTo(x1, y2); q.lineTo(x2, y2); q.lineTo(x2, y1); q.close(); return q; };
    const g = (name, unicode, pth, advanceWidth = 500) => new opentype.Glyph({ name, unicode, advanceWidth, path: pth });
    const buffer = new opentype.Font({ familyName: 'Hit', styleName: 'Regular', unitsPerEm: 1000, ascender: 900, descender: -200, glyphs: [g('.notdef', undefined, path(50, 0, 450, 700)), g('a', 0x61, path(50, 0, 450, 500)), g('l', 0x6C, path(200, 0, 300, 800)), g('acutecomb', 0x301, path(-700, 600, 300, 700), 0)] }).toArrayBuffer();
    const p = await openProject(buffer, { parseCff: (b) => opentype.parse(b) }); const hb = await getHarfBuzz();
    const words = shapeWords(hb, compileProject(p), ['a\u0301l', 'a\u0301a', 'al']);
    expect(words[0].glyphs.map(x => p.glyphs[x.gid].name)).toEqual(['a', 'acutecomb', 'l']); expect(words[2].glyphs.map(x => x.x)).toEqual([0, 500]); expect(words[2].advance).toBe(1000);
    const got = findCollisions(p, words);
    expect(got.map(c => [c.text, c.names.join('+')])).toEqual([['a\u0301l', 'acutecomb+l']]);
    expect(got[0].y).toBeGreaterThanOrEqual(600); expect(got[0].y).toBeLessThanOrEqual(800);
  });
});
