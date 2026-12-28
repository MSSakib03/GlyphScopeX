// The quick ways of measuring outlines say the same as the plain ones, and work done in pieces the same as in one go.
import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { addGlyph, clearGlyphs, putGlyph } from '../src/fontlab/engine/edits.js';
import { conjunctGlyph } from '../src/fontlab/engine/conjuncts.js';
import { openProject, resolveContours, compileProject } from '../src/fontlab/engine/project.js';
import { toSegments, lineHits, hitsIn } from '../src/fontlab/engine/contourOps.js';
import { asLines } from '../src/fontlab/engine/outline.js';
import { thicknessMap } from '../src/fontlab/engine/stems.js';
import { findOverlaps, glyphsWithOverlaps, hasOverlaps, loadPathOps } from '../src/fontlab/engine/pathops.js';
import { measureFont, measuring } from '../src/fontlab/engine/measureFont.js';
import { findWhites, whitesOf } from '../src/fontlab/engine/rhythm.js';
import { growing, inOneGo, inPieces } from '../src/fontlab/engine/pieces.js';
import { ORNAMENTS, drawOrnament, drawOrnamentBy } from '../src/fontlab/engine/ornaments.js';
import { createShapes } from '../src/fontlab/engine/shapeWorker.js';
import { serveShapes } from '../src/fontlab/engine/shapeJobs.js';
import { DESIGNS, defaultsOf, designMaker, designsOn, noteDesign, previewDesign, previewDesignBy, putBy } from '../src/fontlab/engine/designs.js';
import { languageCoverage, readLanguages } from '../src/studio/glyphSets.js';

const open = () => openProject(makeTestFontBuffer(), { parseCff: b => opentype.parse(b) });
let seed = 7; const rnd = (a, b) => { seed = (seed * 16807) % 2147483647; return Math.round(a + ((b - a) * seed) / 2147483647); };
const p = (x, y) => ({ x, y, on: true }); const q = (x, y) => ({ x, y, on: false }); const c = (x, y) => ({ x, y, on: false, cubic: true });
/** Shapes of lines, both kinds of curves and holes, some crossing themselves or each other. */
const some = (n) => Array.from({ length: n }, (_, k) => Array.from({ length: 1 + (k % 3) }, () => { const X = rnd(0, 500); const Y = rnd(-200, 500); const s = rnd(60, 400);
  if (k % 4 === 0) return [p(X, Y), p(X + s, Y), p(X + s, Y + s), p(X, Y + s)];
  if (k % 4 === 1) return [p(X, Y), q(X + s, Y - 40), p(X + s, Y + s / 2), q(X + s, Y + s), p(X + s / 2, Y + s), q(X, Y + s)];
  if (k % 4 === 2) return [p(X, Y), c(X + s * 1.5, Y), c(X - s / 2, Y + s), p(X + s, Y + s), p(X, Y + s)];
  return Array.from({ length: 7 }, () => p(X + rnd(0, s), Y + rnd(0, s))); }));

// as it was first written
const plainThickness = (contours, step = 12) => {
  const lines = contours.filter(c => c.length > 2).map((c) => {
    const pts = [];
    toSegments(c).forEach((s) => {
      const n = s.kind === 'line' ? 1 : 10; const P = s.P;
      for (let k = 0; k < n; k++) {
        const t = k / n; const u = 1 - t;
        const at = (a) => (s.kind === 'line' ? P[0][a] : s.kind === 'quad' ? u * u * P[0][a] + 2 * u * t * P[1][a] + t * t * P[2][a] : u ** 3 * P[0][a] + 3 * u * u * t * P[1][a] + 3 * u * t * t * P[2][a] + t ** 3 * P[3][a]);
        pts.push({ x: at('x'), y: at('y') });
      }
    });
    return pts;
  });
  const edges = lines.flatMap(pts => pts.map((p, i) => [p, pts[(i + 1) % pts.length]]));
  const inside = (x, y) => { let hit = false; edges.forEach(([a, b]) => { if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) hit = !hit; }); return hit; };
  const across = (x, y, nx, ny) => {
    let best = Infinity;
    edges.forEach(([a, b]) => {
      const ex = b.x - a.x; const ey = b.y - a.y; const d = nx * ey - ny * ex;
      if (Math.abs(d) < 1e-9) return;
      const t = ((a.x - x) * ey - (a.y - y) * ex) / d; const u = ((a.x - x) * ny - (a.y - y) * nx) / d;
      if (t > 1 && u >= 0 && u <= 1 && t < best) best = t;
    });
    return best;
  };
  let rays = [];
  lines.forEach((pts) => {
    let left = step / 2; const mine = [];
    pts.forEach((a, i) => {
      const b = pts[(i + 1) % pts.length]; const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (!len) return;
      const tx = (b.x - a.x) / len; const ty = (b.y - a.y) / len;
      let d = left;
      for (; d < len; d += step) {
        const x = a.x + tx * d; const y = a.y + ty * d;
        const side = inside(x + ty * 0.6, y - tx * 0.6) ? 1 : -1;
        const nx = ty * side; const ny = -tx * side;
        const w = across(x, y, nx, ny);
        if (Number.isFinite(w)) mine.push({ x, y, nx, ny, w });
      }
      left = d - len;
    });
    // where strokes meet the distance jumps from one ray to the next: that says nothing about a stroke
    const jump = (a, b) => Math.abs(a.w - b.w) > 0.3 * Math.min(a.w, b.w);
    rays.push(...mine.filter((q, i) => !(jump(q, mine[(i + 1) % mine.length]) && jump(q, mine[(i - 1 + mine.length) % mine.length]))));
  });
  if (!rays.length) return { rays, min: 0, max: 0, step };
  const ws = rays.map(q => q.w).sort((a, b) => a - b);
  const usual = ws[Math.floor(ws.length * 0.35)];
  rays = rays.filter(q => q.w <= usual * 3);
  const kept = rays.map(q => q.w).sort((a, b) => a - b);
  return { rays, min: kept[Math.floor(kept.length * 0.06)], max: kept[Math.floor((kept.length - 1) * 0.94)], step };
};
const plainCrossing = (k) => { const l = asLines(k); const n = l.length; const side = (a, b, z) => (b.x - a.x) * (z.y - a.y) - (b.y - a.y) * (z.x - a.x);
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) { const a = l[i]; const b = l[(i + 1) % n]; const u = l[j]; const v = l[(j + 1) % n]; if (side(a, b, u) * side(a, b, v) < 0 && side(u, v, a) * side(u, v, b) < 0) return true; }
  return false; };

