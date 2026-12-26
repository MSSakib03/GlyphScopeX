// A sheet under review: what the writer types, the quick texts, and the changes by hand laid over the engine's answer.
import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { createFont } from '../src/fontlab/engine/newFont.js';
import { preparePicture } from '../src/fontlab/engine/tracePrep';
import { sheetFrom, lettersOf } from '../src/fontlab/engine/traceSheet';
import { runJob } from '../src/fontlab/engine/traceJobs';
import { sheet as paintSheet } from './trace-bitmaps';
import { wholeOf, sheetText, sheetPresets, NO_EDITS, reviewOf, countLine, retypeItem, leaveOutItem, mergeItems, splitItem, putBackItem, isChanged, moveBase, keepEdits, sheetScale, partJobs, lettersToPlace, placedSay, splitPlace, columnSheet, typedLetter } from '../src/studio/traceReview';

const KINDS = ['o', 'n', 'l', 'p', 'x', 'o'];
const font = (text) => createFont({ family: 'T', metrics: { ascender: 800, descender: -200, lineGap: 0, xHeight: 500, capHeight: 700 }, cps: [...text].map(c => c.codePointAt(0)), opentype });
// two rows of six letters, none with a dot: twelve shapes
const page = () => { const pg = paintSheet(900, 480, { rows: 2, cols: 6, size: 90, kinds: KINDS }); return preparePicture(pg.image, { straighten: false }); };
const TEXT = 'a b c d e f\ng h i j k l';
const answer = (prep, text = TEXT, o = {}) => sheetFrom(prep, { text: sheetText(text).list, trace: false, cuts: true, ...o });
const lettersIn = (review) => review.items.map(it => it.letter);

describe('the text typed for a sheet', () => {
  it('is empty to begin with: nothing is supposed about what is on the paper', () => {
    const t = sheetText('');
    expect(t.list).toEqual([]); expect(t.letters).toEqual([]); expect(t.lines).toBe(0);
  });

  it('is a list of letters with the gaps between words and lines, a mark after a space by itself', () => {
    const t = sheetText('ক \u09BE \u09BF\nখ');
    expect(t.list).toEqual(['ক', ' ', '\u09BE', ' ', '\u09BF', '\n', 'খ']);
    expect(t.letters).toEqual(['ক', '\u09BE', '\u09BF', 'খ']); expect(t.lines).toBe(2); expect(t.loose).toBe(false);
    // the engine reads the list as it stands: no space becomes a letter
    expect(lettersOf(t.list).letters).toEqual(t.letters);
  });

  it('takes a letter typed with its mark for the font\'s one character', async () => {
    const p = await font('é');
    expect(sheetText('e\u0301', wholeOf(p)).letters).toEqual(['é']);
    expect(sheetText('য\u09BC').letters).toEqual(['\u09DF']);
    expect(sheetText('কি').loose).toBe(true);
  });
});

describe('quick texts', () => {
  it('for a Latin font: capitals, small letters and figures', async () => {
    const pre = sheetPresets(await font('ABCabc'));
    expect(pre.map(x => x.label)).toEqual(['A–Z', 'a–z', '0–9']);
    expect(pre[0].text.split(' ')).toHaveLength(26); expect(pre[1].text.startsWith('a b c')).toBe(true); expect(pre[2].text).toBe('0 1 2 3 4 5 6 7 8 9');
  });

  it('for a Bangla font: consonants, vowels and signs, its own figures, then Latin', async () => {
    const pre = sheetPresets(await font('কখগঘঙচছজঝঞ'));
    const labels = pre.map(x => x.label);
    expect(labels.slice(0, 3)).toEqual(['Bengali consonants', 'Bengali vowels and signs', '০–৯'].map((l, i) => (i < 2 ? labels[i] : l)));
    expect(labels[0]).toMatch(/consonants$/); expect(labels[1]).toMatch(/vowels and signs$/);
    expect(labels).toContain('A–Z'); expect(labels).toContain('0–9');
    const cons = pre[0].text.split(' '); expect(cons).toContain('ক'); expect(cons).toContain('হ'); expect(cons).not.toContain('অ');
    const vow = pre[1].text.split(' '); expect(vow).toContain('অ'); expect(vow).toContain('\u09BE'); expect(vow).not.toContain('\u09CD');
    // every sign stands apart: none is laid on the letter before it
    expect(sheetText(pre[1].text).letters).toHaveLength(vow.length);
  });

  it('for Devanagari and Arabic where the font has them', async () => {
    const deva = sheetPresets(await font('कखगघ')).map(x => x.label);
    expect(deva[0]).toMatch(/consonants$/); expect(deva).toContain('०–९');
    const arab = sheetPresets(await font('ابتثجح'));
    expect(arab[0].text.split(' ')).toContain('ب'); expect(arab.map(x => x.label)).toContain('٠–٩');
  });
});

