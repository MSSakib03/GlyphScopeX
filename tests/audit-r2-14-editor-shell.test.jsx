// Second look at the Studio's window: what a user does step by step, followed to what is on the screen.
import { afterEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject } from '../src/fontlab/engine/project.js';
import { setOutline, setSpacing } from '../src/fontlab/engine/edits.js';
import { sourceOf, setSource } from '../src/fontlab/engine/source.js';
import * as search from '../src/editor/glyphSearch.js';
import * as commands from '../src/studio/commands.js';
import * as areas from '../src/studio/areas.js';
import { openIn, restoreTabs } from '../src/studio/glyphTabs.js';
import { noPanelOn } from '../src/studio/viewStart.js';
import { createTrail } from '../src/studio/trail.js';
import { brushInHand } from '../src/studio/basicsStart.js';
import { openHelpSearch } from '../src/studio/helpList.js';
import FontTab from '../src/studio/FontTab.jsx';

const font = () => openProject(makeTestFontBuffer(), { parseCff: b => opentype.parse(b) });
const box = (x, y, s) => [{ x, y, on: true }, { x, y: y + s, on: true }, { x: x + s, y: y + s, on: true }, { x: x + s, y, on: true }];
const glyph = (name, ...unicodes) => ({ name, unicodes, contours: [], components: [], advance: 500, meta: {} });

describe('a part of the page asks the window for a command', () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
  it('the brush is in hand when a new font opens on its first letter: the key that was sent for it was never heard', () => {
    vi.useFakeTimers(); const w = new EventTarget(); const asked = []; w.addEventListener('gsx:run', e => asked.push(e.detail)); vi.stubGlobal('window', w); vi.stubGlobal('document', { querySelector: () => ({}) });
    brushInHand(); vi.runAllTimers(); expect(asked).toEqual(['tool-brush']);
  });
  it('“Search all the help” opens it on every page, also where there is no toolbar', () => {
    const w = new EventTarget(); const asked = []; w.addEventListener('gsx:run', e => asked.push(e.detail)); vi.stubGlobal('window', w); vi.stubGlobal('document', { querySelector: () => null });
    openHelpSearch(); expect(asked).toEqual(['help-search']);
  });
});

describe('the box of commands finds glyphs', () => {
  const many = { glyphs: [...Array.from({ length: 40 }, (_, i) => glyph(`x${i}acute`, 0x1000 + i)), glyph('ampersand', 0x26), glyph('a', 0x61), glyph('m', 0x6D), glyph('acute', 0xB4)] };
  it('one called just what was typed comes first, wherever it stands in the font', () => expect(many.glyphs[search.glyphsFor(many, 'acute')[0]].name).toBe('acute'));
  it('/name is a name: it was taken for its letters one by one', () => {
    expect(search.glyphsFor(many, '/ampersand').map(i => many.glyphs[i].name)).toEqual(['ampersand']); expect(many.glyphs[search.glyphsFor(many, '/a')[0]].name).toBe('a');
  });
  it('a word that is a command still means no letters', () => expect(search.glyphsFor(many, 'map')).toEqual([]));
});

describe('the Font tab', () => {
  it('the search works among the missing characters too', async () => {
    const q = await font(); const p = setSource(q, { targets: { ...(sourceOf(q).targets || {}), sets: ['lang:bn'], extra: '' } }); const order = p.glyphs.map((_, i) => i);
    const html = (query) => renderToString(<FontTab project={p} tab={{ id: 'font', type: 'font', group: 'missing', query }} setTab={() => {}} sel={new Set()} setSel={() => {}} current={null} order={order} onOpen={() => {}} onAddChars={() => {}} />);
    expect(html('')).toContain('U+0985'); const one = html('ক'); expect(one).toContain('U+0995: missing'); expect(one).not.toContain('U+0985'); expect(html('U+0995')).toContain('U+0995: missing'); expect(html('is:drawn')).toContain('No glyph matches.');
  });
});

describe('two tabs that came to the same letter', () => {
  const tab = (id, gid) => ({ id, type: 'text', text: '/?', mode: 'draw', glyphWindow: true, gid, pinned: true }); const glyphs = [glyph('.notdef'), glyph('a', 0x61), glyph('b', 0x62)]; const fixed = [{ id: 'font', type: 'font' }];
  const ui = { active: 't2', current: 1, tabs: [...fixed, tab('t1', 1), tab('t2', 1)] };
  it('opening the letter again stays in the one in front', () => expect(openIn(ui, 1, { id: 'n' }).active).toBe('t2'));
  it('after a reload the one in front is there, not the Font tab', () => { const back = restoreTabs(ui, { glyphs, fixed }); expect(back.active).toBe('t2'); expect(back.current).toBe(1); expect(back.tabs).toHaveLength(2); });
});

