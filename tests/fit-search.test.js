import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { matches, searchRank } from '../src/editor/glyphSearch.js';
import { charName, isNameQuery, namedBy } from '../src/editor/charNames.js';
import { createNameLookup } from '../src/unicodeNames.js';
import { PROFILES, controlLetters } from '../src/fontlab/engine/scriptProfiles.js';
import { fontOf } from './fit-hand.js';

const found = (p, q) => p.glyphs.flatMap((g, i) => (!g.removed && i && matches(p, i, q) ? [g.unicodes.length ? String.fromCodePoint(g.unicodes[0]) : g.name] : []));

describe('the compact table of names', () => {
  it('is small, and says what the Unicode names say', () => {
    const size = fs.statSync(new URL('../src/editor/charNamesData.js', import.meta.url)).size; expect(size).toBeLessThan(80000);
    const full = createNameLookup(); const hex = (cp) => cp.toString(16).toUpperCase().padStart(4, '0');
    [0x41, 0xB4, 0xE9, 0x301, 0x995, 0x9CD, 0x9BE, 0x915, 0x627, 0x628, 0xB95, 0xE01, 0xE48, 0x3042, 0x30A2, 0x5D0, 0x1200, 0x3B1, 0x416, 0x20AC, 0x2014].forEach((cp) => { expect(charName(cp), hex(cp)).toBe(full(hex(cp)).toLowerCase()); });
    expect(charName(0x4E00)).toBe(''); expect(charName(0xE000)).toBe('');
  });
  it('has a name for the letters every profile begins with (Chinese characters have none)', () => {
    PROFILES.filter(p => p.id !== 'Hani').forEach((p) => { controlLetters(p.id).forEach((ch) => { expect(charName(ch.codePointAt(0)), `${p.id} ${ch}`).not.toBe(''); }); });
  });
  it('finds a character by whole words of its name, and by what people call it', () => {
    expect(namedBy(0xB4, 'acute')).toBe(true); expect(namedBy(0xB4, 'acute accent')).toBe(true); expect(namedBy(0xE9, 'acute')).toBe(true); expect(namedBy(0x61, 'acute')).toBe(false);
    expect(namedBy(0x995, 'ka')).toBe(true); expect(namedBy(0x996, 'ka')).toBe(false); expect(namedBy(0x995, 'bengali ka')).toBe(true); expect(namedBy(0x915, 'bengali ka')).toBe(false);
    expect(namedBy(0x627, 'alef')).toBe(true); expect(namedBy(0x627, 'alif')).toBe(true); expect(namedBy(0x623, 'alef')).toBe(true); expect(namedBy(0x628, 'alef')).toBe(false);
    expect(namedBy(0x9CD, 'hasant')).toBe(true); expect(namedBy(0x94D, 'halant')).toBe(true); expect(namedBy(0x9CD, 'virama')).toBe(true); expect(namedBy(0x995, 'hasant')).toBe(false);
    expect(namedBy(0x9BE, 'matra')).toBe(true); expect(namedBy(0xFC, 'umlaut')).toBe(true); expect(namedBy(0x2E, 'period')).toBe(true); expect(namedBy(0xB4, 'acu')).toBe(true); expect(namedBy(0x995, 'k')).toBe(false);
    expect(['acute', 'ka', 'vowel sign aa', 'Alef'].map(isNameQuery)).toEqual([true, true, true, true]); expect(['a', 'ক', 'U+0995', '0995', '*.ss01', 'is:empty', 'কত'].map(isNameQuery)).toEqual([false, false, false, false, false, false, false]);
  });
});

describe('the search of the Font tab, the font map and the command list (H2-029)', () => {
  it('reads a word as a name first: "acute" is the acute and the letters with one, not a, c, e, t, u', async () => {
    const p = await fontOf(['lang:en', 'lang:fr'], ['Latn'], { extra: '´\u0301' });
    const acute = found(p, 'acute'); expect(acute).toContain('´'); expect(acute).toContain('é'); expect(acute).toContain('\u0301');
    ['a', 'c', 'e', 't', 'u'].forEach(ch => expect(acute).not.toContain(ch));
    expect(found(p, 'acute accent')).toEqual(expect.arrayContaining(['´', '\u0301'])); expect(found(p, 'acute accent')).not.toContain('é'); expect(found(p, 'grave')).toContain('è'); expect(found(p, 'grave')).not.toContain('g');
    // the plain sign stands before the letters built on it
    const gid = (ch) => p.glyphs.findIndex(g => g.unicodes.includes(ch.codePointAt(0)));
    expect(searchRank(p, gid('´'), 'acute')).toBe(0); expect(searchRank(p, gid('é'), 'acute')).toBe(1); expect(searchRank(p, gid('a'), 'acute')).toBe(3);
    // by code, by the character itself, and by part of a glyph's own name
    expect(found(p, 'U+00B4')).toEqual(['´']); expect(found(p, '00B4')).toContain('´'); expect(found(p, '´')).toEqual(['´']); expect(found(p, '0301')).toContain('\u0301'); // (four figures are also those figures: the Font tab puts the character first)
    expect(found(p, 'uni00')).toContain('´'); expect(found(p, 'uni00').every(ch => ch.codePointAt(0) < 0x100)).toBe(true);
    // a word that names nothing is still its letters; one letter is that letter
    expect(found(p, 'xz').sort()).toEqual(['x', 'z']); expect(found(p, 'a')).toEqual(['a']); expect(found(p, 'no').sort()).toEqual(['n', 'o']);
    // a name of characters the font does not have finds nothing, not its letters; a word that is no name is its letters
    const en = await fontOf(['lang:en'], ['Latn']);
    expect(found(en, 'acute')).toEqual([]); expect(found(en, 'alef')).toEqual([]); expect(found(en, 'the').sort()).toEqual(['e', 'h', 't']); expect(found(en, 'ab').sort()).toEqual(['a', 'b']);
  });
  it('finds Bangla and Arabic letters by name', async () => {
    const bn = await fontOf(['lang:bn'], ['Beng']);
    expect(found(bn, 'ka')).toEqual(['ক']); expect(found(bn, 'U+0995')).toEqual(['ক']); expect(found(bn, 'ক')).toEqual(['ক']); expect(found(bn, 'hasant')).toEqual(['্']); expect(found(bn, 'khanda ta')).toEqual(['ৎ']);
    expect(found(bn, 'vowel sign aa')).toEqual(['া']); expect(found(bn, 'matra').length).toBeGreaterThan(8); expect(found(bn, 'কত').sort()).toEqual(['ক', 'ত']);
    // "ab" is not the glyph uni09AB; a conjunct is found by a letter's name too only through its own name
    expect(found(bn, 'ab')).toEqual([]);
    const ar = await fontOf(['lang:ar'], ['Arab']);
    const alef = found(ar, 'alef'); expect(alef).toContain('ا'); expect(alef).toContain('أ'); expect(alef).not.toContain('ب'); expect(found(ar, 'alif')).toEqual(alef);
    expect(found(ar, 'fina').length).toBeGreaterThan(10); expect(found(ar, 'fina').every(n => n.endsWith('.fina'))).toBe(true);
  });
});
