import { describe, it, expect } from 'vitest';
import { scriptOf, scriptOfName, scriptsOfText, consonantsOf, charactersOfScript } from '../src/fontlab/engine/scripts';
import { sectionOfCp, sectionInfo, targetSet, LANGUAGES, scriptIdOf } from '../src/studio/glyphSets';

describe('scripts', () => {
  it('places characters of many scripts', () => {
    expect(scriptOf(0x0995)).toBe('Beng');
    expect(scriptOf(0x0628)).toBe('Arab');
    expect(scriptOf(0x0E01)).toBe('Thai');
    expect(scriptOf(0xAC00)).toBe('Hang');
    expect(scriptOf(0x4E00)).toBe('Hani');
    expect(scriptOf(0x13A0)).toBe('Cher');
    expect(scriptOf(0x41)).toBe('Latn');
    expect(scriptOf(0x2C)).toBe('Zyyy');
    expect(scriptsOfText('नमस्ते abc')[0]).toBe('Deva');
  });
  it('reads a script from glyph names', () => {
    expect(scriptOfName('beh-ar.init')).toBe('Arab');
    expect(scriptOfName('uni0915_uni094D_uni0937')).toBe('Deva');
    expect(scriptOfName('ka-deva')).toBe('Deva');
    expect(scriptOfName('f_i')).toBe('Latn');
    expect(scriptIdOf({ name: 'k_ssa-deva', unicodes: [] })).toBe('Deva');
  });
  it('knows consonants and sections', () => {
    expect(consonantsOf('Deva')).toContain(0x0915);
    expect(consonantsOf('Deva')).not.toContain(0x0905);
    expect(sectionOfCp(0x0905)).toBe('Deva:vowels');
    expect(sectionOfCp(0x0915)).toBe('Deva:consonants');
    expect(sectionOfCp(0x093F)).toBe('Deva:marks');
    expect(sectionOfCp(0x41)).toBe('Latn:upper');
    expect(sectionOfCp(0x0628)).toBe('Arab:letters');
    expect(sectionInfo('Arab:letters').label).toBe('Arabic letters');
    expect(charactersOfScript('Arab', /Presentation Forms/).some(cp => cp >= 0xFB50 && cp <= 0xFEFF)).toBe(false);
  });
  it('offers every CLDR language as a target set', () => {
    expect(LANGUAGES.length).toBeGreaterThan(250);
    const ar = targetSet('lang:ar');
    expect(ar.script).toBe('Arab');
    expect(ar.cps).toContain(0x0628);
    expect(ar.cps).toContain(0x25CC);
    expect(targetSet('lang:ru').cps).toContain(0x416); // Ж from ж
    expect(targetSet('bangla').cps).toContain(0x0995);
    expect(targetSet('script:Thai').cps).toContain(0x0E01);
  });
});

describe('language coverage', () => {
  it('counts a language when every letter is there, as itself or letter + mark', async () => {
    const { languageCoverage } = await import('../src/studio/glyphSets');
    const cps = [...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'].map(c => c.codePointAt(0));
    const ink = [[{ x: 0, y: 0, on: true }]]; // only drawn letters count
    const p = { glyphs: cps.map(cp => ({ name: String.fromCodePoint(cp), unicodes: [cp], contours: ink })) };
    const cov = languageCoverage(p);
    expect(cov.supported.map(l => l.code)).toContain('en');
    expect(cov.supported.map(l => l.code)).not.toContain('de');
    const withMarks = { glyphs: [...p.glyphs, { name: 'dieresiscomb', unicodes: [0x308], contours: ink }, { name: 'germandbls', unicodes: [0xDF], contours: ink }, { name: 'uni1E9E', unicodes: [0x1E9E], contours: ink }] };
    expect(languageCoverage(withMarks).supported.map(l => l.code)).toContain('de');
  });
});

describe('Korean sets', () => {
  it('carry the jamo the syllables are built from', async () => {
    const { targetSet } = await import('../src/studio/glyphSets');
    const ko = targetSet('lang:ko').cps;
    expect(ko).toContain(0x3131);
    expect(ko).toContain(0x3163);
    expect(ko).toContain(0xAC00);
    expect(targetSet('script:Hang').cps).toContain(0x3131);
  });
});
