import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { createFont } from '../src/fontlab/engine/newFont.js';
import { inkBounds, resolveContours } from '../src/fontlab/engine/project.js';
import { addGlyph, replaceGlyphs } from '../src/fontlab/engine/edits.js';
import { buildLetters, followBuilt, nudgeMarks, recipeOf } from '../src/fontlab/engine/families.js';
import { buildFromRecipe, buildableCharacters, layoutRecipe, suggestRecipe, waitingAccents } from '../src/fontlab/engine/recipes.js';
import { placeMarks } from '../src/fontlab/engine/anchors.js';
import { psName } from '../src/fontlab/engine/tables/name.js';
import { letterSpan } from '../src/fontlab/engine/pictureFit.js';
import { matches } from '../src/editor/glyphSearch.js';
import { createTrail } from '../src/studio/trail.js';

const box = (x0, y0, x1, y1) => [[x0, y0], [x0, y1], [x1, y1], [x1, y0]].map(([x, y]) => ({ x, y, on: true }));
const poly = (...pts) => pts.map(([x, y]) => ({ x, y, on: true }));
const U = (h) => [poly([50, 0], [50, h], [130, h], [130, 80], [370, 80], [370, h], [450, h], [450, 0])]; // open above
const SHAPES = {
  u: U(500), U: U(700), o: [box(50, -10, 450, 510)], i: [box(100, 0, 180, 500), box(100, 600, 180, 680)], 'ı': [box(100, 0, 180, 500)], x: [box(50, 0, 450, 500)], e: [box(50, 0, 450, 500)],
  H: [poly([50, 0], [50, 700], [130, 700], [130, 390], [370, 390], [370, 700], [450, 700], [450, 0], [370, 0], [370, 310], [130, 310], [130, 0])], // open below
  A: [poly([20, 0], [200, 700], [300, 700], [480, 0], [400, 0], [350, 200], [150, 200], [100, 0])], y: [poly([50, 500], [130, 500], [250, 200], [370, 500], [450, 500], [150, -200], [50, -200], [200, 100])],
  d: [box(50, 0, 370, 500), box(370, 0, 450, 700)], g: [box(50, -200, 450, 500)], 'k': [box(50, 0, 130, 700), box(130, 0, 450, 400)],
  '\u0301': [poly([-60, 560], [20, 700], [60, 700], [-20, 560])], '\u0302': [box(-100, 560, 100, 680)], '\u0323': [box(-40, -140, 40, -60)], '\u0328': [box(-50, -180, 50, 10)], '\u0327': [box(-50, -180, 50, 10)],
  '\u031B': [box(-20, 440, 80, 620)], '\u0326': [box(-40, -200, 40, -60)], '\u0312': [box(-40, 560, 40, 700)], '\u030C': [box(-90, 560, 90, 680)], '’': [box(40, 480, 110, 700)],
};
const font = async (chars, more = {}) => {
  const p = await createFont({ family: 'T', metrics: { ascender: 800, descender: -200, lineGap: 0, xHeight: 500, capHeight: 700 }, cps: [...chars].map(c => c.codePointAt(0)), opentype });
  const shapes = { ...SHAPES, ...more };
  return { ...p, glyphs: p.glyphs.map((g) => { const c = g.unicodes[0] && String.fromCodePoint(g.unicodes[0]); return shapes[c] ? { ...g, contours: shapes[c], advance: /\p{M}/u.test(c) ? 0 : 500 } : g; }) };
};
const cps = (s) => [...s].map(c => c.codePointAt(0));
const at = (p, c) => p.glyphs.findIndex(g => !g.removed && g.unicodes.includes(c.codePointAt(0)));
/** Where the last mark of a built letter is, against its letter. */
const marked = (p, c) => { const g = p.glyphs[at(p, c)]; const m = g.components.at(-1); const b = inkBounds(p, m.glyph); return { yMin: b.yMin + m.dy, yMax: b.yMax + m.dy, x: (b.xMin + b.xMax) / 2 + m.dx, xMin: b.xMin + m.dx, xMax: b.xMax + m.dx }; };

