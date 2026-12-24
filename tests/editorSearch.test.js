import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject } from '../src/fontlab/engine/project.js';
import { setMeta } from '../src/fontlab/engine/source.js';
import { matches } from '../src/editor/glyphSearch.js';
import { evalMath, readNumber } from '../src/editor/numberMath.js';
import { matchScore } from '../src/editor/editorUtils.js';

const open = (buf) => openProject(buf, { parseCff: (b) => opentype.parse(b) });
const found = (p, q) => p.glyphs.map((g, i) => i).filter(i => matches(p, i, q)).map(i => p.glyphs[i].name);

describe('glyph search words', () => {
  it('finds by character, code, name, wildcard and filter words', async () => {
    let p = await open(makeTestFontBuffer());
    p = setMeta(p, [2], { flag: '#ef4444', tags: ['done'], note: 'x' });
    expect(found(p, 'A')).toEqual(['A']);
    expect(found(p, 'U+0056')).toEqual(['V']);
    expect(found(p, 'f*')).toEqual(['f', 'f_i']);
    expect(found(p, 'is:unencoded')).toEqual(['.notdef', 'f_i']);
    expect(found(p, 'is:empty')).toEqual([]); // a space needs no drawing
    expect(found(p, 'flag:red')).toEqual(['A']);
    expect(found(p, 'tag:done has:note')).toEqual(['A']);
    expect(found(p, 'width<350')).toEqual(['space', 'i']);
    expect(found(p, 'is:drawn width>=600')).toEqual(['A', 'V', 'B', 'f_i']);
  });
});

describe('number fields', () => {
  it('reads arithmetic, relative changes and percentages', () => {
    expect(evalMath('300*1.2')).toBeCloseTo(360);
    expect(evalMath('(40+5)/3')).toBe(15);
    expect(evalMath('n+1')).toBeNaN();
    expect(readNumber('+=20', 100)).toBe(120);
    expect(readNumber('120%', 50)).toBe(60);
    expect(readNumber('-5', 100)).toBe(-5);
  });
  it('scores palette matches by word starts', () => {
    expect(matchScore('Download as TTF', 'down ttf')).toBeGreaterThan(matchScore('Undo download', 'down ttf') || 0);
    expect(matchScore('Undo', 'xyz')).toBe(0);
  });
});
