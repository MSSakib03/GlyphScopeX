// Kerning down the line (vkrn): what is set for a pair moves it by exactly that in a column, in HarfBuzz, and nowhere else.
import { beforeAll, describe, expect, it } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as opentype from 'opentype.js';
import { METRIC_PRESETS, createFont } from '../src/fontlab/engine/newFont.js';
import { compileProject, openProject } from '../src/fontlab/engine/project.js';
import { addMaster, buildFromMasters, masterAsProject } from '../src/fontlab/engine/masters.js';
import { applyFea, parseFea, projectToFea } from '../src/fontlab/engine/fea.js';
import { renameGlyph } from '../src/fontlab/engine/edits.js';
import { hasOwnUpDown, makeVerticalForms, setUpDownPair, standsUpright, upDownPairs } from '../src/fontlab/engine/vertical.js';
import { setKern } from '../src/fontlab/engine/kerning.js';
import { getHarfBuzz, layoutColumn } from '../src/utils/hb.js';
import VerticalKerning from '../src/studio/VerticalKerning.jsx';

const parseCff = (b) => opentype.parse(b); const cps = (s) => [...s].map(c => c.codePointAt(0));
const box = [[100, 0], [500, 0], [500, 500], [100, 500]].map(([x, y]) => ({ x, y, on: true }));
let hb; let font;
const drawn = async (chars) => { const p = await createFont({ family: 'F', upm: 1000, metrics: METRIC_PRESETS.latin, cps: cps(chars), opentype, parseCff }); return { ...p, glyphs: p.glyphs.map((g, i) => (i && g.unicodes.length ? { ...g, advance: 1000, contours: [box.map(q => ({ ...q }))] } : g)) }; };
const nameOf = (p, c) => p.glyphs.find(g => !g.removed && g.unicodes.includes(c.codePointAt(0))).name;
/** The height of a line set as a column, in units, and the glyphs in it. */
const column = (p, text) => { const buf = compileProject(p); const { height, glyphs } = layoutColumn(hb, buf, text, { fontSize: 1000 }); return { height: Math.round(height), names: glyphs.map(g => p.glyphs[g.id].name) }; };
const across = (p, text) => { const f = new hb.Font(new hb.Face(new hb.Blob(compileProject(p)))); const b = new hb.Buffer(); b.addText(text); b.guessSegmentProperties(); hb.shape(f, b); return b.getGlyphPositions().map(x => x.xAdvance); };
beforeAll(async () => { hb = await getHarfBuzz(); font = makeVerticalForms(await drawn('「」、一口')).project; });
const pairOf = (p, a, b) => [`${nameOf(p, a)}.vert`, `${nameOf(p, b)}.vert`];

