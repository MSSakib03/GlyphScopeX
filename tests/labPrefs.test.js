import { describe, it, expect } from 'vitest';
import { comboOf, assignKey, keyIndex } from '../src/fontlab/labPrefs.js';

describe('shortcut keys', () => {
  it('reads key presses', () => {
    expect(comboOf({ key: 'k', ctrlKey: true, shiftKey: true })).toBe('Ctrl+Shift+K');
    expect(comboOf({ key: 'b', metaKey: true, altKey: true })).toBe('Ctrl+Alt+B');
    expect(comboOf({ key: 'Shift', shiftKey: true })).toBe(null);
    expect(comboOf({ key: 'F5' })).toBe('F5');
  });
  it('assigns, moves and refuses keys', () => {
    let m = assignKey({}, 'actions', 'Ctrl+Alt+A');
    m = assignKey(m, 'script', 'Ctrl+Alt+A');
    expect(m).toEqual({ script: 'Ctrl+Alt+A' });
    expect(assignKey(m, 'x', 'Ctrl+Z').error).toMatch(/editor/);
    expect(assignKey(m, 'x', 'B').error).toMatch(/Ctrl/);
    expect(assignKey(m, 'x', 'F6')).toEqual({ script: 'Ctrl+Alt+A', x: 'F6' });
    expect(assignKey(m, 'script', null)).toEqual({});
    expect(keyIndex({ a: 'F2', b: 'F3' }).get('F3')).toBe('b');
  });
});
