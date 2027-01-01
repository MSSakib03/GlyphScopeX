// The checks for Google Fonts: each finds its fault, says nothing of a font that is right, and its one-tap mend ends it. And the report of Problems.
import fs from 'node:fs';
import React from 'react';
import { renderToString } from 'react-dom/server';
import * as opentype from 'opentype.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { makeTestFontBuffer } from './fixture.js';
import { compileProject, openProject } from '../src/fontlab/engine/project.js';
import { putGlyph, renameFamily, setHead, setNames, setOS2, setPost, setSpacing, setVerticalMetrics } from '../src/fontlab/engine/edits.js';
import { chooseLicence } from '../src/fontlab/engine/licence.js';
import { getName } from '../src/fontlab/engine/tables/name.js';
import { rect } from '../src/fontlab/engine/shapes.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { checkProject } from '../src/fontlab/engine/health.js';
import { googleChecks } from '../src/fontlab/engine/googleChecks.js';
import { reportHtml } from '../src/fontlab/checkReport.js';
import CheckMode from '../src/fontlab/CheckMode.jsx';

const open = (b) => openProject(b, { parseCff: (x) => opentype.parse(x) }); const at = (p, cp) => p.glyphs.findIndex(g => g.unicodes.includes(cp));
const ids = (p) => googleChecks(p).issues.map(x => x.id); const find = (p, id) => googleChecks(p).issues.find(x => x.id === id);
const mend = (p, id) => find(p, id).fixes[0].apply(p);
const ascii = Array.from({ length: 94 }, (_, i) => 0x21 + i);
let good; beforeAll(async () => {
  let p = await open(makeTestFontBuffer()); expect(p.names.some(n => n.value === ' ')).toBe(true); p = mend(p, 'gf-names'); expect(p.names.some(n => n.value === ' ' || n.value === '')).toBe(false); for (const c of [0x20, 0xA0, ...ascii]) if (at(p, c) < 0) p = putGlyph(p, { unicodes: [c], advance: 500, contours: c === 0x20 || c === 0xA0 ? [] : [rect(50, 0, 400, 500)] }).project;
  p = setSpacing(p, at(p, 0xA0), { advance: p.glyphs[at(p, 0x20)].advance }); p = renameFamily(setHead(p, { fontRevision: 1 }), 'Mine', 'Regular'); p = chooseLicence(p, 'ofl');
  p = setNames(p, { 0: 'Copyright 2026 The Mine Project Authors (https://github.com/me/mine)', 5: 'Version 1.000' });
  good = setOS2(setPost(setVerticalMetrics(p, { ascender: 900, descender: -300, lineGap: 0, sTypoAscender: 900, sTypoDescender: -300, sTypoLineGap: 0, fsSelection: p.os2.fsSelection | 128 }), { italicAngle: 0 }), { usWeightClass: 400, fsType: 0 });
});

