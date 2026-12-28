// The Proof page: the script's own texts, a waterfall, a paragraph, beside another font, words to try.
import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import * as opentype from 'opentype.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { sampleFor, writerOf, wordsWith, unitsToEm, WATERFALL, PROOF_VIEWS } from '../src/studio/proofTexts.js';
import ProofPage from '../src/studio/ProofPage.jsx';

const font = (chars, metrics = METRIC_PRESETS.latin) => createFont({ family: 'Proof', upm: 1000, metrics, cps: [...new Set(chars)].map(c => c.codePointAt(0)), opentype, parseCff: (b) => opentype.parse(b) });
const plain = (el) => renderToString(el).replace(/<!-- -->/g, '');

describe('proof texts', () => {
  it('gives each script its own line, paragraph and words', async () => {
    const latin = sampleFor(await font('Hamburgefonstiv')); const bangla = sampleFor(await font('কলমবাংলা')); const arabic = sampleFor(await font('سلامكتب'));
    expect(latin.script).toBe('Latn'); expect(latin.line).toContain('Hamburgefonstiv'); expect(latin.rtl).toBe(false); expect(latin.words).toContain('Tomato');
    expect(bangla.script).toBe('Beng'); expect(bangla.line).toMatch(/[\u0980-\u09FF]/); expect(bangla.paragraph).not.toMatch(/[A-Za-z]/); expect(bangla.words).toContain('বিজ্ঞান');
    expect(arabic.rtl).toBe(true); expect(arabic.words.length).toBeGreaterThan(10);
    expect(new Set(latin.words).size).toBe(latin.words.length); // no word twice
  });
  it('a script without texts of its own still gets a line and a paragraph from its profile', async () => {
    const s = sampleFor(await font('กขคง'));
    expect(s.line.length).toBeGreaterThan(0); expect(s.paragraph.length).toBeGreaterThan(s.line.length);
  });
  it('says which characters of a text the font lacks', async () => {
    const lacking = writerOf(await font('Tomat'));
    expect(lacking('Tomato')).toEqual([]); expect(lacking('Tomato soup')).toEqual(['s', 'u', 'p']); expect(lacking('  ')).toEqual([]);
  });
  it('finds the words that hold a letter at their start, inside and at their end', () => {
    const w = wordsWith(['Tomato', 'onion', 'no', 'x'], 'o');
    expect(w).toEqual({ start: ['onion'], middle: ['Tomato', 'onion'], end: ['Tomato', 'no'] });
    expect(wordsWith(['abc'], '')).toEqual({ start: [], middle: [], end: [] });
  });
  it('turns font units into a CSS length', () => { expect(unitsToEm(50, 1000)).toBe('0.05em'); expect(unitsToEm(-100, 2048)).toBe('-0.0488em'); });
});

describe('the Proof page', () => {
  it('sets the line once in every size of the waterfall, in the font', async () => {
    const p = await font('Hamburgefonstiv quckljmpdyz'); const html = plain(<ProofPage project={p} family="Proof now" />);
    expect(PROOF_VIEWS.map(v => v.label)).toEqual(['Waterfall', 'Paragraph', 'Beside another font', 'Words']);
    expect(html.match(/Hamburgefonstiv quickly/g)).toHaveLength(WATERFALL.length + 1); // each size, and the field
    expect(html).toContain('font-size:96px'); expect(html).toContain('font-size:8px'); expect(html).toContain('&quot;Proof now&quot;');
    expect(html).toContain('Not in the font, shown in another one:'); // w x h … of the pangram are not there
  });
  it('shows a paragraph, the two fonts side by side, and the words with those the font cannot write yet marked', async () => {
    const p = await font('Tomatminu');
    expect(plain(<ProofPage project={p} family="F" view="paragraph" />)).toContain('A good text face is quiet.');
    const beside = plain(<ProofPage project={p} family="F" view="beside" />);
    expect(beside).toContain('This font'); expect(beside).toContain('Choose a font file'); expect(beside.match(/A good text face is quiet\./g)).toHaveLength(2);
    const words = plain(<ProofPage project={p} family="F" view="words" />);
    expect(words).toMatch(/title="Set this word in every size"[^>]*>Tomato</); expect(words).toMatch(/title="Some of its letters are not in the font yet"[^>]*>Hamburg</);
    expect(words).toContain('aria-label="Letter to look at"');
  });
  it('reads a right-to-left script from the right', async () => {
    expect(plain(<ProofPage project={await font('سلامكتب')} family="F" view="paragraph" />)).toContain('dir="rtl"');
  });
});

describe('a text set downwards', () => {
  it('is offered for the scripts that run so, Mongolian from left to right', async () => {
    const kana = plain(<ProofPage project={await font('あいのー')} family="F" view="down" />); expect(kana).toContain('Downwards'); expect(kana).toContain('writing-mode:vertical-rl');
    const mong = plain(<ProofPage project={await font('ᠠᠨᠮ')} family="F" view="down" />); expect(mong).toContain('writing-mode:vertical-lr');
    expect(plain(<ProofPage project={await font('abc')} family="F" />)).not.toContain('Downwards');
  });
});
