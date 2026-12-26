// Versions of a glyph: kept under a name, looked at, gone back to.
import { describe, it, expect } from 'vitest';
import { pack, unpack, keepVersion, versionsOf, versionCount, restoreVersion, renameVersion, dropVersion, nextVersionName, versionShown, versionDiff, MAX_VERSIONS } from '../src/fontlab/engine/versions.js';
import { cleanMeta, META_KEYS } from '../src/fontlab/engine/source.js';

const on = (x, y, more = {}) => ({ x, y, on: true, ...more });
const off = (x, y, cubic = false) => ({ x, y, on: false, ...(cubic && { cubic: true }) });
const bowl = [[on(100, 0), off(300, 0, true), off(400, 100, true), on(400, 250, { smooth: true }), off(400, 500), on(100, 500)], [on(-20, -200), on(0, 700), on(30, 10)]];
const font = () => ({ upm: 1000, glyphs: [{ name: '.notdef', unicodes: [], advance: 500, contours: [], components: [] }, { name: 'a', unicodes: [97], advance: 520, contours: bowl, components: [], meta: { note: 'mine', live: [{ kind: 'stroke', line: [[0, 0], [10, 10]] }], masters: { Bold: { contours: bowl.map(c => c.map(q => ({ ...q, x: q.x + 20 }))), advance: 560 } } } }, { name: 'b', unicodes: [98], advance: 500, contours: [[on(0, 0), on(10, 0), on(10, 10)]], components: [] }] });
const redrawn = (p) => ({ ...p, glyphs: p.glyphs.map((g, i) => (i === 1 ? { ...g, advance: 600, contours: [[on(0, 0), on(50, 0), on(50, 80)]], meta: { ...g.meta, live: undefined, masters: undefined } } : g)) });

describe('an outline as text', () => {
  it('comes back point for point: corners, smooth points, both kinds of handles, negative numbers', () => { expect(unpack(pack(bowl))).toEqual(bowl); expect(unpack('')).toEqual([]); });
  it('every distance comes back, also those whose last digit in base 36 is a letter (28 is s, 48 is 1c, 26 is q)', () => {
    const kinds = [{ on: true }, { on: true, smooth: true }, { on: false }, { on: false, cubic: true }];
    const all = [Array.from({ length: 2600 }, (_, i) => ({ x: i % 2 ? i : -i || 0, y: 1300 - i, ...kinds[i % 4] }))]; expect(unpack(pack(all))).toEqual(all);
    const steps = [[{ x: 0, y: 0, on: true }, { x: 28, y: 48, on: true }, { x: 54, y: 74, on: false }, { x: 66, y: 102, on: false, cubic: true }, { x: 94, y: 114, on: true, smooth: true }]]; expect(unpack(pack(steps))).toEqual(steps);
  });
  it('is short: a fifth of the same outline written out', () => { const big = [Array.from({ length: 60 }, (_, i) => { const t = (i / 60) * 2 * Math.PI; const q = { x: Math.round(300 + 250 * Math.cos(t)), y: Math.round(350 + 350 * Math.sin(t)) }; return i % 3 ? { ...q, on: false, cubic: true } : { ...q, on: true, smooth: true }; })]; const text = pack(big); expect(unpack(text)).toEqual(big); expect(text.length).toBeLessThan(JSON.stringify(big).length / 5); });
});

