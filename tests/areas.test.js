// The work areas: which page stands where, what the list at the left shows, and what is remembered on the way back to the letters.
import { describe, expect, it } from 'vitest';
import * as opentype from 'opentype.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { AREAS, PAGE_TYPES, TYPES_IN, areaOf, drawTab, isPage, movedPage, partNow, partsOf, settleAreas } from '../src/studio/areas';
import { activate, restoreTabs } from '../src/studio/glyphTabs';
const make = (chars) => createFont({ family: 'A', cps: [...chars].map(c => c.codePointAt(0)), opentype, metrics: METRIC_PRESETS.bangla });
const go = (u, patch) => settleAreas(u, { ...u, ...patch });
const base = { active: 'font', tabs: [{ id: 'progress', type: 'progress' }, { id: 'font', type: 'font' }, { id: 'g1', type: 'text', glyphWindow: true, gid: 3 }, { id: 'text1', type: 'text' }] };
describe('work areas', () => {
  it('every page has an area, and Draw holds the letters', () => { expect(AREAS.map(a => a.id)).toEqual(['draw', 'space', 'forms', 'design', 'styles', 'info']); expect(PAGE_TYPES.every(t => TYPES_IN[areaOf(t)].includes(t))).toBe(true); ['progress', 'font', 'text'].forEach(t => { expect(areaOf(t)).toBe('draw'); expect(isPage({ type: t })).toBe(false); }); });
  it('the way back is the tab that was left; each area remembers its page; pages lie behind the tabs', () => {
    let u = go(base, activate(base, 'g1')); u = go(u, { tabs: [...u.tabs, { id: 'forms', type: 'forms' }], active: 'forms' }); expect(u.lastDraw).toBe('g1'); u = go(u, { tabs: [...u.tabs, { id: 'features', type: 'features' }], active: 'features' }); expect(u.lastDraw).toBe('g1'); expect(u.lastIn).toEqual({ forms: 'features' });
    u = go(u, { tabs: [...u.tabs, { id: 't2', type: 'text' }] }); expect(u.tabs.map(t => t.id)).toEqual(['progress', 'font', 'g1', 'text1', 't2', 'forms', 'features']); expect(drawTab(u)).toBe('g1'); expect(drawTab({ ...u, tabs: u.tabs.filter(t => t.id !== 'g1'), lastText: 'text1' })).toBe('text1');
  });
  it('tabs written down before still open, a page among them too', () => { const kept = { active: 'kerning', tabs: [{ id: 'kerning', type: 'kerning' }, { id: 'text1', type: 'text', text: 'ab' }, { id: 'x', type: 'nothing' }] }; const back = restoreTabs(kept, { glyphs: [], fixed: base.tabs.slice(0, 2), pages: PAGE_TYPES }); expect(back.active).toBe('kerning'); expect(back.tabs.map(t => t.id)).toEqual(['progress', 'font', 'kerning', 'text1']); });
  it('the proof moved from Design to Space', () => { expect(movedPage('design', { page: 'proof' })).toEqual(['kerning', { page: 'proof' }]); expect(movedPage('design', { page: 'wall' })).toEqual(['design', { page: 'wall' }]); });
  it('the list shows what the font can use, and marks the page in front', async () => {
    const bn = await make('কখগত্ি'); const la = await make('abcfi'); const ids = (a, p, o) => partsOf(a, p, o).flatMap(g => g.items.map(x => `${x.type}:${x.page}`));
    expect(ids('design', bn)).toContain('design:headline'); expect(ids('design', la)).not.toContain('design:headline'); expect(ids('forms', bn, { clusters: true })).toContain('conjunct:undefined'); expect(ids('forms', la)).not.toContain('conjunct:undefined'); expect(ids('space', la)).toContain('kerning:proof'); expect(ids('info', la)).not.toContain('info:axes');
    const g = partsOf('forms', bn, { clusters: true }); expect(partNow(g, { type: 'features' }).page).toBe('rules'); expect(partNow(g, { type: 'features', page: 'trace' }).label).toBe('Shaping trace'); expect(partNow(partsOf('space', la), { type: 'kerning', page: 'gone' }).page).toBe('pairs');
  });
});
