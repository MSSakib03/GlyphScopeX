import { describe, it, expect } from 'vitest';
import { SCRIPT_BY_ID, scriptOf } from '../src/fontlab/engine/scripts.js';
import { ARABIC_KINDS, FAMILIES, PROFILES, brushAngle, controlLetters, guidesFor, hasProfile, kindOf, linesOf, metricsIn, penText, profileIn, profileOf, startFor, withScriptGuides, withoutScriptGuides } from '../src/fontlab/engine/scriptProfiles.js';

const WANTED = ['Beng', 'Deva', 'Guru', 'Gujr', 'Orya', 'Taml', 'Telu', 'Knda', 'Mlym', 'Sinh', 'Thai', 'Laoo', 'Khmr', 'Mymr', 'Tibt', 'Arab', 'Hebr', 'Syrc', 'Thaa', 'Latn', 'Cyrl', 'Grek', 'Armn', 'Geor', 'Ethi', 'Hang', 'Kana', 'Hira', 'Hani', 'Mong', 'Nkoo', 'Tfng', 'Cher'];

describe('script profiles', () => {
  it('has a profile for every script asked for, each of a known family and a known script', () => {
    expect(WANTED.filter(id => !hasProfile(id))).toEqual([]);
    expect(PROFILES.length).toBe(33);
    expect(PROFILES.filter(p => !FAMILIES[p.family] || !SCRIPT_BY_ID[p.id]).map(p => p.id)).toEqual([]);
    expect(new Set(PROFILES.map(p => p.id)).size).toBe(PROFILES.length);
  });
  it('names letters of its own script to draw first, words and a line to read', () => {
    PROFILES.forEach((p) => {
      const first = controlLetters(p.id); expect(first.length, p.id).toBeGreaterThanOrEqual(4);
      const mark = (ch) => /\p{M}/u.test(ch);
      const own = p.id === 'Kana' || p.id === 'Hira' ? ['Kana', 'Hira'] : p.id === 'Hani' ? ['Hani'] : [p.id];
      expect(first.filter(ch => !own.includes(scriptOf(ch.codePointAt(0))) && !mark(ch)), p.id).toEqual([]);
      const full = profileOf(p.id); expect(full.words.length, p.id).toBeGreaterThan(0); expect(full.line.length, p.id).toBeGreaterThan(3);
      expect([...full.line].some(ch => own.includes(scriptOf(ch.codePointAt(0)))), p.id).toBe(true);
      expect(full.care.every(c => c.text), p.id).toBe(true); expect(full.strokes.length, p.id).toBeGreaterThan(2);
    });
  });
  it('takes direction, model and proportions from the script table, never its own copy', () => {
    expect(profileOf('Arab').dir).toBe('rtl'); expect(profileOf('Mong').dir).toBe('ttb'); expect(profileOf('Mong').vertical).toBe(true); expect(profileOf('Hani').vertical).toBe(true);
    expect(profileOf('Beng').model).toBe('indic'); expect(profileOf('Thai').model).toBe('thai');
    expect(PROFILES.every(p => p.metrics === undefined)).toBe(true);
  });
  it('gives the lines of a script as heights, highest first, with the plain names', () => {
    expect(linesOf(profileOf('Beng')).map(l => [l.id, l.y])).toEqual([['top', 850], ['headline', 520], ['base', 0], ['below', -225], ['bottom', -300]]);
    expect(linesOf(profileOf('Latn')).map(l => l.name)).toEqual(['Ascender line', 'Capital height', 'x-height', 'Baseline', 'Descender line']);
    expect(linesOf(profileOf('Arab')).map(l => [l.id, l.y, l.approx])).toEqual([['top', 700, false], ['loop', 450, false], ['tooth', 279, true], ['base', 0, false], ['bowl', -300, true], ['bottom', -400, false]]);
    expect(linesOf(profileOf('Thai')).map(l => l.id)).toEqual(['tone', 'vowel', 'body', 'base', 'below']);
    expect(linesOf(profileOf('Hani')).map(l => [l.id, l.y])).toEqual([['boxTop', 880], ['faceTop', 818], ['centre', 380], ['base', 0], ['faceBottom', -60], ['boxBottom', -120]]);
    // at another size of square, and with a font's own proportions
    expect(linesOf(profileOf('Latn'), null, 2048).find(l => l.id === 'x').y).toBe(1024);
    expect(linesOf(profileOf('Deva'), { ascender: 800, descender: -200, xHeight: 500, capHeight: 700, headline: 610 }).find(l => l.id === 'headline').y).toBe(610);
  });
  it('knows the pen of each script, and says which angles are only a working default', () => {
    expect(profileOf('Latn').pen).toEqual({ brush: 'broad', angle: 30 });
    expect(profileOf('Deva').pen).toEqual({ brush: 'deva-reed', angle: 135 });
    expect(profileOf('Beng').pen).toEqual({ brush: 'bangla-reed', angle: 135, approx: true });
    expect(profileOf('Taml').pen.angle).toBe(null);
    expect(brushAngle(135)).toBe(-45); expect(brushAngle(30)).toBe(30); expect(brushAngle(null)).toBe(null);
    expect(penText(profileOf('Beng').pen)).toBe('A flat pen held at about 135°'); expect(penText(profileOf('Thai').pen)).toBe('A round pen: one thickness everywhere');
  });
  it('has the hands of the Arabic script, each with its pen', () => {
    expect(ARABIC_KINDS.map(k => k.id)).toEqual(['naskh', 'nastaliq', 'kufi', 'ruqah', 'thuluth', 'maghribi']);
    expect(profileOf('Arab').kind).toBe('naskh');
    const n = profileOf('Arab', 'nastaliq'); expect(n.pen).toEqual({ brush: 'nastaliq', angle: 65, approx: true }); expect(n.hand.slope).toBe(15); expect(n.words[0]).toBe('اردو ہے جس کا نام');
    expect(profileOf('Arab', 'thuluth').pen).toEqual({ brush: 'thuluth', angle: 45 });
    expect(profileOf('Arab', 'nothing').kind).toBe('naskh');
    const p = { upm: 1000, glyphs: [], design: { settings: { scripts: ['Arab'], hands: { Arab: 'kufi' } } } };
    expect(kindOf(p, 'Arab')).toBe('kufi'); expect(kindOf(p, 'Latn')).toBe(null); expect(profileIn(p).hand.dot).toBe('square');
  });
  it('gives a plain profile to a script without one', () => {
    const p = profileOf('Runr'); expect(p.plain).toBe(true); expect(p.family).toBe('alphabetic'); expect(p.name).toBe('Runic'); expect(controlLetters('Runr')).toEqual(['ᛁ', 'ᛟ']);
    expect(profileOf('Bali').family).toBe('stacked'); expect(profileOf('Adlm').family).toBe('joined'); expect(profileOf('Bopo').family).toBe('boxed');
  });
  it('lays the lines of a script down as font guides and takes them away again', () => {
    // (where the canvas and Font info keep a font's guides: design.settings.guides, each { y, label })
    const p = { upm: 1000, glyphs: [], os2: { sTypoAscender: 850, sTypoDescender: -300, sxHeight: 520, sCapHeight: 650 }, design: { settings: { scripts: ['Beng'], guides: [{ y: 100, label: 'Mine' }] } } };
    expect(metricsIn(p).headline).toBe(520); expect(metricsIn(p, 610).headline).toBe(610);
    const q = withScriptGuides(p); expect(q.design.settings.guides.map(g => [g.id, g.y, g.label])).toEqual([[undefined, 100, 'Mine'], ['script-Beng-top', 850, 'Top of the signs above'], ['script-Beng-headline', 520, 'Headline'], ['script-Beng-below', -225, 'Bottom of the signs below'], ['script-Beng-bottom', -300, 'Lowest point']]);
    expect(withScriptGuides(q).design.settings.guides.length).toBe(5); expect(q.design.settings.scripts).toEqual(['Beng']);
    expect(withoutScriptGuides(q).design.settings.guides).toEqual([{ y: 100, label: 'Mine' }]); expect(withoutScriptGuides(p)).toBe(p);
    expect(guidesFor(profileOf('Mong'), null, 1000).some(g => g.id.endsWith('spine'))).toBe(false);
  });
  it('says what a new font of some scripts starts from', () => {
    const s = startFor(['Beng', 'Latn', 'Nope']); expect(s.map(x => x.id)).toEqual(['Beng', 'Latn']); expect(s[0].first.slice(0, 2)).toEqual(['ব', 'ক']); expect(s[1].line).toBe('The quick brown fox jumps over the lazy dog'); expect(s[0].lines[1]).toEqual({ id: 'headline', name: 'Headline', y: 520, approx: false });
  });
});
