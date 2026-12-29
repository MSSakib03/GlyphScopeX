// The second audit round, area 16: the documents, the small files of the Studio, the tools.
import { afterEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { matches } from '../src/editor/glyphSearch.js';
import { parseEditText } from '../src/editor/textLine.js';
import { findPoints, savePoints } from '../src/studio/savedPoints.js';
import { plainName } from '../src/studio/useCharName.js';
import { heldRows } from '../src/studio/heldRows.js';
import { strokeToTell } from '../src/fontlab/engine/likeStroke.js';
import { keysNow, pressKeyOf } from '../src/studio/keySet.js';
import { pressed } from '../src/studio/commands.js';
import { brushInHand } from '../src/studio/basicsStart.js';
import { isBasics } from '../src/studio/basicsTasks.js';
import BasicsCard from '../src/studio/BasicsCard.jsx';
import { AREAS, PAGE_TYPES } from '../src/studio/areas.js';

const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const glyph = (name, unicodes = []) => ({ name, unicodes, meta: {}, contours: [], components: [], advance: 500 });
/** The keys as a person changed them, kept in this browser. */
const withKeys = (map) => vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(map), setItem: () => {}, removeItem: () => {} });
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('the search for glyphs', () => {
  const p = { upm: 1000, glyphs: [glyph('.notdef'), glyph('flag'), glyph('tag'), glyph('i', [105]), glyph('s', [115])] };
  const found = (q) => p.glyphs.filter((_, i) => i && matches(p, i, q)).map(g => g.name);
  it('a glyph called "flag" or "tag" is found by its name; the words narrow the list with their colon', () => {
    expect(found('flag')).toEqual(['flag']); expect(found('tag')).toEqual(['tag']); expect(found('is')).toEqual(['i', 's']);
    expect(found('flag:red')).toEqual([]); expect(found('is:empty')).toHaveLength(4); expect(found('tag:"to do"')).toEqual([]);
  });
});

describe('a line of text', () => {
  it('takes /name for a glyph the font has, in every script, and leaves other slashes alone', () => {
    const names = new Map([['क', 3], ['क.alt', 4], ['A', 1]]);
    expect(parseEditText('/क /क.alt /A', names)).toEqual([{ type: 'glyph', gid: 3, name: 'क' }, { type: 'glyph', gid: 4, name: 'क.alt' }, { type: 'glyph', gid: 1, name: 'A' }]);
    expect(parseEditText('и/или', names)).toEqual([{ type: 'text', text: 'и/или' }]); expect(parseEditText('/none', names)).toEqual([{ type: 'glyph', gid: null, name: 'none' }]);
  });
});

describe('saved selections', () => {
  const ring = (n) => [Array.from({ length: n }, (_, i) => ({ x: Math.round(3000 * Math.cos((i * 2 * Math.PI) / n)), y: Math.round(3000 * Math.sin((i * 2 * Math.PI) / n)), on: true }))];
  it('are found again at once in a heavy letter when one of their points is gone', () => {
    const c = ring(2000); const saved = savePoints(c, new Set(Array.from({ length: 300 }, (_, i) => `0:${i}`))); const now = [c[0].filter((_, i) => i !== 5)];
    const t = performance.now(); const got = findPoints(now, saved); expect(performance.now() - t).toBeLessThan(1500); expect(got.missing).toBe(1); expect(got.keys).toHaveLength(299);
  });
  it('are still found when the whole drawing moved and has other points', () => {
    const c = [[[0, 0], [100, 0], [130, 90], [0, 200]].map(([x, y]) => ({ x, y, on: true }))]; const saved = savePoints(c, new Set(['0:1', '0:2', '0:3']));
    const now = [[{ x: 7, y: 5, on: true }, { x: 40, y: 5, on: true }, ...c[0].slice(1).map(q => ({ ...q, x: q.x + 7, y: q.y + 5 }))]]; expect(findPoints(now, saved)).toEqual({ keys: ['0:2', '0:3', '0:4'], missing: 0 });
  });
});

