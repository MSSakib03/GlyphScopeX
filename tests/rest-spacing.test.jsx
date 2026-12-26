// The whole font spaced at once, sides asked about and measured again, groups drawn over each other, kerning learned from a few pairs, words to look at.
import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import * as opentype from 'opentype.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { setOutline, setSpacing } from '../src/fontlab/engine/edits.js';
import { inkBounds, resolveContours } from '../src/fontlab/engine/project.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { setMeta, setSource } from '../src/fontlab/engine/source.js';
import { whitesOf, withRhythm, wordSpace, rhythmInMasters } from '../src/fontlab/engine/rhythm.js';
import { staleSides, withProposedSides, sidesSaid, proposeSides } from '../src/fontlab/engine/sidesAfterStroke.js';
import { greyOf } from '../src/fontlab/engine/optical.js';
import { learnKern, LEARN_LEAST } from '../src/fontlab/engine/kernLearn.js';
import { linkedTo, setSideLink, setSideOfAll, setSideValue, sidesOf } from '../src/studio/sideLinks.js';
import { misfitsOf } from '../src/studio/kernPairs.js';
import { bankOf, wordsHolding, wordsWithPair, lacksIn } from '../src/studio/wordBank.js';
import RhythmPage from '../src/studio/RhythmPage.jsx';
import SidesPage from '../src/studio/SidesPage.jsx';

