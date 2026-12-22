import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject, compileProject } from '../src/fontlab/engine/project.js';
import { addGlyph } from '../src/fontlab/engine/edits.js';
import { projectToFea, fontToFea, parseFea, applyFea } from '../src/fontlab/engine/fea.js';
import { autoFeatureRules } from '../src/fontlab/engine/autoFeatures.js';
import { traceShape } from '../src/fontlab/engine/trace.js';
import { getHarfBuzz } from '../src/utils/hb.js';

const open = (buf) => openProject(buf, { parseCff: (b) => opentype.parse(b) });
const shapeNames = async (p, text, features = '') => {
  const hb = await getHarfBuzz();
  const buffer = compileProject(p);
  const font = new hb.Font(new hb.Face(new hb.Blob(buffer)));
  const buf = new hb.Buffer(); buf.addText(text); buf.guessSegmentProperties();
  hb.shape(font, buf, features ? features.split(' ').map(f => hb.Feature.fromString(f)) : undefined);
  return buf.getGlyphInfos().map(x => p.glyphs[x.codepoint].name);
};

describe('feature code', () => {
  it('shows the font’s own substitutions and kerning as code', async () => {
    const p = await open(makeTestFontBuffer());
    const fea = fontToFea(p);
    expect(fea).toMatch(/sub f i by f_i;/);
  });

  it('parses classes, the four kinds of substitution and kerning, and reports what it can’t take', async () => {
    const p = await open(makeTestFontBuffer({ kerning: false }));
    const text = `languagesystem DFLT dflt;
@round = [A B];
@kern1.A = [A B];
feature ss01 { sub @round by V; } ss01;
feature dlig { sub A V by B; } dlig;
feature ss02 { sub B by A V; } ss02;
feature salt { sub A from [B V]; } salt;
feature calt { sub A' V by B; } calt;
feature kern { pos @kern1.A V -50; pos B V -10; pos A missing 5; } kern;`;
    const r = parseFea(text, p);
    expect(r.rules).toEqual([
      { kind: 'sub', feature: 'ss01', input: ['A'], output: 'V' },
      { kind: 'sub', feature: 'ss01', input: ['B'], output: 'V' },
      { kind: 'sub', feature: 'dlig', input: ['A', 'V'], output: 'B' },
      { kind: 'sub', feature: 'ss02', input: ['B'], output: 'A', outputs: ['A', 'V'] },
      { kind: 'alt', feature: 'salt', input: ['A'], alternates: ['B', 'V'] },
      { kind: 'ctx', feature: 'calt', backtrack: [], input: [['A']], lookahead: [['V']], output: 'B' },
    ]);
    expect(r.kerning).toEqual({ '@kern1.A|V': -50, 'B|V': -10 });
    expect(r.groups).toEqual({ '@kern1.A': ['A', 'B'] });
    expect(r.problems.map(x => x.line)).toEqual([9]);
  });

  it('builds multiple and alternate substitutions into the font', async () => {
    let p = await open(makeTestFontBuffer({ kerning: false }));
    p = applyFea(p, parseFea('feature ss02 { sub B by A V; } ss02;\nfeature salt { sub A from [V B]; } salt;', p));
    expect(await shapeNames(p, 'B', 'ss02')).toEqual(['A', 'V']);
    expect(await shapeNames(p, 'A', 'salt')).toEqual(['V']);
    expect(await shapeNames(p, 'B')).toEqual(['B']);
  });

  it('writes the project’s rules and kerning as code that reads back the same', async () => {
    let p = await open(makeTestFontBuffer({ kerning: false }));
    p = applyFea(p, parseFea('@kern1.A = [A B];\nfeature ss01 { sub A by V; } ss01;\nfeature salt { sub A from [B V]; } salt;\nfeature kern { pos @kern1.A V -50; pos B V -10; } kern;', p));
    const code = projectToFea(p);
    const again = parseFea(code, p);
    expect(again.problems).toEqual([]);
    const sorted = (l) => l.map(x => JSON.stringify(x)).sort();
    expect(sorted(again.rules)).toEqual(sorted(p.rules));
    expect(again.kerning).toEqual(p.design.kerning);
  });
});

describe('automatic features', () => {
  it('suggests rules from glyph names the font doesn’t have yet', async () => {
    let p = await open(makeTestFontBuffer());
    p = addGlyph(p, { name: 'A.ss01' }); p = addGlyph(p, { name: 'B.sc' }); p = addGlyph(p, { name: 'A_V' }); p = addGlyph(p, { name: 'x.ss01' });
    const { rules, byFeature } = autoFeatureRules(p);
    expect(rules).toEqual([
      { kind: 'sub', feature: 'ss01', input: ['A'], output: 'A.ss01' },
      { kind: 'sub', feature: 'dlig', input: ['A', 'V'], output: 'A_V' },
      { kind: 'sub', feature: 'smcp', input: ['B'], output: 'B.sc' },
    ]);
    expect(byFeature).toEqual({ ss01: 1, dlig: 1, smcp: 1 });
    // f_i is already in the font's liga
    expect(rules.some(r => r.output === 'f_i')).toBe(false);
  });
});

describe('shaping trace', () => {
  it('lists the lookups that changed the glyphs', async () => {
    let p = await open(makeTestFontBuffer({ kerning: false }));
    p = applyFea(p, parseFea('feature kern { pos A V -80; } kern;', p));
    const hb = await getHarfBuzz();
    const { steps, final } = traceShape(hb, compileProject(p), 'fiAV');
    const names = (s) => s.glyphs.map(x => p.glyphs[x.g].name);
    expect(names(steps[0])).toEqual(['f', 'i', 'A', 'V']);
    const liga = steps.find(s => s.feature === 'liga');
    expect(liga.table).toBe('GSUB');
    expect(names(liga)).toEqual(['f_i', 'A', 'V']);
    expect(steps.some(s => s.feature === 'kern' && s.table === 'GPOS')).toBe(true);
    expect(final.map(x => p.glyphs[x.g].name)).toEqual(['f_i', 'A', 'V']);
  });
});

describe('rules in context and lookup flags', () => {
  it('parses, builds and writes back a rule in context', async () => {
    let p = await open(makeTestFontBuffer({ kerning: false }));
    const r = parseFea("feature calt {\n  lookupflag IgnoreMarks;\n  sub A' V by B;\n  sub [A B] V' by A;\n} calt;", p);
    expect(r.problems).toEqual([]);
    expect(r.rules).toEqual([
      { kind: 'ctx', feature: 'calt', backtrack: [], input: [['A']], lookahead: [['V']], output: 'B', flag: 8 },
      { kind: 'ctx', feature: 'calt', backtrack: [['A', 'B']], input: [['V']], lookahead: [], output: 'A', flag: 8 },
    ]);
    p = applyFea(p, r);
    expect(await shapeNames(p, 'AV')).toEqual(['B', 'A']);
    expect(await shapeNames(p, 'AB')).toEqual(['A', 'B']);
    expect(await shapeNames(p, 'BV')).toEqual(['B', 'A']);
    const again = parseFea(projectToFea(p), p);
    expect(again.problems).toEqual([]);
    expect(again.rules).toEqual(p.rules);
  });
});
