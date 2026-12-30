// The Proof page's test of legibility: a line blurred, small and pale, and letters easily taken for each other.
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { greyFor, lookAlikes } from '../src/studio/lookAlikes.js';
import LegibilityPage from '../src/studio/LegibilityPage.jsx';

const having = (letters) => (text) => [...new Set(text)].filter(c => ![...letters].includes(c));
const all = () => [];

describe('look-alikes', () => {
  it('are the pairs of the script that the font can write', () => {
    expect(lookAlikes('Beng', all).map(s => s.join(''))).toEqual(expect.arrayContaining(['বর', 'ঘয', 'ড\u09A1\u09BC']));
    expect(lookAlikes('Beng', having('বরঘ')).map(s => s.join(''))).toEqual(['বর']); expect(lookAlikes('Latn', having('Il1rnm')).map(s => s.join(' '))).toEqual(['I l 1', 'm rn']); expect(lookAlikes('Zzzz', all)).toEqual([]);
    // a letter with its dot can be one glyph of its own, or a letter and a dot
    [['ড\u09BC'], ['ড\u09DC']].forEach(([has]) => { expect(lookAlikes('Beng', having(has))).toEqual([['ড', '\u09A1\u09BC']]); });
  });
  it('greys stand out by the ratio asked for, on white and on black', () => {
    const light = (v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
    [1.5, 2, 4.5, 7].forEach((r) => { expect(1.05 / (light(greyFor(r)) + 0.05)).toBeCloseTo(r, 1); expect((light(greyFor(r, true)) + 0.05) / 0.05).toBeCloseTo(r, 0); }); expect(greyFor(21)).toBe(0); expect(greyFor(21, true)).toBe(255);
  });
});

describe('the page', () => {
  it('shows the line four ways and the pairs', () => {
    const html = renderToStaticMarkup(<LegibilityPage script="Beng" text="আমার বাংলা" dir="auto" style={{ fontFamily: '"F"' }} lacking={having('বর')} />);
    ['plain', 'blurred', 'small', 'pale'].forEach(w => expect(html).toContain(`data-way="${w}"`)); expect(html).toContain('blur(1.5px)'); expect(html).toContain('<span>ব</span><span>র</span>');
    expect(renderToStaticMarkup(<LegibilityPage script="Beng" text="ক" dir="auto" style={{}} lacking={having('ক')} />)).toContain('no two letters yet');
  });
});
