import { describe, it, expect } from 'vitest';
import { compileProject } from '../src/fontlab/engine/project.js';
import { readSfnt } from '../src/fontlab/engine/sfnt.js';
import { getHarfBuzz, layoutLine } from '../src/utils/hb.js';
import { buildFontFile } from '../src/fontlab/labExport.js';
import { emptySlots, undrawnChars, withoutEmptySlots, withoutUndrawn } from '../src/studio/exportTools.js';
import { featureGaps, rulesWaitingForLetters } from '../src/fontlab/engine/gaps.js';
import { rulesWaiting } from '../src/fontlab/engine/rules.js';
import { checkProject } from '../src/fontlab/engine/health.js';
import { profileOf, signOf, formsConjuncts } from '../src/fontlab/engine/scriptProfiles.js';
import { draw, fontOf, gidOf } from './fit-hand.js';

const tables = (b) => [...readSfnt(b).tables.keys()];
const names = async (p, buffer, text) => { const hb = await getHarfBuzz(); return layoutLine(hb, buffer, text, { fontSize: 1000 }).glyphs.map(g => p.glyphs[g.id]?.name ?? g.id); };
const file = (p, leaveOut = true) => buildFontFile(leaveOut ? withoutUndrawn(p) : withoutEmptySlots(p), { format: 'ttf', compact: true });
// the names of the glyphs a file sets a text with (its own numbers: read from its post table by opentype)
const inFile = async (buffer, text) => { const opentype = await import('opentype.js'); const f = opentype.parse(buffer); const hb = await getHarfBuzz(); return layoutLine(hb, buffer, text, { fontSize: 1000 }).glyphs.map(g => f.glyphs.get(g.id).name); };

describe('what the text tab shows is what the downloaded font does (H2-005)', () => {
  it('with ক and ত drawn and no hasant, neither the preview nor the file forms ক্ত, and the check says why', async () => {
    const p = draw(await fontOf(['lang:bn'], ['Beng']), 'কত');
    const conj = p.glyphs.find(g => g.meta?.conjunct?.text === 'ক্ত'); expect(conj.contours.length).toBeGreaterThan(0); // the draft is there
    // the preview: the letters and the place of the sign, not the conjunct
    expect(await names(p, compileProject(p), 'ক্ত')).toEqual(['uni0995', 'uni09CD', 'uni09A4']);
    // the file: the same letters, no rule for a sign that is not in it
    const buf = await file(p); expect(await inFile(buf, 'কত')).toEqual(['uni0995', 'uni09A4']);
    const f = (await import('opentype.js')).parse(buf); expect(f.charToGlyphIndex('্')).toBe(0);
    // said in plain words, with the glyph to draw
    const gaps = featureGaps(p); expect(gaps.map(g => g.id)).toEqual(['sign-Beng']);
    expect(gaps[0].text).toMatch(/^Conjuncts will not form: the hasant ্ is not drawn \(\d+ conjuncts and forms wait for it\)\.$/);
    expect(gaps[0].draw).toEqual([gidOf(p, '্')]); expect(gaps[0].sign).toBe('্'); expect(gaps[0].rules).toBeGreaterThan(2);
    const issue = checkProject(p, { madeHere: true }).find(i => i.id === 'gap-sign-Beng'); expect(issue.severity).toBe('warning'); expect(issue.title).toBe('Conjuncts will not form: the hasant ্ is not drawn'); expect(issue.glyphs).toEqual([gidOf(p, '্')]);
  });
  it('after the hasant is drawn the preview and the file both form ক্ত, and nothing is left to say', async () => {
    const p = draw(await fontOf(['lang:bn'], ['Beng']), 'কত্');
    expect(await names(p, compileProject(p), 'ক্ত')).toEqual(['uni0995_uni09A4']);
    const buf = await file(p); expect(tables(buf)).toContain('GSUB'); expect(await inFile(buf, 'ক্ত')).toEqual(['uni0995_uni09A4']);
    expect(await inFile(await file(p, false), 'ক্ত')).toEqual(['uni0995_uni09A4']);
    expect(featureGaps(p)).toEqual([]); expect(checkProject(p, { madeHere: true }).some(i => i.id.startsWith('gap-'))).toBe(false);
    // a conjunct with a letter still to draw waits for that letter, not for the sign
    expect(rulesWaiting(p).some(w => w.name === 'uni09CD')).toBe(false); expect(rulesWaitingForLetters(p)).toBe(0); // (its own drawing is not there yet either: that is said as a glyph to draw)
  });
  it('puts no empty glyph in the file: the places kept for conjuncts not drawn yet stay out, and are counted', async () => {
    const p = draw(await fontOf(['lang:bn'], ['Beng']), 'কত');
    const slots = emptySlots(p); const chars = undrawnChars(p); expect(slots.length).toBeGreaterThan(100); expect(chars.length).toBeGreaterThan(100);
    const live = p.glyphs.filter(g => !g.removed).length;
    const opentype = await import('opentype.js');
    const lean = opentype.parse(await file(p)); expect(lean.glyphs.length).toBe(live - slots.length - chars.length);
    const listed = Array.from({ length: lean.glyphs.length }, (_, i) => lean.glyphs.get(i)); expect(listed.filter((g, i) => i && !g.unicode && !g.path.commands.length).map(g => g.name)).toEqual([]);
    // with the blank characters kept, the empty places still go
    const full = opentype.parse(await file(p, false)); expect(full.glyphs.length).toBe(live - slots.length);
    // a font that was opened keeps what its maker put in it
    expect(emptySlots({ ...p, opened: true, glyphs: p.glyphs.map(g => ({ ...g, edited: false })) })).toEqual([]);
  });
  it('a ligature waits for each of its letters, here and in the file', async () => {
    const base = await fontOf(['lang:en'], ['Latn']);
    const { makeLigatures, planLigatures } = await import('../src/fontlab/engine/ligature.js');
    let p = makeLigatures(base, planLigatures(base, 'fi')).project; p = draw(p, 'f');
    const rule = p.rules.find(r => r.kind === 'sub' && r.input.length === 2); const lig = p.glyphs.findIndex(g => g.name === rule.output); expect(lig).toBeGreaterThan(0);
    const { replaceGlyphs } = await import('../src/fontlab/engine/edits.js');
    p = replaceGlyphs(p, new Map([[lig, { ...p.glyphs[lig], contours: [[{ x: 0, y: 0, on: true }, { x: 500, y: 0, on: true }, { x: 250, y: 600, on: true }]], components: [], edited: true }]]));
    expect(await names(p, compileProject(p), 'fi')).toEqual(rule.input); expect(rulesWaiting(p).map(w => w.name)).toEqual([rule.input[1]]); expect(rulesWaitingForLetters(p)).toBe(1);
    p = draw(p, 'i'); expect(await names(p, compileProject(p), 'fi')).toEqual([rule.output]); expect(rulesWaiting(p)).toEqual([]);
  });
});

