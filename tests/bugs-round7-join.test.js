import fs from 'node:fs';
import { describe, it, expect, beforeAll } from 'vitest';
import * as opentype from 'opentype.js';
import { createFont, copyDrawingsFrom } from '../src/fontlab/engine/newFont.js';
import { openProject } from '../src/fontlab/engine/project.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { setOutline } from '../src/fontlab/engine/edits.js';
import { makeConjuncts } from '../src/fontlab/engine/conjunctBuilder.js';
import { placeMarks, placesAhead, scriptsWithMarks } from '../src/fontlab/engine/anchors.js';
import { addMaster, glyphMasterStatus, setMasterGlyph } from '../src/fontlab/engine/masters.js';
import { pushOut } from '../src/fontlab/engine/inkAxis.js';
import { setHeadline } from '../src/fontlab/engine/headline.js';
import { headlineMaker } from '../src/fontlab/engine/headStyle.js';
import { addColorLayer } from '../src/fontlab/engine/color.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { asLines, asNumbers, exactBounds } from '../src/fontlab/engine/outline.js';
import { inkSpans } from '../src/fontlab/engine/stems.js';
import { ptAt, toSegments } from '../src/fontlab/engine/contourOps.js';
import { matchGlyph } from '../src/studio/masterTools.js';
import { matches, oneCode } from '../src/editor/glyphSearch.js';
import { ownKern, kernsByTable } from '../src/fontlab/engine/kerning.js';
import { setSource } from '../src/fontlab/engine/source.js';
import { withRules } from '../src/fontlab/engine/rules.js';
import { readLayout, writeLayout, pairPosSubtables } from '../src/fontlab/engine/layoutMerge.js';

const glyph = (name, ...unicodes) => ({ name, unicodes, advance: 500, contours: [[{ x: 0, y: 0, on: true }, { x: 0, y: 500, on: true }, { x: 400, y: 0, on: true }]] });

describe('a letter typed as a base and its mark (6025, the Studio)', () => {
  const p = { glyphs: [glyph('dda', 0x09A1), glyph('nukta', 0x09BC), glyph('rra', 0x09DC), glyph('e', 0x65), glyph('eacute', 0xE9)] };
  const found = (q) => p.glyphs.filter((_, i) => matches(p, i, q)).map(g => g.name);
  it('finds the one letter', () => {
    expect(found('\u09A1\u09BC')).toEqual(['rra']); expect(found('e\u0301')).toEqual(['eacute']); expect(found('\u09A1')).toEqual(['dda']);
    expect(oneCode(p, 'e\u0301')).toBe(0xE9); expect(oneCode(p, '\u09A1\u09BC')).toBe(0x09DC); expect(oneCode(p, 'ab')).toBe(null);
  });
});

describe("a font whose GPOS kerns one script and its old 'kern' table the rest (6017, the Studio)", () => {
  const kern = (l, r, v) => { const b = new DataView(new ArrayBuffer(4 + 14 + 6)); [0, 1, 0, 20, 1, 1, 6, 0, 0, l, r].forEach((x, i) => b.setUint16(i * 2, x)); b.setInt16(22, v); return new Uint8Array(b.buffer); };
  const GPOS = writeLayout('GPOS', ['arab'], [{ tag: 'kern', lookups: [0] }], [{ type: 2, flag: 0, subtables: pairPosSubtables(new Map([[3, [[4, -30]]]])) }]);
  const p = { upm: 1000, raw: { GPOS, kern: kern(1, 2, -50) }, glyphs: [glyph('.notdef'), glyph('A', 0x41), glyph('V', 0x56), glyph('beh', 0x628), glyph('reh', 0x631)] };
  it('reads both, and a pair added keeps both', () => {
    expect(kernsByTable(p)).toBe(true); expect(ownKern(p)(1, 2)[0]).toBe(-50); expect(ownKern(p)(3, 4)[0]).toBe(-30);
    const q = setSource(p, { kerning: { 'V|A': -20 }, kernOver: true });
    const { GPOS: out } = withRules(q, { GPOS }); const back = { ...p, raw: { GPOS: out } };
    expect(readLayout(out, 'GPOS').scripts.map(s => s.tag)).toContain('latn');
    expect([ownKern(back)(1, 2)[0], ownKern(back)(3, 4)[0]]).toEqual([-50, -30]); expect(ownKern(back)(2, 1)[0]).toBe(-20);
  });
});

