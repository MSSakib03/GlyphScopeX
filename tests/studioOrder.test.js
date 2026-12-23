import { describe, it, expect } from 'vitest';
import { letterOrder } from '../src/studio/glyphSets';
import { shownAdvance } from '../src/studio/ghost';
import { plainName } from '../src/studio/useCharName';
import { checkProject } from '../src/fontlab/engine/health';
import { createFont } from '../src/fontlab/engine/newFont';
import * as opentype from 'opentype.js';

const g = (name, cp, extra = {}) => ({ name, unicodes: cp === null ? [] : [cp], contours: [], components: null, advance: 500, ...extra });

describe('the order of the grids', () => {
  const p = { upm: 1000, design: { settings: { scripts: ['Latn', 'Beng'] } }, glyphs: [
    g('.notdef', null), g('space', 0x20), g('exclam', 0x21), g('A', 0x41), g('other', null), g('ka_ssa', null, { meta: { conjunct: { text: 'ক্ষ' } } }),
    g('kha', 0x996), g('ka', 0x995), g('gone', 0x997, { removed: true }), g('a-beng', 0x985), g('aasign', 0x9BE),
  ] };
  const names = letterOrder(p).map(i => p.glyphs[i].name);
  it('begins with the letters of the main script', () => { expect(names.slice(0, 4)).toEqual(['a-beng', 'ka', 'kha', 'aasign']); });
  it('goes on with the other script, then punctuation', () => { expect(names.indexOf('A')).toBeLessThan(names.indexOf('exclam')); });
  it('ends with conjuncts, the other glyphs and .notdef, and leaves out removed ones', () => {
    expect(names.slice(-3)).toEqual(['ka_ssa', 'other', '.notdef']);
    expect(names).not.toContain('gone');
  });
});

describe('small things shown to people', () => {
  it('writes a character name in plain words', () => { expect(plainName('Bengali Letter Ka')).toBe('Bengali letter ka'); });
  it('shows the set width of a glyph that is drawn or was spaced', () => {
    const p = { upm: 1000, os2: {}, glyphs: [] };
    expect(shownAdvance(p, g('a', 97, { advance: 612 }))).toBe(612);
    expect(shownAdvance(p, null)).toBe(0);
  });
});

describe('a font that is still being drawn', () => {
  it('has letters to draw, not problems', async () => {
    const project = await createFont({ family: 'Test', metrics: { ascender: 800, descender: -200, lineGap: 0, xHeight: 500, capHeight: 700, winAscent: 800, winDescent: 200 }, cps: [0x41, 0x42], opentype });
    const find = (opts) => checkProject(project, opts).find(i => i.id === 'empty');
    expect(find({ madeHere: true })?.severity).toBe('info');
    expect(find()?.severity).toBe('warning');
  });
});
