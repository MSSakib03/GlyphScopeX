import { describe, expect, it } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { canvasWords, letterWords } from '../src/studio/canvasWords.js';
import CanvasSays from '../src/studio/CanvasSays.jsx';

const first = { letter: 'n', shapes: 1, points: 4, tool: 'Brush', chosen: 0, past: 1, future: 0, last: 'Painted with the brush', next: '', of: { a: 1 } };
const then = (more) => ({ ...first, ...more });

describe('what a screen reader hears of the canvas (A4)', () => {
  it('says the step made, undone and done again', () => {
    expect(canvasWords(first, then({ past: 2, last: 'Moved 1 point', of: {} }))).toBe('Moved 1 point');
    expect(canvasWords(first, then({ past: 0, future: 1, last: '', next: 'Painted with the brush', of: null }))).toBe('Undone: Painted with the brush');
    expect(canvasWords(then({ past: 0, future: 1, last: '', next: 'Painted with the brush', of: null }), first)).toBe('Done again: Painted with the brush');
    expect(canvasWords(then({ past: 0, future: 1, last: '', next: 'Deleted points', of: null }), first)).toBe('Painted with the brush'); // (a new step, not the old one again)
    expect(canvasWords(then({ past: 80 }), then({ past: 80, of: {} }))).toBe('Painted with the brush'); // (the history is full, or the step grew)
  });
  it('says the tool, the points chosen and the letter opened, and nothing when nothing changed', () => {
    expect(canvasWords(first, then({ tool: 'Eraser' }))).toBe('Eraser');
    expect(canvasWords(first, then({ chosen: 4 }))).toBe('4 points chosen');
    expect(canvasWords(then({ chosen: 4 }), first)).toBe('No point chosen');
    expect(canvasWords(then({ chosen: 3 }), then({ letter: 'o', shapes: 0, points: 0 }))).toBe('o: empty');
    expect(canvasWords(first, then({}))).toBe(''); expect(canvasWords(null, first)).toBe('');
    expect(letterWords(first)).toBe('n: 1 shape, 4 points'); expect(letterWords(then({ shapes: 2 }))).toBe('n: 2 shapes, 4 points');
  });
  it('is there for the ear only', () => {
    const html = renderToString(<CanvasSays {...first} />);
    expect(html).toContain('class="sr-only"'); expect(html).toContain('id="canvas-now"'); expect(html).toMatch(/role="status"/);
  });
});
