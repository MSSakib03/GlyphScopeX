// Spacing links as chips (S9): the choices for a side, linking, following, freeing, and links that broke.
import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import * as opentype from 'opentype.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { setOutline, setSpacing } from '../src/fontlab/engine/edits.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { linkKind, linkChoices, modelLetters, setSideLink, setSideValue, sidesOf, brokenLinks, followersOf, sideRows } from '../src/studio/sideLinks.js';
import SidesPage from '../src/studio/SidesPage.jsx';
import AreaShell from '../src/studio/AreaShell.jsx';
import KerningTab from '../src/studio/KerningTab.jsx';

const box = (x0, x1, y1 = 500) => [[{ x: x0, y: 0, on: true }, { x: x1, y: 0, on: true }, { x: x1, y: y1, on: true }, { x: x0, y: y1, on: true }]];
const gidOf = (p, ch) => p.glyphs.findIndex(g => g.unicodes.includes(ch.codePointAt(0)));
const font = async () => {
  let p = await createFont({ family: 'Sides', upm: 1000, metrics: METRIC_PRESETS.latin, cps: [...'nohmHO'].map(c => c.codePointAt(0)), opentype, parseCff: (b) => opentype.parse(b) });
  // n: sides 60 / 40; o: 30 / 30; h: 80 / 20; m: 10 / 10; H and O are not drawn
  [['n', 60, 40], ['o', 30, 30], ['h', 80, 20], ['m', 10, 10]].forEach(([ch, l, r]) => { const gid = gidOf(p, ch); p = setOutline(p, gid, { contours: box(l, l + 400), components: [] }); p = setSpacing(p, gid, { advance: l + 400 + r }); });
  return p;
};
const plain = (el) => renderToString(el).replace(/<!-- -->/g, '');

describe('choices for a side', () => {
  it('offers the drawn model letters of the script, the mirror and free, with what each would give', async () => {
    const p = await font(); const h = gidOf(p, 'h');
    expect(modelLetters(p, h).map(x => x.ch)).toEqual(['n', 'o']); // H and O have no drawing yet
    expect(modelLetters(p, gidOf(p, 'n')).map(x => x.ch)).toEqual(['o']); // never itself
    const left = linkChoices(p, h, 'l');
    expect(left.map(c => [c.label, c.value, c.on])).toEqual([['= n', 60, false], ['= o', 30, false], ['Mirror', 20, false], ['Free', 80, true]]);
    expect(linkChoices(p, h, 'r').map(c => c.value)).toEqual([40, 30, 80, 20]);
  });
  it('tells the kinds of link apart', () => {
    expect([undefined, '', '52', 'n', '|', 'n+10', '=r(o)', '|+5'].map(linkKind)).toEqual(['free', 'free', 'free', 'like', 'mirror', 'formula', 'formula', 'formula']);
  });
});

describe('linking a side', () => {
  it('a linked side takes the value at once and follows when its letter changes', async () => {
    const p = await font(); const h = gidOf(p, 'h'); const n = gidOf(p, 'n');
    const q = setSideLink(p, h, 'l', 'n');
    expect(sidesOf(q, h)).toMatchObject({ lsb: 60, rsb: 20, links: { l: 'n', r: '' } });
    expect(linkChoices(q, h, 'l').find(c => c.on).label).toBe('= n');
    expect(followersOf(q).get(n)).toBe(1);
    // n's left side moves to 90: h follows through the step every change in the Studio takes
    const moved = followAll(q, setSpacing(q, n, { lsb: 90, rsb: 40 }));
    expect(sidesOf(moved, n).lsb).toBe(90); expect(sidesOf(moved, h).lsb).toBe(90); expect(sidesOf(moved, h).rsb).toBe(20);
  });
  it('mirror makes a side like the other one, and keeps doing so', async () => {
    const p = await font(); const h = gidOf(p, 'h');
    const q = setSideLink(p, h, 'r', '|');
    expect(sidesOf(q, h)).toMatchObject({ lsb: 80, rsb: 80 });
    expect(linkChoices(q, h, 'r').find(c => c.on).id).toBe('mirror');
    expect(linkChoices(q, h, 'l').find(c => c.id === 'mirror').error).toMatch(/mirrors this one/); // not both ways round
    const moved = followAll(q, setSideValue(q, h, 'l', 55));
    expect(sidesOf(moved, h)).toMatchObject({ lsb: 55, rsb: 55 });
  });
  it('free keeps the value and stops following; a number typed over a link frees it', async () => {
    const p = await font(); const h = gidOf(p, 'h'); const n = gidOf(p, 'n');
    const linked = setSideLink(p, h, 'l', 'n'); const freed = setSideLink(linked, h, 'l', '');
    expect(sidesOf(freed, h)).toMatchObject({ lsb: 60, links: { l: '' } });
    expect(sidesOf(followAll(freed, setSpacing(freed, n, { lsb: 90, rsb: 40 })), h).lsb).toBe(60);
    const typed = setSideValue(linked, h, 'l', 33);
    expect(sidesOf(typed, h)).toMatchObject({ lsb: 33, rsb: 20, links: { l: '' } });
  });
  it('a typed link shows as its own chip', async () => {
    const p = await font(); const h = gidOf(p, 'h');
    expect(linkChoices(setSideLink(p, h, 'l', 'm'), h, 'l').find(c => c.on)).toMatchObject({ label: '= m', value: 10 });
    expect(linkChoices(setSideLink(p, h, 'l', 'n+10'), h, 'l').find(c => c.on)).toMatchObject({ id: 'formula', label: 'n+10', value: 70 });
  });
});

