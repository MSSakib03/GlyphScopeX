import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import * as opentype from 'opentype.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { setOutline } from '../src/fontlab/engine/edits.js';
import { lacksOfAccents, waitingAccents } from '../src/fontlab/engine/recipes.js';
import PartsNote from '../src/studio/PartsNote.jsx';
import { byReason } from '../src/studio/partsReasons.js';
import KashidaLink from '../src/studio/KashidaLink.jsx';

const cp = (c) => c.codePointAt(0);
const ink = { contours: [[{ x: 50, y: 0, on: true }, { x: 50, y: 500, on: true }, { x: 200, y: 500, on: true }, { x: 200, y: 0, on: true }]] };
const at = (p, c) => p.glyphs.findIndex(g => g.unicodes.includes(cp(c)));
const text = (html) => html.replace(/<!-- -->/g, '');

describe('the line after "Add accented letters from parts"', () => {
  it('says of each letter that was not built what it waits for, and leads there', async () => {
    let p = await createFont({ family: 'N', upm: 1000, metrics: METRIC_PRESETS.latin, cps: [...'aoáãõọ´˜'].map(cp), opentype, parseCff: b => opentype.parse(b) });
    p = setOutline(p, at(p, 'a'), ink); p = setOutline(p, at(p, '´'), ink);
    const waits = lacksOfAccents(p, waitingAccents(p)); const of = (c) => waits.find(w => w.cp === cp(c)).lacks;
    expect(waits.map(w => String.fromCodePoint(w.cp)).join('')).toBe('ãõọ'); // á can be built
    expect(of('ã')).toEqual([{ cp: cp('˜'), gid: at(p, '˜') }]);
    expect(of('õ')).toEqual([{ cp: cp('o'), gid: at(p, 'o') }, { cp: cp('˜'), gid: at(p, '˜') }]);
    expect(of('ọ').at(-1)).toEqual({ cp: 0x323 }); // the dot below is not in the font at all
    expect(byReason(waits)).toHaveLength(3);
    const html = text(renderToString(<PartsNote note={{ made: [{ cp: cp('á'), gid: at(p, 'á') }], waits }} project={p} onOpen={() => {}} onClose={() => {}} />));
    expect(html).toContain('Accented letters: 1 built, 3 not built'); for (const c of 'áãõọ') expect(html).toContain(`aria-label="Open ${c}"`);
    expect(html).toContain('draw ˜ first'); expect(html).toContain('◌̣ is not in the font');
    // on a phone with a letter open the line starts folded; one drawn since is no longer named
    expect(text(renderToString(<PartsNote small note={{ made: [], waits }} project={setOutline(p, at(p, 'ã'), ink)} onOpen={() => {}} onClose={() => {}} />))).toMatch(/0 built, 2 not built/);
  });
  it('Forms leads from the joining forms of Arabic to Design, Kashida', () => {
    const show = (script, page) => renderToString(<KashidaLink script={script} page={page} onOpen={() => {}} />);
    expect(show('Arab', 'joining')).toContain('Open Kashida'); expect(show('Arab', 'marks')).toBe(''); expect(show('Beng', 'joining')).toBe('');
  });
});
