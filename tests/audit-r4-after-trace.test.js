// What the editor shows once a picture was traced.
import { expect, it } from 'vitest';
import { afterTrace } from '../src/studio/traceFlow.js';

const ui = { tool: 'brush', display: { fill: true } };
it('the weak spots are named on a wide screen; on a small one nothing lies over the letter', () => {
  expect(afterTrace(ui, { traced: true })).toEqual({ tool: 'points', display: { fill: true, weak: true } });
  expect(afterTrace(ui, { traced: true, small: true })).toEqual({ tool: 'points' }); // (switched on by hand they stay: the display is not touched)
  expect(afterTrace(ui, { traced: false })).toEqual({ tool: 'image' });
});