describe('versions of a glyph', () => {
  it('keeps the glyph under a name, with what it is drawn from, and the font knows the field', () => {
    const p = font(); const res = keepVersion(p, 1, ' Before the new bowl ', { now: 1000 }); expect(res.id).toBe('v1'); expect(META_KEYS).toContain('versions');
    const [v] = versionsOf(res.project.glyphs[1]); expect(v.name).toBe('Before the new bowl'); expect(v.at).toBe(1000); expect(v.contours).toEqual(bowl); expect(v.advance).toBe(520); expect(v.masters.Bold.advance).toBe(560); expect(v.masters.Bold.contours[0][0].x).toBe(120);
    expect(res.project.glyphs[1].contours).toBe(p.glyphs[1].contours); expect(res.project.glyphs[2]).toBe(p.glyphs[2]); expect(versionShown(res.project.glyphs[1])).toBe('v1');
    expect(typeof res.project.glyphs[1].meta.versions[0].contours.$o).toBe('string'); expect(cleanMeta(res.project.glyphs[1].meta).versions.length).toBe(1); // saved with the project
    expect(JSON.stringify(res.project.glyphs[1].meta.versions).length).toBeLessThan(JSON.stringify([bowl, p.glyphs[1].meta.masters]).length);
  });
  it('keeps nothing of an empty glyph, and nothing twice in a row', () => {
    const p = font(); expect(keepVersion(p, 0, 'x').why).toBe('empty'); expect(keepVersion(p, 9, 'x').why).toBe('empty');
    const one = keepVersion(p, 1, 'a').project; const two = keepVersion(one, 1, 'b'); expect(two.why).toBe('same'); expect(two.project).toBe(one);
  });
  it('goes back to a version in one change: outline, width, strokes and masters; the rest of the glyph stays', () => {
    const kept = keepVersion(font(), 1, 'Before', { now: 1 }).project; const drawn = redrawn(kept); expect(versionShown(drawn.glyphs[1])).toBe(null); expect(versionDiff(drawn.glyphs[1], versionsOf(drawn.glyphs[1])[0])).toEqual({ points: 6, contours: 1, advance: -80 });
    const back = restoreVersion(drawn, 1, 'v1'); const g = back.glyphs[1];
    expect(g.contours).toEqual(bowl); expect(g.advance).toBe(520); expect(g.meta.live).toEqual(kept.glyphs[1].meta.live); expect(g.meta.masters).toEqual(kept.glyphs[1].meta.masters); expect(g.meta.note).toBe('mine'); expect(versionCount(g)).toBe(1); expect(g.edited).toBe(true); expect(back.glyphs[2]).toBe(drawn.glyphs[2]);
    expect(restoreVersion(drawn, 1, 'nope')).toBe(drawn);
    // what the letter had only afterwards goes: a version says all of what the letter is drawn from
    const layered = { ...drawn, glyphs: drawn.glyphs.map((x, i) => (i === 1 ? { ...x, meta: { ...x.meta, layers: [{ id: 'l1' }] } } : x)) }; expect(restoreVersion(layered, 1, 'v1').glyphs[1].meta.layers).toBeUndefined();
  });
  it('several versions: the newest first, names of their own, renamed and taken away', () => {
    let p = keepVersion(font(), 1, '', { now: 1 }).project; expect(versionsOf(p.glyphs[1])[0].name).toBe('Version 1'); p = redrawn(p); expect(nextVersionName(p.glyphs[1])).toBe('Version 2');
    p = keepVersion(p, 1, 'Narrow', { now: 2 }).project; expect(versionsOf(p.glyphs[1]).map(v => v.name)).toEqual(['Narrow', 'Version 1']);
    p = renameVersion(p, 1, 'v1', 'First try'); expect(versionsOf(p.glyphs[1]).map(v => v.name)).toEqual(['Narrow', 'First try']); expect(renameVersion(p, 1, 'v1', '  ')).toBe(p);
    p = dropVersion(p, 1, 'v2'); expect(versionsOf(p.glyphs[1]).map(v => v.id)).toEqual(['v1']); p = dropVersion(p, 1, 'v1'); expect(p.glyphs[1].meta.versions).toBeUndefined(); expect(dropVersion(p, 1, 'v1')).toBe(p);
  });
  it(`keeps ${MAX_VERSIONS} at most: the oldest makes room and is named`, () => {
    let p = font(); let last = null;
    for (let k = 0; k <= MAX_VERSIONS; k++) { p = { ...p, glyphs: p.glyphs.map((g, i) => (i === 1 ? { ...g, advance: 500 + k } : g)) }; last = keepVersion(p, 1, `n${k}`, { now: k }); p = last.project; }
    expect(versionCount(p.glyphs[1])).toBe(MAX_VERSIONS); expect(last.dropped).toBe('n0'); expect(versionsOf(p.glyphs[1])[0].name).toBe(`n${MAX_VERSIONS}`); expect(new Set(p.glyphs[1].meta.versions.map(v => v.id)).size).toBe(MAX_VERSIONS);
  });
  it('a glyph of parts comes back as parts, without those that left the font', () => {
    const p = font(); const made = { ...p, glyphs: [...p.glyphs, { name: 'ab', unicodes: [], advance: 900, contours: [], components: [{ glyph: 1, dx: 0, dy: 0, a: 1, b: 0, c: 0, d: 1 }, { glyph: 2, dx: 500, dy: 0, a: 1, b: 0, c: 0, d: 1 }] }] };
    const kept = keepVersion(made, 3, 'Parts').project; const flat = { ...kept, glyphs: kept.glyphs.map((g, i) => (i === 3 ? { ...g, components: [], contours: bowl } : i === 2 ? { ...g, removed: true } : g)) };
    const back = restoreVersion(flat, 3, 'v1').glyphs[3]; expect(back.contours).toEqual([]); expect(back.components.map(c => c.glyph)).toEqual([1]);
  });
});
