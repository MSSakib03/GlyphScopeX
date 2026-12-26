import { describe, it, expect } from 'vitest';
import { MOST, activate, closeIn, closeOthers, currentOf, cycle, isGlyphTab, keepIn, moveTab, openIn, packTabs, pin, restoreTabs, setCurrentIn, undoGate } from '../src/studio/glyphTabs.js';

// The rules of the tabs of the drawing window: a look and a kept tab, many letters open, what comes back after a reload.

const FIXED = [{ id: 'progress', type: 'progress' }, { id: 'font', type: 'font' }];
const start = () => ({ tabs: [...FIXED, { id: 'text1', type: 'text', text: 'কলম', mode: 'draw' }], active: 'font', current: null, tool: 'brush' });
const open = (ui, gid, o = {}) => { const { closed, ...patch } = openIn(ui, gid, { id: `g${gid}`, now: gid, ...o }); return { ...ui, ...patch, closed }; };
const glyphs = (ui) => ui.tabs.filter(isGlyphTab).map(t => `${t.gid}${t.pinned ? '!' : ''}`).join(' ');

describe('opening a letter', () => {
  it('the first letter opens a tab that is only a look, right after the tabs that stand first', () => {
    const ui = open(start(), 5);
    expect(ui.tabs.map(t => t.id)).toEqual(['progress', 'font', 'g5', 'text1']); expect(ui.active).toBe('g5'); expect(ui.current).toBe(5); expect(glyphs(ui)).toBe('5'); expect(ui.tabs[2]).toMatchObject({ glyphWindow: true, text: '/?', mode: 'draw', pinned: false });
  });
  it('the next letter takes the look over: still one tab', () => {
    const ui = open(open(start(), 5), 6);
    expect(glyphs(ui)).toBe('6'); expect(ui.active).toBe('g5'); expect(ui.current).toBe(6); expect(ui.tabs.find(isGlyphTab).view).toBe(null);
  });
  it('a letter opened to stay gets a kept tab of its own, beside the one in front', () => {
    const ui = open(open(start(), 5), 6, { fresh: true });
    expect(glyphs(ui)).toBe('5 6!'); expect(ui.active).toBe('g6'); expect(ui.tabs.map(t => t.id)).toEqual(['progress', 'font', 'g5', 'g6', 'text1']);
  });
  it('a kept tab never changes its letter: the next one opens beside it, and the look after that takes the look', () => {
    let ui = pin(open(start(), 5), 'g5'); ui = open(ui, 6); expect(glyphs(ui)).toBe('5! 6'); ui = open(ui, 7); expect(glyphs(ui)).toBe('5! 7'); expect(ui.active).toBe('g6');
    // from the font map, with a kept tab behind: the look is used wherever it stands
    ui = open({ ...ui, active: 'font' }, 8); expect(glyphs(ui)).toBe('5! 8');
  });
  it('a letter that is open already is shown in its tab, and keeps its view unless it was in front', () => {
    let ui = open(pin(open(start(), 5), 'g5'), 6, { fresh: true }); ui = { ...ui, tabs: ui.tabs.map(t => (t.id === 'g5' ? { ...t, view: { s: 2, ox: 1, oy: 1 } } : t)) };
    const back = open(ui, 5); expect(back.active).toBe('g5'); expect(glyphs(back)).toBe('5! 6!'); expect(back.tabs.find(t => t.id === 'g5').view).toEqual({ s: 2, ox: 1, oy: 1 });
    const again = open(back, 5); expect(again.tabs.find(t => t.id === 'g5').view).toBe(null); // asked for once more: fitted anew
    const stay = open(back, 5, { stay: true }); expect(stay.tabs.find(t => t.id === 'g5').view).toEqual({ s: 2, ox: 1, oy: 1 });
    expect(glyphs(open(open(start(), 5), 5, { fresh: true }))).toBe('5!'); // a double click on the letter of a look keeps it
  });
  it('a tab that was lent neighbours for spacing shows the letter alone again', () => {
    const ui = { ...start(), tabs: [...FIXED, { id: 'g1', type: 'text', glyphWindow: true, gid: 1, text: 'কলম', mode: 'space', lent: true }], active: 'g1' };
    expect(open(ui, 2).tabs[2]).toMatchObject({ gid: 2, text: '/?', mode: 'draw', lent: false });
  });
  it(`at most ${MOST} letters are open: the look goes first, else the tab used longest ago`, () => {
    let ui = start(); for (let i = 1; i <= MOST; i++) ui = open(ui, i, { fresh: true });
    expect(ui.tabs.filter(isGlyphTab)).toHaveLength(MOST); expect(ui.closed).toBe(null);
    ui = activate(ui, 'g1', 100) && { ...ui, ...activate(ui, 'g1', 100) }; // the first was used again
    const more = open(ui, 50, { fresh: true, now: 200 }); expect(more.tabs.filter(isGlyphTab)).toHaveLength(MOST); expect(more.closed).toBe(2); expect(glyphs(more)).toContain('1!');
    let two = start(); for (let i = 1; i < MOST; i++) two = open(two, i, { fresh: true }); two = open(two, 30); two = open({ ...two, active: 'g1' }, 31, { fresh: true, now: 300 }); expect(two.closed).toBe(30);
  });
});

