// A sign of a script written in squares keeps the width of its square when it is drawn: no sides are proposed for it.
import { beforeAll, describe, expect, it } from 'vitest';
import * as opentype from 'opentype.js';
import { createFont } from '../src/fontlab/engine/newFont.js';
import { setOutline } from '../src/fontlab/engine/edits.js';
import { inkBounds } from '../src/fontlab/engine/project.js';
import { keepsSquare, proposeSides, sidesState, sidesToCheck, withProposedSides } from '../src/fontlab/engine/sidesAfterStroke.js';

const P = (pts) => pts.map(([x, y]) => ({ x, y, on: true }));
const box = (x0, y0, x1, y1) => P([[x0, y0], [x0, y1], [x1, y1], [x1, y0]]);
// a stroke off the middle of the square, as a hand leaves it: ink from 232 to 768 across
const STROKE = [box(232, 100, 768, 180), box(300, 100, 380, 700)];
const SIGNS = ['あ', 'ア', '永', '한', 'ㄅ', 'ㅁ'];

describe('sides of a sign written in a square', () => {
  let font; const at = (p, ch) => p.glyphs.findIndex(g => g.unicodes.includes(ch.codePointAt(0)));
  beforeAll(async () => {
    font = await createFont({ family: 'S', cps: [...SIGNS, 'n', 'ｱ'].map(c => c.codePointAt(0)), opentype, metrics: { ascender: 880, descender: -120, lineGap: 0, xHeight: 500, capHeight: 700 } });
  });
  const drawn = (ch, advance = 1000) => { const i = at(font, ch); const q = setOutline(font, i, { contours: STROKE }); return { ...q, glyphs: q.glyphs.map((g, k) => (k === i ? { ...g, advance } : g)) }; };

  it('knows the scripts written in squares, and that the half-width forms are not', () => {
    SIGNS.forEach(ch => expect(keepsSquare({ unicodes: [ch.codePointAt(0)] }), ch).toBe(true));
    ['n', 'ক', 'ｱ', 'ﾡ'].forEach(ch => expect(keepsSquare({ unicodes: [ch.codePointAt(0)] }), ch).toBe(false));
    expect(keepsSquare({ unicodes: [] })).toBe(false);
  });

  it('proposes nothing for them: the width stays 1000 and the ink stays where it was drawn', () => {
    SIGNS.forEach((ch) => {
      const p = drawn(ch); const i = at(p, ch);
      expect(proposeSides(p, i), ch).toBeNull();
      const got = withProposedSides(p, [i]);
      expect(got.project, ch).toBe(p); expect(got.changed, ch).toEqual([]);
      expect(got.project.glyphs[i].advance, ch).toBe(1000);
      expect(inkBounds(got.project, i).xMin, ch).toBe(232);
    });
  });

  it('still sets a letter, and a half-width kana, by its ink', () => {
    ['n', 'ｱ'].forEach((ch) => {
      const p = drawn(ch); const i = at(p, ch); const got = withProposedSides(p, [i]);
      expect(got.changed, ch).toEqual([i]); expect(got.project.glyphs[i].advance, ch).toBeLessThan(1000);
    });
  });

  it('does not call their sides "not set": the status is the square, and nothing is listed to look at', () => {
    const p = drawn('あ'); const i = at(p, 'あ');
    expect(sidesState(p, i)).toMatchObject({ state: 'square', lsb: 232, rsb: 232, note: '' });
    expect(sidesToCheck(p, [i])).toEqual([]);
    // ink that reaches out of the square is still said
    const out = setOutline(p, i, { contours: [box(-40, 100, 600, 180)] });
    expect(sidesState(out, i).note).toMatch(/below 0/);
  });
});