describe('words about a letter and a key', () => {
  it('the name of a character keeps the capitals of its script and of a code', () => {
    expect(plainName('CJK Unified Ideograph-4E00')).toBe('CJK unified ideograph-4E00'); expect(plainName('Ol Chiki Letter La')).toBe('Ol Chiki letter la'); expect(plainName('Meetei Mayek Letter Kok')).toBe('Meetei Mayek letter kok');
    expect(plainName('Bengali Letter Ka')).toBe('Bengali letter ka'); expect(plainName('Hyphen-Minus')).toBe('Hyphen-minus'); expect(plainName('')).toBe('');
  });
  it('Alt with the Pen is said by the way the pen draws', () => {
    expect(heldRows('pen', 'Alt', 'easy')).toEqual(['a click sets a corner']); expect(heldRows('pen', 'Alt', 'lines')).toEqual(['a click sets a smooth point']); expect(heldRows('pen', 'Alt', 'handles')).toEqual(['a drag bends only the side ahead']);
    expect(heldRows('pen', 'Shift', 'lines')).toEqual(['the next point at 45°']);
  });
  it('the card of the Basics names the keys as they are now', () => {
    const p = { upm: 1000, glyphs: [glyph('.notdef'), glyph('l', [108])], design: { settings: { basics: true } } }; expect(isBasics(p)).toBe(true);
    const card = () => renderToString(<BasicsCard project={p} onOpenLetter={() => {}} onOpenPage={() => {}} onEnd={() => {}} />);
    expect(card()).toContain('Take the Brush (B).'); withKeys({ 'tool-brush': 'J' }); keysNow('tool-brush', 'B'); expect(card()).toContain('Take the Brush (J).');
  });
});

describe('a stroke that looks like another', () => {
  const was = (ids, wait = null) => ({ ids: new Set(ids), wait });
  it('is still told of when the conjuncts that hang on the letter are made anew a moment after it', () => {
    expect(strokeToTell(was(['a']), new Set(['a', 'b']))).toBe('b'); expect(strokeToTell(was(['a', 'b'], 'b'), new Set(['a', 'b']))).toBe('b');
    expect(strokeToTell(was(['a', 'b']), new Set(['a', 'b']))).toBeNull(); expect(strokeToTell(was(['a', 'b'], 'b'), new Set(['a']))).toBeNull(); expect(strokeToTell(was([]), new Set(['a', 'b']))).toBeNull();
  });
});

describe('a key pressed for the person', () => {
  const heard = (fn) => { const got = []; vi.stubGlobal('document', { body: { dispatchEvent: e => got.push(e) } }); vi.stubGlobal('KeyboardEvent', class { constructor(type, o) { Object.assign(this, { type, metaKey: false }, o); } }); return { got, res: fn() }; };
  it('is the one the command has now', () => {
    expect(heard(() => pressKeyOf('tool-brush', 'B')).got.map(e => pressed(e, 'B'))).toEqual([true]);
    withKeys({ 'tool-brush': 'Shift+J', palette: 'Alt+0' }); expect(heard(() => pressKeyOf('tool-brush', 'B')).got.map(e => [pressed(e, 'Shift+J'), pressed(e, 'B')])).toEqual([[true, false]]);
    expect(heard(() => pressKeyOf('palette', 'Ctrl+K')).got.map(e => pressed(e, 'Alt+0'))).toEqual([true]);
    withKeys({ 'tool-brush': '' }); expect(heard(() => pressKeyOf('tool-brush', 'B'))).toEqual({ got: [], res: false });
  });
  it('without a key the Brush is taken by its button', () => {
    vi.useFakeTimers(); withKeys({ 'tool-brush': '' }); let clicks = 0;
    vi.stubGlobal('document', { body: { dispatchEvent: () => { throw new Error('no key'); } }, querySelector: q => (q === 'svg[data-stage]' ? {} : q === '[data-tool="brush"]' ? { click: () => { clicks++; } } : null) }); brushInHand(); vi.advanceTimersByTime(300); expect(clicks).toBe(1);
  });
});

describe('what the texts say', () => {
  it('no text sends the reader to a Conjuncts tab', () => { expect(read('src/studio/ActionsDialog.jsx')).not.toContain('Conjuncts tab'); });
  it('the button of the pages on a phone names the areas its sheet has', () => { expect(read('src/studio/StudioToolbar.jsx')).toContain(`'Pages: ${AREAS.filter(a => a.id !== 'draw').map(a => a.name).join(', ')}'`); });
  it('ARCHITECTURE.md names every work area, and the pages in them are not called tabs', () => {
    const part = read('ARCHITECTURE.md').split('- **Work areas**')[1].split('\n- **')[0]; AREAS.forEach(a => expect(part).toContain(a.name));
    ['KerningTab', 'FormsTab', 'ConjunctTab', 'FeaturesTab', 'DesignTab', 'StylesTab', 'InfoTab'].forEach(f => expect(part).toContain(`${f}.jsx`)); expect(PAGE_TYPES).toHaveLength(7);
  });
});