describe('links that broke', () => {
  it('says which side is broken and why, and lists it under Broken', async () => {
    const p = await font(); const h = gidOf(p, 'h'); const n = gidOf(p, 'n');
    const q = setSideLink(p, h, 'l', 'n'); expect(brokenLinks(q).size).toBe(0);
    const gone = { ...q, glyphs: q.glyphs.map((g, i) => (i === n ? { ...g, removed: true } : g)) };
    expect(brokenLinks(gone).get(h)).toEqual({ l: 'No glyph "n"' });
    expect(sideRows(gone, { only: 'broken' })).toEqual([h]); expect(sideRows(gone, { only: 'linked' })).toEqual([h]);
    expect(sidesOf(gone, h).lsb).toBe(60); // the side stays where it was
    const html = plain(<SidesPage project={gone} apply={() => {}} />);
    expect(html).toContain('Broken link: No glyph &quot;n&quot;'); expect(html).toContain('>broken<');
  });
  it('finds a circle', async () => {
    const p = await font(); const h = gidOf(p, 'h'); const n = gidOf(p, 'n');
    const set = (q, gid, text) => ({ ...q, glyphs: q.glyphs.map((g, i) => (i === gid ? { ...g, meta: { ...(g.meta || {}), metrics: { l: text } } } : g)) });
    const round = set(set(p, h, 'n'), n, 'h');
    expect(brokenLinks(round).get(h).l).toMatch(/circle/); expect(brokenLinks(round).get(n).l).toMatch(/circle/);
  });
});

describe('the Sides view', () => {
  it('lists the drawn glyphs, finds one by its character, and draws the chips of the first', async () => {
    const p = await font();
    expect(sideRows(p).map(i => p.glyphs[i].name)).toEqual(['n', 'o', 'h', 'm'].map(c => p.glyphs[gidOf(p, c)].name).sort((a, b) => p.glyphs.findIndex(g => g.name === a) - p.glyphs.findIndex(g => g.name === b)));
    expect(sideRows(p, { q: 'o' })).toEqual([gidOf(p, 'o')]);
    const html = plain(<SidesPage project={setSideLink(p, gidOf(p, 'h'), 'l', 'n')} apply={() => {}} />);
    expect(html).toContain('4 glyphs'); expect(html).toMatch(/aria-pressed="true"[^>]*>(<span>)?Free/); expect(html).toContain('= o'); expect(html).toContain('Mirror');
    expect(html).toContain('>= n<'); // h's link in the list
  });
  it('Space lists its views, Pairs first', async () => {
    const project = await font(); const tab = { type: 'kerning' }; const html = plain(<AreaShell area="space" tab={tab} project={project} onPart={() => {}}><KerningTab project={project} apply={() => {}} tab={tab} setTab={() => {}} /></AreaShell>);
    expect(html).toMatch(/data-part-link="kerning:pairs" aria-current="page"/); expect(html).toMatch(/data-part-link="kerning:sides" title/);
  });
});
