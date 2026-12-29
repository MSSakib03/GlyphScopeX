// The glyph viewer: found in the deep audit, round 2.
import { describe, expect, it } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { pairsWith } from '../src/components/kernFilter.js';
import { renumbered } from '../src/utils/viewer.js';
import { mappedCodes } from '../src/utils/codepoints.js';
import { SubsetDialog } from '../src/components/ExportDialogs.jsx';

describe('the filter of the kerning list', () => {
  const pair = (a, b) => ({ a, b }); const names = (list) => list.map(p => p.a + p.b);
  const RRA = '\u09dc', YYA = '\u09df'; // ড় and য় as one character, as fonts have them
  const pairs = [pair('ট', RRA), pair(RRA, 'ট'), pair('ড', 'ট'), pair(YYA, 'া'), pair('ক্ষ', 'ট'), pair('A', 'V'), pair('V', 'A'), pair('f', 'i'), pair('ffi', 'o'), pair('é', 'V')];
  it('finds a letter typed as its base and its mark', () => {
    expect(names(pairsWith(pairs, 'ড\u09bc'))).toEqual(names(pairsWith(pairs, RRA)));
    expect(pairsWith(pairs, 'ড\u09bc')).toHaveLength(2);
    expect(pairsWith(pairs, 'য\u09bc')).toEqual([pairs[3]]);
    expect(pairsWith(pairs, 'e\u0301')).toEqual([pairs[9]]);
  });
  it('takes such a letter, or a conjunct, with another letter as that pair', () => {
    expect(pairsWith(pairs, 'টড\u09bc')).toEqual([pairs[0]]);
    expect(pairsWith(pairs, `ট${RRA}`)).toEqual([pairs[0]]);
    expect(pairsWith(pairs, 'ক্ষট')).toEqual([pairs[4]]);
  });
  it('finds what it found before', () => {
    expect(pairsWith(pairs, 'AV')).toEqual([pairs[5]]);
    expect(pairsWith(pairs, 'fi')).toEqual([pairs[7]]);
    expect(pairsWith(pairs, 'ffi')).toEqual([pairs[8]]);
    expect(pairsWith(pairs, 'AxV')).toEqual([pairs[5], pairs[6], pairs[9]]);
    expect(pairsWith(pairs, 'xy')).toEqual([]);
    expect(pairsWith(pairs, '  ')).toBe(pairs);
  });
});

describe('a font that lists characters it lacks, pointed at .notdef', () => {
  const font = { tables: { cmap: { glyphIndexMap: { 65: 3, 66: 4, 8253: 0 } } } }; // (Liberation Sans has about 60)
  it('has only the characters it has a glyph for', () => {
    expect([...mappedCodes(font)]).toEqual([65, 66]); expect(mappedCodes(null).size).toBe(0);
  });
  it('is said so in the subset dialog', () => {
    const state = { isOpen: true, source: 'text', text: 'A\u203d', ranges: '', formats: { sfnt: true }, staticInstance: true, dropHinting: false };
    expect(renderToString(<SubsetDialog state={state} setState={() => {}} available={mappedCodes(font)} targetCount={0} scope="all" />)).toContain('1 character<');
  });
});

describe('Undo in the message about removed glyphs', () => {
  it('puts back the same glyphs after a newer version of the font took its place', () => {
    expect([...renumbered(new Set([2, 3]), new Map([[1, 5], [2, 6]]))]).toEqual([6]);
  });
});
