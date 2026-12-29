import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { CAPS, CODES, KEYBOARDS, keyboardsFor, keysOf, ownKeyboard } from '../src/studio/keyboards.js';
import { SCRIPT_BY_ID, scriptOf } from '../src/fontlab/engine/scripts.js';
import TypingHelp from '../src/studio/TypingHelp.jsx';
import { faceOf, typedInto } from '../src/studio/typedInto.js';

const gives = (id, cap, layer = 0) => keysOf(KEYBOARDS.find(k => k.id === id))[CAPS.indexOf(cap)].gives[layer]?.text;
describe('which key gives which letter', () => {
  it('the keyboards are whole: known scripts, letters of their own script, no key too many', () => {
    expect(CODES).toHaveLength(47); expect(CAPS).toHaveLength(47); expect(new Set(KEYBOARDS.map(k => k.id)).size).toBe(KEYBOARDS.length);
    KEYBOARDS.forEach((k) => {
      expect(SCRIPT_BY_ID[k.script], k.name).toBeTruthy(); k.keys.forEach((r) => { expect(r.split(' ').length, k.name).toBeLessThanOrEqual(47); expect(r.isWellFormed(), k.name).toBe(true); });
      const own = keysOf(k).filter(q => q.gives.some(g => g && scriptOf(g.text.codePointAt(0)) === k.script)); expect(own.length, k.name).toBeGreaterThan(18);
    });
  });
  it('agree with what the standards say', () => {
    for (const [id, cap, letter, shifted] of [['bn', 'K', 'ক', 'খ'], ['bn', 'D', '্', 'অ'], ['hi', 'K', 'क', 'ख'], ['ar', 'Q', 'ض'], ['ur', 'K', 'ا', 'آ'], ['he', 'T', 'א'], ['el', 'A', 'α', 'Α'], ['ru', 'F', 'а', 'А'], ['th', 'F', 'ด'], ['ko', 'R', 'ㄱ', 'ㄲ'], ['zh', '1', 'ㄅ'], ['ka', 'A', 'ა']]) { expect(gives(id, cap), `${id} ${cap}`).toBe(letter); if (shifted) expect(gives(id, cap, 1), `${id} Shift ${cap}`).toBe(shifted); }
    expect(keysOf(KEYBOARDS.find(k => k.id === 'el'))[CAPS.indexOf(';')].gives[0]).toEqual({ text: '΄', dead: true });
    expect(keyboardsFor('Ethi')).toEqual([]); // typed by sound: no table of keys is true for it
  });
  it('the device’s own keyboard is offered when it has letters of the script', () => {
    const map = new Map([['KeyQ', 'й'], ['KeyW', 'ц'], ['Digit1', '1']]); const is = (id) => (c) => scriptOf(c.codePointAt(0)) === id;
    expect(keysOf(ownKeyboard(map, is('Cyrl')))[CAPS.indexOf('W')].gives).toEqual([{ text: 'ц' }]); expect(ownKeyboard(map, is('Beng'))).toBe(null);
  });
  it('is folded away, shows the keys when opened, and is not there for a script without a common keyboard', () => {
    const show = (script, startOpen) => renderToString(<TypingHelp script={script} startOpen={startOpen} onType={() => {}} />);
    expect(show('Beng', false)).toContain('Which key gives which letter'); expect(show('Beng', false)).not.toContain('K gives'); expect(show('Beng', true)).toContain('K gives ক'); expect(show('Ethi', true)).toBe('');
    expect(faceOf('ি')).toBe('◌ি'); expect(faceOf('\u200D')).toBe('ZWJ');
  });
  it('a key types where the caret is, and takes one letter back', () => {
    expect(typedInto('কম', 1, 1, 'ল')).toEqual({ value: 'কলম', at: 2 }); expect(typedInto('কলম', 2, 2, null)).toEqual({ value: 'কম', at: 1 }); expect(typedInto('abc', 1, 3, null)).toEqual({ value: 'a', at: 1 }); expect(typedInto('𞤢', 2, 2, null)).toEqual({ value: '', at: 0 }); expect(typedInto('', 0, 0, null)).toEqual({ value: '', at: 0 });
  });
});
