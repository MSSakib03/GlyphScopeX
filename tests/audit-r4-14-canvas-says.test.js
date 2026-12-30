// What a screen reader hears after a step was undone.
import { describe, expect, it } from 'vitest';
import { canvasWords } from '../src/studio/canvasWords.js';

describe('a step made after one of the same name was undone', () => {
  const undone = { letter: 'n', shapes: 1, points: 4, tool: 'Brush', chosen: 0, past: 0, future: 1, last: '', next: 'Traced the picture', nextAt: 100, of: null };
  const then = (at) => canvasWords(undone, { ...undone, past: 1, future: 0, last: 'Traced the picture', at, next: '', nextAt: undefined, of: {} });
  it('is a new one', () => { expect(then(900)).toBe('Traced the picture'); });
  it('and the old one is done again', () => { expect(then(100)).toBe('Done again: Traced the picture'); });
});
