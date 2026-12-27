// The help to search, the page lines and the tour of the Studio.
import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { helpEntries, searchHelp, askExplain, takeExplain } from '../src/studio/helpList.js';
import { TOUR, stopsShown, cardPlace, around, tourOffered, noteOffer, noteDone, tourLater, tourWaits } from '../src/studio/tour.js';
import { PAGE_HELP, TOOLS } from '../src/studio/tools.js';
import CommandPalette from '../src/studio/CommandPalette.jsx';
import PageWhat from '../src/studio/PageWhat.jsx';

const COMMANDS = [
  { id: 'undo', label: 'Undo', keys: 'Ctrl+Z', menuLabel: 'Edit', run: () => {} },
  { id: 'auto-space', label: 'Space the letters', hint: 'Sets both sides of every letter from its shape', menuLabel: 'Metrics', run: () => {} },
  { separator: true },
  { id: 'export', label: 'Export…', hint: 'Download the font as OTF, TTF or for websites', menuLabel: 'File', keys: ['Ctrl+E', 'Ctrl+Shift+E'], run: () => {} },
];

describe('the help as one list', () => {
  const all = helpEntries(COMMANDS);
  it('holds every command by its own label and hint, and every tool and page by its help', () => {
    expect(all.filter(e => e.kind === 'cmd').map(e => e.title)).toEqual(['Undo', 'Space the letters', 'Export…']);
    expect(all.find(e => e.id === 'cmd-auto-space')).toMatchObject({ text: 'Sets both sides of every letter from its shape', where: 'Metrics menu', keys: '' }); expect(all.find(e => e.id === 'cmd-export').keys).toBe('Ctrl+E');
    expect(all.filter(e => e.kind === 'tool').length).toBeGreaterThanOrEqual(TOOLS.length); expect(all.filter(e => e.kind === 'page').map(e => e.title)).toEqual(Object.values(PAGE_HELP).map(p => p.name));
    expect(new Set(all.map(e => e.id)).size).toBe(all.length);
  });
  it('finds by what a thing is for, not only by its name, titles first', () => {
    expect(searchHelp(all, 'sides shape')[0].id).toBe('cmd-auto-space'); expect(searchHelp(all, 'websites').map(e => e.id)).toContain('cmd-export');
    expect(searchHelp(all, 'kerning')[0].title).toMatch(/^Kerning/); expect(searchHelp(all, 'zzzz')).toEqual([]); expect(searchHelp(all, '  ')).toBe(all);
    expect(searchHelp(all, 'bold').some(e => e.kind === 'page' && e.title === 'Styles')).toBe(true);
  });
  it('the box of commands opens on the help when asked, once', () => {
    expect(takeExplain()).toBe(false); askExplain();
    const html = renderToString(<CommandPalette commands={COMMANDS} ctx={{}} onClose={() => {}} />);
    expect(html).toContain('Search the help'); expect(html).toContain('Sets both sides of every letter from its shape'); expect(html).toContain('Metrics menu'); expect(html).toContain('aria-pressed="true"');
    const plain = renderToString(<CommandPalette commands={COMMANDS} ctx={{}} onClose={() => {}} />); expect(plain).toContain('Find a command or glyph'); expect(plain).toContain('aria-pressed="false"');
  });
});

describe('what a page is for', () => {
  it('every page of the help has its button, closed until asked', () => {
    for (const page of Object.keys(PAGE_HELP)) { const html = renderToString(<PageWhat page={page} />); expect(html).toContain('What is this page for?'); expect(html).toContain('aria-expanded="false"'); expect(html).not.toContain('role="note"'); }
    expect(renderToString(<PageWhat page="nowhere" />)).toBe('');
  });
});

