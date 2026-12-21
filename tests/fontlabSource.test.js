import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject, compileProject, glyphBounds } from '../src/fontlab/engine/project.js';
import { renameGlyph } from '../src/fontlab/engine/edits.js';
import { setMeta, setSource, setGroup, setKernGroup, kernGroupOf, pushTextHistory, hasSourceData, cleanMeta } from '../src/fontlab/engine/source.js';
import { resolveMetrics, isLink, previewLink } from '../src/fontlab/engine/metricsExpr.js';
import { readSfnt } from '../src/fontlab/engine/sfnt.js';

const open = (buf) => openProject(buf, { parseCff: (b) => opentype.parse(b) });
const gid = (p, name) => p.glyphs.findIndex(g => g.name === name);
const side = (p, name) => { const i = gid(p, name); const b = glyphBounds(p, i); return { l: Math.round(b.xMin), r: Math.round(p.glyphs[i].advance - b.xMax), w: p.glyphs[i].advance }; };

describe('source data (GSXr v3)', () => {
  it('saves and reopens glyph meta and font-wide data, and keeps it out of downloads', async () => {
    let p = await open(makeTestFontBuffer());
    p = setMeta(p, [gid(p, 'A')], { flag: '#e11d48', tags: ['cap'], note: 'check apex', metrics: { r: 'V' } });
    p = setSource(p, { notes: '!!! draft', guides: [{ id: 'g1', y: 500, name: 'mid' }] });
    p = setGroup(p, 'caps', ['A', 'B']);
    expect(hasSourceData(p)).toBe(true);
    const saved = compileProject(p, { forStorage: true });
    expect(readSfnt(saved).tables.has('GSXr')).toBe(true);
    const q = await open(saved);
    expect(q.glyphs[gid(q, 'A')].meta).toEqual({ flag: '#e11d48', tags: ['cap'], note: 'check apex', metrics: { r: 'V' } });
    expect(q.design.notes).toBe('!!! draft');
    expect(q.design.guides[0].y).toBe(500);
    expect(q.design.groups.caps).toEqual(['A', 'B']);
    // a download carries none of it
    expect(readSfnt(compileProject(p)).tables.has('GSXr')).toBe(false);
  });

  it('drops empty fields', () => {
    expect(cleanMeta({ flag: '', tags: [], note: 'x', metrics: { l: '' } })).toEqual({ note: 'x' });
    expect(cleanMeta({ tags: [] })).toBe(null);
  });

  it('renames glyphs inside groups, metric links and recipes', async () => {
    let p = await open(makeTestFontBuffer());
    p = setMeta(p, [gid(p, 'V')], { metrics: { l: 'A+5', r: '=rsb("A")' }, recipe: '= A + acute' });
    p = setGroup(p, 'caps', ['A', 'B']);
    p = renameGlyph(p, gid(p, 'A'), 'Alpha');
    expect(p.design.groups.caps).toEqual(['Alpha', 'B']);
    expect(p.glyphs[gid(p, 'V')].meta.metrics).toEqual({ l: 'Alpha+5', r: '=rsb("Alpha")' });
    expect(p.glyphs[gid(p, 'V')].meta.recipe).toBe('= Alpha + acute');
  });

  it('keeps one kerning group per side', async () => {
    let p = await open(makeTestFontBuffer());
    p = setKernGroup(p, 'A', 'left', 'A');
    p = setKernGroup(p, 'V', 'left', 'A');
    expect(kernGroupOf(p, 'V', 'left')).toBe('A');
    p = setKernGroup(p, 'V', 'left', 'V');
    expect(p.design.groups['@kern1.A']).toEqual(['A']);
    expect(p.design.groups['@kern1.V']).toEqual(['V']);
    p = setKernGroup(p, 'A', 'left', '');
    expect(p.design.groups['@kern1.A']).toBeUndefined();
  });

  it('remembers edit-view texts newest first', async () => {
    let p = await open(makeTestFontBuffer());
    p = pushTextHistory(p, 'HAH'); p = pushTextHistory(p, 'HOH'); p = pushTextHistory(p, 'HAH');
    expect(p.design.textHistory).toEqual(['HAH', 'HOH']);
  });
});

describe('metric links', () => {
  it('tells links from plain numbers', () => {
    expect(isLink('n')).toBe(true);
    expect(isLink('52')).toBe(false);
    expect(isLink('-4')).toBe(false);
    expect(isLink('')).toBe(false);
  });

  it('follows another glyph, with offsets, by name or character', async () => {
    let p = await open(makeTestFontBuffer());
    const b = side(p, 'B');
    p = setMeta(p, [gid(p, 'V')], { metrics: { l: 'B', r: 'B+20' } });
    p = setMeta(p, [gid(p, 'A')], { metrics: { l: 'V-10' } }); // A follows V, which follows B
    const { project, problems } = resolveMetrics(p);
    expect(problems).toEqual([]);
    expect(side(project, 'V').l).toBe(b.l);
    expect(side(project, 'V').r).toBe(b.r + 20);
    expect(side(project, 'A').l).toBe(b.l - 10);
  });

  it('mirrors with | and reads formulas', async () => {
    let p = await open(makeTestFontBuffer());
    const b = side(p, 'B');
    p = setMeta(p, [gid(p, 'V')], { metrics: { l: '=lsb("B")*2', r: '|' } });
    const { project, problems } = resolveMetrics(p);
    expect(problems).toEqual([]);
    expect(side(project, 'V').l).toBe(b.l * 2);
    expect(side(project, 'V').r).toBe(b.l * 2);
  });

  it('sets the width and keeps the left side', async () => {
    let p = await open(makeTestFontBuffer());
    const v = side(p, 'V');
    p = setMeta(p, [gid(p, 'V')], { metrics: { w: '=width("B")+100' } });
    const { project } = resolveMetrics(p);
    expect(side(project, 'V').w).toBe(side(p, 'B').w + 100);
    expect(side(project, 'V').l).toBe(v.l);
  });

  it('reports circles and unknown glyphs instead of failing', async () => {
    let p = await open(makeTestFontBuffer());
    p = setMeta(p, [gid(p, 'A')], { metrics: { l: 'V' } });
    p = setMeta(p, [gid(p, 'V')], { metrics: { l: 'A', r: 'nothing' } });
    const { problems } = resolveMetrics(p);
    expect(problems.some(x => /circle/.test(x.message))).toBe(true);
    expect(problems.some(x => /nothing/.test(x.message))).toBe(true);
  });

  it('only redoes glyphs that follow the changed one', async () => {
    let p = await open(makeTestFontBuffer());
    p = setMeta(p, [gid(p, 'V')], { metrics: { l: 'B' } });
    p = setMeta(p, [gid(p, 'A')], { metrics: { l: '=lsb("f")' } });
    const { changed } = resolveMetrics(p, { only: [gid(p, 'B')] });
    expect(changed).toEqual([gid(p, 'V')]);
  });

  it('previews a link before it is saved', async () => {
    const p = await open(makeTestFontBuffer());
    expect(previewLink(p, gid(p, 'V'), 'l', 'B+5')).toEqual({ value: side(p, 'B').l + 5 });
    expect(previewLink(p, gid(p, 'V'), 'l', 'zzz').error).toMatch(/zzz/);
  });
});
