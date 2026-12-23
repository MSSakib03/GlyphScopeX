import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { createFont } from '../src/fontlab/engine/newFont.js';
import { resolveContours } from '../src/fontlab/engine/project.js';
import { addGlyph, clearGlyphs, setSpacing, setNames } from '../src/fontlab/engine/edits.js';
import { setSource, setMeta } from '../src/fontlab/engine/source.js';
import { getName } from '../src/fontlab/engine/tables/name.js';
import { buildFromRecipe, layoutRecipe, suggestRecipe, buildableCharacters, detectComposites, toComponents } from '../src/fontlab/engine/recipes.js';
import { outlineProblems, fixOutline } from '../src/fontlab/engine/outlineChecks.js';
import { resolveMetrics, followMetrics } from '../src/fontlab/engine/metricsExpr.js';
import { checkProject } from '../src/fontlab/engine/health.js';
import { guessPanose } from '../src/fontlab/engine/panose.js';

const box = (x1, y1, x2, y2) => [{ x: x1, y: y1, on: true }, { x: x1, y: y2, on: true }, { x: x2, y: y2, on: true }, { x: x2, y: y1, on: true }];
const on = (x, y) => ({ x, y, on: true }); const cub = (x, y) => ({ x, y, on: false, cubic: true }); const off = (x, y) => ({ x, y, on: false });
const font = async (chars, more = {}) => {
  const p = await createFont({ family: 'T', metrics: { ascender: 800, descender: -200, lineGap: 0, xHeight: 500, capHeight: 700 }, cps: [...chars].map(c => c.codePointAt(0)), opentype, ...more });
  return { ...p, glyphs: p.glyphs.map((g) => { const cp = g.unicodes[0]; if (!cp || cp === 32) return g; const mark = /\p{M}/u.test(String.fromCodePoint(cp)); const low = [0x323, 0x326, 0x327, 0x330].includes(cp); return { ...g, name: cp < 0x80 ? String.fromCodePoint(cp) : g.name, advance: mark ? 0 : 500, contours: [mark ? (low ? box(-300, -150, -200, -50) : box(-300, 550, -200, 650)) : box(50, 0, 450, 500)] }; }) };
};
const at = (p, n) => p.glyphs.findIndex(g => g.name === n && !g.removed);
const ys = (p, comp) => { const l = resolveContours(p, comp.glyph).flat().map(k => k.y + comp.dy); return [Math.min(...l), Math.max(...l)]; };

describe('recipes', () => {
  it('refuses glyphs built from each other', async () => {
    const f = await font('abc'); const p = buildFromRecipe(f, at(f, 'a'), '= b & c').project;
    expect(p.glyphs[at(p, 'a')].components.length).toBe(2);
    expect(buildFromRecipe(p, at(p, 'b'), '= a & c').error).toMatch(/a is itself built/);
  });

  it('puts a second mark clear of the first', async () => {
    const p = await font('a\u0302\u0301\u0323');
    const [, one, two] = layoutRecipe(p, '= a + uni0302 + uni0301').components;
    expect(ys(p, two)[0]).toBeGreaterThan(ys(p, one)[1]);
    const three = layoutRecipe(p, '= a + uni0323 + uni0302').components;
    expect(three[2].dy).toBe(layoutRecipe(p, '= a + uni0302').components[1].dy);
    expect(layoutRecipe(p, '= a + uni0302 + uni0301@0,120').components[2].dy).toBe(120);
  });

  it('knows the letters whose mark is drawn another way', async () => {
    const p = await font('kgditlLі\u0131\u0326\u0312\u030C\u0327\u0330\u0308');
    const say = (cp) => { const q = addGlyph(p, { unicodes: [cp] }); return suggestRecipe(q, q.glyphs.length - 1); };
    expect([say(0x137), say(0x123), say(0x10F), say(0x1E2D), say(0x457)]).toEqual(['= k + uni0326', '= g + uni0312', null, '= i + uni0330', '= uni0131 + uni0308']);
    expect(buildableCharacters(p).map(x => x.cp)).not.toContain(0x165);
  });

  it('finds no copies in a variable font and drops the point deltas of the others', async () => {
    let p = await font('ab'); p = { ...p, glyphs: p.glyphs.map((g) => (g.name === 'b' ? { ...g, contours: [...p.glyphs[at(p, 'a')].contours, box(500, 0, 600, 100)], vars: [1] } : g)) };
    p = addGlyph(p, { name: 'dot', contours: [box(0, 0, 100, 100)] });
    const found = detectComposites(p); expect(found.length).toBe(1);
    expect(toComponents(p, found).glyphs[at(p, 'b')].vars).toBeNull();
    expect(detectComposites({ ...p, gvarInfo: {} })).toEqual([]);
  });
});

