import { describe, it, expect } from 'vitest';
import { DESK, glyphStatus, isDesk, spacingPatch, stepIn } from '../src/studio/glyphStatus.js';

// What the status line says of the glyph being drawn, and which letter the steps go to.

const ka = { name: 'uni0995', unicodes: [0x995], advance: 622 };
describe('the glyph in the status line', () => {
  it('a desk is an exact pointer and 1024 px or more', () => {
    expect(isDesk({ fine: true, width: 1366 })).toBe(true); expect(isDesk({ fine: true, width: 1024 })).toBe(true); expect(isDesk({ fine: true, width: 1023 })).toBe(false);
    expect(isDesk({ fine: false, width: 1366 })).toBe(false); expect(DESK).toBe('(pointer: fine) and (min-width: 1024px)');
  });
  it('names, code and the three fields of a drawn letter', () => {
    const st = glyphStatus(ka, { inkBox: { xMin: 31.4, xMax: 600.2, yMin: -3, yMax: 520 }, charName: 'Bengali letter ka' });
    expect(st.char).toBe('ক'); expect(st.title).toBe('Bengali letter ka'); expect(st.sub).toBe('uni0995 · U+0995'); expect(st.ink).toBe('569 × 523');
    expect(st.fields).toEqual([{ key: 'lsb', label: 'Left side', sign: '⇤', value: 31 }, { key: 'advance', label: 'Width', sign: '↔', value: 622, min: 0 }, { key: 'rsb', label: 'Right side', sign: '⇥', value: 22 }]);
  });
  it('an empty letter has only its width: the pale letter’s while it lends one', () => {
    const st = glyphStatus(ka, { advance: 598 }); expect(st.fields).toEqual([{ key: 'advance', label: 'Width', sign: '↔', value: 598, min: 0 }]); expect(st.ink).toBe(null);
    expect(glyphStatus(ka).fields[0].value).toBe(622);
  });
  it('without the name of the character the glyph’s own name; a conjunct says what it is; a glyph without a character says so', () => {
    expect(glyphStatus(ka)).toMatchObject({ title: 'uni0995', sub: 'U+0995' });
    expect(glyphStatus({ name: 'k_ssa', unicodes: [], advance: 700, meta: { conjunct: { text: 'ক্ষ' } } })).toMatchObject({ char: 'ক্ষ', title: 'Conjunct ক্ষ', sub: 'k_ssa' });
    expect(glyphStatus({ name: '.notdef', unicodes: [], advance: 500 })).toMatchObject({ char: '', title: '.notdef', sub: 'No character' });
    expect(glyphStatus({ name: 'space', unicodes: [0x20], advance: 250 }).char).toBe('');
    expect(glyphStatus({ name: 'u1F600', unicodes: [0x1F600], advance: 1000 }).sub).toBe('U+1F600');
  });
  it('a side that is typed keeps the other side; the width is set by itself', () => {
    expect(spacingPatch('lsb', 40, { lsb: 31, rsb: 22 })).toEqual({ lsb: 40, rsb: 22 }); expect(spacingPatch('rsb', 35, { lsb: 31, rsb: 22 })).toEqual({ lsb: 31, rsb: 35 });
    expect(spacingPatch('advance', 555, { lsb: 31, rsb: 22 })).toEqual({ advance: 555 }); expect(spacingPatch('lsb', 5)).toEqual({ lsb: 5, rsb: null });
  });
});

describe('previous and next', () => {
  const drawing = [10, 30, 20]; const font = [0, 10, 20, 30, 40];
  it('a letter of the drawing order steps along it, as “Next” does', () => {
    expect(stepIn(drawing, font, 10, 1)).toBe(30); expect(stepIn(drawing, font, 30, 1)).toBe(20); expect(stepIn(drawing, font, 30, -1)).toBe(10); expect(stepIn(drawing, font, 20, -1)).toBe(30);
  });
  it('at either end of the drawing order, and for a glyph outside it, the font’s order', () => {
    expect(stepIn(drawing, font, 20, 1)).toBe(30); expect(stepIn(drawing, font, 10, -1)).toBe(0); expect(stepIn(drawing, font, 40, -1)).toBe(30); expect(stepIn(drawing, font, 0, 1)).toBe(10);
    expect(stepIn(drawing, font, 40, 1)).toBe(undefined); expect(stepIn(drawing, font, 99, 1)).toBe(undefined); expect(stepIn([], font, 10, 1)).toBe(20);
  });
});
