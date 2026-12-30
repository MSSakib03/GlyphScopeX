// Fifth round of the audit, area 17: the words of the journeys.
import { describe, expect, it } from 'vitest';
import { changeGroups } from '../src/studio/exportWords';
import { glyphWord } from '../src/studio/glyphWords';

const conjunct = { name: 'uni0995_uni0995', unicodes: [], contours: [], meta: { conjunct: { text: 'ক্ক' } } };
const p = { glyphs: [{ name: '.notdef', unicodes: [] }, conjunct, { ...conjunct, name: 'uni0995_uni09AC', meta: { conjunct: { text: 'ক্ব' }, noExport: true } }, { name: 'uni0988', unicodes: [], removed: true }] };

describe('a conjunct is called by its letters', () => {
  it('in a sentence', () => { expect(glyphWord(p, conjunct)).toBe('ক্ক'); expect(glyphWord(p, { name: 'f_i', unicodes: [] })).toBe('f_i'); });
  it('in what changed since the last export, also when it no longer goes in the file', () => {
    const groups = changeGroups(p, { letters: [{ name: 'uni0995_uni0995', kind: 'new', now: 1, what: [] }, { name: 'uni0995_uni09AC', kind: 'gone', now: null, what: [] }, { name: 'uni0988', kind: 'gone', now: null, what: [] }], other: [] });
    expect(groups.map(g => g.list)).toEqual([['ক্ক'], ['ক্ব', 'ঈ']]);
  });
});
