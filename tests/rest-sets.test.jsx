// Other shapes of a letter in named sets: a copy with its rule, the two change places, and the name in the font file.
import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import * as opentype from 'opentype.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { compileProject, openProject } from '../src/fontlab/engine/project.js';
import { setOutline, setSpacing } from '../src/fontlab/engine/edits.js';
import { addToSet, dropFromSet, freeSet, nameSet, setsOf, swapShapes } from '../src/fontlab/engine/stylisticSets.js';
import { getHarfBuzz, fontFeatures } from '../src/utils/hb.js';
import AlternatesPage from '../src/studio/AlternatesPage.jsx';

const box = (x0, y0, x1, y1) => [[x0, y0], [x0, y1], [x1, y1], [x1, y0]].map(([x, y]) => ({ x, y, on: true })); const at = (p, ch) => p.glyphs.findIndex(g => g.unicodes.includes(ch.codePointAt(0)));
const font = async () => { let p = await createFont({ family: 'S', upm: 1000, metrics: METRIC_PRESETS.latin, cps: [...'agn'].map(c => c.codePointAt(0)), opentype, parseCff: (b) => opentype.parse(b) }); ['a', 'g'].forEach((c, i) => { p = setSpacing(setOutline(p, at(p, c), { contours: [box(50, 0, 300 + i * 50, 500)] }), at(p, c), { advance: 400 }); }); return p; };
const shape = (hb, bytes, text, features) => { const f = new hb.Font(new hb.Face(new hb.Blob(bytes))); const b = new hb.Buffer(); b.addText(text); b.guessSegmentProperties(); hb.shape(f, b, features); return b.getGlyphInfos().map(i => i.codepoint); };

describe('sets of other shapes', () => {
  it('begins as a copy with a rule, once; letters that are not drawn are left out', async () => {
    const p = await font(); const { project: q, made } = addToSet(p, [at(p, 'a'), at(p, 'g'), at(p, 'n')], 'ss01'); expect(made).toHaveLength(2); expect(q.glyphs[made[0]].name).toBe(`${p.glyphs[at(p, 'a')].name}.ss01`); expect(q.glyphs[made[0]].advance).toBe(400); expect(setsOf(q)).toMatchObject([{ tag: 'ss01', name: '', items: [{ base: at(p, 'a') }, { base: at(p, 'g') }] }]);
    expect(addToSet(q, [at(p, 'a')], 'ss01').made).toEqual([]); expect(freeSet(q)).toBe('ss02'); expect(setsOf(dropFromSet(q, 'ss01', made[0]))[0].items).toHaveLength(1); expect(dropFromSet(q, 'ss01', made[0]).glyphs[made[0]].removed).toBe(true);
    const other = setSpacing(setOutline(q, made[0], { contours: [box(0, 0, 90, 90)] }), made[0], { advance: 111 }); const s = swapShapes(other, at(p, 'a'), made[0]); expect(s.glyphs[at(p, 'a')].advance).toBe(111); expect(s.glyphs[made[0]].advance).toBe(400); expect(s.glyphs[at(p, 'a')].unicodes).toEqual([97]);
  });
  it('the font file has the switch and its name, and a saved project keeps both', async () => {
    const p = await font(); const { project, made } = addToSet(p, [at(p, 'a')], 'ss03'); const q = nameSet(project, 'ss03', 'Single-storey a'); const bytes = compileProject(q); const hb = await getHarfBuzz(); const buf = bytes instanceof ArrayBuffer ? bytes : bytes.buffer;
    expect(fontFeatures(hb, buf)).toContainEqual({ tag: 'ss03', name: 'Single-storey a' }); expect(fontFeatures(hb, compileProject(project))).toContainEqual({ tag: 'ss03', name: null });
    const plain = shape(hb, buf, 'a'); const on = shape(hb, buf, 'a', [new hb.Feature('ss03', 1)]); expect(plain).toEqual([at(p, 'a')]); expect(on).toEqual([made[0]]);
    const back = await openProject(compileProject(q, { forStorage: true }), { parseCff: (b) => opentype.parse(b) }); expect(setsOf(back)).toMatchObject([{ tag: 'ss03', name: 'Single-storey a' }]);
    expect(renderToString(<AlternatesPage project={q} apply={() => {}} family="x" onOpenGlyph={() => {}} />)).toContain('Single-storey a');
  });
});
