// Long lists that leave the page free: the Kerning list draws only the rows in view, the rules fill in by slices.
import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject } from '../src/fontlab/engine/project.js';
import { setSource } from '../src/fontlab/engine/source.js';
import { windowOf, scrollFor, nextStep, inSlices } from '../src/studio/windowed.js';
import KerningTab from '../src/studio/KerningTab.jsx';
import RulesMode from '../src/fontlab/RulesMode.jsx';

const open = (buf) => openProject(buf, { parseCff: (b) => opentype.parse(b) });
const plain = (el) => renderToString(el).replace(/<!-- -->/g, '');

describe('rows in view', () => {
  it('draws the rows in view and a few around them, and keeps the room of the others', () => {
    expect(windowOf(1000, 44, 0, 440, 4)).toEqual({ from: 0, to: 14, before: 0, after: 986 * 44 });
    expect(windowOf(1000, 44, 4400, 440, 4)).toEqual({ from: 96, to: 114, before: 96 * 44, after: 886 * 44 });
    expect(windowOf(1000, 44, 1e7, 440)).toMatchObject({ from: 1000, to: 1000, after: 0 });
    expect(windowOf(3, 44, 0, 440)).toEqual({ from: 0, to: 3, before: 0, after: 0 });
    expect(windowOf(0, 44, 0, 440)).toEqual({ from: 0, to: 0, before: 0, after: 0 });
  });
  it('scrolls only as far as a row needs to be seen', () => {
    expect(scrollFor(5, 44, 0, 440)).toBe(0); // in view: stays
    expect(scrollFor(20, 44, 0, 440)).toBe(21 * 44 - 440); // below: its foot at the foot
    expect(scrollFor(20, 44, 0, 440, 30)).toBe(21 * 44 + 30 - 440); // a heading on top takes room
    expect(scrollFor(2, 44, 500, 440)).toBe(88); // above: its top at the top
  });
});

describe('work in slices', () => {
  it('takes more at a time when a slice was quick and fewer when it was slow', () => {
    expect(nextStep(20, 3)).toBe(40); expect(nextStep(20, 20)).toBe(20); expect(nextStep(20, 50)).toBe(10);
    expect(nextStep(4, 500)).toBe(4); expect(nextStep(300, 1)).toBe(400);
  });
  it('breathes when the time is used up, tells how far it is, and stops when told', async () => {
    let clock = 0; const done = []; const shares = []; let breaths = 0;
    const ok = await inSlices([1, 2, 3, 4, 5, 6], (x) => { done.push(x); clock += 10; }, { budget: 20, now: () => clock, breathe: async () => { breaths++; }, onProgress: s => shares.push(+s.toFixed(2)) });
    expect(ok).toBe(true); expect(done).toEqual([1, 2, 3, 4, 5, 6]); expect(breaths).toBe(2); expect(shares).toEqual([0.33, 0.67, 1]);
    let alive = true; const some = [];
    const stopped = await inSlices([1, 2, 3, 4], (x) => { some.push(x); clock += 30; }, { budget: 20, now: () => clock, breathe: async () => { alive = false; }, alive: () => alive });
    expect(stopped).toBe(false); expect(some).toEqual([1]);
  });
});

describe('pages with long lists', () => {
  it('the kerning list draws about a screen of rows, not every pair', async () => {
    const p = await open(makeTestFontBuffer()); const names = p.glyphs.filter(g => !g.removed && g.unicodes.length).map(g => g.name);
    const kerning = {}; for (let i = 0; i < 600; i++) kerning[`${names[i % names.length]}|${names[Math.floor(i / names.length) % names.length]}`] = -10 - i;
    const n = Object.keys(kerning).length; expect(n).toBeGreaterThan(30);
    const html = plain(<KerningTab project={setSource(p, { kerning })} apply={() => {}} />);
    const rows = html.match(/<tr id="kp-/g).length;
    expect(rows).toBeLessThan(n); expect(rows).toBeGreaterThan(8);
    expect(html).toContain(`${n} pairs`); expect(html).toMatch(/<tr aria-hidden="true" style="height:\d+px">/); // the room of the rows below
  });
  it('the rules page draws the first rules and says how many are to come', async () => {
    const p = await open(makeTestFontBuffer()); const [A, V] = ['A', 'V'].map(c => p.glyphs.find(g => g.unicodes.includes(c.codePointAt(0))).name);
    const rules = Array.from({ length: 100 }, () => ({ kind: 'sub', feature: 'liga', input: [A, V], output: A }));
    const html = plain(<RulesMode project={{ ...p, rules }} apply={() => {}} />);
    expect(html.match(/aria-label="Remove the rule for/g)).toHaveLength(12); expect(html).toContain('88 more…');
  });
});
