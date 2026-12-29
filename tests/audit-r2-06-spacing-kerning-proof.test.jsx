// Spacing and kerning, second look: exceptions of a class shown by the right letters, groups by the edge one sees, the font's own pairs after a rename, links to a letter's other characters.
import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import * as opentype from 'opentype.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { clearGlyphs, renameGlyph, setOS2, setOutline, setSpacing } from '../src/fontlab/engine/edits.js';
import { addNamed } from '../src/fontlab/engine/joining.js';
import { setKernGroup, setMeta, setSource } from '../src/fontlab/engine/source.js';
import { flattenKerning, kernFor, setKern } from '../src/fontlab/engine/kerning.js';
import { ownPairs } from '../src/fontlab/engine/kernLearn.js';
import { applyAutoKern } from '../src/fontlab/engine/autoKern.js';
import { compileProject, openProject } from '../src/fontlab/engine/project.js';
import { whitesOf } from '../src/fontlab/engine/rhythm.js';
import { brokenLinks, followersOf, linkedTo, setSideLink, sideRows } from '../src/studio/sideLinks.js';
import { classesBySide, gapOfLetter, groupEdge, keepProposal, keptProposal, layoutWord, pairSideOf, rowNames } from '../src/studio/kernPairs.js';
import { readOwn } from '../src/studio/ownKerning.js';
import KerningTab from '../src/studio/KerningTab.jsx';

