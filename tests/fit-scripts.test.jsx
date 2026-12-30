import { describe, it, expect, beforeAll } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { presetsFor, TEXT_PRESETS } from '../src/editor/textLine.js';
import { drawGroups } from '../src/studio/drawingOrder.js';
import { commandOffered, pictureNameFor, rulesStepFor } from '../src/studio/scriptTools.js';
import { spacingText, scriptOf } from '../src/fontlab/engine/scripts.js';
import { PROFILES, controlLetters } from '../src/fontlab/engine/scriptProfiles.js';
import ProgressTab from '../src/studio/ProgressTab.jsx';
import { draw, fontOf } from './fit-hand.js';

const none = () => {};
const text = (html) => html.replace(/<!-- -->/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const F = {};
beforeAll(async () => {
  for (const [key, picks, scripts] of [['bn', ['lang:bn'], ['Beng']], ['ta', ['lang:ta'], ['Taml']], ['th', ['lang:th'], ['Thai']], ['ja', ['lang:ja'], ['Hani']], ['ar', ['lang:ar'], ['Arab']], ['en', ['lang:en'], ['Latn']], ['hi', ['lang:hi'], ['Deva']], ['bnen', ['lang:bn', 'lang:en'], ['Beng', 'Latn']]]) F[key] = await fontOf(picks, scripts);
}, 60000);
const scriptsOfText = (s) => new Set([...s].map(ch => scriptOf(ch.codePointAt(0))).filter(id => !['Zyyy', 'Zinh', 'Zzzz'].includes(id)));

describe('text presets come from the font’s own scripts (H2-035)', () => {
  it('offers a Tamil, Thai, Japanese or Arabic font lines of its own script and none of Bangla or Latin', () => {
    [['ta', ['Taml']], ['th', ['Thai']], ['ja', ['Hira', 'Kana', 'Hani']], ['ar', ['Arab']], ['hi', ['Deva']]].forEach(([key, own]) => {
      const list = presetsFor(F[key]); expect(list.length, key).toBeGreaterThan(2);
      list.forEach((x) => { expect(x.label, key).not.toMatch(/Bengali|Bangla|Latin|between n and o|capitals/); expect([...scriptsOfText(x.text)].filter(id => !own.includes(id)), `${key} ${x.label}`).toEqual([]); });
      // each sets only what the font has
      const has = new Set(F[key].glyphs.flatMap(g => g.unicodes)); list.forEach((x) => { expect([...x.text.replace(/\/\?/g, '')].filter(ch => !has.has(ch.codePointAt(0)) && !/[\s\u200c\u200d]/.test(ch)), `${key} ${x.label}`).toEqual([]); });
    });
    expect(presetsFor(F.ta).map(x => x.label)).toEqual(['Tamil: between ந and ப', 'Tamil: with vowel signs', 'Tamil: letters written as one', 'Tamil words']);
    expect(presetsFor(F.th).map(x => x.label)).toEqual(['Thai: between น and อ', 'Thai: with vowel signs', 'Thai words', 'Thai: a line to read']);
    expect(presetsFor(F.ja).map(x => x.label.split(/[: ]/)[0])).toEqual(['Hiragana', 'Hiragana', 'Hiragana', 'Katakana', 'Katakana', 'Katakana', 'Han', 'Han']);
    expect(presetsFor(F.ar).map(x => x.label)).toEqual(['Arabic: between ه and ب', 'Arabic: joined on both sides', 'Arabic words', 'Arabic: a line to read']);
  });
  it('has a conjunct test only where the script makes conjuncts', () => {
    const withTest = (key) => presetsFor(F[key]).some(x => /conjunct/.test(x.label));
    expect(['bn', 'hi', 'ta', 'th', 'ja', 'ar', 'en'].map(withTest)).toEqual([true, true, false, false, false, false, false]);
  });
  it('keeps the Latin and the Bangla lines as they were, each in a font that has the script', () => {
    const was = (script) => TEXT_PRESETS.filter(x => x.script === script);
    const bare = (list) => list.map(x => [x.label, x.text]); expect(bare(presetsFor(F.en))).toEqual(bare(was('latn')));
    was('beng').forEach(x => expect(presetsFor(F.bn).map(y => y.text)).toContain(x.text)); expect(presetsFor(F.bn).some(x => x.script === 'Latn')).toBe(false);
    const both = presetsFor(F.bnen).map(x => x.text); TEXT_PRESETS.forEach(x => expect(both).toContain(x.text)); expect(both[0]).toBe('ক/?ক ব/?ব');
  });
  it('the first line of a new font is of the letters its profile begins with', () => {
    PROFILES.forEach((p) => { const letters = [...spacingText(p.id).replace(/[/? ]/g, '')]; const first = controlLetters(p.id); expect(letters.length, p.id).toBeGreaterThan(0); expect(letters.filter(ch => !first.includes(ch)), p.id).toEqual([]); });
  });
});

describe('Progress names its groups by script (H2-037)', () => {
  const groups = (key) => drawGroups(F[key], 400);
  it('calls vowel signs and tone marks what they are', () => {
    const ta = groups('ta'); expect(ta.filter(g => g.title === 'Vowel signs').flatMap(g => g.glyphs.map(x => x.ch)).join('')).toBe('ாிீுூெேைொோௌ');
    expect(ta.filter(g => g.title === 'More letters').flatMap(g => g.glyphs).every(x => !/\p{M}/u.test(x.ch))).toBe(true);
    const th = groups('th'); expect(th.find(g => g.title === 'Tone marks').glyphs.map(x => x.ch).join('')).toBe('่้๊๋'); expect(th.find(g => g.title === 'Vowel signs').glyphs.length).toBe(7);
    expect(groups('ar').some(g => g.title === 'Vowel marks')).toBe(true);
    [ta, th, groups('ja'), groups('ar'), groups('hi')].forEach(list => list.filter(g => /^More /.test(g.title)).forEach(g => expect(g.glyphs.filter(x => /\p{M}/u.test(x.ch))).toEqual([])));
  });
  it('begins a Japanese font with kana, then the kanji of the first school year, and calls kanji characters', () => {
    const ja = groups('ja'); expect(ja[0].script).toBe('Hira'); expect(ja[0].title).toBe('Key kana'); expect(ja[0].glyphs.map(x => x.ch).join('')).toBe('のあいう');
    const firstHan = ja.findIndex(g => g.script === 'Hani'); expect(ja.slice(0, firstHan).every(g => ['Hira', 'Kana'].includes(g.script))).toBe(true); expect(firstHan).toBeGreaterThan(10);
    const year = ja.filter(g => g.title === 'Kanji of the first school year'); expect(year.length).toBeGreaterThan(7); expect(year[0].glyphs.map(x => x.ch).join('')).toContain('四五六');
    expect(ja.some(g => g.title === 'More letters')).toBe(false); expect(ja.some(g => g.title === 'More characters')).toBe(true); expect(ja.some(g => g.title === 'More kana')).toBe(true);
  });
  it('asks for the sign conjuncts are typed with among the first letters', () => {
    expect(groups('bn')[0].glyphs.map(x => x.ch).join('')).toBe('বকতনা্'); expect(groups('hi')[0].glyphs.map(x => x.ch)).toContain('्'); expect(groups('ta')[0].glyphs.map(x => x.ch)).toContain('்');
    expect(groups('en')[0].glyphs.map(x => x.ch).join('')).toBe('noHO'); expect(groups('th')[0].glyphs.map(x => x.ch).join('')).toBe('นอบก');
  });
  it('has no step about conjuncts in a font whose scripts have none', () => {
    expect(rulesStepFor(F.bn).title).toBe('Conjuncts, ligatures and marks'); expect(rulesStepFor(F.ar).title).toBe('Joining forms, ligatures and marks'); expect(rulesStepFor(F.en).title).toBe('Ligatures and marks');
    expect(rulesStepFor(F.ta).title).toBe('Ligatures and marks'); expect(rulesStepFor(F.ja).title).toBe('Vertical forms and alternates'); expect(rulesStepFor(F.ja).text).toBe('Rules make vertical forms and alternates appear while typing.');
    const page = (p) => text(renderToString(<ProgressTab project={p} apply={none} doc={{ id: 'x', project: p }} issues={[]} groups={drawGroups(p)} onGo={none} />));
    expect(page(F.ja)).not.toMatch(/conjunct/i); expect(page(F.th)).not.toMatch(/conjunct/i); expect(page(F.en)).not.toMatch(/conjunct/i);
    // and a step for the sign while letters are drawn without it
    const drawn = draw(F.bn, 'কত'); expect(page(drawn)).toContain('Draw the hasant ্'); expect(page(drawn)).toContain('Conjuncts will not form until it is drawn.'); expect(page(draw(drawn, '্'))).not.toContain('Draw the hasant');
  });
});

describe('commands of other scripts (H2-040)', () => {
  it('are for fonts that have those scripts', () => {
    expect(['en', 'bn', 'ar', 'ta'].map(k => commandOffered(F[k], 'build-hangul'))).toEqual([false, false, false, false]);
    expect(['en', 'bn', 'ja'].map(k => commandOffered(F[k], 'vert-forms'))).toEqual([false, false, true]);
    expect(['en', 'bn', 'ja', 'ta', 'ar'].map(k => commandOffered(F[k], 'conjuncts'))).toEqual([false, true, false, true, false]);
    expect(commandOffered(F.en, 'undo')).toBe(true);
    expect(pictureNameFor(F.en)).toBe('n.jpg'); expect(pictureNameFor(F.bn)).toBe('ব.jpg'); expect(pictureNameFor(F.ar)).toBe('ا.jpg');
  });
});
