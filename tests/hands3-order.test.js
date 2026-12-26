// The drawing order of Progress (H2-037, H3-029): what the list does not show is said, and no group name comes twice unmarked.
import { describe, expect, it } from 'vitest';
import * as opentype from 'opentype.js';
import { createFont } from '../src/fontlab/engine/newFont';
import { targetSet } from '../src/studio/glyphSets';
import { drawGroups, groupTitle, laterNote, unitWord } from '../src/studio/drawingOrder';

const font = (cps) => createFont({ family: 'Order', upm: 1000, metrics: { ascender: 900, descender: -300, lineGap: 0, xHeight: 500, capHeight: 700 }, cps, opentype, parseCff: b => opentype.parse(b) });
const shownNames = (groups) => groups.map(q => `${q.script} ${groupTitle(q)}`);

describe('the groups of the Progress page', () => {
  it('a Japanese font says how much comes after the groups it lists', async () => {
    const p = await font(targetSet('lang:ja').cps); const groups = drawGroups(p);
    const listed = groups.reduce((n, q) => n + q.glyphs.length, 0);
    expect(groups.length).toBe(40); expect(groups.later.groups).toBeGreaterThan(100);
    // nothing is lost between the list and the note: listed + later = every letter, sign and figure the font asks for
    const all = drawGroups(p, 9999); expect(all.later.groups).toBe(0); expect(laterNote(all)).toBe(null);
    expect(listed + groups.later.glyphs).toBe(all.reduce((n, q) => n + q.glyphs.length, 0));
    const note = laterNote(groups); expect(note).toMatch(/^[\d,]+ more characters in \d+ more groups come after these\./); expect(note).toContain('first 40 groups'); expect(note).toContain('All glyphs');
    expect(note).toContain(groups.later.glyphs.toLocaleString('en-GB'));
    expect(unitWord(groups.map(q => q.script))).toBe('characters'); expect(unitWord(['Latn', 'Hani'])).toBe('letters'); expect(unitWord([])).toBe('letters');
  });
  it('a small font has nothing after its list and says nothing', async () => {
    const groups = drawGroups(await font(targetSet('lang:en').cps)); expect(groups.later).toMatchObject({ groups: 0, glyphs: 0 }); expect(laterNote(groups)).toBe(null);
  });
  it('no name is shown twice: kana by kind, figures by script, the rest numbered, punctuation in one group', async () => {
    for (const lang of ['ja', 'ta', 'th', 'ur', 'bn', 'hi', 'en', 'ar', 'ko']) {
      const names = shownNames(drawGroups(await font(targetSet(`lang:${lang}`).cps), 9999));
      expect(names.filter((n, i) => names.indexOf(n) !== i), lang).toEqual([]);
      expect(names.filter(n => / Signs and punctuation/.test(n)).length, lang).toBeLessThanOrEqual(1);
    }
    const ja = drawGroups(await font(targetSet('lang:ja').cps), 9999); const of = (title, script) => ja.filter(q => q.title === title && q.script === script).flatMap(q => q.glyphs.map(x => x.ch)).join('');
    expect(of('Voiced kana (with dots or a ring)', 'Hira')).toContain('がぎぐ'); expect(of('Voiced kana (with dots or a ring)', 'Hira')).toContain('ぱ'); expect(of('Small kana', 'Hira')).toContain('ぁ'); expect(of('Small kana', 'Kana')).toContain('ッ');
    expect(of('More kana', 'Hira')).not.toMatch(/[がぁっ]/);
    const voiced = ja.filter(q => q.title === 'Voiced kana (with dots or a ring)' && q.script === 'Hira'); expect(voiced.length).toBeGreaterThan(1); expect(groupTitle(voiced[1])).toBe(`Voiced kana (with dots or a ring) · 2 of ${voiced.length}`);
    const ta = drawGroups(await font(targetSet('lang:ta').cps), 9999); const figures = ta.filter(q => /figures$/i.test(q.title)).map(q => [q.title, q.glyphs[0].ch]);
    expect(figures).toContainEqual(['Tamil figures', '௦']); expect(figures).toContainEqual(['Figures', '0']);
    expect(groupTitle({ title: 'Figures' })).toBe('Figures');
  });
});
