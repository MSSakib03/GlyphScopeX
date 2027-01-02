// First steps and small helps: the Basics font and its tasks, tips that can be switched off, the list of problems as progress, history, pasted shapes.
import { describe, it, expect, beforeEach } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import * as opentype from 'opentype.js';
import { METRIC_PRESETS, createFont } from '../src/fontlab/engine/newFont.js';
import { setNames, setOutline, setSpacing } from '../src/fontlab/engine/edits.js';
import { exactBounds } from '../src/fontlab/engine/outline.js';
import { setSource } from '../src/fontlab/engine/source.js';
import { sidesByHand } from '../src/fontlab/engine/sidesAfterStroke.js';
import { inOrder, progressOf, scriptsWithLetters, wordsTouched } from '../src/fontlab/engine/fixList.js';
import { TASKS, basicsNow, isBasics } from '../src/studio/basicsTasks.js';
import { withStep } from '../src/studio/useProjectDoc.js';
import { stepWord } from '../src/studio/glyphWords.js';
import { goesLeft } from '../src/studio/glyphStatus.js';
import { fitPasted } from '../src/studio/toolHelpers.js';
import { setTips, tip, tipWaits, tipsAgain, tipsOn } from '../src/studio/hints.jsx';
import Basics from '../src/studio/BasicsCard.jsx';
import StudioHome from '../src/studio/StudioHome.jsx';

const box = (x0, y0, x1, y1) => [[x0, y0], [x0, y1], [x1, y1], [x1, y0]].map(([x, y]) => ({ x, y, on: true })); const at = (p, ch) => p.glyphs.findIndex(g => g.unicodes.includes(ch.codePointAt(0)));
const make = (family = 'Basics') => createFont({ family, upm: 1000, metrics: METRIC_PRESETS.latin, cps: [...'lnhoab'].map(c => c.codePointAt(0)), opentype, parseCff: (b) => opentype.parse(b) }); const draw = (p, ch, cs) => setSpacing(setOutline(p, at(p, ch), { contours: cs, components: [] }), at(p, ch), { advance: 460 });

describe('the basics', () => {
  it('the font says which tasks are done, in any order', async () => {
    let p = setSource(await make(), { settings: { basics: true } }); expect(isBasics(p)).toBe(true); expect(basicsNow(p)).toMatchObject({ next: { id: 'stroke' } }); expect(basicsNow(p).done.size).toBe(0); expect(renderToString(<Basics project={p} onOpenLetter={() => {}} onEnd={() => {}} />)).toContain('Draw l with one stroke');
    p = draw(p, 'l', [box(60, 0, 130, 700)]); expect(basicsNow(p).next.id).toBe('arch'); p = draw(p, 'n', [box(60, 30, 130, 530), box(130, 460, 400, 530), box(330, 30, 400, 460)]); expect([...basicsNow(p).done]).toEqual(['stroke', 'arch']); expect(basicsNow(p).next.id).toBe('line');
    p = draw(p, 'n', [box(60, 0, 130, 500), box(130, 430, 400, 500), box(330, 0, 400, 430)]); expect(basicsNow(p).next.id).toBe('space'); p = sidesByHand(p, [at(p, 'n')]); p = draw(p, 'h', [box(60, 0, 130, 700)]); expect(basicsNow(p).next.id).toBe('design'); p = setSource(p, { settings: { ...p.design.settings, designs: { slant: { angle: 5 } } } }); expect(basicsNow(p).next.id).toBe('name'); expect(basicsNow(setNames(p, { 1: 'Mine', 16: 'Mine' })).done.size).toBe(TASKS.length);
  });
  it('the first page draws at once, in twelve scripts, and the lesson has its own', () => {
    const html = renderToString(<StudioHome fontList={[]} projects={[]} onNew={() => {}} onJustDraw={() => {}} onBasics={() => {}} onEditFont={() => {}} onOpenFiles={() => {}} />); ['Just draw: Bengali', 'Just draw: Latin', 'Just draw: Arabic', 'Learn to draw'].forEach(x => expect(html).toContain(x)); expect(html.match(/Just draw: /g)).toHaveLength(12);
    expect(renderToString(<StudioHome page="learn" projects={[]} />)).toContain('Learn by doing');
  });
});

describe('tips', () => {
  beforeEach(() => { const m = new Map(); globalThis.window = { localStorage: { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) } }; return () => { delete globalThis.window; }; });
  it('comes once, never when switched off, and again when asked for', () => {
    expect(tipsOn()).toBe(true); expect(tip('dot', 'Hold a moment.')).toBe(true); expect(tip('dot', 'Hold a moment.')).toBe(false); expect(tipWaits('other')).toBe(true); setTips(false); expect(tipWaits('other')).toBe(false); tipsAgain(); expect(tipWaits('dot')).toBe(true);
  });
});