describe('accents on letters', () => {
  it('stand over and under a letter that is open there, not in its opening (4017)', async () => {
    const p = buildLetters(await font('uUHyúÚḤụẠA\u0301\u0323'), cps('úÚḤụẠ')).project;
    expect(marked(p, 'ú').yMin).toBe(560); expect(marked(p, 'Ú').yMin).toBe(760); // as far off as it was drawn
    ['Ḥ', 'ụ', 'Ạ'].forEach(c => expect(marked(p, c).yMax).toBe(-60)); expect(Math.abs(marked(p, 'Ḥ').x - 250)).toBeLessThan(3);
  });
  it('stand level on round and flat letters', async () => {
    const p = buildLetters(await font('ouóú\u0301'), cps('óú')).project; expect(marked(p, 'ó').yMin).toBe(marked(p, 'ú').yMin);
  });
  it('a second mark stands clear on the first, over the letter and not over its horn', async () => {
    const p = buildLetters(await font('oeơớế\u0301\u0302\u031B'), cps('ơớế')).project;
    expect(marked(p, 'ế').yMin).toBeGreaterThan(680); const horn = marked(p, 'ơ'); expect(horn.xMin).toBeLessThan(450); expect(horn.xMax).toBeGreaterThan(500);
    expect(marked(p, 'ớ').x).toBeLessThan(280); expect(p.glyphs[at(p, 'ơ')].advance).toBeGreaterThanOrEqual(horn.xMax);
  });
  it('an ogonek hangs from the right foot, a cedilla touches a foot, a dot goes beside a tail', async () => {
    const p = buildLetters(await font('AHyĄḨỵ\u0323\u0327\u0328'), cps('ĄḨỵ')).project;
    expect(marked(p, 'Ą').xMax).toBeGreaterThan(465); expect(marked(p, 'Ą').yMax).toBeGreaterThan(0); expect(marked(p, 'Ḩ').x).toBe(90); expect(marked(p, 'ỵ').yMax).toBe(-60);
  });
  it('draws the marks of ď ķ ģ as those languages do', async () => {
    expect(recipeOf(0x10F)).toMatchObject({ markCp: 0x2019, at: 'right' }); expect(recipeOf(0x137)).toMatchObject({ markCp: 0x326, at: 'below' }); expect(recipeOf(0x123)).toMatchObject({ markCp: 0x312, at: 'above' });
    const p = buildLetters(await font('dkgďķģ’\u030C\u0326\u0312'), cps('ďķģ')).project; expect(marked(p, 'ď').xMin).toBeGreaterThan(450); expect(marked(p, 'ģ').yMin).toBe(560);
  });
  it('are placed alike by families, recipes and the anchors of typed marks', async () => {
    const chars = 'úÚḤụẠóọỵơĄęḨế'; const p = await font(`uUHAoyxeêiı${chars}\u0301\u0302\u0323\u0327\u0328\u031B`); const q = buildLetters(p, cps(chars)).project; const a = placeMarks(q, ['Latn']).project;
    [...chars].forEach((c) => {
      const i = at(p, c); const built = q.glyphs[i].components; const recipe = suggestRecipe(p, i); const lay = layoutRecipe(p, recipe).components; const m = marked(q, c); const last = lay.at(-1); expect([c, last.dx, last.dy]).toEqual([c, built.at(-1).dx, built.at(-1).dy]);
      const [base, mark] = [q.glyphs[built[0].glyph].name, q.glyphs[built.at(-1).glyph].name]; const group = a.anchors.filter(x => x.kind === 'base' && x.bases[base] && x.marks[mark]); expect(group.length).toBe(1);
      const b = inkBounds(q, built.at(-1).glyph); expect(Math.abs(group[0].bases[base][0] - group[0].marks[mark][0] + (b.xMin + b.xMax) / 2 - m.x)).toBeLessThanOrEqual(2); expect(Math.abs(group[0].bases[base][1] - group[0].marks[mark][1] + b.yMin - m.yMin)).toBeLessThanOrEqual(2);
    });
  });
  it('go by the lean of an italic, and by the height of a small capital', async () => {
    const p = await font('xH\u0301'); const lean = Math.tan(Math.PI / 15); const skew = (cs) => cs.map(c => c.map(q => ({ ...q, x: Math.round(q.x + q.y * lean) })));
    const small = addGlyph(p, { name: 'h.sc', contours: [box(50, 0, 450, 560)], advance: 500 }); const mark = p.glyphs[at(p, '\u0301')].name;
    const s = layoutRecipe(small, `= h.sc + ${mark}`).components[1]; expect(s.dy).toBe(60);
    const it = { ...p, post: { ...p.post, italicAngle: -12 }, glyphs: p.glyphs.map(g => (g.contours?.length ? { ...g, contours: skew(g.contours) } : g)) }; const name = p.glyphs[at(p, 'H')].name;
    const flat = layoutRecipe(p, `= ${name} + ${mark}`).components[1]; const slant = layoutRecipe(it, `= ${name} + ${mark}`).components[1]; expect(slant.dy).toBe(flat.dy); expect(Math.abs(slant.dx - flat.dx - flat.dy * lean)).toBeLessThan(4);
  });
  it('keeps a letter drawn by hand, and a mark moved by hand in an older project where it was', async () => {
    const drawn = [box(0, 0, 10, 10)]; const p = await font('uúxẋ\u0301', { 'ú': drawn }); const r = buildLetters(p, cps('ú')); expect(r.kept.length).toBe(1); expect(resolveContours(r.project, at(p, 'ú'))).toEqual(drawn);
    const fresh = await font('uú\u0301'); let q = buildLetters(fresh, cps('ú')).project; const i = at(q, 'ú'); const u = at(q, 'u');
    // before there was `ink`: the mark in the opening, lifted out by hand
    const { ink: _i, ...old } = q.glyphs[i].meta.built; q = nudgeMarks({ ...q, glyphs: q.glyphs.map((g, k) => (k === i ? { ...g, meta: { built: { ...old } } } : g)) }, i, 0, 400); const y = marked(q, 'ú').yMin;
    const wide = replaceGlyphs(q, new Map([[u, { ...q.glyphs[u], advance: 520 }]])); expect(marked(followBuilt(q, wide), 'ú').yMin).toBe(y);
    expect(marked(buildLetters(q, cps('ú')).project, 'ú').yMin).toBe(y);
  });
});