describe('quick measuring', () => {
  it('gives every thickness as before', async () => {
    const font = await open(); const all = [...some(60), ...font.glyphs.map((_, i) => resolveContours(font, i))];
    all.forEach((cs) => { [8, 14].forEach(step => expect(thicknessMap(cs, step)).toEqual(plainThickness(cs, step))); });
  });
  it('meets a line in the same places when the outline is cut up once for many lines', () => {
    some(40).forEach((cs) => { const segs = cs.map(toSegments); for (let k = 0; k < 8; k++) { const a = { x: rnd(-300, 900), y: rnd(-300, 900) }; const b = { x: rnd(-300, 900), y: rnd(-300, 900) }; expect(hitsIn(segs, a, b, 16)).toEqual(lineHits(cs, a, b, 16)); } });
  });
  it('finds a line that runs across itself, and only then', async () => {
    await loadPathOps(); let yes = 0; let no = 0;
    // (one shape alone that crosses itself nowhere has no overlap; with the plain check that is the first thing asked)
    some(160).filter(cs => cs.length === 1).forEach((cs) => { if (plainCrossing(cs[0])) yes++; else { no++; expect(hasOverlaps(cs)).toBe(false); } });
    expect(yes).toBeGreaterThan(5); expect(no).toBeGreaterThan(5);
    expect(hasOverlaps([[p(0, 0), p(400, 400), p(400, 0), p(0, 400)]])).toBe(true); expect(hasOverlaps([[p(0, 0), p(300, 0), p(300, 300), p(0, 300)], [p(200, 200), p(500, 200), p(500, 500), p(200, 500)]])).toBe(true);
  });
});

describe('work in pieces', () => {
  it('ends with what one go gives, for a font’s overlaps, measures, whites and languages', async () => {
    await loadPathOps(); const font = await open(); const again = () => ({ ...font, glyphs: font.glyphs.slice() });
    expect(await inPieces(findOverlaps(font), { piece: 0 })).toEqual(glyphsWithOverlaps(again())); expect(await inPieces(measuring(font), { piece: 0 })).toEqual(measureFont(again()));
    expect([...await inPieces(findWhites(font), { piece: 0 })]).toEqual([...whitesOf(again())]); const read = await inPieces(readLanguages(font), { piece: 0 }); expect(read).toEqual(languageCoverage(again())); expect(compileProject(font).byteLength).toBeGreaterThan(100);
  });
  it('stops when it is not wanted, and shows how far it is', async () => {
    let made = 0; const seen = []; const work = growing([1, 2, 3, 4], (x) => { made++; return x * 2; });
    expect(await inPieces(work, { piece: 0, step: v => seen.push(v.length), stop: () => made >= 2 })).toBeUndefined(); expect(made).toBe(2); expect(seen).toEqual([1, 2]);
    expect(inOneGo(growing([1, 2], x => x * 2))).toEqual([2, 4]);
  });
  it('draws an ornament the same by the worker’s jobs, and once', async () => {
    await loadPathOps(); const font = await open(); const here = createShapes({ makeWorker: null }); let asked = 0; const run = (...a) => { asked++; return here.run(...a); };
    for (const o of ORNAMENTS.slice(0, 4)) { const made = await drawOrnamentBy(run, font, o.id); expect(made.contours.length).toBeGreaterThan(0); expect(drawOrnament(font, o.id)).toBe(made); } expect(asked).toBe(4);
    const first = await drawOrnamentBy(run, font, ORNAMENTS[0].id); expect(asked).toBe(4); expect(drawOrnament({ ...font, upm: font.upm * 2 }, ORNAMENTS[0].id)).not.toEqual(first);
  });
});

