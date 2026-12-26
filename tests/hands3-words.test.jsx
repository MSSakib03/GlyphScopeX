// Letters where a letter is meant (H3-013), examples from the font's own letters (H3-011), the word whose letters can be
// dragged (H3-021), and the smaller things of the third hands-on round that live in words and counts.
import { describe, it, expect, beforeAll } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import * as opentype from 'opentype.js';
import { createFont } from '../src/fontlab/engine/newFont.js';
import { replaceGlyphs } from '../src/fontlab/engine/edits.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { makeJoiningForms, startForms } from '../src/fontlab/engine/joining.js';
import { countDrawn, drawnState, shapeMark } from '../src/fontlab/engine/counts.js';
import { spacingText } from '../src/fontlab/engine/scripts.js';
import { brushById } from '../src/fontlab/engine/brushes.js';
import { strokePiece } from '../src/fontlab/engine/live.js';
import { setKern } from '../src/fontlab/engine/kerning.js';
import { anchorWord, examplesOf, glyphWord, searchWord, wordOf } from '../src/studio/glyphWords.js';
import { gapOfLetter, layoutWord, wordGlyphs } from '../src/studio/kernPairs.js';
import { widenAt, widthMarks, widthSpan } from '../src/studio/strokeWidth.js';
import { sheetLabel } from '../src/studio/traceFlow.js';
import { verticalFrame } from '../src/fontlab/labUtils.js';
import KernWord from '../src/studio/KernWord.jsx';
import SidesPage from '../src/studio/SidesPage.jsx';

const font = (text) => createFont({ family: 'T', style: 'Regular', upm: 1000, metrics: { ascender: 850, descender: -400, xHeight: 450, capHeight: 700, lineGap: 0 }, cps: [...text].map(c => c.codePointAt(0)), opentype, parseCff: b => opentype.parse(b) });
const gidOf = (p, c) => p.glyphs.findIndex(g => !g.removed && (c.length === 1 ? g.unicodes.includes(c.codePointAt(0)) : g.name === c));
const box = (x0, y0, x1, y1) => [{ x: x0, y: y0, on: true }, { x: x0, y: y1, on: true }, { x: x1, y: y1, on: true }, { x: x1, y: y0, on: true }];
const bowl = [[{ x: 50, y: 300, on: true }, { x: 130, y: 300, on: true }, { x: 130, y: 80, on: true }, { x: 720, y: 80, on: true }, { x: 720, y: 300, on: true }, { x: 800, y: 300, on: true }, { x: 800, y: 0, on: true }, { x: 50, y: 0, on: true }]];
const draw = (p, c, contours, advance = 850) => { const i = gidOf(p, c); return replaceGlyphs(p, new Map([[i, { ...p.glyphs[i], contours, components: [], advance, edited: true }]])); };
const cps = (s) => [...s].map(c => c.codePointAt(0));
const plain = (el) => renderToString(el).replace(/<!-- -->/g, '');