describe('problems, history, pasting', () => {
  it('the ones a reader meets come first, and what is solved is counted', async () => {
    const p = await make(); const words = ['no', 'on', 'loan', 'ball']; const g = (ch) => at(p, ch); expect(wordsTouched(p, { glyphs: [g('n')] }, words)).toBe(75); expect(wordsTouched(p, { glyphs: [g('h')] }, words)).toBe(0); expect(wordsTouched(p, {}, words)).toBeNull(); expect(scriptsWithLetters(p)).toEqual(['Latn']);
    const issues = [{ id: 'rare', severity: 'warning', title: 'Rare', glyphs: [g('h')] }, { id: 'often', severity: 'warning', title: 'Often', glyphs: [g('n')] }, { id: 'all', severity: 'warning', title: 'All' }, { id: 'bad', severity: 'error', title: 'Bad', glyphs: [g('h')] }, { id: 'note', severity: 'info', title: 'Note' }]; expect(inOrder(p, issues, words).map(i => i.id)).toEqual(['bad', 'all', 'often', 'rare', 'note']);
    const first = progressOf(null, issues); expect(first).toMatchObject({ done: 0, total: 4 }); const later = progressOf(first, issues.filter(i => i.id !== 'often' && i.id !== 'bad')); expect(later).toMatchObject({ done: 2, total: 4 }); expect(later.solved.sort()).toEqual(['Bad', 'Often']); expect(progressOf(later, issues)).toMatchObject({ done: 0, total: 4 });
  });
  it('setting a ruler right stays one step; laying another or a stroke is its own; a step names its letter', async () => {
    const p = await make(); const s = (d, label) => withStep(d, { ...d.project }, null, label, { sel: { current: 1 }, now: 1e6 * d.past.length }); let d = { project: p, past: [], future: [] }; d = s(d, 'Drew a stroke'); d = s(d, 'Laid a ruler'); d = s(d, 'Moved a ruler'); d = s(d, 'Turned a ruler'); d = s(d, 'Moved a ruler'); expect(d.past.map(x => x.label)).toEqual(['Drew a stroke', 'Laid a ruler']); d = s(d, 'Laid a ruler'); d = s(d, 'Removed a ruler'); d = s(d, 'Drew a stroke'); d = s(d, 'Moved a ruler'); expect(d.past.map(x => x.label)).toEqual(['Drew a stroke', 'Laid a ruler', 'Laid a ruler', 'Removed a ruler', 'Drew a stroke', 'Moved a ruler']);
    const q = draw(p, 'a', [box(0, 0, 9, 9)]); expect(stepWord(p, q)).toBe('a'); expect(stepWord(p, q, at(p, 'b'))).toBe('a'); expect(stepWord(p, draw(q, 'b', [box(0, 0, 9, 9)]), at(p, 'b'))).toBe('b'); expect(stepWord(p, draw(q, 'b', [box(0, 0, 9, 9)]))).toBe(''); expect(goesLeft({ unicodes: [0x628] })).toBe(true); expect(goesLeft({ unicodes: [0x61] })).toBe(false);
  });
  it('a pasted shape that lies in the letter keeps its place; one beside it, or of another size, is brought in', async () => {
    const p = draw(await make(), 'a', [box(50, 0, 400, 500)]); const a = at(p, 'a'); const inside = { contours: [box(100, 100, 200, 300)], upm: 1000 }; expect(fitPasted(p, a, inside)).toMatchObject({ moved: false, scaled: false, contours: inside.contours }); expect(exactBounds(fitPasted(p, a, { contours: [box(200, 200, 400, 600)], upm: 2000 }).contours)).toMatchObject({ xMin: 100, yMax: 300 });
    const far = fitPasted(p, a, { contours: [box(3000, 100, 3100, 300)], upm: 1000 }); expect(far.moved).toBe(true); expect(exactBounds(far.contours)).toMatchObject({ xMin: 180, xMax: 280, yMin: 100 }); const huge = fitPasted(p, a, { contours: [box(0, 0, 9000, 6000)], upm: 1000 }); expect(huge.scaled).toBe(true); expect(exactBounds(huge.contours).yMax).toBeLessThan(720);
  });
});

describe('accented letters worth a look', () => {
  it('names those whose accent touches, floats or leaves the line, and not the others', async () => {
    const { accentsToLook } = await import('../src/fontlab/engine/fixList.js'); let p = await createFont({ family: 'A', upm: 1000, metrics: METRIC_PRESETS.latin, cps: [...'aáàâä´'].map(c => c.codePointAt(0)), opentype, parseCff: (b) => opentype.parse(b) }); p = draw(p, 'a', [box(50, 0, 400, 500)]); p = draw(p, '´', [box(0, 600, 80, 700)]);
    const part = (c, dy) => ({ glyph: at(p, c), dx: c === 'a' ? 0 : 180, dy, a: 1, b: 0, c: 0, d: 1, flags: 4, match: null }); [['á', 0], ['à', -98], ['â', 200], ['ä', 80]].forEach(([c, dy]) => { p = setOutline(p, at(p, c), { contours: [], components: [part('a', 0), part('´', dy)] }); });
    expect(accentsToLook(p).map(x => [String.fromCodePoint(p.glyphs[x.gid].unicodes[0]), x.why])).toEqual(expect.arrayContaining([['à', 'touch'], ['â', 'far']])); expect(accentsToLook(p).some(x => x.gid === at(p, 'á'))).toBe(false);
  });
});