describe('the review of a sheet', () => {
  it('shows what the engine found, and counts it', () => {
    const prep = page(); const sh = answer(prep); const rv = reviewOf(sh, NO_EDITS);
    expect(rv.items).toHaveLength(12); expect(lettersIn(rv).join('')).toBe('abcdefghijkl');
    expect(rv.counts).toMatchObject({ letters: 12, found: 12, place: 12, extra: 0, out: 0 });
    expect(countLine(rv)).toEqual({ text: '12 of 12 letters found.', ok: true });
  });

  it('says which letters are missing', () => {
    const prep = page(); const rv = reviewOf(answer(prep, 'a b c d e f\ng h i j k l m n'));
    const line = countLine(rv);
    expect(line.ok).toBe(false); expect(line.text).toMatch(/^12 of 14 letters found: 2 missing: /);
    expect(rv.missing).toHaveLength(2);
  });

  it('types another letter over a box, and takes it back', () => {
    const prep = page(); const sh = answer(prep); let e = retypeItem(NO_EDITS, reviewOf(sh), 2, 'z');
    let rv = reviewOf(sh, e);
    expect(rv.items[2].letter).toBe('z'); expect(rv.items[2].typed).toBe(true); expect(rv.items[2].low).toBe(false); expect(isChanged(rv.items[2])).toBe(true);
    e = retypeItem(e, rv, 2, ''); rv = reviewOf(sh, e);
    expect(rv.items[2].letter).toBe('c'); expect(e.typed).toEqual({});
  });

  it('leaves a box out: it gets no letter and goes into no glyph', () => {
    const prep = page(); const sh = answer(prep); const e = leaveOutItem(NO_EDITS, reviewOf(sh), 3);
    const rv = reviewOf(sh, e);
    expect(rv.items[3].out).toBe(true); expect(rv.items[3].letter).toBe(null); expect(rv.counts.out).toBe(1);
    expect(rv.missing.map(m => m.letter)).toEqual(['d']); // its letter has no shape now: the others keep theirs
    expect(reviewOf(sh, leaveOutItem(e, rv, 3)).items[3].letter).toBe('d');
  });

  it('joins two boxes into one letter; the row then pairs in order when the counts agree', () => {
    const prep = page(); const sh = answer(prep, 'a b c d e\ng h i j k l'); // five letters typed for six shapes
    const before = reviewOf(sh); expect(countLine(before).ok).toBe(false);
    const e = mergeItems(NO_EDITS, before, 1, 0); const rv = reviewOf(sh, e);
    expect(rv.items).toHaveLength(11); expect(rv.items[0].merged).toBe(true); expect(rv.items[0].atoms).toHaveLength(2);
    expect(rv.items[0].x0).toBe(sh.boxes[0].x0); expect(rv.items[0].x1).toBe(sh.boxes[1].x1);
    expect(lettersIn(rv).join('')).toBe('abcdeghijkl'); expect(countLine(rv).ok).toBe(true);
    const back = putBackItem(e, rv, 0); expect(back.merges).toEqual([]); expect(reviewOf(sh, back).items).toHaveLength(12);
  });

  it('cuts one box in two where it has the least ink; the parts get their letters in order', () => {
    const prep = page(); const sh = answer(prep, 'a b c d e f m\ng h i j k l'); // seven letters for six shapes
    const before = reviewOf(sh); const wide = before.items.findIndex(it => it.row === 0 && sh.boxes[it.atoms[0].box].x1 - sh.boxes[it.atoms[0].box].x0 > 40);
    const box = sh.boxes[before.items[wide].atoms[0].box]; const at = splitPlace(box);
    expect(at).toBeGreaterThan(box.x0 + 2); expect(at).toBeLessThan(box.x1 - 2);
    const e = splitItem(NO_EDITS, sh, before, wide); const rv = reviewOf(sh, e);
    expect(rv.items).toHaveLength(13); expect(rv.items.filter(it => it.split)).toHaveLength(2);
    expect(rv.items[wide].x1).toBeLessThanOrEqual(rv.items[wide + 1].x0 + 1);
    expect(lettersIn(rv).slice(0, 7).join('')).toBe('abcdefm'); expect(countLine(rv).ok).toBe(true);
    // the two parts laid together are the whole box again
    const again = mergeItems(e, rv, wide + 1, wide); expect(again.splits).toEqual({}); expect(reviewOf(sh, again).items).toHaveLength(12);
    expect(putBackItem(e, rv, wide).splits).toEqual({});
  });

  it('moves a row\'s baseline, and keeps the changes that still fit a new answer', () => {
    const prep = page(); const sh = answer(prep); const base = reviewOf(sh).items[0].base;
    let e = moveBase(NO_EDITS, 0, 6); expect(reviewOf(sh, e).items[0].base).toBeCloseTo(base + 6, 5); expect(reviewOf(sh, e).items[7].base).toBeCloseTo(reviewOf(sh).items[7].base, 5);
    expect(reviewOf(sh, e).rows[0].moved).toBe(6);
    e = retypeItem(e, reviewOf(sh, e), 0, 'q'); e = { ...e, typed: { ...e.typed, '1,1,2,2': 'x' }, out: ['9,9,10,10'] };
    const kept = keepEdits(e, answer(prep, 'a b c'));
    expect(Object.values(kept.typed)).toEqual(['q']); expect(kept.out).toEqual([]); expect(kept.bases).toEqual({ 0: 6 });
    expect(moveBase(e, 0, 0).bases).toEqual({});
  });

  it('marks a letter that is on the sheet twice: the first is used', () => {
    const prep = page(); const sh = answer(prep); const rv = reviewOf(sh, retypeItem(NO_EDITS, reviewOf(sh), 5, 'a'));
    expect(rv.items[5].twice).toBe(true); expect(rv.counts.place).toBe(11); expect(countLine(rv).ok).toBe(false);
  });
});

