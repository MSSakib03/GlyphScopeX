// The Marks page and the shaping trace draw long lists in pieces: a group of a whole script, a trace of a long text.
import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import * as opentype from 'opentype.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { addAnchorClass, newAnchorClass, setAnchors, buildAnchorLookups } from '../src/fontlab/engine/anchors.js';
import { buildRuleTables } from '../src/fontlab/engine/rules.js';
import AnchorsMode from '../src/fontlab/AnchorsMode.jsx';
import { TraceSteps } from '../src/studio/FeaturesTab.jsx';

const none = () => {};
const count = (text, part) => text.split(part).length - 1;

describe('the Marks page with a large group', () => {
  it('draws the first sixty letters of a group at once and says how many come, and no small drawing before it knows its width', async () => {
    const chars = Array.from({ length: 200 }, (_, i) => String.fromCodePoint(0x4E00 + i)).join('') + '\u0301';
    let p = await createFont({ family: 'F', upm: 1000, metrics: METRIC_PRESETS.latin, cps: [...chars].map(c => c.codePointAt(0)), opentype, parseCff: b => opentype.parse(b) });
    const box = [[{ x: 0, y: 0, on: true }, { x: 100, y: 0, on: true }, { x: 100, y: 100, on: true }]]; p = { ...p, glyphs: p.glyphs.map((g, i) => (i ? { ...g, contours: box } : g)) };
    const names = p.glyphs.filter(g => g.unicodes.length && g.unicodes[0] !== 0x301).map(g => g.name); const mark = p.glyphs.find(g => g.unicodes.includes(0x301)).name; const c = newAnchorClass('All', 'base');
    p = setAnchors(setAnchors(addAnchorClass(p, c), c.id, 'marks', [[mark, [0, 0]]]), c.id, 'bases', names.map((n, i) => [n, [i, 0]]));
    expect(names.length).toBeGreaterThan(190);
    const page = renderToString(<AnchorsMode project={p} apply={none} family="F" />);
    expect(count(page, 'out of the group"')).toBe(61); // one mark and sixty letters
    expect(page).toContain(`Show all ${names.length}`); expect(page).toContain('data-every-letter'); expect(count(page, 'h-14')).toBe(0);
    // what is wrong with a group is read from the groups alone, and says the same as the font's whole rule tables
    expect(buildAnchorLookups(p).problems).toEqual(buildRuleTables(p).anchorProblems);
  });
});

describe('the steps of a shaping trace', () => {
  it('the first six at once, the rest announced', () => {
    const steps = Array.from({ length: 30 }, (_, i) => ({ table: i ? 'GSUB' : null, feature: 'liga', lookup: i, glyphs: [{ g: 1 }, { g: 2 }, { g: 9 }], changed: [1] }));
    const page = renderToString(<TraceSteps steps={steps} names={['.notdef', 'a', 'b']} />);
    expect(count(page, '<li')).toBe(7); expect(page).toContain('24 more steps'); expect(page).toContain('Start (character map)'); expect(page).toContain('#9'); expect(page).toContain('aria-busy="true"');
    expect(renderToString(<TraceSteps steps={steps.slice(0, 4)} names={['.notdef', 'a', 'b']} />)).not.toContain('more step');
  });
});