describe('the tabs in front, closed, moved', () => {
  const three = () => { let ui = start(); [1, 2, 3].forEach((g) => { ui = open(ui, g, { fresh: true }); }); return ui; };
  it('a glyph tab brought to the front brings its letter', () => {
    const ui = { ...three(), ...activate(three(), 'g1', 9) }; expect(ui.current).toBe(1); expect(currentOf(ui)).toBe(1); expect(ui.tabs.find(t => t.id === 'g1').used).toBe(9);
    expect(activate(three(), 'font')).toEqual({ active: 'font' }); expect(activate(three(), 'none')).toEqual({});
    expect(currentOf({ ...three(), active: 'font' })).toBe(3); // another page: the letter chosen last
  });
  it('closing the tab in front shows the one before it, with its letter; the tabs that stand first stay', () => {
    const ui = three(); const shut = { ...ui, ...closeIn(ui, 'g3', ['progress', 'font'], 5) }; expect(shut.active).toBe('g2'); expect(shut.current).toBe(2); expect(glyphs(shut)).toBe('1! 2!');
    expect(closeIn(ui, 'font', ['progress', 'font'])).toEqual({}); expect(closeIn(ui, 'g1', ['progress', 'font'])).toEqual({ tabs: ui.tabs.filter(t => t.id !== 'g1') });
  });
  it('closing the others leaves one letter and every page', () => {
    const ui = three(); const one = { ...ui, ...closeOthers(ui, 'g1') }; expect(one.tabs.map(t => t.id)).toEqual(['progress', 'font', 'g1', 'text1']); expect(one.active).toBe('g1'); expect(one.current).toBe(1);
  });
  it('keeping a tab; nothing changes when it is kept already or is no glyph tab', () => {
    const ui = open(start(), 4); expect(glyphs(pin(ui, 'g4'))).toBe('4!'); const kept = pin(ui, 'g4'); expect(pin(kept, 'g4')).toBe(kept); expect(pin(ui, 'font')).toBe(ui);
  });
  it('a tab dragged onto another takes its place; the first tabs neither move nor make room', () => {
    const tabs = three().tabs; const ids = (l) => l.map(t => t.id).join(' ');
    expect(ids(tabs)).toBe('progress font g1 g2 g3 text1'); expect(ids(moveTab(tabs, 'g3', 'g1'))).toBe('progress font g3 g1 g2 text1'); expect(ids(moveTab(tabs, 'g1', 'text1'))).toBe('progress font g2 g3 text1 g1');
    expect(moveTab(tabs, 'font', 'g3')).toBe(tabs); expect(moveTab(tabs, 'g3', 'progress')).toBe(tabs); expect(moveTab(tabs, 'g1', 'g1')).toBe(tabs); expect(moveTab(tabs, 'g1', 'gone')).toBe(tabs);
  });
  it('Ctrl+Tab goes round the tabs, both ways', () => {
    const ui = { ...three(), active: 'text1' }; expect(cycle(ui, 1)).toBe('progress'); expect(cycle(ui, -1)).toBe('g3'); expect(cycle({ ...ui, active: 'progress' }, -1)).toBe('text1'); expect(cycle({ tabs: [], active: null }, 1)).toBe(null);
  });
  it('a letter chosen in a glyph tab in front goes into that tab; elsewhere only the choice changes', () => {
    const ui = three(); const set = { ...ui, ...setCurrentIn(ui, 9) }; expect(set.tabs.find(t => t.id === 'g3').gid).toBe(9); expect(currentOf(set)).toBe(9);
    expect(setCurrentIn({ ...ui, active: 'text1' }, 9)).toEqual({ current: 9 }); expect(setCurrentIn(ui, null)).toEqual({ current: null });
  });
});

