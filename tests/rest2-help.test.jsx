// Help for the script one draws in, and the words and the eye of a phone.
import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import * as opentype from 'opentype.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import ScriptHelp from '../src/studio/ScriptHelp.jsx';
import PhoneWords from '../src/studio/PhoneWords.jsx';

const make = (chars, metrics = METRIC_PRESETS.latin) => createFont({ family: 'Help', upm: 1000, metrics, cps: [...chars].map(c => c.codePointAt(0)), opentype, parseCff: (b) => opentype.parse(b) });
const text = (el) => renderToString(el).replace(/<!-- -->/g, '');
describe('help for a script', () => {
  it('says how each is written: Bengali, Arabic, Latin, Thai', async () => {
    const bn = text(<ScriptHelp project={await make('কখগঘঙচ', METRIC_PRESETS.bengali)} />); expect(bn).toContain('Writing Bengali'); expect(bn).toContain('hang from one line'); expect(bn).toContain('Conjuncts'); expect(bn).toContain('Not drawn yet');
    const ar = text(<ScriptHelp project={await make('ابتثجح')} />); expect(ar).toContain('from right to left'); expect(ar).toContain('Joining forms'); const la = text(<ScriptHelp project={await make('abcdef')} />); expect(la).toContain('Writing Latin'); expect(la).toContain('Its lines'); expect(text(<ScriptHelp project={await make('กขคงจ')} />)).toContain('Writing Thai');
  });
});
describe('a phone', () => {
  it('puts nothing of the letter in words on the page itself', async () => { const p = await make('nop'); const html = text(<PhoneWords project={p} gid={p.glyphs.findIndex(g => g.unicodes[0] === 0x6E)} family="x" />); expect(html).toBe(''); /* (its button stands in the top row and its line over the tabs, once the window is there: nothing on the drawing) */ });
  it('stands with no letter open', async () => { const p = await make('nop'); expect(() => renderToString(<PhoneWords project={p} gid={null} family="x" />)).not.toThrow(); expect(() => renderToString(<PhoneWords project={p} gid={undefined} family="x" />)).not.toThrow(); });
});
