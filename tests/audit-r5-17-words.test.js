// Fifth round of the audit, area 17: the words of the journeys.
import { describe, expect, it } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject } from '../src/fontlab/engine/project';
import { setOutline, setSpacing } from '../src/fontlab/engine/edits';
import { inOneGo } from '../src/fontlab/engine/pieces';
import { exportNote, sinceExport } from '../src/fontlab/engine/sinceExport';
import { changeGroups, changeLine } from '../src/studio/exportWords';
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

describe('a letter that was only spaced', () => {
  const square = (x) => [[[x, 0], [x, 500], [x + 300, 500], [x + 300, 0]].map(([a, b]) => ({ x: a, y: b, on: true }))];
  it('is not said to be drawn otherwise', async () => {
    const font = await openProject(makeTestFontBuffer(), { parseCff: b => opentype.parse(b) }); const gid = font.glyphs.findIndex(g => g.name === 'A');
    const was = setSpacing(setOutline(font, gid, { contours: square(50) }), gid, { advance: 400 }); const note = inOneGo(exportNote(was, {}));
    const say = (q) => { const groups = changeGroups(q, inOneGo(sinceExport(q, note))); return [groups.map(g => g.id), changeLine(groups)]; };
    expect(say(setOutline(was, gid, { contours: square(60) }))).toEqual([['width'], '1 glyph spaced otherwise']);
    expect(say(setSpacing(was, gid, { advance: 420 }))).toEqual([['width'], '1 glyph spaced otherwise']);
    expect(say(setOutline(was, gid, { contours: square(50).map(c => c.map(q => ({ ...q, y: q.y + 10 }))) }))[0]).toEqual(['drawing']);
  });
});
