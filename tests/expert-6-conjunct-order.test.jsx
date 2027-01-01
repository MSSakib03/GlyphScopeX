// Which conjunct first: the order and the shares come from counted text, and say what the counts say.
import { describe, expect, it } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as opentype from 'opentype.js';
import DATA from '../src/data/conjunctCounts.json';
import { conjunctCounts, conjunctToDraw, inTextOrder, perCent, shareOfFirst, shareWritten } from '../src/fontlab/engine/conjunctOrder.js';
import { COMMON_BANGLA_CONJUNCTS } from '../src/fontlab/engine/ligature.js';
import { METRIC_PRESETS, createFont } from '../src/fontlab/engine/newFont.js';
import ConjunctTab from '../src/studio/ConjunctTab.jsx';

describe('the counts', () => {
  it('say where they are from, and hold conjuncts only, normalised, from many to few', () => {
    expect(DATA.Beng).toBeTruthy();
    Object.entries(DATA).forEach(([id, d]) => {
      expect(d).toMatchObject({ licence: 'CC BY-SA 4.0', date: expect.stringMatching(/^\d{4}-\d\d-\d\d$/), url: expect.stringMatching(/^https:\/\/dumps\.wikimedia\.org\//) }); expect(d.words).toBeGreaterThan(1e6);
      const { all, conjuncts } = conjunctCounts(id); const v = { Beng: '\u09CD', Deva: '\u094D' }[id]; const n = all.reduce((s, [, k]) => s + k, 0); expect(n / conjuncts).toBeGreaterThan(0.99); expect(n).toBeLessThanOrEqual(conjuncts);
      all.forEach(([t, k], i) => { expect(t).toBe(t.normalize('NFC')); expect(t.slice(1, -1)).toContain(v); expect(t).not.toContain('\u200C'); expect(k).toBeGreaterThan(0); if (i) expect(k).toBeLessThanOrEqual(all[i - 1][1]); });
      expect(new Set(all.map(([t]) => t)).size).toBe(all.length);
    });
  });
});

describe('the order', () => {
  it('asks for a conjunct without the forms that are drawn once', () => {
    expect(['র্ত', 'প্র', 'ন্য', 'র্ধ্ব', 'ন্ত্য', 'ন্ত্র', 'র্ত্র', 'ক্ষ্য', 'দ্র্য', 'র\u200D্য', 'ড়্গ'].map(x => conjunctToDraw('Beng', x))).toEqual(['', '', '', 'ধ্ব', 'ন্ত', 'ন্ত্র', '', 'ক্ষ', '', '', 'ড়্গ']);
    expect(['र्त', 'त्र', 'र्ष्ट'].map(x => conjunctToDraw('Deva', x))).toEqual(['', 'त्र', 'ष्ट']);
  });
  it('has the most needed first and loses none of the list', () => {
    const had = COMMON_BANGLA_CONJUNCTS.split(' '); const list = inTextOrder('Beng', had); expect(list[0]).toBe('ক্ষ'); had.forEach(x => expect(list).toContain(x)); expect(new Set(list).size).toBe(list.length); expect(inTextOrder('Khmr', ['x'])).toEqual(['x']);
  });
});

describe('the shares', () => {
  it('add up: none, some, and all that is counted', () => {
    const c = conjunctCounts('Beng'); const [a, b] = [shareOfFirst('Beng', 10), shareOfFirst('Beng', 50)]; expect(a).toBeLessThan(b); expect(b).toBeLessThan(1);
    // a font with reph, the phalas and the first 50 writes as much as the first 50 are said to cover
    const first = new Set(c.order.slice(0, 50).map(([t]) => t)); expect(shareWritten('Beng', (t) => { const d = conjunctToDraw('Beng', t); return !d || first.has(d); })).toBeCloseTo(b, 9);
    expect(shareWritten('Beng', () => false)).toBe(0); expect([0, 0.001, 0.5, 0.998, 1].map(perCent)).toEqual([0, 1, 50, 99, 100]);
  });
  it('stand on the page with their source', async () => {
    const p = await createFont({ family: 'B', upm: 1000, metrics: METRIC_PRESETS.latin, cps: [...'কষত্'].map(ch => ch.codePointAt(0)), opentype, parseCff: (b) => opentype.parse(b) }); const none = () => {};
    const html = renderToStaticMarkup(<ConjunctTab project={p} apply={none} buffer={null} text="" setText={none} onOpenGlyph={none} onFiles={none} />);
    expect(html).toContain(`the first 50 cover ${perCent(shareOfFirst('Beng', 50))}%`); expect(html).toContain('CC BY-SA 4.0'); expect(html).not.toContain('This font joins'); // (nothing is said of the font before it is tried out)
    expect(html.indexOf('aria-label="ক্ষ:')).toBeLessThan(html.indexOf('aria-label="ন্ত:'));
  });
});