describe('a glyph is called by its letter', () => {
  it('uni0041 is A, a mark stands on a dotted ring, a form of a letter says where it stands', async () => {
    const p = makeJoiningForms(await font('AV\u0628\u09BE'), cps('\u0628')).project;
    expect(wordOf(p, gidOf(p, 'A'))).toBe('A'); expect(p.glyphs[gidOf(p, 'A')].name).not.toBe('A');
    expect(wordOf(p, gidOf(p, '\u09BE'))).toBe('◌\u09BE');
    const beh = p.glyphs[gidOf(p, '\u0628')].name;
    expect(glyphWord(p, p.glyphs[gidOf(p, `${beh}.init`)])).toBe('\u0628 at the start'); expect(glyphWord(p, p.glyphs[gidOf(p, `${beh}.fina`)])).toBe('\u0628 at the end'); expect(glyphWord(p, p.glyphs[gidOf(p, `${beh}.medi`)])).toBe('\u0628 in the middle');
    expect(glyphWord(p, { name: 'uni0628.init', unicodes: [] })).toBe('\u0628 at the start'); // (also where the letter itself is not in the font)
    expect(glyphWord(p, { name: 'f_i', unicodes: [] })).toBe('f_i'); expect(glyphWord(p, { name: '.notdef', unicodes: [] })).toBe('.notdef'); expect(glyphWord(p, undefined)).toBe('');
  });
  it('the search field of Kerning is filled with letters, and with the name only where a glyph has no letter of its own', async () => {
    const p = makeJoiningForms(await font('AV\u0628'), cps('\u0628')).project; const beh = p.glyphs[gidOf(p, '\u0628')].name;
    expect(`${searchWord(p, gidOf(p, 'A'))} ${searchWord(p, gidOf(p, 'V'))}`).toBe('A V');
    expect(searchWord(p, gidOf(p, `${beh}.init`))).toBe(`${beh}.init`);
  });
  it('the gaps of the kerning word and the rows of Sides speak of letters', async () => {
    const p0 = makeJoiningForms(await font('AVT\u0628'), cps('\u0628')).project; const p = setKern(p0, p0.glyphs[gidOf(p0, 'A')].name, p0.glyphs[gidOf(p0, 'V')].name, -80);
    const gids = wordGlyphs(p, 'AVT'); const html = plain(<KernWord project={p} gids={gids} frame={verticalFrame(p)} onKern={() => {}} />);
    expect(html).toContain('aria-label="Kerning A V"'); expect(html).not.toMatch(/aria-label="Kerning uni/);
    const beh = p.glyphs[gidOf(p, '\u0628')].name; const inked = draw(draw(p, 'A', [box(50, 0, 400, 700)], 450), `${beh}.init`, [box(0, 0, 300, 200)], 300);
    const sides = plain(<SidesPage project={inked} apply={() => {}} />);
    expect(sides).toContain('Show the sides of A'); expect(sides).toContain('\u0628 at the start'); expect(sides).not.toMatch(/Show the sides of uni0/);
  });
  it('an anchor row shows what tells it from the others, not the script they all share', () => {
    const all = ['Bangla (Bengali): above', 'Bangla (Bengali): below', 'Bangla (Bengali): reph'];
    expect(all.map(n => anchorWord(n, all))).toEqual(['above', 'below', 'reph']);
    expect(anchorWord('Bangla (Bengali): above', [...all, 'Arabic: above'])).toBe('Bangla: above'); expect(anchorWord('top', ['top', 'bottom'])).toBe('top');
  });
});

describe('examples come from the font’s own letters', () => {
  it('Latin keeps A V, O C G Q and fi; Hindi and Arabic get their own', async () => {
    expect(examplesOf(await font('AVOCGQfino'))).toMatchObject({ pair: ['A', 'V'], group: ['O', 'C', 'G', 'Q'], ligature: 'fi', latin: true });
    const hi = examplesOf(await font('कखगघनमवरसतप\u094D\u093E\u0937')); expect(hi.latin).toBe(false);
    [...hi.pair, ...hi.group].forEach(ch => expect(ch).toMatch(/\p{Script=Devanagari}/u)); expect(hi.ligature).toMatch(/^\p{Script=Devanagari}+$/u); expect(hi.ligature).toContain('\u094D');
    const ar = examplesOf(await font('ابتحدسصعفقكلمنهوي')); [...ar.pair, ...ar.group].forEach(ch => expect(ch).toMatch(/\p{Script=Arabic}/u)); expect(ar.pair[0]).not.toBe(ar.pair[1]);
  });
  it('a Japanese font begins its first line with kana, as its drawing order does; a Chinese one with its characters', async () => {
    expect(spacingText('Hani', await font('国口永のあいうロア'))).toMatch(/^[のあ]/); expect(spacingText('Hani', await font('国口永のあいうロア'))).not.toMatch(/[国口]/);
    expect(spacingText('Hani', await font('国口永十'))).toContain('国'); expect(spacingText('Hani')).toContain('国');
  });
});

describe('the kerning word', () => {
  it('a drag begun on a letter moves that letter: the gap at its left, or for the first letter the gap at its right the other way', async () => {
    const p = await font('AVT'); const gids = wordGlyphs(p, 'AVT'); const lay = layoutWord(p, gids);
    expect(gapOfLetter(lay, 1)).toMatchObject({ gap: { at: 0 }, sign: 1 }); expect(gapOfLetter(lay, 2)).toMatchObject({ gap: { at: 1 }, sign: 1 }); expect(gapOfLetter(lay, 0)).toMatchObject({ gap: { at: 0 }, sign: -1 });
    expect(gapOfLetter(layoutWord(p, [gids[0]]), 0)).toBe(null);
    // tightly kerned, the gap still belongs to the letter at its right
    const tight = setKern(p, p.glyphs[gids[0]].name, p.glyphs[gids[1]].name, -200); expect(gapOfLetter(layoutWord(tight, gids), 1)).toMatchObject({ gap: { at: 0 }, sign: 1 });
    // right to left: the first letter stands at the right end; each letter still follows the pointer
    const q = await font('\u0628\u062F\u0631'); const r = wordGlyphs(q, '\u0628\u062F\u0631'); const rl = layoutWord(q, r); expect(rl.rtl).toBe(true);
    expect(gapOfLetter(rl, 0)).toMatchObject({ gap: { at: 0 }, sign: 1 }); expect(gapOfLetter(rl, 1)).toMatchObject({ gap: { at: 1 }, sign: 1 }); expect(gapOfLetter(rl, 2)).toMatchObject({ gap: { at: 1 }, sign: -1 });
    const html = plain(<KernWord project={p} gids={gids} frame={verticalFrame(p)} onKern={() => {}} />); expect(html.match(/data-letter=/g)).toHaveLength(3); expect(html).toContain('drag a gap or a letter');
  });
});

describe('small things said rightly', () => {
  beforeAll(() => loadPathOps());
  it('the step that places a sheet of letters is named for what was done', () => {
    expect(sheetLabel(12)).toBe('Traced 12 letters from a sheet'); expect(sheetLabel(1)).toBe('Traced a letter from a sheet');
  });
  it('a stroke widened at one place reads as a span of widths, an even one as its one width', () => {
    const wave = Array.from({ length: 60 }, (_, i) => ({ x: i * 8, y: 100 + 60 * Math.sin(i / 7), t: i * 8 }));
    const it0 = strokePiece({ line: wave, size: 80, brush: brushById('round'), steadyBy: 0, tolerance: 1.5 });
    expect(widthSpan(it0)).toEqual({ least: 80, most: 80, mixed: false, text: '80' });
    const marks = widthMarks(it0); const fat = widenAt(it0, marks[marks.length - 1], 20, marks); const span = widthSpan(fat);
    expect(span.mixed).toBe(true); expect(span.least).toBe(80); expect(span.most).toBeGreaterThan(100); expect(span.text).toBe(`80–${span.most}`);
    expect(widthSpan(null).text).toBe('0');
  });
  it('joining forms begun from a letter count as made for you until one is changed by hand', async () => {
    const p0 = draw(await font('\u0633\u0644'), '\u0633', bowl); const before = countDrawn(p0);
    const q = startForms(p0, cps('\u0633'), { height: 40, thick: 80 }); expect(q.made).toBe(3); const p = q.project;
    const n = p.glyphs[gidOf(p, '\u0633')].name; const forms = ['init', 'medi', 'fina'].map(f => gidOf(p, `${n}.${f}`));
    forms.forEach(i => expect(drawnState(p, i)).toBe('made'));
    expect(countDrawn(p).hand).toBe(before.hand); expect(countDrawn(p).hand).toBe(1); expect(countDrawn(p).made).toBeGreaterThanOrEqual(3);
    // bent into shape by the person: drawn by hand from then on
    const moved = p.glyphs[forms[0]].contours.map((c, k) => (k ? c : c.map((pt, j) => (j ? pt : { ...pt, y: pt.y + 12 }))));
    const mine = replaceGlyphs(p, new Map([[forms[0], { ...p.glyphs[forms[0]], contours: moved }]]));
    expect(drawnState(mine, forms[0])).toBe('hand'); expect(countDrawn(mine).hand).toBe(2);
    expect(shapeMark([box(0, 0, 10, 10)])).not.toBe(shapeMark([box(0, 0, 10, 11)])); expect(shapeMark([box(0, 0, 10, 10)])).toBe(shapeMark([box(0, 0, 10, 10)]));
  });
});