describe('Checks for Google Fonts', () => {
  it('find nothing in a font that is right, also after it was built and read again', async () => {
    expect(googleChecks(good).issues).toEqual([]); expect(ids(await open(compileProject(good)))).toEqual([]);
    const thin = setOS2(renameFamily(good, 'Mine', 'SemiBold Italic'), { usWeightClass: 600 }); expect(ids(setPost(thin, { italicAngle: -10 }))).toEqual([]);
  });
  const cases = [
    ['gf-style', 'a style name of one’s own', p => renameFamily(p, 'Mine', 'Book'), p => expect(getName(p.names, 6)).toBe('Mine-Regular')],
    ['gf-link', 'a bold flag on a regular font', p => setHead(p, { macStyle: 1 }), p => expect(p.head.macStyle).toBe(0)],
    ['gf-link', 'a light style without a family of its own', p => setOS2(setNames(renameFamily(p, 'Mine', 'Light'), { 1: 'Mine' }), { usWeightClass: 300 }), p => expect(getName(p.names, 1)).toBe('Mine Light')],
    ['gf-weight', 'another weight than the name', p => setOS2(p, { usWeightClass: 500 }), p => expect(p.os2.usWeightClass).toBe(400)],
    ['gf-licence', 'no licence', p => setNames(p, { 13: '', 14: '' }), p => expect(getName(p.names, 14)).toBe('https://openfontlicense.org')],
    ['gf-embed', 'embedding held back', p => setOS2(p, { fsType: 4 }), p => expect(p.os2.fsType).toBe(0)],
    ['gf-version', 'a version below 1', p => setNames(setHead(p, { fontRevision: 0.5 }), { 5: 'Version 0.500' }), p => expect([getName(p.names, 5), p.head.fontRevision]).toEqual(['Version 1.000', 1])],
    ['gf-version', 'a version in other words', p => setNames(p, { 5: '1.2; test' }), p => expect(getName(p.names, 5)).toBe('Version 1.000')],
    ['gf-version', 'two versions that differ', p => setNames(p, { 5: 'Version 2.010; ttfautohint' }), p => expect([getName(p.names, 5), p.head.fontRevision]).toEqual(['Version 2.010; ttfautohint', 2.01])],
    ['gf-names', 'a line break in a name', p => setNames(p, { 9: 'Me \nand you ' }), p => expect(getName(p.names, 9)).toBe('Me and you')],
    ['gf-lines', 'a line gap', p => setVerticalMetrics(p, { lineGap: 91 }), p => expect([p.hhea.ascender - p.hhea.descender, p.hhea.lineGap, p.os2.sTypoAscender]).toEqual([1291, 0, p.hhea.ascender])], // (a line is as high as before)
    ['gf-lines', 'the typo flag off', p => setOS2(p, { fsSelection: p.os2.fsSelection & ~128 }), p => expect(p.os2.fsSelection & 128).toBe(128)],
    ['gf-nbsp', 'a no-break space of another width', p => setSpacing(p, at(p, 0xA0), { advance: 77 }), p => expect(p.glyphs[at(p, 0xA0)].advance).toBe(p.glyphs[at(p, 0x20)].advance)],
  ];
  it.each(cases)('%s: finds %s, and the mend ends it', (id, _, spoil, then) => { const bad = spoil(good); expect(ids(bad)).toEqual([id]); const p = mend(bad, id); expect(ids(p)).toEqual([]); then(p); });
  it('tell what only the person can put right, without a button that would do it wrongly', () => {
    const only = (p, id) => { const x = find(p, id); expect(ids(p)).toEqual([id]); expect(x.fixes).toBeUndefined(); return x; };
    expect(only(renameFamily(good, 'Mine কলমি', 'Regular'), 'gf-family').title).toContain('ক'); only(setNames(good, { 0: 'Copyright me' }), 'gf-copyright'); only(setPost(good, { italicAngle: -9 }), 'gf-angle'); only(setPost(renameFamily(good, 'Mine', 'Italic'), { italicAngle: 0 }), 'gf-angle');
    only(setNames(good, { 0: `${getName(good.names, 0)} with Reserved Font Name Mine` }), 'gf-reserved'); expect(only(setNames(good, { 13: 'All rights reserved.', 14: '' }), 'gf-licence').title).toContain('not the SIL');
  });
  it('count a missing and an undrawn character of plain English, and add places for the missing ones', () => {
    const bad = { ...good, glyphs: good.glyphs.map(g => (g.unicodes.includes(0x7E) ? { ...g, unicodes: [] } : g.unicodes.includes(0x40) ? { ...g, contours: [], components: [] } : g)) }; const x = find(bad, 'gf-ascii'); expect(x.detail).toMatch(/Not in the font: ~\. Not drawn yet: @/); expect(x.glyphs).toEqual([at(bad, 0x40)]);
    const p = x.fixes[0].apply(bad); expect(at(p, 0x7E)).toBeGreaterThan(0); expect(find(p, 'gf-ascii').detail).toContain('Not drawn yet: @ ~');
  });
  it('go by the published rules for the name: words apart, a capital first, no abbreviation, 32 characters', () => {
    const said = (name, style = 'Regular') => find(renameFamily(good, name, style), 'gf-family')?.detail; expect(said('Kolmi Lota')).toBeUndefined(); expect(said('Kolmi Lota SC')).toBeUndefined();
    expect(said('KolmiLota')).toContain('a space before the next capital'); expect(said('BN Kolmi')).toContain('abbreviation'); expect(said('kolmi')).toContain('begins with a capital'); expect(said('Kolmi Color')).toContain('color'); expect(said('Kolmi Lota Shapla Beli', 'ExtraLight Italic')).toContain('these are 40');
  });
  it('take the copyright lines and weights their own checks take, and no others', () => {
    const line = (t) => ids(setNames(good, { 0: `Copyright ${t} The Mine Project Authors (https://github.com/me/mine)` })); expect([line('2018, 2020-2026,'), line('2018-2026')]).toEqual([[], []]); expect([line('(c) 2026'), line('© 2026')]).toEqual([['gf-copyright'], ['gf-copyright']]);
    const w = (style, v) => ids(setOS2(renameFamily(good, 'Mine', style), { usWeightClass: v })); expect([w('Thin', 100), w('Thin', 250), w('ExtraLight', 275)]).toEqual([[], [], []]); expect(w('Thin', 200)).toEqual(['gf-weight']);
  });
  it('want a line of 120 to 200 parts of a hundred of the em, but not in a font for Chinese', () => {
    const low = setVerticalMetrics(good, { ascender: 800, descender: -200, sTypoAscender: 800, sTypoDescender: -200 }); expect(find(low, 'gf-lines').detail).toContain('100% of the em'); expect(find(low, 'gf-lines').fixes).toBeUndefined();
    const han = { ...low, glyphs: [...low.glyphs, ...Array.from({ length: 200 }, (_, i) => ({ ...low.glyphs[1], name: `h${i}`, unicodes: [0x4E00 + i] }))] }; expect(ids(han)).toEqual([]);
  });
  it('say nothing of overlaps, which neither the guide nor the open checks forbid: the usual checks tell of them', async () => {
    await loadPathOps(); const i = at(good, 0x41); expect(ids({ ...good, glyphs: good.glyphs.map((g, k) => (k === i ? { ...g, components: [], contours: [rect(0, 0, 300, 300), rect(100, 100, 400, 400)] } : g)) })).toEqual([]);
  });
  it('leave the names of one style out for a variable font', () => { expect(ids({ ...renameFamily(good, 'Mine', 'Book'), gvarInfo: {} })).toEqual([]); });
});