describe('accented letters from parts', () => {
  it('two marks on one anchor set by hand do not print over each other', async () => {
    let p = await font('e\u0301\u0302'); const name = (c) => p.glyphs[at(p, c)].name; const [e, a, c] = ['e', '\u0301', '\u0302'].map(name);
    p = { ...p, anchors: [{ id: 'top', name: 'top', kind: 'base', bases: { [e]: [250, 520] }, marks: { [a]: [0, 560], [c]: [0, 560] } }] };
    const [, one, two] = layoutRecipe(p, `= ${e} + ${c} + ${a}`).components; expect([one.dx, one.dy]).toEqual([250, -40]); expect(two.dy + 560).toBeGreaterThan(680 - 40);
  });
  it('fills the letters that are in the font and empty, first (4015)', async () => {
    const p = await font('oueốụọ\u0301\u0302'); const list = buildableCharacters(p); expect(list[0]).toMatchObject({ cp: 0x1ED1, gid: at(p, 'ố') }); expect(list.slice(1).every(x => x.gid === undefined)).toBe(true);
    expect(waitingAccents(p)).toEqual(cps('ọụ')); // no dot below yet
    const q = buildFromRecipe(p, list[0].gid, list[0].recipe).project; expect(buildableCharacters(q).some(x => x.cp === 0x1ED1)).toBe(false);
  });
});

describe('searching, naming and tracing', () => {
  it('a code point typed as one finds that character only (4016)', async () => {
    const p = await font('U0123+\u0323Ạ'); const found = (q) => p.glyphs.map((g, i) => (i && matches(p, i, q) ? String.fromCodePoint(g.unicodes[0] || 0) : '')).filter(Boolean).join('');
    expect(found('U+0323')).toBe('\u0323'); expect(found('u+1ea0')).toBe('Ạ'); expect(found('0x31')).toBe('1'); expect(found('U+1EA2')).toBe(''); expect(found('0323')).toContain('\u0323'); expect(found('U0')).toBe('0U');
  });
  it('a name with accents keeps its letters in the PostScript name (4021)', () => {
    expect(psName('Rótulos', 'Regular')).toBe('Rotulos-Regular'); expect(psName('Frau Müllers Straße Øl Łódź')).toBe('FrauMullersStrasseOlLodz'); expect(psName('কলমি')).toMatch(/^Font[0-9A-Z]+$/); expect(psName('Kolmi 2')).toBe('Kolmi2');
  });
  it('leaves room for accents, and gives small Cyrillic and Greek letters their height (4020)', async () => {
    const p = await font('a'); const span = (c) => letterSpan(p, c.codePointAt(0)); const [cap, xh] = [span('H').top, span('x').top];
    ['É', 'Ö', 'Ñ'].forEach(c => expect(span(c).top / cap).toBeCloseTo(1.23, 1)); expect(span('Ế').top).toBeGreaterThan(span('Ê').top); ['а', 'н', 'о', 'α', 'æ'].forEach(c => expect(span(c)).toEqual({ bottom: 0, top: xh }));
    ['ç', 'ş', 'ą', 'р', 'у', 'γ', 'Ç', 'Q'].forEach(c => expect(span(c).bottom).toBeLessThan(0)); expect(span('í').top).toBeLessThan(cap * 1.1); expect(span('б').top).toBe(cap); expect(span('ď').top).toBe(cap); expect(span('가').top).toBe(cap);
  });
});

describe('Back through the Studio', () => {
  it('a page that picks what to show by itself is one step (4014)', () => {
    const w = { sessionStorage: { getItem: () => null, setItem() {} }, history: { state: null, replaceState(s) { this.state = s; }, pushState(s) { this.state = s; }, go() {} }, addEventListener() {}, removeEventListener() {} };
    const t = createTrail(w); const tab = { id: 'conjunct', type: 'conjunct' };
    t.record({ key: 'font', label: 'Font', tab: { id: 'font' } }); t.record({ key: 'c|', label: 'Conjuncts', blank: true, tab }); t.record({ key: 'c|ক্ক', label: 'Conjunct ক্ক', blank: false, tab: { ...tab, text: 'ক্ক' } });
    expect(t.list().map(x => x.label)).toEqual(['Font', 'Conjunct ক্ক']); t.record({ key: 'c|ক্ত', label: 'Conjunct ক্ত', tab: { ...tab, text: 'ক্ত' } }); expect(t.labelAt(-1)).toBe('Conjunct ক্ক');
  });
});