/** A worker as the browser runs one: what goes in and out is copied. */
const worker = () => { const w = { postMessage: (data) => { if (!('tools' in data)) port.onmessage({ data: structuredClone(data) }); }, terminate: () => {} }; const port = { postMessage: (data) => { const copy = structuredClone(data); setTimeout(() => w.onmessage?.({ data: copy })); } }; serveShapes(port); return w; };

describe('designs drawn by the worker', () => {
  it('are what the page draws: the pictures, and every letter of the font', async () => {
    await loadPathOps(); const font = await open(); const shapes = createShapes({ makeWorker: worker }); let asked = 0; const run = (...a) => { asked++; return shapes.run(...a); };
    const letters = font.glyphs.flatMap((g, gid) => (gid && g.contours?.length ? [{ contours: g.contours, advance: g.advance, g, gid }] : [])).slice(0, 4); expect(letters.length).toBeGreaterThan(1); const ids = font.glyphs.map((_, i) => i); let differ = 0;
    for (const d of DESIGNS.filter(x => x.how === 'outline')) {
      const s = defaultsOf(d); const here = previewDesign(font, letters, d.id, s); const there = await previewDesignBy(run, font, letters, d.id, s); expect(there, d.id).toEqual(here);
      there.forEach((x, i) => { expect(x.contours === letters[i].contours, d.id).toBe(here[i].contours === letters[i].contours); if (x.contours !== letters[i].contours) differ++; });
      const on = noteDesign(font, d.id, s); const put = designMaker(on, designsOn(on)); expect([...await putBy(run, put, ids)].filter(([, g]) => g), d.id).toEqual(put(ids));
    }
    expect(asked).toBeGreaterThan(40); expect(differ).toBeGreaterThan(10);
  });
  it('are worked out on the page when the worker cannot, and stop when they are not wanted', async () => {
    await loadPathOps(); const font = await open(); const on = noteDesign(font, 'slant', { angle: 9 }); const put = designMaker(on, designsOn(on)); const ids = font.glyphs.map((_, i) => i);
    expect([...await putBy(() => Promise.reject(new Error('no')), put, ids)].filter(([, g]) => g)).toEqual(put(ids)); expect(put(ids).length).toBeGreaterThan(0);
    const halt = new AbortController(); halt.abort(); expect(await putBy(createShapes({ makeWorker: null }).run, put, ids, { signal: halt.signal })).toBe(null);
  });
});

describe('adding many glyphs', () => {
  it('names them as before, also in two lines of work from one font, and in the place of a deleted one', async () => {
    const font = await open(); const was = font.glyphs.length; const three = (p0) => { let r = p0; for (let k = 0; k < 3; k++) r = addGlyph(r, { name: 'twin' }); return r.glyphs.slice(was).map(g => g.name); };
    expect(three(font)).toEqual(['twin', 'twin.1', 'twin.2']); expect(three(font)).toEqual(['twin', 'twin.1', 'twin.2']);
    const one = addGlyph(font, { name: 'twin' }); const cleared = clearGlyphs(one, [was]); expect(putGlyph(cleared, { name: 'twin', advance: 5 }).gid).toBe(was); expect(putGlyph(one, { name: 'twin', advance: 5 }).project.glyphs[was + 1].name).toBe('twin.1');
    const other = addGlyph(cleared, { name: 'twin' }); expect(other.glyphs.map(g => g.name).slice(was)).toEqual(['twin.old', 'twin']); expect(new Set(other.glyphs.map(g => g.name)).size).toBe(other.glyphs.length);
  });
  it('finds conjuncts by their text and by their rule', async () => {
    let font = await open(); font = { ...font, rules: [{ kind: 'sub', feature: 'liga', input: ['f', 'i'], output: 'nowhere' }] }; expect(conjunctGlyph(font, 'xyz')).toBe(-1);
    const made = addGlyph(font, { name: 'pair' }); const q2 = { ...made, glyphs: made.glyphs.map((g, i) => (i === made.glyphs.length - 1 ? { ...g, meta: { conjunct: { text: 'ক্ত' } } } : g)) }; expect(conjunctGlyph(q2, 'ক্ত')).toBe(q2.glyphs.length - 1); expect(conjunctGlyph(made, 'ক্ত')).toBe(-1);
  });
});
