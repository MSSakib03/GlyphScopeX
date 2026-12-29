import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { KEYS_PREF, comboOf, assignKey, cleanKeys, heldKey } from '../src/fontlab/labPrefs.js';
import { commandForKey, keyText } from '../src/studio/commands.js';
import { keysNow, liveTool, ownKeys, setOwnKeys, withOwnKeys } from '../src/studio/keySet.js';
import { keyGroups } from '../src/studio/keyList.js';
import { TOOLS, LINE_TOOLS } from '../src/studio/tools.js';

const LIST = [{ id: 'dup', usual: ['Ctrl+D'], keys: ['Ctrl+D'] }, { id: 'full', usual: ['F'], keys: ['F'] }, { id: 'mode-kern', usual: ['K', '3'], keys: ['K', '3'] }, { id: 'bare', usual: [], keys: [] }];
describe('a key that is pressed', () => {
  it('is named as the lists write it', () => {
    expect(comboOf({ key: 'k', ctrlKey: true, shiftKey: true })).toBe('Ctrl+Shift+K');
    expect(comboOf({ key: 'b', metaKey: true, altKey: true })).toBe('Ctrl+Alt+B');
    expect(comboOf({ key: 'Shift', shiftKey: true })).toBe(null);
    expect(comboOf({ key: 'F6' })).toBe('F6');
    expect(comboOf({ key: '{', shiftKey: true, code: 'BracketLeft' })).toBe('{');
    expect(comboOf({ key: '+', ctrlKey: true, shiftKey: true })).toBe('Ctrl++');
  });
  it('is known by its place on a keyboard of another script', () => {
    expect(comboOf({ key: 'ব', code: 'KeyB' })).toBe('B');
    expect(comboOf({ key: '২', code: 'Digit2', altKey: true })).toBe('Alt+2');
    expect(comboOf({ key: 'q', code: 'KeyA' })).toBe('Q'); // a French keyboard
  });
});
describe('a key given to a command', () => {
  it('is kept, and the usual one leaves nothing behind', () => {
    expect(assignKey({}, LIST, 'full', 'Shift+F')).toEqual({ map: { full: 'Shift+F' } });
    expect(assignKey({ full: 'Shift+F' }, LIST, 'full', 'F')).toEqual({ map: {} });
    expect(assignKey({ full: 'Shift+F' }, LIST, 'full', null)).toEqual({ map: {} });
    expect(assignKey({}, LIST, 'full', '')).toEqual({ map: { full: '' } });
  });
  it('names the command that has it, which then loses it or swaps', () => {
    expect(assignKey({}, LIST, 'full', 'Ctrl+D').clash.id).toBe('dup');
    expect(assignKey({}, LIST, 'full', 'Ctrl+D', { from: 'take' })).toEqual({ map: { full: 'Ctrl+D', dup: '' } });
    expect(assignKey({}, LIST, 'full', 'Ctrl+D', { from: 'swap' })).toEqual({ map: { full: 'Ctrl+D', dup: 'F' } });
    const now = [{ ...LIST[0], keys: ['F'] }, { ...LIST[1], keys: ['Ctrl+D'] }];
    expect(assignKey({ full: 'Ctrl+D', dup: 'F' }, now, 'full', null, { from: 'swap' })).toEqual({ map: {} });
  });
  it('is refused where the key is fixed or the browser’s', () => {
    ['Escape', 'Enter', 'Shift+ArrowLeft', 'Ctrl+Z', '2', 'Ctrl+K'].forEach(k => expect(heldKey(k)).toBe('stays'));
    ['Ctrl+W', 'Ctrl+T', 'F5', 'Ctrl+Shift+N'].forEach(k => expect(heldKey(k)).toBe('browser'));
    expect(assignKey({}, LIST, 'full', 'Ctrl+Z')).toEqual({ held: 'stays' });
    expect(cleanKeys({ a: 'Ctrl+W', b: 3, c: 'F6', d: '' })).toEqual({ c: 'F6', d: '' }); expect(cleanKeys('x')).toEqual({});
  });
});
describe('a changed key in the Studio', () => {
  beforeEach(() => { const kept = new Map(); vi.stubGlobal('localStorage', { getItem: k => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) }); });
  afterEach(() => vi.unstubAllGlobals());
  const press = (o) => ({ ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target: { tagName: 'BODY' }, ...o });
  it('does the work, and the usual key does it no more', () => {
    setOwnKeys({ fit: 'Alt+0', 'mode-kern': 'Shift+K' }); expect(JSON.parse(globalThis.localStorage.getItem(KEYS_PREF)).fit).toBe('Alt+0');
    const cmds = [{ id: 'fit', keys: 'Ctrl+0' }, { id: 'mode-kern', keys: ['K', '3'] }].map(withOwnKeys);
    expect(commandForKey(cmds, press({ key: '0', code: 'Digit0', altKey: true })).id).toBe('fit'); expect(commandForKey(cmds, press({ key: '0', code: 'Digit0', ctrlKey: true }))).toBe(null);
    expect(commandForKey(cmds, press({ key: '3', code: 'Digit3' })).id).toBe('mode-kern'); expect(commandForKey(cmds, press({ key: 'k', code: 'KeyK' }))).toBe(null);
    setOwnKeys({}); expect(ownKeys()).toEqual({}); expect(withOwnKeys({ id: 'fit', keys: 'Ctrl+0' }).keys).toBe('Ctrl+0');
  });
  it('is what tools, lists and help texts name', () => {
    const brush = TOOLS.find(x => x.id === 'brush'); expect(brush.keys).toBe('B'); keysNow('fit', 'Ctrl+0'); keysNow('key-pointer', 'C');
    setOwnKeys({ 'tool-brush': 'Shift+K', 'mode-space': 'Alt+M', fit: 'Alt+0', 'key-pointer': '' });
    expect(brush.keys).toBe('Shift+K'); expect(LINE_TOOLS[0].keys).toBe('Alt+M'); expect(liveTool({ id: 'x', keys: 'Y' }, 'fit').keys).toBe('Alt+0');
    const rows = keyGroups([{ id: 'mode-space', label: 'Metrics', keys: ['Alt+M', '2'], usual: ['M', '2'] }])[0].rows; expect(rows.find(r => r.id === 'tool-brush')).toMatchObject({ keys: ['Shift+K'], usual: ['B'] }); expect(rows.filter(r => r.id === 'mode-space')).toEqual([{ id: 'mode-space', does: 'Metrics', keys: ['Alt+M', '2'], usual: ['M', '2'] }]);
    expect(keyText('Fit the text in the window (Ctrl+0)', false)).toBe('Fit the text in the window (Alt+0)'); expect(keyText('Ctrl+0', false)).toBe('Alt+0'); expect(keyText('Drag, or Ctrl+0.', false)).toBe('Drag, or Alt+0.');
    expect(keyText('A cross (C)', false)).toBe('A cross'); expect(keyText('Ctrl-click a point', false)).toBe('Ctrl-click a point');
  });
  it('on a Latin keyboard with other places only the letter itself counts', () => { const cmds = [{ id: 'a', keys: 'A' }, { id: 'q', keys: 'Q' }]; expect(commandForKey(cmds, press({ key: 'q', code: 'KeyA' })).id).toBe('q'); expect(commandForKey(cmds, press({ key: 'ф', code: 'KeyA' })).id).toBe('a'); });
});
