// What a new font of a script holds: its basic set always, and any of the presets, languages and blocks joined with it.
import { describe, expect, it } from 'vitest';
import { LANGUAGES, targetSet } from '../src/studio/glyphSets.js';
import { PRESETS, SHAPES } from '../src/studio/typePictures.js';
import { GROUPS, OTHERS, findScripts, lettersOf, presetsOf, setOfLanguage, toggleAll, toggleSets, usualSet, withBasics, withShape } from '../src/studio/scriptList.js';
import { charsFor } from '../src/studio/startFont.js';
import { SCRIPTS } from '../src/fontlab/engine/scripts.js';

const on = (picks, s) => presetsOf(picks, s).rows.filter(r => r.on).map(r => r.name); const chars = (picks) => new Set(charsFor({ picks }));
describe('the presets of a script', () => {
  it('two that share letters are joined and a shared letter counts once', () => {
    const base = ['lang:en']; const west = toggleSets(base, 'Latn', ['latin-core']); const both = toggleSets(west, 'Latn', ['lang:vi']); expect(on(both, 'Latn')).toEqual(['Basic', 'Western Europe', 'Vietnamese']); expect(presetsOf(both, 'Latn').all).toBe('mixed');
    const a = lettersOf(west, 'Latn').more; const b = lettersOf(toggleSets(base, 'Latn', ['lang:vi']), 'Latn').more; const c = lettersOf(both, 'Latn').more; expect(c).toBeGreaterThan(Math.max(a, b)); expect(c).toBeLessThan(a + b); // (à, é and others are in both)
  });
  it('All, and All again', () => {
    for (const s of Object.keys(PRESETS)) {
      const base = withBasics([usualSet(s)]); expect(presetsOf(base, s).all, s).toBe(false); const all = toggleAll(base, s); expect(presetsOf(all, s).all, s).toBe(true); expect(on(all, s), s).toHaveLength(PRESETS[s].length);
      const has = chars(all); const lacks = [...LANGUAGES.filter(l => l.script === s).map(l => `lang:${l.code}`), ...PRESETS[s].flatMap(x => x[0])].filter(id => targetSet(id).cps.some(cp => !has.has(cp))); expect(lacks, s).toEqual([]);
      expect(toggleAll(all, s), s).toEqual(base); if (PRESETS[s].length < 3) continue; const some = toggleSets(base, s, [].concat(PRESETS[s][1][0])); expect(presetsOf(toggleAll(some, s), s).all, s).toBe(true);
    }
  }, 60000);
  it('one taken out of All leaves the others; the basic set stays whatever is pressed', () => {
    const all = toggleAll(['lang:ar'], 'Arab'); const less = toggleSets(all, 'Arab', ['lang:ps']); expect(on(less, 'Arab')).toEqual(PRESETS.Arab.map(r => r[1]).filter(n => n !== 'Pashto')); expect(presetsOf(less, 'Arab').all).toBe('mixed');
    expect(toggleSets(['lang:ar'], 'Arab', ['lang:ar'])).toEqual(['lang:ar']); expect(withBasics(['lang:vi'])).toEqual(['lang:en', 'lang:vi']);
  });
  it('a language, a block and a preset are used together, and All does not take the block away', () => {
    let p = toggleSets(['lang:en'], 'Latn', ['lang:yo']); p = toggleSets(p, 'Latn', ['block:Latin Extended-B']); p = toggleSets(p, 'Latn', ['lang:vi']); expect(p).toEqual(['lang:en', 'lang:yo', 'block:Latin Extended-B', 'lang:vi']); expect(toggleAll(toggleAll(p, 'Latn'), 'Latn')).toEqual(['lang:en', 'block:Latin Extended-B']);
    expect(lettersOf(p, 'Latn', 'ꬲ').all).toBe(lettersOf(p, 'Latn').all + 1);
  });
  it('the line counts what is made of letter and mark: Vietnamese 132 of 134', () => { expect(lettersOf(['lang:en', 'lang:vi'], 'Latn')).toMatchObject({ more: 134, built: 132 }); });
  it('another script beside it is left alone', () => { expect(toggleSets(['lang:hi', 'lang:en'], 'Latn', ['lang:vi'])).toEqual(['lang:hi', 'lang:en', 'lang:vi']); });
  it('Han is drawn in one of its shapes', () => { const set = setOfLanguage(SHAPES.Hani[1][0]); expect(withShape(['step:zh:gb1', 'lang:en'], 'Hani', set)).toEqual([set, 'lang:en']); });
});
describe('the list of scripts', () => {
  it('holds every script there is, each with a set of its own', () => { const ids = [...GROUPS.flatMap(g => g[1]), ...OTHERS]; expect(new Set(ids).size).toBe(ids.length); SCRIPTS.filter(s => !['Zsym', 'Hira'].includes(s.id)).forEach(s => expect(ids, s.id).toContain(s.id)); ids.forEach(id => expect(targetSet(usualSet(id))?.cps.length, id).toBeGreaterThan(5)); }, 30000);
  it('Bengali holds the two Assamese letters, and Assamese is found as Bengali', () => { const b = targetSet('bengali'); [0x9F0, 0x9F1, 0x9B0].forEach(cp => expect(b.cps).toContain(cp)); expect(b.label).toBe('Bengali'); expect(findScripts('assam')).toEqual([expect.objectContaining({ id: 'Beng', set: 'bengali' })]); });
  it('is searched by script and by language', () => { expect(findScripts('hang')[0]).toMatchObject({ id: 'Hang' }); expect(findScripts('yoruba')[0]).toMatchObject({ id: 'Latn', set: 'lang:yo', of: 'Latin' }); expect(findScripts('hiragana')[0].id).toBe('Kana'); expect(findScripts('xyzzy')).toEqual([]); });
});
