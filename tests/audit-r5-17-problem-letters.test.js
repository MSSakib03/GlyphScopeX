// Fifth round of the audit, area 17: the letters named under a problem.
import { expect, it } from 'vitest';
import { lettersOf } from '../src/fontlab/labUtils';

it('has the conjuncts among the letters of a problem, though they have no character of their own', () => {
  const p = { glyphs: [{ name: '.notdef', unicodes: [] }, { name: 'uni0995', unicodes: [0x995] }, { name: 'uni0995_uni0995', unicodes: [], meta: { conjunct: { text: 'ক্ক' } } }] };
  expect(lettersOf(p, [0, 1, 2])).toBe('ক ক্ক');
});
