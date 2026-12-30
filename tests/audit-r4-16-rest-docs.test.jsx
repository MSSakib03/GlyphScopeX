// Fourth round of the deep audit: the Type Tester's letter spacing, and the files no other area holds.
import fs from 'node:fs';
import vm from 'node:vm';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import * as opentype from 'opentype.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { compileProject } from '../src/fontlab/engine/project.js';
import { getHarfBuzz, layoutLine } from '../src/utils/hb.js';
import { isJoinedText, splitScriptRuns } from '../src/utils/scriptRuns.js';
import ProofPage from '../src/studio/ProofPage.jsx';
import { openProject } from '../src/fontlab/engine/project.js';
import { parseEditText } from '../src/editor/textLine.js';
import { vendorTag, writeOS2 } from '../src/fontlab/engine/tables/os2.js';
import { applyBatch } from '../src/fontlab/engine/batch.js';
import { spacedFeatures, spacedMarkup, spacedPieces } from '../src/utils/typeTester.js';

const cps = (s) => [...new Set(Array.from(s, c => c.codePointAt(0)))];
/** A font with these characters and one ligature in 'liga': beh, teh → alef. */
const font = async (text) => { const p = await createFont({ family: 'Spaced', upm: 1000, metrics: METRIC_PRESETS.latin, cps: cps(text), opentype, parseCff: (b) => opentype.parse(b) }); const name = (ch) => p.glyphs.find(g => g.unicodes.includes(ch.codePointAt(0)))?.name;
  return compileProject({ ...p, rules: name('ب') ? [{ kind: 'sub', feature: 'liga', input: [name('ب'), name('ت')], output: name('ا') }] : [] }); };
const JOINED = { Arabic: 'سلام', Syriac: 'ܫܠܡ', NKo: 'ߒߞߏ', Mandaic: 'ࡀࡁࡂ', Mongolian: 'ᠮᠣᠩ', Adlam: '𞤀𞤣𞤤', Rohingya: '𐴀𐴁𐴂', PhagsPa: 'ꡀꡁꡂ' };