describe('steps back and forward', () => {
  const begin = () => {
    const all = [{ state: null }]; let i = 0; const on = new Set(); let now = null;
    const history = { get state() { return all[i].state; }, pushState: (s) => { all.length = i + 1; all.push({ state: s }); i++; }, replaceState: (s) => { all[i] = { state: s }; }, go: (n) => { const to = i + n; if (to < 0 || to >= all.length) return; i = to; on.forEach(f => f({ state: all[i].state })); } };
    const t = createTrail({ history, sessionStorage: { setItem() {}, getItem: () => null }, addEventListener: (_, f) => on.add(f), removeEventListener: (_, f) => on.delete(f) });
    const visit = (k) => { now = k; t.record({ key: k, label: k }); }; t.start(p => visit(p.key)); return { t, visit, now: () => now };
  };
  it('two things open at once and closed by their buttons leave no step to where one is', () => {
    const { t, visit, now } = begin(); ['home', 'font'].forEach(visit); const a = t.open(() => {}); const b = t.open(() => {}); b(); a();
    expect(t.labelAt(-1)).toBe('home'); expect(t.list().map(x => x.label)).toEqual(['home', 'font']); expect(t.list()[1].now).toBe(true); t.back(); expect(now()).toBe('home'); expect(t.labelAt(-1)).toBe(null); expect(t.labelAt(1)).toBe('font');
  });
  it('Back closes one of three at a time, also when the last was closed by its button', () => {
    const { t, visit, now } = begin(); ['home', 'font'].forEach(visit); const shut = []; const offs = ['one', 'two', 'three'].map(n => t.open(() => { shut.push(n); })); offs[2]();
    t.back(); expect(shut).toEqual(['two']); t.back(); expect(shut).toEqual(['two', 'one']); expect(now()).toBe('font');
  });
  it('a reload with something open comes back to the page under it', () => {
    let kept = null; const all = [{ state: null }]; let i = 0; const history = { get state() { return all[i].state; }, pushState: (s) => { all.push({ state: s }); i++; }, replaceState: (s) => { all[i] = { state: s }; }, go() {} };
    const w = { history, sessionStorage: { setItem: (_, v) => { kept = v; }, getItem: () => kept }, addEventListener() {}, removeEventListener() {} };
    const t = createTrail(w); t.start(() => {}); ['home', 'font'].forEach(k => t.record({ key: k, label: k })); t.open(() => {});
    vi.stubGlobal('window', w); expect(createTrail(w).start(() => {}).place.key).toBe('font'); vi.unstubAllGlobals();
  });
  it('a step has the name its page has on the screen', async () => {
    expect(areas.pageName('design', 'wall')).toBe('Line up'); expect(areas.pageName('kerning', 'hits')).toBe('Collisions'); expect(areas.pageName('forms', 'clusters')).toBe('Conjunct forms'); expect(areas.pageName('design', undefined)).toBe('');
    const { groupName } = await import('../src/studio/fontGroups.js'); expect(groupName('empty')).toBe('Not drawn yet'); expect(groupName('flag:#ef4444')).toBe('Red flag'); expect(groupName('script:Latin')).toBe('Latin'); expect(groupName('section:Latn:upper', 'Latn')).toMatch(/^Latin /);
  });
});

describe('what a message or another panel does to the letter', () => {
  it('the Undo of “Sides set” takes back that step, not the newest one', async () => {
    const p = await font(); const A = p.glyphs.findIndex(g => g.unicodes.includes(0x41)); const B = p.glyphs.findIndex(g => g.unicodes.includes(0x42));
    const drawn = setOutline(p, A, { contours: [box(0, 0, 100)] }); const spaced = setSpacing(drawn, A, { lsb: 40, rsb: 40 }); const later = setOutline(spaced, B, { contours: [box(5, 5, 50)] });
    const back = commands.takeBack(later, A, drawn.glyphs[A], spaced.glyphs[A]); expect(back.glyphs[A]).toBe(drawn.glyphs[A]); expect(back.glyphs[B]).toBe(later.glyphs[B]);
    const redrawn = setOutline(later, A, { contours: [box(0, 0, 300)] }); expect(commands.takeBack(redrawn, A, drawn.glyphs[A], spaced.glyphs[A])).toBe(redrawn);
  });
  it('points that went are no longer selected', () => {
    const sel = new Set(['0:1', '1:3']); expect(commands.pointsLeft([box(0, 0, 9), box(0, 0, 9)], sel)).toBe(sel); expect([...commands.pointsLeft([box(0, 0, 9)], sel)]).toEqual(['0:1']); expect(commands.pointsLeft([], sel).size).toBe(0);
  });
});

it('a phone does not offer panels that it never shows', () => {
  expect(noPanelOn('text', { phone: true, tiny: true }).map).toBeTruthy(); expect(noPanelOn('text', { phone: true, tiny: true }).preview).toBeTruthy(); expect(noPanelOn('font', { phone: true, tiny: true }).preview).toBe(null); expect(noPanelOn('text')).toEqual({ map: null, preview: null, inspector: null });
});