const P = (pts) => pts.map(([x, y]) => ({ x, y, on: true }));
const box = (x0, y0, x1, y1) => P([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
const at = (p, ch) => p.glyphs.findIndex(g => g.unicodes.includes(ch.codePointAt(0)));
const nm = (p, ch) => p.glyphs[at(p, ch)].name;
const parseCff = (b) => opentype.parse(b);
const make = async (chars, contours = [box(0, 0, 300, 500)]) => { let p = await createFont({ family: 'Audit', upm: 1000, metrics: METRIC_PRESETS.latin, cps: [...chars].map(c => c.codePointAt(0)), opentype, parseCff }); [...chars].filter(c => c !== ' ').forEach((c) => { p = setSpacing(setOutline(p, at(p, c), { contours, components: [] }), at(p, c), { lsb: 50, rsb: 50 }); }); return p; };
const plain = (el) => renderToString(el).replace(/<!-- -->/g, '');

describe('kerning', () => {
  it('a pair of a form set to 0 is 0, also where the letter it stands for is kerned by itself', async () => {
    let p = await make('nov'); ({ project: p } = addNamed(p, { name: 'n.a', advance: 400 })); p = { ...p, rules: [{ kind: 'cycle', feature: 'calt', sets: [[nm(p, 'n'), 'n.a']] }] };
    p = setKern(p, nm(p, 'n'), nm(p, 'o'), -40, { exception: true }); p = setKernGroup(p, nm(p, 'o'), 'right', 'o'); p = setSource(p, { kerning: { ...p.design.kerning, 'n.a|@kern2.o': -10 } });
    const q = setKern(p, 'n.a', nm(p, 'o'), 0); expect(kernFor(q, 'n.a', nm(p, 'o')).value).toBe(0); expect(kernFor(q, nm(p, 'n'), nm(p, 'o')).value).toBe(-40);
  });
  it('a glyph in two groups of one side kerns by the first, in the app and in the font', async () => {
    const p = await make('AV'); const [A, V] = [nm(p, 'A'), nm(p, 'V')];
    const q = setSource(p, { groups: { '@kern1.x': [A], '@kern1.y': [A] }, kerning: { [`@kern1.y|${V}`]: -50 } });
    expect(kernFor(q, A, V).value).toBe(0); expect([...flattenKerning(q)]).toEqual([]); expect(classesBySide(q.design.groups).left.get(A)).toBe('@kern1.x');
  });
  it('a class is shown by letters it decides, not by one with an exception', async () => {
    const p = await make('AÁV'); const [A, B, V] = ['A', 'Á', 'V'].map(c => nm(p, c)); const groups = { '@kern1.A': [A, B] };
    const q = setSource(p, { groups, kerning: { [`@kern1.A|${V}`]: -80, [`${A}|${V}`]: 10 } }); const has = () => true;
    expect(rowNames(q, { key: `@kern1.A|${V}`, left: '@kern1.A', right: V }, groups, has)).toEqual([B, V]); expect(rowNames(q, { key: `${A}|${V}`, left: A, right: V }, groups, has)).toEqual([A, V]);
    expect(rowNames(q, { key: `@kern1.gone|${V}`, left: '@kern1.gone', right: V }, groups, has)).toBe(null);
  });
  it('a proposed pair that got its value meanwhile, with its class, is no longer proposed', async () => {
    let p = await make('AÁV'); const [A, B, V] = ['A', 'Á', 'V'].map(c => at(p, c)); p = setSource(p, { groups: { '@kern1.A': [p.glyphs[A].name, p.glyphs[B].name] } });
    const item = (left, value) => ({ left, right: V, value, now: 0, change: Math.abs(value) }); p = keepProposal(p, { list: [item(A, -80), item(B, -75)], total: 2, replace: false }); expect(keptProposal(p).list.length).toBe(2);
    const taken = keepProposal(applyAutoKern(p, [item(A, -80)]), { ...keptProposal(p), list: [item(B, -75)] }); expect(kernFor(taken, p.glyphs[B].name, p.glyphs[V].name).value).toBe(-80); expect(keptProposal(taken)).toBe(null);
  });
  it('a class teaches nothing by a letter that has an exception to it', async () => {
    const p = await make('AÁV'); const [A, B, V] = ['A', 'Á', 'V'].map(c => nm(p, c)); const q = setSource(p, { groups: { '@kern1.A': [A, B] }, kerning: { [`@kern1.A|${V}`]: -80, [`${A}|${V}`]: 10 } });
    expect(ownPairs(q).map(x => [q.glyphs[x.left].name, x.value])).toEqual([[B, -80], [A, 10]]);
  });
  it('a letter without a width that is dragged changes its own gap', async () => {
    let p = await make('nov'); const [n, o, v] = ['n', 'o', 'v'].map(c => at(p, c)); p = { ...p, glyphs: p.glyphs.map((g, i) => (i === o ? { ...g, advance: 0 } : g)) };
    p = setKern(setKern(p, nm(p, 'n'), nm(p, 'o'), 60), nm(p, 'o'), nm(p, 'v'), 20); const lay = layoutWord(p, [n, o, v]);
    expect(gapOfLetter(lay, 1)).toMatchObject({ gap: { at: 0 }, sign: 1 }); expect(gapOfLetter(lay, 0)).toMatchObject({ gap: { at: 0 }, sign: -1 }); expect(gapOfLetter(lay, 2)).toMatchObject({ gap: { at: 1 }, sign: 1 });
    const h = await make('אבג'); const back = layoutWord(h, [...'אבג'].map(c => at(h, c))); expect([0, 1, 2].map((i) => { const { gap, sign } = gapOfLetter(back, i); return [gap.at, sign]; })).toEqual([[0, 1], [1, 1], [1, -1]]);
  });
});

describe('kerning groups in a script written from right to left', () => {
  it('the first glyph of a pair meets the next with its left edge', async () => {
    const p = await make('Aרד'); expect([pairSideOf(p, at(p, 'A'), 'right'), pairSideOf(p, at(p, 'A'), 'left')]).toEqual(['left', 'right']); expect([pairSideOf(p, at(p, 'ר'), 'left'), pairSideOf(p, at(p, 'ר'), 'right')]).toEqual(['left', 'right']);
    expect(groupEdge(p, '@kern1.r', [nm(p, 'ר')])).toBe('left'); expect(groupEdge(p, '@kern2.r', [nm(p, 'ר')])).toBe('right'); expect(groupEdge(p, '@kern1.A', [nm(p, 'A')])).toBe('right');
    const q = setKernGroup(setKernGroup(p, nm(p, 'ר'), 'left', 'resh'), nm(p, 'ד'), 'left', 'resh'); const html = plain(<KerningTab project={q} apply={() => {}} />); expect(html).toMatch(/@resh <span[^>]*>left side</);
  });
});

describe('the kerning a font came with', () => {
  it('is listed under the names the glyphs have now, and without the ones deleted', async () => {
    const p = await make('AVT'); const made = setKern(setKern(p, nm(p, 'A'), nm(p, 'V'), -80), nm(p, 'T'), nm(p, 'A'), -60); const q = await openProject(compileProject(made), { parseCff }); const A = at(q, 'A');
    expect(readOwn(q.glyphs, q.raw).own.length).toBe(2); expect(readOwn(q.glyphs.slice(), q.raw)).toBe(readOwn(q.glyphs, q.raw));
    const named = renameGlyph(q, A, 'Aleph'); expect(named.raw).toBe(q.raw); const { own } = readOwn(named.glyphs, named.raw); expect(own.map(x => x.key).sort()).toEqual([`Aleph|${nm(q, 'V')}`, `${nm(q, 'T')}|Aleph`].sort());
    own.forEach(x => expect(kernFor(named, x.left, x.right).value).toBe(x.value)); expect(readOwn(clearGlyphs(named, [at(q, 'V')]).glyphs, q.raw)).toMatchObject({ ownCount: 1, own: [{ right: 'Aleph', value: -60 }] });
  });
});

describe('sides', () => {
  it('a link by another character of a letter (Cyrillic о for a shared o) counts as a link to it', async () => {
    let p = await make('no'); const [n, o] = [at(p, 'n'), at(p, 'o')]; p = { ...p, glyphs: p.glyphs.map((g, i) => (i === o ? { ...g, unicodes: [0x6F, 0x43E] } : g)) };
    const q = setSideLink(p, n, 'l', '\u043E'); expect(linkedTo(q, n, 'l')).toEqual({ gid: o, also: 0 }); expect(followersOf(q).get(o)).toBe(1); expect(linkedTo(setSideLink(p, n, 'l', '"o"'), n, 'l')?.gid).toBe(o); expect(sideRows(q, { q: '\u043E' })).toEqual([o]);
  });
  it('two sides that wait for each other are said to be broken, however they are written', async () => {
    const p = await make('no'); const n = at(p, 'n'); const both = (l, r) => Object.keys(brokenLinks(setMeta(p, [n], { metrics: { l, r } })).get(n) || {});
    expect(both('|', '|+5')).toEqual(['l', 'r']); expect(both('=r()+2', '|')).toEqual(['l', 'r']); expect(both('|', 'o')).toEqual([]); expect(both('=r(o)', '|')).toEqual([]);
  });
  it('the whites of the letters are measured again when the x-height is another', async () => {
    const p = await make('no', [P([[0, 0], [300, 0], [160, 700], [140, 700]])]); const n = at(p, 'n'); const was = whitesOf(p); expect(whitesOf(p)).toBe(was); const low = setOS2(p, { sxHeight: 200 }); expect(low.glyphs).toBe(p.glyphs); expect(whitesOf(low).get(n).r).toBeLessThan(was.get(n).r - 10);
  });
});
