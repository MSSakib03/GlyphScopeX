// The Pairs view's own work: a word with gaps to drag, pairs to check first, classes and exceptions, proposals taken group by group.
import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import * as opentype from 'opentype.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { setOutline, setSpacing } from '../src/fontlab/engine/edits.js';
import { setSource, setKernGroup, sourceOf } from '../src/fontlab/engine/source.js';
import { kernFor, setKern } from '../src/fontlab/engine/kerning.js';
import { applyAutoKern } from '../src/fontlab/engine/autoKern.js';
import { wordGlyphs, layoutWord, draggedValue, glyphsRtl, pairsToCheck, classesBySide, exceptionTo, keepRow, proposalsFor, groupProposals, worstProposals, withoutGroups, kerningCounts } from '../src/studio/kernPairs.js';
import KernWord from '../src/studio/KernWord.jsx';
import KernProposals from '../src/studio/KernProposals.jsx';
import KerningTab from '../src/studio/KerningTab.jsx';
import { verticalFrame } from '../src/fontlab/labUtils.js';

const box = (x0, x1, y1 = 700) => [[{ x: x0, y: 0, on: true }, { x: x1, y: 0, on: true }, { x: x1, y: y1, on: true }, { x: x0, y: y1, on: true }]];
const gidOf = (p, ch) => p.glyphs.findIndex(g => g.unicodes.includes(ch.codePointAt(0)));
const nameOf = (p, ch) => p.glyphs[gidOf(p, ch)].name;
const font = async (chars = 'AVTo ', drawn = 'AVTo') => {
  let p = await createFont({ family: 'Kern', upm: 1000, metrics: METRIC_PRESETS.latin, cps: [...chars].map(c => c.codePointAt(0)), opentype, parseCff: (b) => opentype.parse(b) });
  [...drawn].forEach((ch, i) => { const gid = gidOf(p, ch); p = setSpacing(setOutline(p, gid, { contours: box(50, 450), components: [] }), gid, { advance: 500 + i * 10 }); });
  return p;
};
const plain = (el) => renderToString(el).replace(/<!-- -->/g, '');

describe('a word with gaps', () => {
  it('finds the glyphs of a word, by character and by /name, and leaves out what the font lacks', async () => {
    const p = await font();
    expect(wordGlyphs(p, 'AVX To')).toEqual(['A', 'V', ' ', 'T', 'o'].map(c => gidOf(p, c)));
    expect(wordGlyphs(p, `A/${nameOf(p, 'V')} T`)).toEqual(['A', 'V', 'T'].map(c => gidOf(p, c)));
    expect(wordGlyphs(p, '')).toEqual([]);
  });
  it('lays the word out with its kerning; a held gap shows its value before it is kept', async () => {
    const p = setKern(await font(), nameOf(await font(), 'A'), nameOf(await font(), 'V'), -80); const gids = wordGlyphs(p, 'AVT');
    const lay = layoutWord(p, gids);
    expect(lay.items.map(i => i.x)).toEqual([0, 420, 930]); expect(lay.width).toBe(1450); expect(lay.rtl).toBe(false);
    expect(lay.gaps).toEqual([{ at: 0, left: gids[0], right: gids[1], value: -80, x: 460 }, { at: 1, left: gids[1], right: gids[2], value: 0, x: 930 }]);
    const held = layoutWord(p, gids, { at: 1, value: -40 });
    expect(held.items.map(i => i.x)).toEqual([0, 420, 890]); expect(held.gaps[1].value).toBe(-40);
  });
  it('sets a right-to-left word from the right, with the same pairs', async () => {
    const p = await font('אבג', 'אבג'); const gids = wordGlyphs(p, 'אבג');
    expect(glyphsRtl(p, gids)).toBe(true);
    const lay = layoutWord(setKern(p, p.glyphs[gids[0]].name, p.glyphs[gids[1]].name, -30), gids);
    expect(lay.items[0].x).toBeGreaterThan(lay.items[1].x); expect(lay.items[1].x).toBeGreaterThan(lay.items[2].x); // the first letter stands at the right
    expect(lay.gaps.map(g => [g.at, g.left, g.right, g.value])).toEqual([[0, gids[0], gids[1], -30], [1, gids[1], gids[2], 0]]);
    expect(lay.width).toBe(500 + 510 + 520 - 30);
  });
  it('a drag gives whole units, with Shift tens', () => {
    expect(draggedValue(-80, 12.4)).toBe(-68); expect(draggedValue(-80, 12.4, true)).toBe(-70); expect(draggedValue(0, -3.6)).toBe(-4);
  });
  it('draws a slider for each gap, the chosen pair marked, values under the gaps that have one', async () => {
    const p0 = await font(); const p = setKern(p0, nameOf(p0, 'A'), nameOf(p0, 'V'), -80); const gids = wordGlyphs(p, 'AVT');
    const html = plain(<KernWord project={p} gids={gids} frame={verticalFrame(p)} picked={[gids[1], gids[2]]} onKern={() => {}} />);
    expect(html.match(/role="slider"/g)).toHaveLength(2); expect(html).toContain('aria-valuenow="-80"'); expect(html).toContain('>-80<');
    expect(html).toContain('aria-label="Kerning V T"'); // (the letters, not their names in the font) expect(html.match(/<path/g)).toHaveLength(3);
    expect(plain(<KernWord project={p} gids={[gids[0]]} frame={verticalFrame(p)} onKern={() => {}} />)).toBe('');
  });
});