describe('the tour', () => {
  const el = (text, rect, attrs = {}) => ({ innerText: text, textContent: text, attrs, getBoundingClientRect: () => ({ left: rect[0], top: rect[1], right: rect[0] + rect[2], bottom: rect[1] + rect[3], width: rect[2], height: rect[3] }) });
  const root = (els) => ({ querySelectorAll: (q) => els.filter((e) => {
    if (q === '[role=tab]') return e.attrs.role === 'tab'; if (q === 'button:not([data-menu]):not([role=tab])') return !('data-menu' in e.attrs) && e.attrs.role !== 'tab'; if (q === '[data-tool]') return 'data-tool' in e.attrs;
    const m = q.match(/^button\[aria-label(\^?)="(.+)"\]$/); return m ? (m[1] ? (e.attrs['aria-label'] || '').startsWith(m[2]) : e.attrs['aria-label'] === m[2]) : false;
  }) });
  const view = { w: 1366, h: 768 };
  it('stops only at controls that are on the screen, in order, with the box around a group', () => {
    const els = [el('Progress', [80, 93, 80, 30], { role: 'tab' }), el('Font', [165, 93, 60, 30], { role: 'tab' }), el('Font', [641, 7, 40, 30], { 'data-menu': 'font' }), el('Features', [574, 7, 60, 30], { 'data-menu': 'features' }), el('', [151, 49, 30, 30], { 'data-tool': 'points' }), el('', [377, 49, 30, 30], { 'data-tool': 'brush' }), el('', [1275, 5, 80, 32], { 'aria-label': 'Export' }), el('', [0, 0, 0, 0], { 'aria-label': 'Undo' }), el('Kerning', [2000, 95, 60, 30])];
    const phone = [el('Progress', [7, 104, 80, 40], { role: 'tab' }), el('Tools', [6, 53, 70, 40], { 'aria-label': 'Tools' }), el('Pages', [86, 53, 70, 40], { 'aria-label': 'Pages: Kerning, Styles, Design, Features, Info…' }), el('', [314, 4, 40, 40], { 'aria-label': 'Menu' })];
    expect(stopsShown(root(phone), { w: 360, h: 740 }).map(s => s.id)).toEqual(['progress', 'tools', 'pages', 'menu']);
    const stops = stopsShown(root(els), view); expect(stops.map(s => s.id)).toEqual(['progress', 'font', 'tools', 'export']);
    expect(stops[2].box).toEqual({ left: 151, top: 49, right: 407, bottom: 79, width: 256, height: 30 }); expect(stopsShown(root([]), view)).toEqual([]);
    expect(TOUR.every(s => s.title && s.text.length > 30)).toBe(true); expect(around([{ left: 1, top: 2, right: 3, bottom: 4 }, { left: 0, top: 3, right: 9, bottom: 5 }])).toMatchObject({ left: 0, top: 2, right: 9, bottom: 5, width: 9, height: 3 });
  });
  it('the card goes under the control, over it at the bottom of the screen, and never off the screen', () => {
    const card = { w: 320, h: 160 };
    expect(cardPlace({ left: 80, top: 93, width: 80, height: 30, bottom: 123 }, card, view)).toEqual({ left: 8, top: 135 });
    expect(cardPlace({ left: 1275, top: 5, width: 80, height: 32, bottom: 37 }, card, view)).toEqual({ left: 1038, top: 49 });
    expect(cardPlace({ left: 600, top: 720, width: 100, height: 40, bottom: 760 }, card, view)).toEqual({ left: 490, top: 548 });
    const phone = { w: 360, h: 740 }; const p = cardPlace({ left: 300, top: 8, width: 52, height: 40, bottom: 48 }, { w: 344, h: 170 }, phone); expect(p.left).toBe(8); expect(p.left + 344).toBeLessThanOrEqual(360);
    expect(cardPlace({ left: 0, top: 100, width: 360, height: 560, bottom: 660 }, { w: 344, h: 170 }, phone).top).toBe(285); // no room under or over: the middle
  });
  it('is offered once, on the start page, and begins there only when asked for', () => {
    const mem = new Map(); const store = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, v) };
    expect(tourOffered(store)).toBe(true); noteOffer(store); expect(tourOffered(store)).toBe(false); expect(tourWaits(store)).toBe(false); tourLater(store); expect(tourWaits(store)).toBe(true); expect(tourWaits(store)).toBe(true); /* until it was seen */ noteDone(store); expect(tourWaits(store)).toBe(false);
    mem.clear(); noteOffer(store); noteDone(store, 'declined'); expect(tourOffered(store)).toBe(false); mem.clear(); noteDone(store); expect(tourOffered(store)).toBe(false);
    const broken = { getItem: () => '{not json', setItem: () => { throw new Error('full'); } }; expect(tourOffered(broken)).toBe(true); expect(() => noteDone(broken)).not.toThrow();
  });
});
