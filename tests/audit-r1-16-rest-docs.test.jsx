// The small windows, hints and texts of the Studio, and what the guides and the README say: each must agree with what the window has.
import fs from 'node:fs';
import { describe, it, expect } from 'vitest';
import { namedBy } from '../src/editor/charNames.js';
import { matches } from '../src/editor/glyphSearch.js';
import { removePoints } from '../src/studio/pointEdits.js';
import { TASKS, taskNow } from '../src/studio/basicsTasks.js';
import { DESIGN_PAGES, FEATURE_PAGES, INFO_PAGES, SPACE_PAGES } from '../src/studio/areas.js';
import { PAGE_HELP } from '../src/studio/tools.js';
import { keyText } from '../src/studio/commands.js';
import { BRUSH_SET } from '../src/fontlab/engine/brushes.js';

const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const on = (x, y, smooth) => ({ x, y, on: true, ...(smooth && { smooth: true }) }); const off = (x, y) => ({ x, y, on: false, cubic: true });
const glyph = (name, unicodes) => ({ name, unicodes, meta: {}, contours: [], components: [] });

describe('the search for glyphs', () => {
  const p = { glyphs: [glyph('.notdef', []), glyph('A', [65]), glyph('afii10017.alternate.longname.ss01', [0x410])] };
  it('takes "constructor" as a word like any other', () => { expect(namedBy(65, 'constructor')).toBe(false); expect(matches(p, 1, 'constructor')).toBe(false); expect(namedBy(0x2C6, 'caret')).toBe(true); });
  it('answers at once to a row of stars', () => { const t = performance.now(); expect(matches(p, 2, `${'*'.repeat(9)}q`)).toBe(false); expect(performance.now() - t).toBeLessThan(200); expect(matches(p, 2, 'afii**ss01')).toBe(true); });
});

describe('Delete on a handle', () => {
  const c = [on(0, 0), off(0, 50), off(50, 100), on(100, 100, true), on(100, 0)];
  it('draws it in to its point; both gone, the stretch is a line', () => {
    const one = removePoints([c], new Set(['0:2'])); expect(one.removed).toBe(0); expect(one.contours[0].map(p => [p.x, p.y, !!p.on, !!p.cubic])).toEqual([[0, 0, true, false], [0, 50, false, true], [100, 100, false, true], [100, 100, true, false], [100, 0, true, false]]); expect(one.contours[0][3].smooth).toBeFalsy();
    expect(removePoints([c], new Set(['0:1', '0:2'])).contours[0].map(p => [p.x, p.y, p.on])).toEqual([[0, 0, true], [100, 100, true], [100, 0, true]]);
    const turned = [...c.slice(2), ...c.slice(0, 2)]; expect(removePoints([turned], new Set(['0:4'])).contours[0][4]).toMatchObject({ x: 0, y: 0, on: false, cubic: true });
  });
  it('leaves only cubic curves when points of another shape go with it', () => {
    const other = [on(300, 0), on(300, 100), on(400, 100), on(400, 0)]; const res = removePoints([c, other], new Set(['0:1', '1:1'])); expect(res.removed).toBe(1);
    expect(res.contours[0].every(p => p.on || p.cubic)).toBe(true); expect(res.contours[0].filter(p => !p.on)).toHaveLength(2);
  });
});

describe('the basics', () => {
  it('every page a task leads to is one the window has, by the name on the button', () => {
    const pages = { kerning: SPACE_PAGES, design: DESIGN_PAGES, info: INFO_PAGES };
    TASKS.filter(t => !t.where.letter).forEach(({ where }) => { if (where.type === 'progress') return; expect(pages[where.type].find(x => x.id === where.page)?.label).toBe(where.name); });
  });
  it('a task that was skipped does not come back by itself, and then the card can be put away', () => {
    const skipped = new Set(); const seen = []; for (let t = taskNow(new Set(), skipped); t; t = taskNow(new Set(), skipped)) { seen.push(t.id); skipped.add(t.id); }
    expect(seen).toEqual(TASKS.map(t => t.id)); expect(taskNow(new Set(['stroke']), new Set(['arch'])).id).toBe('line');
  });
});

describe('texts and what they speak of', () => {
  const guides = ['bangla-font-maker', 'bangla-font-toiri'].map(f => read(`site/guides/${f}.html`));
  it('the guides name the places as the window does', () => {
    const forms = new Set(['Build a conjunct', ...FEATURE_PAGES.map(x => x.label)]);
    guides.forEach((g) => { const named = [...g.matchAll(/<b>Forms › ([^<]+)<\/b>/g)].map(m => m[1]); expect(named).toEqual(['Build a conjunct', 'Marks']); named.forEach(n => expect(forms.has(n)).toBe(true)); expect(g).not.toMatch(/<b>Features/); });
  });
  it('the help of the Rules pages names parts that are there', () => { PAGE_HELP.features.how.forEach(([what]) => expect(FEATURE_PAGES.map(x => x.label)).toContain(what)); });
  it('the README counts the brushes as they are', () => { expect(read('README.md')).toContain('More than forty brushes'); expect(BRUSH_SET.length).toBeGreaterThan(40); });
  it('a held key is called on a Mac as its keys are', () => { expect(keyText('Ctrl', true)).toBe('⌘'); expect(read('src/studio/HeldHint.jsx')).toContain('{keyText(held)}'); });
  it('no link opens a file of the app in a window of its own: the desktop app opens none', () => {
    const files = fs.readdirSync(new URL('../src', import.meta.url), { recursive: true }).map(String).filter(f => f.endsWith('.jsx'));
    files.forEach((f) => { const s = read(`src/${f}`); [...s.matchAll(/<a\b[^>]*target="_blank"/g)].forEach(([tag]) => expect(tag, f).not.toMatch(/href=(?:"|\{`)\.?\/(?!\/)/)); });
  });
});
