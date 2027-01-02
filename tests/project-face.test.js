// The face of a project in a list: its first drawn letters and how far it has come.
import { describe, expect, it } from 'vitest';
import opentype from 'opentype.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont';
import { setOutline } from '../src/fontlab/engine/edits';
import { projectFace } from '../src/fontlab/engine/projectFace';
import { howFar, when } from '../src/components/projectWords';

const box = (x0, y0, x1, y1) => [[[x0, y0], [x0, y1], [x1, y1], [x1, y0]].map(([x, y]) => ({ x, y, on: true }))];
const font = (text) => createFont({ family: 'Face', upm: 1000, metrics: METRIC_PRESETS.latin, cps: [...text].map(c => c.codePointAt(0)), opentype, parseCff: (b) => opentype.parse(b) });
const draw = (p, ch, cs) => setOutline(p, p.glyphs.findIndex(g => g.unicodes.includes(ch.codePointAt(0))), { contours: cs, components: [] });

describe('the face of a project', () => {
  it('counts the letters and has no picture while none is drawn', async () => { expect(projectFace(await font('abc '))).toEqual({ d: '', w: 0, h: 0, drawn: 0, of: 3, scripts: ['Latn'] }); });
  it('shows the letters of its own script first, upright and side by side', async () => {
    const f = projectFace(draw(draw(await font('aকখ'), 'a', box(0, 0, 100, 500)), 'খ', box(50, -100, 250, 600)));
    expect(f).toMatchObject({ drawn: 2, w: 420, h: 700 }); // 200 wide, a gap of 120, 100 wide; from 600 down to -100
    // (a font with Bengali letters gets the signs its rules need too, so `of` is more than three)
    expect(f.of).toBeGreaterThan(3); expect(f.d).toMatch(/^M0 7?00?/); expect(f.d.match(/M/g)).toHaveLength(2); expect(f.d).toContain('L320 100');
  });
  it('begins with the letter its script is known by, and names its scripts', async () => { let p = await font('অকabg'); for (const [i, ch] of [...'অকabg'].entries()) p = draw(p, ch, box(0, 0, 100 * (i + 1), 500)); const f = projectFace(p); expect(f.w).toBe(200 + 120 + 100); expect(f.d).toMatch(/^M0 500L200 500/); expect(projectFace(draw(await font('abcdefghijkl'), 'a', box(0, 0, 9, 9))).scripts).toEqual(['Latn']); });
  it('is small, whatever the font', async () => { let p = await font('abcdefgh'); for (const ch of 'abcdefgh') p = draw(p, ch, box(0, 0, 300, 500)); expect(projectFace(p).d.match(/M/g)).toHaveLength(2); expect(JSON.stringify(projectFace(p)).length).toBeLessThan(400); });
  it('a letter with too many points is passed over', async () => { const many = [Array.from({ length: 600 }, (_, i) => ({ x: Math.round(300 * Math.cos(i / 95.5)), y: Math.round(300 * Math.sin(i / 95.5)), on: true }))]; const f = projectFace(draw(draw(await font('ab'), 'a', many), 'b', box(0, 0, 100, 100))); expect(f.drawn).toBe(2); expect(f.d.match(/M/g)).toHaveLength(1); });
});
describe('what a list says of a project', () => {
  it('how far it has come, also where no face was kept', () => { expect(howFar({ face: { drawn: 42, of: 1296 } })).toBe('42 of 1,296 drawn'); expect(howFar({ face: { drawn: 3, of: 3 } })).toBe('All 3 drawn'); expect(howFar({ glyphCount: 5 })).toBe('5 glyphs'); expect(howFar({ glyphCount: 70000, face: { drawn: null, of: 70000 } })).toBe('70000 glyphs'.replace('70000', (70000).toLocaleString('en'))); });
  it('yesterday is called so, over the turn of a month too', () => { const d = new Date(); d.setDate(d.getDate() - 1); d.setHours(0, 5); expect(when(d.getTime())).toBe('yesterday'); expect(when(0)).toBe(''); });
});