describe('pairs to check first', () => {
  it('lists the script\'s usual pairs whose letters are drawn, with what they have now', async () => {
    const p0 = await font('AVToY', 'AVTo'); const p = setKern(p0, nameOf(p0, 'A'), nameOf(p0, 'V'), -80);
    const list = pairsToCheck(p);
    expect(list.map(x => x.text)).toEqual(['AV', 'AT', 'TA', 'To', 'VA', 'Vo']); // Y is not drawn: no pair with it
    expect(list[0]).toMatchObject({ value: -80, kerned: true, names: [nameOf(p, 'A'), nameOf(p, 'V')] }); expect(list[1]).toMatchObject({ value: 0, kerned: false });
    const html = plain(<KerningTab project={p} apply={() => {}} />);
    expect(html).toContain('Check first'); expect(html).toMatch(/title="AV: -80"/); expect(html).toMatch(/title="AT: no kerning yet"/);
  });
});

describe('classes and exceptions', () => {
  it('tells a pair between classes from an exception to it', async () => {
    let p = await font(); const [A, V, T] = ['A', 'V', 'T'].map(c => nameOf(p, c));
    p = setKernGroup(setKernGroup(p, A, 'left', 'A'), V, 'right', 'V'); p = setKernGroup(p, T, 'right', 'V');
    p = setKern(p, A, V, -80); // goes on the classes
    expect(Object.keys(sourceOf(p).kerning)).toEqual(['@kern1.A|@kern2.V']);
    p = setKern(p, A, T, -20, { exception: true });
    const kerning = sourceOf(p).kerning; const sides = classesBySide(sourceOf(p).groups);
    const rows = Object.keys(kerning).map(key => ({ key, left: key.split('|')[0], right: key.split('|')[1] }));
    expect(rows.map(r => exceptionTo(r, kerning, sides))).toEqual([null, '@kern1.A|@kern2.V']);
    expect(rows.filter(r => keepRow(r, 'classes', kerning, sides)).map(r => r.key)).toEqual(['@kern1.A|@kern2.V']);
    expect(rows.filter(r => keepRow(r, 'exceptions', kerning, sides)).map(r => r.key)).toEqual([`${A}|${T}`]);
    expect(rows.filter(r => keepRow(r, 'glyphs', kerning, sides)).map(r => r.key)).toEqual([`${A}|${T}`]);
    expect(kerningCounts(p)).toEqual({ pairs: 2, classes: 1 });
    expect(kernFor(p, A, V).value).toBe(-80); expect(kernFor(p, A, T).value).toBe(-20);
    const html = plain(<KerningTab project={p} apply={() => {}} />);
    expect(html).toContain('>exception<'); expect(html).toContain('An exception to @A @V'); expect(html).toContain('title="V T"'); // the members of class V
  });
});

describe('proposals', () => {
  it('keeps only pairs that would change, groups them by their first letter, and takes a group without the others', async () => {
    const p0 = await font(); const [A, V, T, o] = ['A', 'V', 'T', 'o'].map(c => gidOf(p0, c)); const p = setKern(p0, p0.glyphs[T].name, p0.glyphs[o].name, -60);
    const values = [{ left: A, right: V, value: -90 }, { left: A, right: T, value: -40 }, { left: V, right: A, value: -100 }, { left: T, right: o, value: -70 }, { left: o, right: o, value: 0 }];
    const list = proposalsFor(p, values);
    expect(list.map(x => [x.left, x.right, x.now, x.change])).toEqual([[A, V, 0, 90], [A, T, 0, 40], [V, A, 0, 100]]); // To has kerning: left alone; oo would not change
    expect(proposalsFor(p, values, { replace: true }).find(x => x.left === T)).toMatchObject({ value: -70, now: -60, change: 10 });
    const groups = groupProposals(p, list);
    expect(groups.map(g => [g.gid, g.items.length, g.worst.right])).toEqual([[V, 1, A], [A, 2, V]]); // the largest change first
    expect(worstProposals(p, list, 2).map(g => [g.worst.left, g.worst.right])).toEqual([[V, A], [A, V]]);
    const rest = withoutGroups(list, [groups[1]]); expect(rest.map(x => x.left)).toEqual([V]);
    const taken = applyAutoKern(p, groups[1].items);
    expect(kernFor(taken, p.glyphs[A].name, p.glyphs[V].name).value).toBe(-90); expect(kernFor(taken, p.glyphs[V].name, p.glyphs[A].name).value).toBe(0); // the other group is not touched
    const html = plain(<KernProposals project={p} frame={verticalFrame(p)} list={list} total={list.length} mode="groups" onMode={() => {}} onAccept={() => {}} onReject={() => {}} onClose={() => {}} />);
    expect(html).toContain('3 pairs left of 3'); expect(html).toContain('2 pairs that begin with'); expect(html.match(/>Take</g) || html.match(/Take<\/button>/g)).toBeTruthy(); expect(html).toContain('0 → -100');
    expect(plain(<KernProposals project={p} frame={verticalFrame(p)} list={[]} total={3} mode="worst" onMode={() => {}} onAccept={() => {}} onReject={() => {}} onClose={() => {}} />)).toContain('All looked at.');
  });
});
