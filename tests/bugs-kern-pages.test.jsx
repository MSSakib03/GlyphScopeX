import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject, compileProject } from '../src/fontlab/engine/project.js';
import { setSource } from '../src/fontlab/engine/source.js';
import { autoFeatureRules } from '../src/fontlab/engine/autoFeatures.js';
import { addGlyph } from '../src/fontlab/engine/edits.js';
import KerningTab from '../src/studio/KerningTab.jsx';
import FeaturesTab from '../src/studio/FeaturesTab.jsx';
import RulesMode from '../src/fontlab/RulesMode.jsx';
import CheckMode from '../src/fontlab/CheckMode.jsx';

const open = (buf) => openProject(buf, { parseCff: (b) => opentype.parse(b) });
const plain = (el) => renderToString(el).replace(/<!-- -->/g, '');
const noop = () => {};

describe('the kerning page', () => {
  it('says when the font has pairs of its own', async () => {
    const p = await open(makeTestFontBuffer());
    const [a, b] = ['A', 'V'].map(c => p.glyphs.find(g => g.unicodes.includes(c.codePointAt(0))).name);
    const kerned = setSource(p, { kerning: { [`${a}|${b}`]: -80 } });
    expect(plain(<KerningTab project={p} apply={noop} />)).toContain('No kerning yet');
    const list = plain(<KerningTab project={kerned} apply={noop} />);
    expect(list).toContain('1 pair<'); expect(list).toMatch(/aria-pressed="true" aria-label="Show [^"]+ large"/);
    expect(plain(<KerningTab project={await open(compileProject(kerned))} apply={noop} />)).toContain('The font has 1 kerning pair of its own');
  });
});

describe('the features pages', () => {
  const page = (project, tab) => plain(<FeaturesTab project={project} apply={noop} compiled={{}} tab={tab} setTab={noop} />);
  it('shows the glyphs of a class, and typed text that is not saved', async () => {
    const p = await open(makeTestFontBuffer()); const [a, b] = ['A', 'V'].map(c => p.glyphs.find(g => g.unicodes.includes(c.codePointAt(0))).name);
    const q = setSource(p, { groups: { '@x': [a, b] } });
    expect(page(q, { page: 'classes' }).match(/<span title=/g)).toHaveLength(2);
    const typed = page(q, { page: 'classes', classDrafts: { '@x': `${a} ß` } });
    expect(typed).toContain('not saved'); expect(typed).toContain('Not in the font: ß');
  });
  it('keeps code that is not applied, and says what applying leaves out', async () => {
    const p = await open(makeTestFontBuffer());
    const code = Array.from({ length: 14 }, (_, i) => `# ${i}\nnonsense${i};`).join('\n');
    const html = page(p, { page: 'code', codeDraft: code });
    expect(html).toContain('nonsense13'); expect(html).toContain('Apply and leave out 14 lines'); expect(html).toContain('and 2 more');
  });
  it('draws the other pages', async () => {
    const p = await open(makeTestFontBuffer());
    ['gdef', 'trace', 'conjuncts'].forEach(id => expect(page(p, { page: id }).length).toBeGreaterThan(500));
    expect(plain(<CheckMode project={p} apply={noop} onShowGlyphs={noop} />)).toContain('On a web page');
  });
});

describe('the rules page', () => {
  it('tells what alternates, contextual, language and one-letter rules do', async () => {
    const p = await open(makeTestFontBuffer()); const [A, V, B] = ['A', 'V', 'B'].map(c => p.glyphs.find(g => g.unicodes.includes(c.codePointAt(0))).name);
    const html = plain(<RulesMode project={{ ...p, rules: [
      { kind: 'alt', feature: 'salt', input: [A], alternates: [V, B] },
      { kind: 'ctx', feature: 'calt', backtrack: [[A]], input: [[B]], lookahead: [], output: V },
      { kind: 'sub', feature: 'locl', input: [A], output: 'gone', lang: 'TRK' },
      { kind: 'cycle', feature: 'calt', input: [], sets: [[A, B]] },
      { kind: 'ctx', feature: 'calt', backtrack: [Array.from({ length: 12 }, () => A)], input: [[V]], lookahead: [], output: B },
    ] }} apply={noop} onEditGlyph={noop} />);
    expect(html).toContain('one of V, B'); expect(html).toContain('after A'); expect(html).toContain(': Turkish');
    expect(html).toContain('1 letter, its forms in turn'); expect(html).not.toContain('Draw gone');
    expect(html).toContain('text in Turkish');
    expect(html).toContain('any of 12 glyphs');
  });
  it('gives rules from names like i.loclTRK their language', async () => {
    const p = addGlyph(await open(makeTestFontBuffer()), { name: 'i.loclTRK' }); const q = { ...p, glyphs: p.glyphs.map(g => (g.unicodes.includes(0x69) ? { ...g, name: 'i' } : g)) };
    expect(autoFeatureRules(q).rules).toContainEqual({ kind: 'sub', feature: 'locl', input: ['i'], output: 'i.loclTRK', lang: 'TRK' });
  });
});