describe('the quick way gives what the slow way gives', () => {
  const parseCff = b => opentype.parse(b); const metrics = { ascender: 900, descender: -350, lineGap: 0, xHeight: 500, capHeight: 700 }; let p;
  const at = (q, x) => q.glyphs.findIndex(g => !g.removed && (g.name === x || ([...x].length === 1 && g.unicodes.includes(x.codePointAt(0))) || g.meta?.conjunct?.text === x));
  const pts = (cs) => (cs || []).map(c => c.map(q => `${q.x} ${q.y} ${q.on ? 1 : 0}`)); const step = (q, fn) => followAll(q, fn(q));
  const shapes = (q) => [q.anchors, q.glyphs.map(g => [g.name, g.advance, pts(g.contours), Object.entries(g.meta?.masters || {}).map(([n, m]) => [n, m.advance, pts(m.contours)])])];
  const foot = (l, by) => q => setOutline(q, at(q, l), { contours: q.glyphs[at(q, l)].contours.map(c => c.map(z => (z.y < 150 ? { ...z, y: z.y - by } : z))) });
  beforeAll(async () => {
    await loadPathOps(); const b = fs.readFileSync('fonts/kolmi/dist/Kolmi-Regular.ttf'); const kolmi = await openProject(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), { parseCff });
    let q = await createFont({ family: 'T', metrics, cps: [...new Set([...'কতনসঁু্'].map(c => c.codePointAt(0)))], opentype, parseCff }); q = makeConjuncts(q, ['ক্ত', 'ন্ত', 'স্ক']).project; const d = copyDrawingsFrom(q, kolmi).project;
    q = step(q, x => ({ ...x, glyphs: x.glyphs.map((g, i) => (g.meta?.conjunct ? g : d.glyphs[i])) })); q = step(q, x => placeMarks(x, scriptsWithMarks(x)).project);
    p = step(step(q, x => addMaster(x, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }).project), x => x.glyphs.reduce((y, g, i) => (!g.contours?.length || g.meta?.conjunct ? y : setMasterGlyph(y, i, 'Bold', { contours: pushOut(g.contours, () => 12), advance: g.advance && g.advance + 24 })), x));
  }, 60000);

  it.each([[null], ['none'], ['wavy', 30], ['double', 30]])('edits under %s: what is remembered of the outlines changes nothing', (style, amount) => {
    let q = style ? step(p, x => setHeadline(x, { style, amount }).project) : p;
    [['ক', 7], ['ত', 11], ['ক', 5], ['ন', 9]].forEach(([l, by]) => {
      const next = foot(l, by)(q); const [a, b] = structuredClone([q, next]); // (copies: nothing is remembered of them)
      const got = followAll(q, next); expect(shapes(got)).toEqual(shapes(followAll(a, b))); q = got;
    });
  }, 60000);
  it('a style put on a few letters at a time, with the marks worked out ahead, is the one put on at once', () => {
    const put = headlineMaker(p, { style: 'wavy', amount: 30 }); const glyphs = p.glyphs.slice(); for (let i = 0; i < glyphs.length; i += 3) { const got = put([i, i + 1, i + 2].filter(k => k < glyphs.length)); got.forEach(([k, g]) => { glyphs[k] = g; }); placesAhead({ ...p, glyphs }, got.map(x => x[0])); }
    expect(shapes(followAll(p, { ...p, glyphs }))).toEqual(shapes(step(p, x => setHeadline(x, { style: 'wavy', amount: 30 }).project)));
  }, 60000);
  it('ink along a line, boxes and lines of an outline', () => {
    const slow = (cs, axis, line) => { const v = line + 0.07; const o = axis === 'x' ? 'y' : 'x'; const hits = []; cs.forEach(c => toSegments(c).forEach((s) => { const n = s.kind === 'line' ? 1 : 24; for (let k = 0; k < n; k++) { const [a, b] = [k, k + 1].map(i => (n === 1 ? s.P[i] : ptAt(s, i / n))); const u = (v - a[o]) / (b[o] - a[o]); if (a[o] !== b[o] && u >= 0 && u < 1) hits.push([a[axis] + (b[axis] - a[axis]) * u, b[o] > a[o] ? 1 : -1]); } })); hits.sort((a, b) => a[0] - b[0]); const out = []; let wind = 0; let from = 0; hits.forEach(([x, d]) => { if (!wind) from = x; wind += d; if (!wind) { const last = out[out.length - 1]; if (last && from - last[1] <= 0.5) last[1] = x; else if (x - from > 0.5) out.push([from, x]); } }); return out.map(l => l.map(x => Math.round(x * 1000))); };
    p.glyphs.filter(g => g.contours?.length).forEach(({ contours: cs }) => {
      const b = exactBounds(cs); for (let k = -1; k < 25; k++) ['x', 'y'].forEach((axis) => { const line = axis === 'x' ? b.yMin + ((b.yMax - b.yMin) * k) / 23 : b.xMin + ((b.xMax - b.xMin) * k) / 23; const way = (l) => l.map(s => s.map(x => Math.round(x * 1000))); expect(way(inkSpans(cs, axis, line))).toEqual(slow(cs, axis, line)); });
      const all = cs.flatMap(c => toSegments(c).flatMap(s => Array.from({ length: 201 }, (_, i) => ptAt(s, i / 200)))); ['x', 'y'].forEach((o) => { const [lo, hi] = [Math.min(...all.map(q => q[o])), Math.max(...all.map(q => q[o]))]; expect(b[`${o}Min`]).toBeLessThanOrEqual(lo + 0.51); expect(Math.abs(b[`${o}Min`] - lo)).toBeLessThan(0.6); expect(Math.abs(b[`${o}Max`] - hi)).toBeLessThan(0.6); });
      cs.forEach(c => { const [l, v] = [asLines(c), asNumbers(c)]; expect(v.length).toBe(l.length * 2); l.forEach((q, i) => { expect(v[i * 2]).toBeCloseTo(q.x, 6); expect(v[i * 2 + 1]).toBeCloseTo(q.y, 6); }); });
    });
  });
  it('a colour layer changed by hand takes the headline style, one that follows its letter is made again (6012)', () => {
    const lay = step(p, q => addColorLayer(q, at(q, 'ক')).project); const i = lay.glyphs.length - 1; const mine = step(lay, q => setOutline(q, i, { contours: q.glyphs[i].contours.map(c => c.map(z => (z.y < 150 ? { ...z, y: z.y - 30 } : z))) }));
    const high = (q) => Math.max(...q.glyphs[i].contours.flat().map(z => z.y)); const on = step(mine, q => setHeadline(q, { style: 'none' }).project); expect(on.glyphs[i].meta.headed?.style).toBe('none'); expect(pts(on.glyphs[i].contours)).not.toEqual(pts(mine.glyphs[i].contours));
    expect(high(step(on, q => setHeadline(q, { style: 'plain' }).project))).toBe(high(mine)); expect(step(lay, q => setHeadline(q, { style: 'none' }).project).glyphs[i].meta.headed).toBe(undefined);
  });
  it('says why a conjunct could not be matched, and builds it there when asked', () => {
    const i = at(p, 'ক্ত'); const box = [[0, 0], [0, 500], [90, 500], [90, 0]].map(([x, y]) => ({ x, y, on: true })); const hand = step(p, q => setMasterGlyph(q, i, 'Bold', { contours: [box], advance: 300 }));
    const res = matchGlyph(hand, i, 'Bold'); expect(res).toMatchObject({ ok: false, why: 'hand' }); expect(res.project.glyphs[i]).toBe(hand.glyphs[i]);
    const far = matchGlyph(setMasterGlyph(p, i, 'Bold', { contours: [box], advance: 300 }), i, 'Bold'); expect(far.why).toBe('far');
    const letter = matchGlyph(setMasterGlyph(p, at(p, 'ত'), 'Bold', { contours: [box], advance: 300 }), at(p, 'ত'), 'Bold'); expect(letter).toMatchObject({ ok: false, why: 'points' });
    const made = matchGlyph(hand, i, 'Bold', { anyway: true }); expect(made).toMatchObject({ ok: true, made: true }); expect(glyphMasterStatus(followAll(hand, made.project), i).Bold).toBe('same');
    expect(shapes(step(followAll(hand, made.project), foot('ক', 9)))[1][i]).toEqual(shapes(step(p, foot('ক', 9)))[1][i]); // it follows its letters again
  });
});
