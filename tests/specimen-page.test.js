// The specimen page: one HTML file with the font inside.
import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject } from '../src/fontlab/engine/project.js';
import { setKern } from '../src/fontlab/engine/kerning.js';
import { specimenOf, specimenHtml, featuresOf, buildSpecimenPage, WATERFALL } from '../src/fontlab/specimenPage.js';

const project = async () => openProject(makeTestFontBuffer(), { parseCff: b => opentype.parse(b) });

describe('the specimen page', () => {
  it('says what the font has: its characters with ink, a line for the sizes, its features', async () => {
    const p = await project(); const s = specimenOf(p);
    expect(s.family).toBeTruthy(); expect(s.chars.length).toBeGreaterThan(0); expect(s.chars.every(c => s.inked.has(c.codePointAt(0)))).toBe(true);
    expect([...s.line].every(c => /\s/.test(c) || s.inked.has(c.codePointAt(0)))).toBe(true); expect(s.glyphs).toBe(p.glyphs.filter(g => !g.removed).length);
    const more = { ...setKern(p, 'A', 'B', -40), rules: [{ kind: 'ligs', feature: 'liga', input: ['A', 'B'], output: 'A' }, { kind: 'sub', feature: 'ss03', input: ['A'], output: 'B' }, { kind: 'sub', feature: 'liga', input: ['B'], output: 'A' }], anchors: [{ id: 'x', kind: 'base', marks: { A: [0, 0] }, bases: { B: [0, 0] } }, { id: 'y', kind: 'mark', marks: {}, bases: {} }] };
    expect(featuresOf(more)).toEqual([{ tag: 'liga', name: 'Standard ligatures' }, { tag: 'ss03', name: 'Stylistic set 3' }, { tag: 'kern', name: 'Kerning' }, { tag: 'mark', name: 'Mark positioning' }]); expect(featuresOf(p)).toEqual([{ tag: 'liga', name: 'Standard ligatures' }]); // (the font's own table)
  });
  it('is one file that loads nothing from elsewhere, with every size of the falling line', async () => {
    const p = await project(); const html = specimenHtml(p, 'QUJD', { made: '2026-12-26' });
    expect(html.startsWith('<!doctype html>')).toBe(true); expect(html).toContain('src:url("data:font/woff2;base64,QUJD") format("woff2")'); expect(html).not.toMatch(/(src|href)="(https?:)?\/\//); expect(html).not.toMatch(/<script|<link|@import|url\("?https?:/);
    for (const pt of WATERFALL) expect(html).toContain(`<small>${pt} pt</small>`);
    expect(html).toContain('@page{size:A4'); expect(html).toContain('specimen made 2026-12-26'); expect(html).toContain(`Characters (${specimenOf(p).chars.length})`); expect(specimenHtml({ ...p, raw: { ...p.raw, GSUB: null } }, null)).not.toContain('<h2>Features</h2>');
  });
  it('a name with signs of HTML or CSS in it cannot break the page', async () => {
    const p = await project(); const { setNames } = await import('../src/fontlab/engine/edits.js'); const renamed = setNames(p, { 1: 'A"<b>\\&', 16: 'A"<b>\\&' });
    expect(specimenOf(renamed).family).toBe('A"<b>\\&'); const html = specimenHtml(renamed, 'QUJD'); expect(html).not.toContain('<b>'); expect(html).toContain('A&quot;&lt;b&gt;\\&amp;'); expect(html).toContain('font-family:"A\\"\\3c b>\\\\& specimen"'); expect(specimenHtml(setNames(p, { 1: 'x</style><script>', 16: 'x</style><script>' }), 'QUJD').match(/<\/style>/g).length).toBe(1);
    expect(specimenHtml(p, null)).not.toContain('@font-face');
  });
  it('builds the file with the real font inside, named after the font', async () => {
    const p = await project(); const { blob, fileName, html } = await buildSpecimenPage(p, { stem: 'My-Font', made: '2026-12-26' });
    expect(fileName).toBe('My-Font-specimen.html'); expect(blob.type).toBe('text/html'); expect(blob.size).toBeGreaterThan(1500);
    const b64 = html.match(/base64,([A-Za-z0-9+/=]+)"/)[1]; const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0)); expect(String.fromCharCode(...bytes.slice(0, 4))).toBe('wOF2');
  });
});