describe('the sign of each script, from its profile', () => {
  it('names the sign as the script does, and knows which scripts make conjuncts with it', () => {
    expect(signOf('Beng')).toEqual({ cp: 0x9CD, char: '্', name: 'hasant' }); expect(signOf('Deva').name).toBe('halant'); expect(signOf('Taml').name).toBe('pulli'); expect(signOf('Telu').name).toBe('virama');
    expect(signOf('Thai')).toBe(null); expect(signOf('Latn')).toBe(null); expect(signOf('Arab')).toBe(null);
    expect(['Beng', 'Deva', 'Telu', 'Khmr', 'Mlym', 'Guru'].map(formsConjuncts)).toEqual([true, true, true, true, true, true]);
    expect(['Taml', 'Thai', 'Latn', 'Arab', 'Hani'].map(formsConjuncts)).toEqual([false, false, false, false, false]);
    expect(profileOf('Beng').sign.name).toBe('hasant'); expect(profileOf('Taml').conjuncts).toBe(false);
  });
  it('says it for Devanagari and for Tamil in their own words', async () => {
    const hi = draw(await fontOf(['lang:hi'], ['Deva']), 'कत');
    expect(featureGaps(hi)[0].text).toMatch(/^Conjuncts will not form: the halant ् is not drawn/);
    const ta = draw(await fontOf(['lang:ta'], ['Taml']), 'கட');
    expect(featureGaps(ta)[0].text).toMatch(/^A consonant without its vowel cannot be written: the pulli ் is not drawn/);
    expect(featureGaps(draw(ta, '்'))).toEqual([]);
    // nothing to say before a letter is drawn, and nothing in a script without such a sign
    expect(featureGaps(await fontOf(['lang:bn'], ['Beng']))).toEqual([]);
    expect(featureGaps(draw(await fontOf(['lang:th'], ['Thai']), 'กน'))).toEqual([]);
  });
  it('says that Arabic letters will not look joined while their forms are copies', async () => {
    const ar = draw(await fontOf(['lang:ar'], ['Arab']), 'بن');
    const gaps = featureGaps(ar); expect(gaps.map(g => g.id)).toEqual(['joining-Arab']);
    expect(gaps[0].text).toMatch(/^Letters will not look joined: 6 joining forms are still copies of their letters \(ب ن\)\./); expect(gaps[0].draw.length).toBe(6);
    expect(featureGaps(await fontOf(['lang:ar'], ['Arab']))).toEqual([]);
  });
});