describe('outline checks', () => {
  const kinds = (c) => outlineProblems(c).map(x => x.kind);
  it('leaves a cubic curve with one handle on its point alone', () => {
    const c = [[on(0, 0), cub(0, 0), cub(0, 300), on(200, 400), on(500, 400), on(500, 0)]];
    expect(kinds(c)).not.toContain('close');
    expect(fixOutline(c, 'close')).toBe(c);
  });
  it('doesn’t list close points it can’t merge', () => {
    expect(kinds([[on(0, 0), on(1, 0), on(100, 300)]])).not.toContain('close');
  });
  it('moves the handle along when it straightens a line', () => {
    const f = fixOutline([[on(0, 0), on(5, 300), cub(5, 400), cub(100, 500), on(200, 500), on(200, 0)]], 'straight')[0];
    expect(f[1].x).toBe(f[0].x); expect(f[2].x).toBe(f[1].x);
  });
  it('leaves no kinks at the next point of a TrueType curve', () => {
    const n = 8; const c = [];
    for (let i = 0; i < n; i++) { const r = 300 + (i % 2 ? 5 : -5); const a = (i / n) * 2 * Math.PI; const p = (t, q) => [Math.round(Math.cos(t) * q), Math.round(Math.sin(t) * q)]; c.push(on(...p(a, r)), off(...p(a + Math.PI / n, 330 + (i % 3) * 4))); }
    expect(kinds([c])).toContain('kink');
    expect(kinds(fixOutline([c], 'kink'))).not.toContain('kink');
  });
});

describe('spacing links', () => {
  const linked = async (text) => { const p = await font('nop'); return setMeta(p, [at(p, 'o')], { metrics: { l: text } }); };
  const left = (p, n) => Math.min(...p.glyphs[at(p, n)].contours.flat().map(k => k.x));
  it('read a minus without spaces', async () => {
    const r = resolveMetrics(await linked('=n-10')); expect(r.problems).toEqual([]); expect(left(r.project, 'o')).toBe(40);
    expect(left(resolveMetrics(await linked('=n-p')).project, 'o')).toBe(0);
    let p = await linked('=n-ar'); p = addGlyph(p, { name: 'n-ar', contours: [box(70, 0, 100, 100)] });
    expect(left(resolveMetrics(p).project, 'o')).toBe(70);
  });
  it('follow a glyph that changed, and leave the changed one as it was set', async () => {
    const p = await linked('n');
    const q = followMetrics(p, setSpacing(p, at(p, 'n'), { lsb: 90 })); expect([left(q, 'n'), left(q, 'o')]).toEqual([90, 90]);
    const own = setSpacing(p, at(p, 'o'), { lsb: 20 }); expect(followMetrics(p, own)).toBe(own);
  });
});

describe('font checks', () => {
  const find = (p, id) => checkProject(p).find(i => i.id === id);
  it('reports kerning of deleted glyphs and removes it', async () => {
    let p = setSource(await font('AV'), { kerning: { 'A|V': -20 } }); expect(find(p, 'kern-missing')).toBeUndefined();
    p = clearGlyphs(p, [at(p, 'V')]); p = { ...p, glyphs: p.glyphs.map(g => (g.name === 'V' ? { ...g, removed: true } : g)) };
    expect(find(p, 'kern-missing').fixes[0].apply(p).design.kerning).toEqual({});
  });
  it('doesn’t count a deleted glyph as sharing a name', async () => {
    let p = await font('a'); p = { ...p, glyphs: [...p.glyphs.map(g => (g.name === 'a' ? { ...g, removed: true, unicodes: [] } : g)), { ...p.glyphs[at(p, 'a')], name: 'a' }] };
    expect(find(p, 'dup-names')).toBeUndefined();
  });
  it('drops the hinting when it turns a contour round', async () => {
    let p = await font('a'); p = { ...p, glyphs: p.glyphs.map(g => (g.name === 'a' ? { ...g, contours: g.contours.map(c => [...c].reverse()), instructions: new Uint8Array(3) } : g)) };
    expect(find(p, 'direction').fixes[0].apply(p).glyphs[at(p, 'a')].instructions).toBeNull();
  });
  it('makes a PostScript name for a family in any script and keeps a full name that is fine', async () => {
    const p = setNames(await font('a'), { 1: 'আমার', 2: 'Regular', 4: 'আমার ফন্ট', 6: 'আমার-Regular' });
    const q = find(p, 'names').fixes[0].apply(p);
    expect(getName(q.names, 4)).toBe('আমার ফন্ট'); expect(getName(q.names, 6)).toMatch(/^[A-Za-z0-9]+-Regular$/);
  });
  it('accepts blank characters, and checks every set of digits by itself', async () => {
    const p = await font('a\u180B\uFE0F'); const blank = { ...p, glyphs: p.glyphs.map(g => ([0x180B, 0xFE0F].includes(g.unicodes[0]) ? { ...g, contours: [] } : g)) };
    expect(find(blank, 'empty')?.glyphs.map(i => blank.glyphs[i].unicodes)).toBeUndefined();
    const d = await font(Array.from({ length: 20 }, (_, i) => String.fromCodePoint(0x1D7CE + i)).join(''));
    const uneven = { ...d, glyphs: d.glyphs.map((g, i) => ({ ...g, advance: 500 + (i % 3) })) };
    expect(checkProject(uneven).filter(i => i.id.startsWith('digits-')).map(i => i.id)).toEqual(['digits-1d7ce', 'digits-1d7d8']);
  });
  it('calls no undrawn font monospaced, and takes the digit back when widths differ', async () => {
    const p = await font('AiMx'); expect(guessPanose(p)[3]).toBe(9);
    expect(guessPanose({ ...p, glyphs: p.glyphs.map(g => ({ ...g, contours: [] })) })[3]).toBe(0);
    expect(guessPanose({ ...p, os2: { ...p.os2, panose: [2, 0, 0, 9, 0, 0, 0, 0, 0, 0] }, glyphs: p.glyphs.map((g, i) => ({ ...g, advance: 400 + i })) })[3]).toBe(0);
  });
});