describe('Problems', () => {
  it('have the switch, off at first, and the report', () => {
    const html = renderToString(<CheckMode project={good} apply={() => {}} onShowGlyphs={() => {}} />); expect(html).toContain('Check for Google Fonts too'); expect(html).toContain('Google Fonts runs its own checks'); expect(html).toContain('Report'); expect(html).not.toContain('data-google');
  });
  it('are all in the report, with safe text and what can be done', async () => {
    const b = Buffer.from(JSON.parse(fs.readFileSync('fonts/kolmi/dist/Kolmi.gsx', 'utf8')).font, 'base64'); const k = await open(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
    const issues = [...checkProject(k), { id: 'x', severity: 'error', title: 'A <b> & "c"', detail: 'd', glyphs: [at(k, 0x995)], fixes: [{ label: 'Mend it' }] }]; const google = googleChecks(k);
    const html = reportHtml(k, { issues, google, conjuncts: [{ script: 'Bengali', rows: [{ text: 'ক্ষ', status: 'ok' }, { text: 'জ্ঞ', status: 'broken' }] }] });
    expect(html).toContain('A &lt;b&gt; &amp; &quot;c&quot;'); expect(html).toContain('Mend it'); expect(html).toContain('ক'); expect(html).toContain('1 of 2 join'); expect(html).toContain('For Google Fonts'); google.issues.forEach(x => expect(html).toContain(x.title.replace(/&/g, '&amp;').replace(/"/g, '&quot;'))); expect(reportHtml(k, { issues: [] })).not.toContain('Google');
  }, 60000);
});
