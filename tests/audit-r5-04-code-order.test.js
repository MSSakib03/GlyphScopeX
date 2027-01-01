// Feature code whose lookups work on each other: a feature's lookups act one after another, as other compilers have it.
// (What is expected here is what HarfBuzz makes of the same text with tables that fontTools compiled from the same code.)
import { beforeAll, describe, expect, it } from 'vitest';
import { compileProject } from '../src/fontlab/engine/project.js';
import { applyFea, parseFea, projectToFea } from '../src/fontlab/engine/fea.js';
import { getHarfBuzz } from '../src/utils/hb.js';
import { boxFont, shaperOf } from './fea-font.helper.js';

let hb; const fonts = {}; beforeAll(async () => { hb = await getHarfBuzz(); for (const s of ['latn', 'beng']) fonts[s] = await boxFont(s); });
const read = (p, fea) => applyFea(p, parseFea(fea, p));
const named = (p, text, ...how) => shaperOf(hb, compileProject(p))(text, ...how).map(g => p.glyphs[g[0]].name).join(' ');
/** The code as it acts, and as it acts written out by the app and read by a font without it. */
const both = (p, fea, text, ...how) => { const q = read(p, fea); return [named(q, text, ...how), named(read(p, projectToFea(q)), text, ...how)]; };

describe('lookups of one feature', () => {
  it.each([
    ['ffg', 'one.x', 'feature liga { lookup A { sub f f by f_f; } A; lookup B { sub f_f g by one.x; } B; } liga;'],
    ['a', 'c', 'lookup A { sub a by b; } A; lookup B { sub b by c; } B; feature calt { lookup A; lookup B; } calt;'],
    ['a', 'a c d', 'feature calt { lookup A { sub a by a b; } A; lookup B { sub b by c d; } B; } calt;'],
    ['a', 'c', 'feature calt { lookup A { sub a by b; } A; } calt; feature calt { lookup B { sub b by c; } B; } calt;'],
    ['abc', 'a d', 'feature liga { lookup A { sub b c by d; } A; lookup B { sub a b c by e; } B; } liga;'],
    ['abc', 'd c', 'feature liga { lookup A { sub a b by d; } A; lookup B { sub a b c by e; } B; } liga;'],
  ])('%s → %s', (text, want, fea) => { expect(both(fonts.latn, fea, text)).toEqual([want, want]); });
  it('that do not meet stay rules, to be changed on their page', () => {
    const q = read(fonts.latn, 'feature liga { lookup A { sub a b c by one.x; } A; lookup B { sub a b by d; } B; lookup C { sub f f by f_f; } C; } liga;');
    expect(q.rules).toHaveLength(3); expect(q.design.lookups).toBeUndefined(); expect(named(q, 'abcabff')).toBe('one.x d f_f');
  });
  it('one language after all of them', () => {
    expect(both(fonts.latn, 'languagesystem DFLT dflt; languagesystem latn dflt; languagesystem latn TRK; feature calt { sub a by b; script latn; language TRK; sub b by c; } calt;', 'a', '', 'tr')).toEqual(['c', 'c']);
  });
});

it('a lookup written first for one feature does not bring its later rules before another feature', () => {
  expect(both(fonts.latn, 'lookup Z { sub g by e; } Z; feature calt { sub a by b; } calt; feature rlig { lookup Z; sub a by c; } rlig;', 'ag')).toEqual(['b e', 'b e']);
});

it('what is written for the old tag of an Indic script alone stays out of the new one', () => {
  const fea = 'languagesystem DFLT dflt; languagesystem beng dflt; languagesystem bng2 dflt;\nfeature pres { sub uni09A4 by uni09AF; } pres; feature psts { script beng; sub uni0995 by ka.alt; } psts;';
  expect(both(fonts.beng, fea, 'কত')).toEqual(['uni0995 uni09AF', 'uni0995 uni09AF']);
  // (where the new one has nothing, text programs take the old one)
  expect(named(read(fonts.beng, 'languagesystem DFLT dflt; languagesystem beng dflt; languagesystem bng2 dflt;\nfeature psts { script beng; sub uni0995 by ka.alt; } psts;'), 'ক')).toBe('ka.alt');
});

it('a pair that moves its second glyph leaves the kerning of the others beside it', () => {
  const p = fonts.latn; const bare = shaperOf(hb, compileProject(p))('AVA').map(g => g[1]); const q = read(p, 'feature dist { pos A V -40; pos V A -30; pos T <-10 0 -10 0> a <5 0 5 0>; } dist;');
  expect(shaperOf(hb, compileProject(q))('AVA').map((g, i) => g[1] - bare[i])).toEqual([-40, -30, 0]);
});

it('a pair of single glyphs behind a break of the classes still acts', () => {
  const p = fonts.latn; const bare = shaperOf(hb, compileProject(p))('Tb')[0][1]; const code = (tag) => `feature ${tag} { pos [T] [period] 60; subtable; enum pos [T] [b c] -44; } ${tag};`;
  ['dist', 'kern'].forEach(tag => expect([tag, shaperOf(hb, compileProject(read(p, code(tag))))('Tb')[0][1] - bare]).toEqual([tag, -44]));
  expect(parseFea(code('kern'), p).problems).toEqual([]);
});