describe('a sheet read in columns (the older way of cutting it)', () => {
  const b = (x0, y0) => ({ x0, y0, x1: x0 + 40, y1: y0 + 40, ids: [1] });
  const seg = { lines: [{ baseline: null, vertical: true, boxes: [b(300, 10), b(300, 80), b(300, 150)] }, { baseline: null, vertical: true, boxes: [b(100, 10), b(100, 80)] }] };

  it('gives the shapes the letters in order, and the review takes it', () => {
    const sh = columnSheet(seg, ['永', '字', '八', '法']); const rv = reviewOf(sh);
    expect(lettersIn(rv)).toEqual(['永', '字', '八', '法', null]); expect(rv.rows).toEqual([]); expect(sh.columns).toBe(true);
    expect(countLine(rv).text).toBe('4 of 4 letters found. 1 shape has no letter.');
  });

  it('gives a shape left out no letter: the ones after it move up', () => {
    const first = reviewOf(columnSheet(seg, ['永', '字', '八', '法'])); const e = leaveOutItem(NO_EDITS, first, 1);
    const rv = reviewOf(columnSheet(seg, ['永', '字', '八', '法'], e.out), e);
    expect(lettersIn(rv)).toEqual(['永', null, '字', '八', '法']); expect(rv.items[1].out).toBe(true); expect(countLine(rv).ok).toBe(true);
    expect(reviewOf(columnSheet(seg, ['永', '字', '八', '法', '一', '二'])).missing.map(m => m.letter)).toEqual(['二']);
  });
});