describe('letter spacing in the Type Tester', () => {
  it('leaves writing whose letters join as it is, its width too', async () => {
    const hb = await getHarfBuzz(); const buffer = await font(Object.values(JOINED).join('') + ' ');
    for (const [name, word] of Object.entries(JOINED)) {
      const text = `${word} ${word}`; const plain = layoutLine(hb, buffer, text, { fontSize: 100 });
      expect(layoutLine(hb, buffer, text, { fontSize: 100, letterSpacing: 30 }), name).toEqual(plain);
      // the space between words goes on answering to word spacing
      expect(layoutLine(hb, buffer, text, { fontSize: 100, letterSpacing: 30, wordSpacing: 20 }).width, name).toBeCloseTo(plain.width + 20);
    }
  });
  it('keeps the ligatures of such writing, which only spaced-out letters lose', async () => {
    const hb = await getHarfBuzz(); const buffer = await font('ابت'); const own = '';
    const ids = (o) => layoutLine(hb, buffer, 'بت', { fontSize: 100, ...o }).glyphs.map(g => g.id);
    expect(ids({})).toHaveLength(1);
    expect(ids({ letterSpacing: 10, features: spacedFeatures(own, 10), joinedFeatures: own })).toEqual(ids({}));
    expect(ids({ features: 'liga=0' })).toHaveLength(2); // turned off by hand it stays off
  });
  it('spaces the other scripts of the same line as before', async () => {
    const hb = await getHarfBuzz(); const buffer = await font('AB কখ कख سلام12 ');
    const gaps = (text, ls = 10) => (layoutLine(hb, buffer, text, { fontSize: 100, letterSpacing: ls }).width - layoutLine(hb, buffer, text, { fontSize: 100 }).width) / ls;
    for (const text of ['AB', 'AB BA', 'কখ খক', 'कख ABA', '12 AB']) expect(gaps(text), text).toBeCloseTo(Array.from(text).length - 1);
    expect(gaps('AB سلام')).toBeCloseTo(3); // A, B and the space before the Arabic word
    expect(gaps('سلام 12')).toBeCloseTo(0); // digits go with the writing they stand in
    expect(gaps('سلام AB')).toBeCloseTo(2); // drawn AB سلام: a gap after each of the two
  });
  it('tells the browser the same where it draws the text, and the SVG that carries it', () => {
    for (const text of ['Hamburg 12', 'আমার সোনার বাংলা', 'हिन्दी & <b>', 'שלום', '']) {
      expect(spacedPieces(text, false, 5)).toEqual([{ text, rtl: false, ls: 5 }]);
      expect(spacedMarkup(text, false, 5)).toEqual({ ls: 5, body: text.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;'), after: 5 });
    }
    expect(spacedPieces('سلام دنيا', true, 5)).toEqual([{ text: 'سلام دنيا', rtl: true, ls: 0 }]);
    expect(spacedMarkup('سلام دنيا', true, 5)).toEqual({ ls: 0, body: 'سلام دنيا', after: 0 });
    expect(spacedPieces('A سلام B', false, 5)).toEqual([{ text: 'A ', rtl: false, ls: 5 }, { text: 'سلام', rtl: true, ls: 0 }, { text: ' B', rtl: false, ls: 5 }]);
    expect(spacedMarkup('A سلام', false, 5)).toEqual({ ls: 5, body: 'A <tspan style="letter-spacing:0">سلام</tspan>', after: 0 });
    expect(spacedMarkup('سلام B', true, 5)).toEqual({ ls: 5, body: '<tspan style="letter-spacing:0">سلام </tspan>B', after: 0 });
    expect(spacedMarkup('A سلام B', false, 5).after).toBe(5);
    expect(spacedPieces('A سلام B', false, 0)).toHaveLength(1);
  });
  it('knows a text of which every letter joins, so that the setting can say why it does nothing', () => {
    Object.entries(JOINED).forEach(([name, word]) => expect(isJoinedText(`${word}, 12!`), name).toBe(true));
    for (const t of ['', '12, 34', 'বাংলা', 'سلام world', 'हिन्दी', 'שלום']) expect(isJoinedText(t), t).toBe(false);
    expect(splitScriptRuns('عدد 12 hello').map(r => [r.text.trim(), r.joined]).filter(([t]) => t)).toEqual([['عدد', true], ['12', true], ['hello', false]]);
  });
  it('is said on the Proof page too, for a font of such a script', async () => {
    const page = async (t) => renderToString(<ProofPage project={await openProject(await font(t), { parseCff: (b) => opentype.parse(b) })} family="F" />);
    expect(await page('سلامكتب')).toContain('Letter spacing is not used here'); expect(await page('Hamburg')).not.toContain('Letter spacing is not used here');
  });
});

describe('a line of text to draw in', () => {
  it('keeps what stands after a slash in Bangla, as in every other script', () => {
    const names = new Map([['ক', 3], ['A', 1]]);
    for (const t of ['এবং/অথবা', '৫/৭', '১/২ কাপ']) expect(parseEditText(t, names)).toEqual([{ type: 'text', text: t }]);
    expect(parseEditText('/ক /A', names)).toEqual([{ type: 'glyph', gid: 3, name: 'ক' }, { type: 'glyph', gid: 1, name: 'A' }]);
  });
});

describe('the vendor ID of a font', () => {
  it('holds only the signs its table can, whatever was typed', async () => {
    const p = await openProject(await font('AB'), { parseCff: (b) => opentype.parse(b) }); const inFile = (q) => new TextDecoder('latin1').decode(writeOS2(q.os2).subarray(58, 62));
    expect([vendorTag('বাংল'), vendorTag(''), vendorTag(undefined), vendorTag('Aব'), vendorTag('ABCDE')]).toEqual([null, null, null, 'A   ', 'ABCD']);
    const { project: none, changes } = applyBatch(p, { vendor: 'বাংল' }); expect(changes).not.toContain('vendor'); expect(inFile(none)).toBe('NONE');
    const { project: some } = applyBatch(p, { vendor: 'MSক' }); expect(some.os2.achVendID).toBe('MS  '); expect(inFile(some)).toBe('MS  ');
  });
});

describe('the service worker looks up a kept file', () => {
  const start = () => { // (a stand-in that finds a file as the browser does: by the whole address, unless it is told to look at them all)
    const on = {}; const all = []; const kept = new Set(['https://x.test/assets/a.js', 'https://x.test/guides']);
    const caches = { match: async (req, o) => { if (o?.ignoreSearch) all.push(req); const url = typeof req === 'string' ? new URL(req, 'https://x.test/').href : req.url; return kept.has(url) ? { kept: url } : undefined; } };
    const self = { addEventListener: (name, fn) => { on[name] = fn; }, location: { origin: 'https://x.test', href: 'https://x.test/sw.js' } };
    vm.runInNewContext(fs.readFileSync('src/sw-template.js', 'utf8'), { self, caches, fetch: async () => { throw new TypeError('offline'); }, URL, setTimeout, clearTimeout, Promise });
    return { all, ask: (path, mode = 'cors') => { let answer; on.fetch({ request: { method: 'GET', mode, url: `https://x.test${path}` }, respondWith: (p) => { answer = p; } }); return answer; } };
  };
  it('by its address, and never by going through every kept one', async () => {
    const sw = start(); expect(await sw.ask('/assets/a.js')).toEqual({ kept: 'https://x.test/assets/a.js' }); expect(sw.all).toEqual([]);
  });
  it('also when the address has a query', async () => {
    const sw = start(); expect(await sw.ask('/assets/a.js?v=2')).toEqual({ kept: 'https://x.test/assets/a.js' }); expect(await sw.ask('/guides?from=mail', 'navigate')).toEqual({ kept: 'https://x.test/guides' }); expect(sw.all).toEqual([]);
  });
});
