// Round 2, the Studio's pages: character sets, names, what is still to draw, and rules.
import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { targetSet, languageCoverage, needsDrawing, linkNukta, parseGlyphList } from '../src/studio/glyphSets.js';
import { drawGroups } from '../src/studio/drawingOrder.js';
import { undrawnForms } from '../src/studio/toolHelpers.js';
import { createFont } from '../src/fontlab/engine/newFont.js';
import { setOutline, addGlyph } from '../src/fontlab/engine/edits.js';
import { followBuilt } from '../src/fontlab/engine/families.js';
import { inkBounds } from '../src/fontlab/engine/project.js';

const parseCff = (b) => opentype.parse(b);
const METRICS = { ascender: 900, descender: -300, lineGap: 0, xHeight: 500, capHeight: 700 };
const box = (x, y, w, h) => [[{ x, y, on: true }, { x, y: y + h, on: true }, { x: x + w, y: y + h, on: true }, { x: x + w, y, on: true }]];
const has = (id, chars) => [...chars].every(ch => targetSet(id).cps.includes(ch.codePointAt(0)));
const font = (cps) => createFont({ family: 'T', upm: 1000, metrics: METRICS, cps, opentype, parseCff });
const at = (p, cp) => p.glyphs.findIndex(g => g.unicodes.includes(cp));

describe('character sets', () => {
  it('has the letters with a dot below as keyboards type them', () => {
    expect(has('lang:bn', '\u09DF\u09DC\u09DD')).toBe(true);
    expect(has('lang:as', '\u09DF\u09DC\u09DD\u09CE')).toBe(true);
    expect(has('lang:hi', '\u095C\u095D')).toBe(true);
    expect(has('lang:pa', '\u0A36\u0A59\u0A5A\u0A5B\u0A5E')).toBe(true);
    expect(has('lang:or', '\u0B5C\u0B5D')).toBe(true);
  });
  it('has what Urdu text needs, and signs for languages whose lists lack them', () => {
    expect(has('lang:ur', 'آأؤئۂۓ\u064E\u064F\u0650!“”‘’')).toBe(true);
    expect(has('lang:nqo', '!')).toBe(true);
    expect(has('lang:bho', 'अआइ')).toBe(true);
  });
  it('makes য় from য and the dot once both are drawn', async () => {
    let p = linkNukta(await font([0x9AF, 0x9BC, 0x9DF]));
    const draw = (cp, c) => { const q = setOutline(p, at(p, cp), { contours: c }); p = followBuilt(p, q); };
    expect(needsDrawing(p.glyphs[at(p, 0x9DF)])).toBe(true);
    draw(0x9AF, box(50, 0, 400, 600));
    draw(0x9BC, box(-100, -200, 80, 80));
    expect(p.glyphs[at(p, 0x9DF)].components.map(c => c.glyph)).toEqual([at(p, 0x9AF), at(p, 0x9BC)]);
    const b = inkBounds(p, at(p, 0x9DF));
    expect(b.yMax).toBe(600); expect(b.yMin).toBeLessThan(-80); expect(b.xMin).toBe(50);
    expect(linkNukta(p)).toBe(p);
  });
  it('asks for no drawing of characters that draw nothing', () => {
    const g = (cp) => ({ name: 'x', unicodes: [cp], contours: [], components: [] });
    expect([0xFE0F, 0x115F, 0x3164, 0x34F].some(cp => needsDrawing(g(cp)))).toBe(false);
    expect([0x600, 0x6DD, 0x41].every(cp => needsDrawing(g(cp)))).toBe(true);
  });
  it('counts a language when its letters are drawn, not when they are only there', async () => {
    let p = await font(targetSet('lang:en').cps);
    expect(languageCoverage(p).supported).toEqual([]);
    expect(languageCoverage(p).toDraw.map(l => l.code)).toContain('en');
    p = { ...p, glyphs: p.glyphs.map(g => ({ ...g, contours: box(0, 0, 10, 10) })) };
    expect(languageCoverage(p).supported.map(l => l.code)).toContain('en');
  });
  it('keeps figures in a group of their own', async () => {
    const ur = drawGroups(await font(targetSet('lang:ur').cps), 99).filter(q => /figures$/i.test(q.title)).map(q => q.glyphs.map(x => x.ch).join('')); // (the script's own are "Arabic figures" beside "Figures")
    expect(ur).toContain('۰۱۲۳۴۵۶۷۸۹'); expect(ur).toContain('0123456789');
    const bn = drawGroups(await font(targetSet('lang:bn').cps), 99);
    expect(bn.filter(q => q.title === 'More letters' || q.title === 'Signs and punctuation').some(q => q.glyphs.some(x => /\p{Nd}/u.test(x.ch)))).toBe(false);
  });
});

describe('names and rules', () => {
  it('takes the example name of Add glyphs and says which names it leaves out', () => {
    expect(parseGlyphList('beh-ar.init', { glyphs: [] }).map(x => x.name)).toEqual(['beh-ar.init']);
    const list = parseGlyphList('/é! /a:b /a.alt', { glyphs: [] });
    expect(list.map(x => x.name)).toEqual(['a.alt']); expect(list.refused).toEqual(['é!', 'a:b']);
    expect(parseGlyphList('U+0995-U+0997', { glyphs: [] })).toHaveLength(3);
  });
  it('finds the glyphs of rules that are still empty', async () => {
    let p = await font([0x66, 0x69]);
    p = setOutline(p, at(p, 0x66), { contours: box(0, 0, 100, 700) });
    p = addGlyph(p, { name: 'f_i' });
    p = { ...p, rules: [{ kind: 'sub', feature: 'liga', input: ['uni0066', 'uni0069'], output: 'f_i' }] };
    p.rules[0].input = [p.glyphs[at(p, 0x66)].name, p.glyphs[at(p, 0x69)].name];
    expect(undrawnForms(p).map(g => g.name)).toEqual(['f_i']);
    expect(undrawnForms(setOutline(p, p.glyphs.length - 1, { contours: box(0, 0, 9, 9) }))).toEqual([]);
  });
});