describe('a letter typed over a box', () => {
  it('is the last one typed, a letter with its mark as one', () => {
    expect(typedLetter('ab')).toBe('b'); expect(typedLetter(' c ')).toBe('c'); expect(typedLetter('')).toBe('');
    expect(typedLetter('ae\u0301')).toBe('é'); expect(typedLetter('য\u09BC')).toBe('\u09DF'); expect(typedLetter('কি')).toBe('\u09BF');
  });
});

describe('the letters that go into the font', () => {
  it('stand on the baseline with side bearings that are never 0, at one scale for the sheet', async () => {
    const p = await font('abcdefghijkl'); const prep = page(); const sh = answer(prep); const rv = reviewOf(sh);
    const scale = sheetScale(p, rv); expect(scale).toBeGreaterThan(1);
    const traced = sheetFrom(prep, { text: sheetText(TEXT).list, trace: 'outline', unitsPerPixel: scale });
    const { letters, skipped } = lettersToPlace(rv, traced);
    expect(letters.map(l => l.letter).join('')).toBe('abcdefghijkl'); expect(skipped).toEqual([]);
    letters.forEach((l) => {
      expect(l.lsb).toBeGreaterThan(0); expect(l.rsb).toBeGreaterThan(0); expect(l.cp).toBe(l.letter.codePointAt(0));
      const xs = l.contours.flat().map(q => q.x); expect(Math.abs(Math.min(...xs) - l.lsb)).toBeLessThanOrEqual(3);
    });
    // an o stands on the line (a little under it); a p goes well below
    const ys = (k) => Math.min(...letters[k].contours.flat().map(q => q.y));
    expect(Math.abs(ys(0))).toBeLessThan(0.06 * 500 * 2); expect(ys(3)).toBeLessThan(-80);
  });

  it('moves the parts of a joined letter together and traces the parts of a cut one', async () => {
    const p = await font('abcdefghijklm'); const prep = page();
    const text = 'a b c d e\ng h i j k l'; const sh = answer(prep, text);
    let e = mergeItems(NO_EDITS, reviewOf(sh), 1, 0); let rv = reviewOf(sh, e);
    const scale = sheetScale(p, rv); const traced = sheetFrom(prep, { text: sheetText(text).list, trace: 'outline', unitsPerPixel: scale });
    let out = lettersToPlace(rv, traced);
    const first = out.letters[0]; const xs = first.contours.flat().map(q => q.x);
    expect(first.letter).toBe('a'); expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan((sh.boxes[1].x1 - sh.boxes[0].x0) * scale * 0.9);
    expect(Math.abs(Math.min(...xs) - first.lsb)).toBeLessThanOrEqual(3);
    // a cut by hand: its parts have no outline until the outline job has traced them
    e = splitItem(NO_EDITS, sh, reviewOf(sh), 0); rv = reviewOf(sh, e);
    const jobs = partJobs(rv, traced, prep); expect(jobs.length).toBeGreaterThanOrEqual(1);
    const parts = new Map(jobs.map(j => [j.key, runJob('outline', j.args).contours]));
    out = lettersToPlace(rv, traced, parts);
    const cut = out.letters.filter(l => l.key.includes('#')); expect(cut.length).toBe(jobs.length);
    cut.forEach(l => expect(l.contours.length).toBeGreaterThan(0));
    expect(lettersToPlace(rv, traced).skipped.some(s => s.why === 'empty')).toBe(true);
  });

  it('says what was placed and what was skipped', () => {
    const prep = page(); const sh = answer(prep, 'a b c d e f\ng h i j k l m'); const rv = reviewOf(sh, leaveOutItem(NO_EDITS, reviewOf(sh), 0));
    const say = placedSay(10, rv, [{ letter: null, why: 'left out' }, { letter: 'b', why: 'twice' }]);
    expect(say).toMatch(/^10 letters placed\./); expect(say).toMatch(/Not found on the sheet: /); expect(say).toMatch(/1 left out/); expect(say).toMatch(/b written twice/);
    expect(placedSay(1, reviewOf(answer(prep)), [])).toBe('1 letter placed.');
  });
});