describe('kerning down the line', () => {
  it('moves the forms that stand in a column, by what is set', () => {
    const [a, b] = pairOf(font, '」', '「'); const p = setUpDownPair(font, a, b, -480);
    expect(column(font, '」「一')).toEqual({ height: 3000, names: [a, b, nameOf(font, '一')] }); expect(column(p, '」「一').height).toBe(2520); expect(column(p, '「」一').height).toBe(3000);
    expect(column(setUpDownPair(p, a, b, 120), '」「一').height).toBe(3120); expect(across(p, '」「一')).toEqual([1000, 1000, 1000]);
  });
  it('stands beside kerning in a line, and each keeps to its own', () => {
    const [i, k] = ['一', '口'].map(c => nameOf(font, c)); const p = setKern(setUpDownPair(font, i, k, -100), i, k, -70);
    expect(column(p, '一口').height).toBe(1900); expect(across(p, '一口')).toEqual([930, 1000]);
  });
  it('is taken away without a trace, and given back as it was with the same value', () => {
    const [a, b] = pairOf(font, '」', '「'); const p = setUpDownPair(font, a, b, -480); expect(setUpDownPair(p, a, b, -480)).toBe(p);
    expect(upDownPairs(p)).toEqual([{ upper: a, lower: b, value: -480 }]); expect(setUpDownPair(p, a, b, null).design.lookups).toBeUndefined(); expect(setUpDownPair(font, a, b, null)).toBe(font);
  });
  it('goes with a glyph that is renamed and through feature code', () => {
    const [a, b] = pairOf(font, '」', '「'); const p = setUpDownPair(font, a, b, -480); expect(upDownPairs(renameGlyph(p, p.glyphs.findIndex(g => g.name === a), 'closing.vert'))[0].upper).toBe('closing.vert');
    const code = projectToFea(p); expect(code).toContain('vkrn'); const q = applyFea({ ...p, rules: [], design: { ...p.design, lookups: undefined } }, parseFea(code, p)); expect(upDownPairs(q.project || q)).toEqual(upDownPairs(p));
  });
  it('comes along to every master, and into one variable font', () => {
    const [a, b] = pairOf(font, '」', '「'); const p = addMaster(setUpDownPair(font, a, b, -480), { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }).project; const bold = masterAsProject(p, 'Bold');
    expect(column(bold, '」「一').height).toBe(2520); const one = buildFromMasters(p).project; expect(column(one, '」「一').height).toBe(2520);
  });
  it('comes on top of what an opened font has, whose vertical forms are known', async () => {
    const [a, b] = pairOf(font, '」', '「'); const opened = await openProject(compileProject(setUpDownPair(font, a, b, -480)), { parseCff }); expect(hasOwnUpDown(opened)).toBe(true); expect(hasOwnUpDown(font)).toBe(false);
    const at = (c) => opened.glyphs.findIndex(g => g.unicodes.includes(cps(c)[0])); const [x, y] = ['」', '「'].map(c => opened.glyphs[standsUpright(opened).get(at(c))].name);
    expect(column(setUpDownPair(opened, x, y, 80), '」「一').height).toBe(2600);
  });
});

describe('a column in the app', () => {
  it('has the heights of the font, and leaves kerning out when it is told to', () => {
    const tall = { ...font, design: { ...font.design, settings: { ...font.design?.settings, scripts: ['Hani'] } }, glyphs: font.glyphs.map(g => (g.unicodes.includes(0x53E3) ? { ...g, meta: { ...g.meta, vadvance: 1500 } } : g)) }; expect(column(tall, '一口').height).toBe(2500);
    const raw = new hb.Font(new hb.Face(new hb.Blob(compileProject(tall)))); const b = new hb.Buffer(); b.addText('口'); b.guessSegmentProperties(); b.setDirection(hb.Direction.TTB); hb.shape(raw, b); expect(b.getGlyphPositions()[0].yAdvance).toBe(-1000); // (what HarfBuzz alone says here)
    const [i, k] = ['一', '口'].map(c => nameOf(font, c)); const buf = compileProject(setUpDownPair(font, i, k, -100)); expect(Math.round(layoutColumn(hb, buf, '一口', { fontSize: 1000, features: 'vkrn=0' }).height)).toBe(2000);
  });
  it('takes the heights of half-width forms too, which move the glyph as well', () => {
    const p = { ...font, design: { ...font.design, lookups: [{ name: 'half', table: 'GPOS', uses: [{ feature: 'vpal' }], items: [{ k: 'one', glyphs: [nameOf(font, '一')], value: [0, 250, 0, -500] }] }] } };
    const set = (features) => layoutColumn(hb, compileProject(p), '一口', { fontSize: 1000, features }); expect(Math.round(set('').height)).toBe(2000); expect(Math.round(set('vpal').height)).toBe(1500); expect(Math.round(set('').glyphs[0].y - set('vpal').glyphs[0].y)).toBe(250);
  });
});

describe('the card', () => {
  it('shows the pairs by their characters and offers those the font can have', () => {
    const [a, b] = pairOf(font, '」', '「'); const html = renderToStaticMarkup(<VerticalKerning project={setUpDownPair(font, a, b, -480)} apply={() => {}} />);
    expect(html).toContain('data-vkrn="1"'); expect(html).toContain('>」「</p>'); expect(html).toContain('value="-480"'); expect(html).toContain('aria-label="Add 「「"'); expect(html).not.toContain('aria-label="Add 」「"'); expect(html).not.toContain('aria-label="Add 』『"');
  });
});