describe('the tabs after a reload', () => {
  const font = [{ name: '.notdef' }, { name: 'a' }, { name: 'b' }, { name: 'c', removed: true }, { name: 'd' }];
  const opts = { glyphs: font, fixed: FIXED, pages: ['kerning', 'info'], tools: ['brush', 'points'] };
  const ui = () => ({ tool: 'brush', current: 2, active: 'g2', tabs: [...FIXED, { id: 'g1', type: 'text', glyphWindow: true, gid: 1, pinned: true, text: '/?', mode: 'draw', view: { s: 0.61234567, ox: 10.5, oy: -3 }, activeIdx: 0, fitAt: 5 }, { id: 'g2', type: 'text', glyphWindow: true, gid: 2, pinned: false, text: '/?', mode: 'draw' }, { id: 'text1', type: 'text', text: 'ab ba', mode: 'space', view: { s: 0.2, ox: 0, oy: 0 } }, { id: 'kerning', type: 'kerning' }] });
  it('what is written: the tabs, their letters by name, their views and words; nothing of the moment', () => {
    const p = packTabs(ui(), font); expect(p.active).toBe('g2'); expect(p.tabs[2]).toEqual({ id: 'g1', type: 'text', text: '/?', mode: 'draw', glyphWindow: true, gid: 1, pinned: true, name: 'a', view: { s: 0.612, ox: 10.5, oy: -3 } });
    expect(JSON.parse(JSON.stringify(p))).toEqual(p);
  });
  it('everything comes back: three kinds of tab, each view, the words of the text tab, the tab in front, the tool', () => {
    const back = restoreTabs(JSON.parse(JSON.stringify(packTabs(ui(), font))), opts);
    expect(back.tabs.map(t => t.id)).toEqual(['progress', 'font', 'g1', 'g2', 'text1', 'kerning']); expect(back.active).toBe('g2'); expect(back.current).toBe(2); expect(back.tool).toBe('brush');
    expect(back.tabs[2]).toMatchObject({ gid: 1, pinned: true, view: { s: 0.612, ox: 10.5, oy: -3 } }); expect(back.tabs[3]).toMatchObject({ gid: 2, pinned: false }); expect(back.tabs[4]).toMatchObject({ text: 'ab ba', mode: 'space', view: { s: 0.2, ox: 0, oy: 0 } });
  });
  it('a font whose glyphs changed since: a letter is found by its name, a removed one has no tab, a letter is open once', () => {
    const kept = packTabs(ui(), font); const moved = [{ name: '.notdef' }, { name: 'x' }, { name: 'a' }, { name: 'b' }];
    const back = restoreTabs(kept, { ...opts, glyphs: moved }); expect(back.tabs.filter(isGlyphTab).map(t => t.gid)).toEqual([2, 3]); expect(back.current).toBe(3);
    const gone = restoreTabs(kept, { ...opts, glyphs: [{ name: '.notdef' }, { name: 'a', removed: true }, { name: 'q' }] }); expect(gone.tabs.filter(isGlyphTab)).toHaveLength(0); expect(gone.active).toBe('font');
    const twice = restoreTabs({ ...kept, tabs: [...kept.tabs, { ...kept.tabs[2], id: 'g9' }] }, opts); expect(twice.tabs.filter(isGlyphTab)).toHaveLength(2);
  });
  it('what cannot be used is left out, not trusted', () => {
    expect(restoreTabs(null, opts)).toBe(null); expect(restoreTabs({ tabs: 'x' }, opts)).toBe(null);
    const odd = restoreTabs({ active: 'nope', tool: 'laser', current: 99, tabs: [null, { id: 'font', type: 'text', text: 'x' }, { id: 5, type: 'text', text: 'x' }, { id: 't', type: 'text' }, { id: 'p', type: 'unknown' }, { id: 'i1', type: 'info' }, { id: 'i2', type: 'info' }, { id: 'v', type: 'text', text: 'ok', mode: 'fly', view: { s: 0, ox: NaN, oy: 1 }, gid: 3, pinned: true }] }, opts);
    expect(odd.tabs.map(t => t.id)).toEqual(['progress', 'font', 'i1', 'v']); expect(odd.active).toBe('font'); expect(odd.tool).toBe(undefined); expect(odd.current).toBe(null); expect(odd.tabs[3]).toEqual({ id: 'v', type: 'text', text: 'ok', mode: 'draw' });
  });
  it('the tabs of the projects used last are kept, the oldest make room', () => {
    let all = null; for (let i = 0; i < 5; i++) all = keepIn(all, `p${i}`, { tabs: [] }, i, 3); expect(Object.keys(all).sort()).toEqual(['p2', 'p3', 'p4']); expect(keepIn('junk', 'a', { tabs: [] }, 1)).toEqual({ a: { tabs: [], at: 1 } });
  });
});

describe('undo and the letter in view', () => {
  const step = { label: 'Pencil', sel: { current: 4 } };
  it('a step of the letter in view is taken back at once', () => { expect(undoGate(step, { current: 4, drawing: true })).toBe('do'); });
  it('a step of another letter is said first, and taken back when asked once more', () => {
    expect(undoGate(step, { current: 7, drawing: true })).toBe('say'); expect(undoGate(step, { current: 7, drawing: true, asked: step })).toBe('go'); expect(undoGate(step, { current: 7, drawing: true, asked: { ...step } })).toBe('say');
  });
  it('away from a drawing, with no letter in view, or for a step of the whole font: as before', () => {
    expect(undoGate(step, { current: 7, drawing: false })).toBe('do'); expect(undoGate(step, { current: null, drawing: true })).toBe('do'); expect(undoGate({ label: 'Font name', sel: null }, { current: 7, drawing: true })).toBe('do'); expect(undoGate(undefined, { current: 7, drawing: true })).toBe('none');
  });
});
