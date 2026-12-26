// The style of conjuncts, one or all: another preset, or the letters with their joining sign and the rule laid aside.
import { describe, it, expect, beforeAll } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject } from '../src/fontlab/engine/project.js';
import { addGlyph, setOutline } from '../src/fontlab/engine/edits.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { makeConjuncts, conjunctGlyph } from '../src/fontlab/engine/conjunctBuilder.js';
import { setMeta } from '../src/fontlab/engine/source.js';
import { conjunctStyleNow, setConjunctStyle, showsSign, styledConjuncts } from '../src/fontlab/engine/conjunctStyle.js';
import ConjunctStyles from '../src/studio/ConjunctStyles.jsx';

const box = (x0, y0, x1, y1) => [[x0, y0], [x0, y1], [x1, y1], [x1, y0]].map(([x, y]) => ({ x, y, on: true }));
const letter = (w) => [box(0, 600, w, 700), box(w / 2 - 40, 0, w / 2 + 40, 610)];
const font = async () => {
  let p = await openProject(makeTestFontBuffer(), { parseCff: (b) => opentype.parse(b) });
  [...'কতনমর্'].forEach((ch, i) => { p = addGlyph(p, { unicodes: [ch.codePointAt(0)], advance: 500 + 20 * i, contours: ch === '্' ? [box(0, -80, 60, -20)] : letter(500 + 20 * i) }); });
  return makeConjuncts(p, ['ক্ত', 'ন্ন', 'ম্ন', 'র্ক']).project;
};
const g = (p, t) => p.glyphs[conjunctGlyph(p, t)]; const rulesFor = (p, t) => p.rules.filter(r => r.kind === 'sub' && r.output === g(p, t).name).length;

describe('the style of conjuncts', () => {
  beforeAll(() => loadPathOps());
  it('one press for all of them, not reph, nor what was drawn or placed by hand', async () => {
    let p = await font(); expect(conjunctStyleNow(p)).toBe('usual'); const wide = g(p, 'ক্ত').advance; const { conjunct } = g(p, 'ম্ন').meta; p = setMeta(p, [conjunctGlyph(p, 'ম্ন')], { conjunct: { ...conjunct, live: false } }); const drawn = g(p, 'ম্ন').contours; const reph = g(p, 'র্ক').contours;
    const res = setConjunctStyle(p, 'side'); expect(res).toMatchObject({ changed: 2, left: 1 }); expect(g(res.project, 'ক্ত').advance).toBeGreaterThan(wide + 100); expect(g(res.project, 'ম্ন').contours).toBe(drawn); expect(g(res.project, 'র্ক').contours).toBe(reph);
    expect(conjunctStyleNow(res.project)).toBe('side'); expect(setConjunctStyle(res.project, 'side').changed).toBe(0); expect(g(setConjunctStyle(res.project, 'usual').project, 'ক্ত').advance).toBe(wide);
  });
  it('with the sign to be seen the rule is laid aside and comes back', async () => {
    const p = await font(); expect(rulesFor(p, 'ক্ত')).toBe(1); const seen = setConjunctStyle(p, 'visible'); expect(seen.changed).toBe(3); expect(rulesFor(seen.project, 'ক্ত')).toBe(0); expect(rulesFor(seen.project, 'র্ক')).toBe(1); expect(showsSign(g(seen.project, 'ক্ত'))).toBe(true); expect(conjunctStyleNow(seen.project)).toBe('visible');
    const back = setConjunctStyle(seen.project, 'usual').project; expect(rulesFor(back, 'ক্ত')).toBe(1); expect(showsSign(g(back, 'ক্ত'))).toBe(false); expect(g(back, 'ক্ত').contours).toEqual(g(p, 'ক্ত').contours);
    const one = setConjunctStyle(p, 'visible', [conjunctGlyph(p, 'ন্ন')]).project; expect(rulesFor(one, 'ন্ন')).toBe(0); expect(rulesFor(one, 'ক্ত')).toBe(1); expect(conjunctStyleNow(one)).toBeNull();
  });
  it('a conjunct in another style still follows its letters', async () => {
    const p = setConjunctStyle(await font(), 'side').project; const ka = p.glyphs.findIndex(x => x.unicodes.includes(0x995)); const q = followAll(p, setOutline(p, ka, { contours: letter(700) })); expect(g(q, 'ক্ত').advance).toBeGreaterThan(g(p, 'ক্ত').advance); expect(g(q, 'ক্ত').meta.conjunct.preset).toBe('side');
    expect(styledConjuncts(q).can).toHaveLength(3); expect(renderToString(<ConjunctStyles project={q} apply={() => {}} ready />)).toContain('One above the other');
  });
});