const P = (pts) => pts.map(([x, y]) => ({ x, y, on: true }));
const box = (x0, y0, x1, y1) => P([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
const at = (p, ch) => p.glyphs.findIndex(g => g.unicodes.includes(ch.codePointAt(0)));
const plain = (el) => renderToString(el).replace(/<!-- -->/g, '');
const make = (chars, metrics = METRIC_PRESETS.latin) => createFont({ family: 'Rhythm', upm: 1000, metrics, cps: [...chars].map(c => c.codePointAt(0)), opentype, parseCff: (b) => opentype.parse(b) });
const draw = (p, ch, cs, l = 60, r = 60) => { const i = at(p, ch); return setSpacing(setOutline(p, i, { contours: cs, components: [] }), i, { lsb: l, rsb: r }); };
const sides = (p, ch) => { const s = sidesOf(p, at(p, ch)); return [s.lsb, s.rsb]; };
const N = [box(0, 0, 80, 500), box(300, 0, 380, 500), box(0, 420, 380, 500)];
const DIAMOND = [P([[200, 0], [400, 250], [200, 500], [0, 250]])]; // a side with white of its own, as a round letter has
const latin = async () => { let p = await make('nom HV '); p = draw(p, 'n', N); p = draw(p, 'o', DIAMOND, 30, 30); return draw(p, 'm', N, 50, 50); };

describe('the whole font at once', () => {
  it('a share of the whole white: an open side moves more than a straight one, and 100% changes nothing', async () => {
    const p = await latin(); expect(withRhythm(p, {}).project).toBe(p);
    const w = whitesOf(p); expect(w.get(at(p, 'n')).l).toBeCloseTo(60, 0); expect(w.get(at(p, 'o')).l).toBeGreaterThan(80); // 30 beside it and the white of its shape
    const q = withRhythm(p, { tight: 0.8 }).project; expect(sides(q, 'n')).toEqual([48, 48]);
    const [l] = sides(q, 'o'); expect(30 - l).toBeGreaterThan(12); expect(resolveContours(q, at(q, 'n'))[0][1].x - resolveContours(q, at(q, 'n'))[0][0].x).toBe(80); // the drawing itself is as it was
  });
  it('units between letters, half on each side, and the width of the space', async () => {
    const p = await latin(); expect(wordSpace(p)).toBeGreaterThan(0); const q = withRhythm(p, { letters: 15, word: 310 }).project;
    expect(sides(q, 'n')).toEqual([67, 68]); expect(q.glyphs[at(q, 'm')].advance).toBe(p.glyphs[at(p, 'm')].advance + 15); expect(wordSpace(q)).toBe(310);
  });
  it('leaves sides set by hand when asked to, and a linked side always', async () => {
    let p = setMeta(await latin(), [at(await latin(), 'm')], { sidesBy: 'hand' }); const kept = withRhythm(p, { tight: 0.5, hand: false }); expect(sides(kept.project, 'm')).toEqual([50, 50]); expect(kept.byHand).toBe(1);
    expect(sides(withRhythm(p, { tight: 0.5 }).project, 'm')).toEqual([25, 25]);
    p = setSideLink(p, at(p, 'm'), 'l', 'n'); const q = followAll(p, withRhythm(p, { tight: 0.5 }).project); expect(sides(q, 'n')[0]).toBe(30); expect(sides(q, 'm')[0]).toBe(30); // through n
  });
  it('a side where the headline joins stays at 0', async () => {
    let p = await make('কখ', METRIC_PRESETS.bengali || METRIC_PRESETS.latin); const KA = [box(0, 600, 560, 650), box(260, 0, 320, 650)]; const i = at(p, 'ক'); p = setSource(p, { settings: { ...(p.design?.settings || {}), headline: 650 } });
    p = setSpacing(setOutline(p, i, { contours: KA, components: [] }), i, { lsb: 0, rsb: 0 }); const got = withRhythm(p, { tight: 1.5, letters: 40 }); expect(sides(got.project, 'ক')).toEqual([0, 0]); expect(got.joined).toBe(1);
  });
  it('a font of one width is left alone, and every master is changed', async () => {
    const p = await latin(); const mono = { ...p, post: { ...p.post, isFixedPitch: 1 }, glyphs: p.glyphs.map(g => ({ ...g, advance: 600 })) }; expect(withRhythm(mono, { tight: 0.5, letters: 20, word: 100 }).project).toBe(mono);
    const seen = []; rhythmInMasters(setSource(p, { masters: [{ name: 'Bold', location: { wght: 700 } }] }), { tight: 0.9 }, (q, n) => { seen.push(n); return q; }); expect(seen).toEqual(['Bold']);
  });
  it('the page shows the sliders, what is spaced again and words to tap', async () => {
    let p = await latin(); p = setMeta(p, [at(p, 'o')], { sidesBy: 'proposal' }); const html = plain(<RhythmPage project={p} apply={() => {}} />);
    expect(html).toContain('White beside the letters'); expect(html).toContain('Between words'); expect(html).toContain('Between any two letters'); expect(html).toMatch(/1 letter got its sides when fewer letters were drawn/);
  });
});

describe('sides that get better as more letters exist', () => {
  it('a letter drawn before n is spaced against n once n is there, in the same step; one set by hand never', async () => {
    let p = await make('nov'); p = draw(p, 'o', DIAMOND, 5, 5); p = draw(p, 'v', [box(0, 0, 90, 500)], 5, 5); p = withProposedSides(p, [at(p, 'v')]).project; const first = sides(p, 'v'); p = setMeta(p, [at(p, 'o')], { sidesBy: 'hand' });
    p = draw(p, 'n', N, 30, 30); expect(staleSides(p).map(x => x.gid)).toEqual([at(p, 'v')]); const got = withProposedSides(p, [at(p, 'n')]); const n = at(p, 'n');
    expect(got.proposals[n].again).toBe(1); expect(got.changed).toContain(at(p, 'v')); expect(sides(got.project, 'v')).not.toEqual(first); expect(sides(got.project, 'o')).toEqual([5, 5]);
    expect(sidesSaid(got.project, n, got.proposals[n])).toMatch(/1 earlier letter is spaced against it now$/); expect(staleSides(got.project)).toEqual([]);
  });
  it('a vowel sign drawn before any consonant stands by its letter with the usual white, not where the pale one stood', async () => {
    let p = await make('কা', METRIC_PRESETS.bengali || METRIC_PRESETS.latin); const i = at(p, 'া'); p = setSpacing(setOutline(p, i, { contours: [box(430, 0, 490, 600)], components: [] }), i, { advance: 700 });
    const got = withProposedSides(p, [i]); expect(sides(got.project, 'া')).toEqual([60, 60]); expect(got.project.glyphs[i].meta.sidesBy).toBe('proposal');
    const hung = setOutline(p, i, { contours: [box(400, 480, 640, 540), box(490, 0, 550, 500)], components: [] }); expect(proposeSides(setSource(hung, { settings: { ...(p.design?.settings || {}), headline: 540 } }), i)).toMatchObject({ lsb: 0, rsb: 0 }); // under a headline it joins at both sides
    const mark = await make('n\u0301'); const m = setOutline(mark, at(mark, '\u0301'), { contours: [box(0, 600, 80, 700)], components: [] }); expect(proposeSides(m, at(m, '\u0301'))).toBeNull(); // a mark has no sides
  });
});

describe('a linked side: all of them, or this one', () => {
  it('finds the letter behind the links and how many follow it; one change for all, or one freed', async () => {
    let p = await latin(); p = draw(p, 'H', N, 70, 70); p = setSideLink(p, at(p, 'm'), 'l', 'n'); p = setSideLink(p, at(p, 'H'), 'l', 'm');
    expect(linkedTo(p, at(p, 'H'), 'l')).toEqual({ gid: at(p, 'n'), also: 1 }); expect(linkedTo(p, at(p, 'n'), 'l')).toBeNull(); expect(linkedTo(p, at(p, 'H'), 'r')).toBeNull();
    const all = followAll(p, setSideOfAll(p, at(p, 'H'), 'l', 88)); expect(['n', 'm', 'H'].map(c => sides(all, c)[0])).toEqual([88, 88, 88]);
    const one = followAll(p, setSideValue(p, at(p, 'H'), 'l', 88)); expect(['n', 'm', 'H'].map(c => sides(one, c)[0])).toEqual([60, 60, 88]);
    expect(plain(<SidesPage project={p} apply={() => {}} />)).toContain('Left side: 10 less');
  });
});

describe('kerning', () => {
  const V = [P([[0, 700], [80, 700], [250, 90], [420, 700], [500, 700], [290, 0], [210, 0]])]; const A = [P([[0, 0], [210, 700], [290, 700], [500, 0], [420, 0], [250, 610], [80, 0]])]; const H = [box(0, 0, 80, 700), box(320, 0, 400, 700), box(80, 320, 320, 380)];
  const font = async () => { let p = await make('AVWHNIMXYT'); 'AXM'.split('').forEach((c) => { p = draw(p, c, c === 'A' ? A : c === 'X' ? A : H, 20, 20); }); 'VWY'.split('').forEach((c) => { p = draw(p, c, V, 20, 20); }); 'HNIT'.split('').forEach((c) => { p = draw(p, c, H, 70, 70); }); return p; };
  const opts = { resolve: (q, i) => resolveContours(q, i), bottom: 0, top: 700 }; const kern = (p, list) => setSource(p, { kerning: Object.fromEntries(list.map(([l, r, v]) => [`${p.glyphs[at(p, l)].name}|${p.glyphs[at(p, r)].name}`, v])) });
  it('finishes from a few pairs: pairs like mine get what I gave mine, straight pairs nothing', async () => {
    const p0 = await font(); const pairs = [['A', 'W'], ['X', 'Y'], ['H', 'N']].map(q => q.map(c => at(p0, c)));
    expect(learnKern(kern(p0, [['A', 'V', -40]]), pairs, opts)).toBeNull(); expect(LEARN_LEAST).toBe(6);
    const mine = (k) => kern(p0, [['A', 'V', -k], ['V', 'A', -k], ['A', 'Y', -k], ['Y', 'A', -k], ['H', 'I', 0], ['I', 'H', 0], ['W', 'X', -k]]);
    const get = (k) => { const got = learnKern(mine(k), pairs, opts); return [got, got.values.find(v => v.left === at(p0, 'A') && v.right === at(p0, 'W'))?.value]; };
    const [soft, a] = get(40); const [strong, b] = get(90); expect(a).toBeLessThanOrEqual(-30); expect(a).toBeGreaterThanOrEqual(-50); expect(b).toBeLessThan(-70); expect(strong.strength).toBeGreaterThan(soft.strength);
    expect(soft.values.some(v => v.left === at(p0, 'H'))).toBe(false); expect(soft.within).toBeLessThan(12); expect(soft.from).toBe(7);
  });
  it('names the letter of a group whose side is not like the others', async () => {
    const p = await font(); const ids = [...'HNIV'].map(c => at(p, c)); expect(misfitsOf(p, ids, 'left', { bottom: 0, top: 700 }).map(x => x.gid)).toEqual([at(p, 'V')]); expect(misfitsOf(p, ids.slice(0, 3), 'left', { bottom: 0, top: 700 })).toEqual([]); expect(misfitsOf(p, ids.slice(2), 'left', { bottom: 0, top: 700 })).toEqual([]);
  });
  it('measures the grey: a letter in twice the ink stands out', async () => {
    let p = await font(); p = draw(p, 'T', [box(0, 0, 400, 700)], 70, 70); const [g] = greyOf(p); expect(g.kind).toBe('Latn:capital'); expect(g.items.find(x => x.gid === at(p, 'T')).by).toBeGreaterThan(60); expect(g.items.find(x => x.gid === at(p, 'H')).by).toBeLessThan(40);
  });
});

describe('words to see a letter in', () => {
  it('holds every letter of the script, and puts words that can be written first', async () => {
    for (const [id, letters] of [['Latn', 'abcdefghijklmnopqrstuvwxyz'], ['Beng', 'অআইঈউঊঋএঐওঔকখগঘঙচছজঝঞটঠডঢণতথদধনপফবভমযরলশষসহড়ঢ়য়ৎংঃঁািীুূৃেৈোৌ'], ['Deva', 'अआइईउऊऋएऐओऔकखगघचछजझटठडढणतथदधनपफबभमयरलवशषसह'], ['Cyrl', 'абвгдеёжзийклмнопрстуфхцчшщъыьэюя'], ['Grek', 'αβγδεζηθικλμνξοπρστυφχψω'], ['Hebr', 'אבגדהוזחטיכלמנסעפצקרשתךםןףץ'], ['Arab', 'ابتثجحخدذرزسشصضطظعغفقكلمنهوي']]) {
      const all = bankOf(id).join(' ').normalize('NFD'); expect([...letters.normalize('NFD')].filter(c => !all.includes(c)), id).toEqual([]);
    }
    const p = await latin(); const got = wordsHolding(p, 'n'); expect(got.start[0]).toBe('no'); expect(got.end[0]).toBe('on'); expect(got.middle.length).toBeGreaterThan(2); expect(lacksIn(p, 'non')).toBe(0); expect(lacksIn(p, 'nap')).toBe(2);
    expect(wordsHolding(await make('কব'), 'ক').start.length).toBeGreaterThan(2); expect(wordsWithPair(p, 'A', 'V')).toContain('AVATAR'); expect(wordsWithPair(p, '', 'V')).toEqual([]);
  });
});
