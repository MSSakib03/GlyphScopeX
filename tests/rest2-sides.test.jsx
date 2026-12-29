// Sides held with a padlock, the white of a line as bubbles, round sides, kerning by height, and which proposed pairs are worth a look.
import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import * as opentype from 'opentype.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { setOutline, setSpacing } from '../src/fontlab/engine/edits.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { followHeld, heldSides, holdSide } from '../src/fontlab/engine/holdSides.js';
import { isStraightSide, proposeSides, ROUND_SHARE, withProposedSides } from '../src/fontlab/engine/sidesAfterStroke.js';
import { heightKernOf, measureHeightKern, setHeightKern, stepOf } from '../src/fontlab/engine/heightKern.js';
import { setCurs } from '../src/fontlab/engine/joins.js';
import { addNamed } from '../src/fontlab/engine/joining.js';
import { buildRuleTables } from '../src/fontlab/engine/rules.js';
import { compileProject } from '../src/fontlab/engine/project.js';
import { shapeWords } from '../src/fontlab/engine/collisions.js';
import { getHarfBuzz } from '../src/utils/hb.js';
import { sidesOf, setSideLink } from '../src/studio/sideLinks.js';
import { whitesOfLine, widenWhite } from '../src/studio/whites.js';
import { pairCounts, worthLooking, WORTH_MOST } from '../src/studio/kernWorth.js';
import SidesPage from '../src/studio/SidesPage.jsx';
import WhiteBubbles from '../src/studio/WhiteBubbles.jsx';

const P = (pts) => pts.map(([x, y]) => ({ x, y, on: true }));
const box = (x0, y0, x1, y1) => P([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
const at = (p, ch) => p.glyphs.findIndex(g => g.unicodes.includes(ch.codePointAt(0)));
const make = (chars, metrics = METRIC_PRESETS.latin) => createFont({ family: 'Rest', upm: 1000, metrics, cps: [...chars].map(c => c.codePointAt(0)), opentype, parseCff: (b) => opentype.parse(b) });
const draw = (p, ch, cs, l = 60, r = 60) => { const i = at(p, ch); return setSpacing(setOutline(p, i, { contours: cs, components: [] }), i, { lsb: l, rsb: r }); };
const sides = (p, ch) => { const s = sidesOf(p, at(p, ch)); return [s.lsb, s.rsb]; };
const N = [box(0, 0, 80, 500), box(300, 0, 380, 500), box(0, 420, 380, 500)];
const RING = [P(Array.from({ length: 24 }, (_, i) => [200 + 200 * Math.cos((i * Math.PI) / 12), 250 + 250 * Math.sin((i * Math.PI) / 12)]))];
const latin = async () => { let p = await make('noHV '); p = draw(p, 'n', N); return draw(p, 'o', RING, 40, 40); };
const plain = (el) => renderToString(el).replace(/<!-- -->/g, '');

describe('a side that is held', () => {
  it('keeps its white when the letter gets another shape, and the width follows', async () => {
    const p = holdSide(holdSide(await latin(), [at(await latin(), 'n')], 'l', true), [at(await latin(), 'n')], 'r', true); const n = at(p, 'n'); expect(heldSides(p.glyphs[n])).toEqual({ l: true, r: true });
    const wide = setOutline(p, n, { contours: [...p.glyphs[n].contours, box(300, 0, 560, 90)] }); expect(sides(wide, 'n')).not.toEqual([60, 60]);
    const q = followAll(p, wide); expect(sides(q, 'n')).toEqual([60, 60]); expect(q.glyphs[n].advance).toBe(p.glyphs[n].advance + (560 - 440));
  });
  it('one side only, and without a padlock the width stays', async () => {
    const o = await latin(); const n = at(o, 'n'); const more = (p) => setOutline(p, n, { contours: [...p.glyphs[n].contours, box(300, 0, 480, 90)] });
    expect(followAll(o, more(o)).glyphs[n].advance).toBe(o.glyphs[n].advance); const p = holdSide(o, [n], 'l', true); expect(followHeld(p, more(p)).glyphs[n].advance).toBe(o.glyphs[n].advance); const r = holdSide(o, [n], 'r', true); expect(sides(followHeld(r, more(r)), 'n')).toEqual([60, 60]);
  });
  it('a side that is typed, or a letter moved whole, is meant and stays as asked', async () => {
    const o = await latin(); const n = at(o, 'n'); const p = holdSide(o, [n], 'l', true); expect(sides(followAll(p, setSpacing(p, n, { lsb: 90, rsb: 60 })), 'n')).toEqual([90, 60]);
    const moved = setOutline(p, n, { contours: p.glyphs[n].contours.map(c => c.map(q => ({ ...q, x: q.x + 25 }))) }); expect(sides(followAll(p, moved), 'n')).toEqual([85, 35]);
  });
  it('and nothing proposes other sides for it', async () => { const p = await latin(); const o = at(p, 'o'); const free = withProposedSides(p, [o]).project; expect(sides(free, 'o')).not.toEqual([40, 40]); expect(sides(withProposedSides(holdSide(p, [o], 'r', true), [o]).project, 'o')).toEqual([40, 40]); });
  it('the page has a padlock for each side', async () => { const html = plain(<SidesPage project={await latin()} apply={() => {}} />); expect(html).toContain('Hold the left side'); expect(html).toContain('Hold the right side'); });
});

describe('a curve beside the usual white', () => {
  it('two thirds of what a stem gets, until there is a letter to measure against', async () => {
    let p = await make('oH'); p = draw(p, 'o', RING, 0, 0); const o = at(p, 'o'); expect(isStraightSide(p, o, 'l')).toBe(false); const round = proposeSides(p, o); expect(round.why.left).toBe('usual');
    const s = draw(p, 'o', [box(0, 0, 90, 500), box(300, 0, 390, 500)], 0, 0); expect(isStraightSide(s, o, 'l')).toBe(true); const stem = proposeSides(s, o); expect(round.lsb).toBe(Math.round(stem.lsb * ROUND_SHARE));
  });
});

describe('the whites of a line', () => {
  it('are measured beside the usual one, and a wider one is shared by both letters', async () => {
    let p = await latin(); p = draw(p, 'V', [P([[0, 700], [80, 700], [300, 0], [220, 0]]), P([[220, 0], [300, 0], [520, 700], [440, 700]])], 10, 10); const l = whitesOfLine(p, 'nnonV'); expect(l.whites).toHaveLength(4); expect(l.whites[0].by).toBeGreaterThan(-30); expect(Math.max(...l.whites.map(w => w.by))).toBe(l.whites[3].by);
    const q = widenWhite(p, l.whites[3], -21); expect(sides(q, 'n')).toEqual([60, 50]); expect(sides(q, 'V')).toEqual([-1, 10]);
  });
  it('a linked side stays, letters that join have none', async () => {
    let p = await latin(); p = followAll(p, setSideLink(p, at(p, 'o'), 'l', 'n')); const l = whitesOfLine(p, 'no'); expect(l.whites[0].free).toEqual({ l: false, r: true }); expect(sides(widenWhite(p, l.whites[0], 10), 'n')).toEqual([60, 70]);
    let k = await make('কখ', METRIC_PRESETS.bengali || METRIC_PRESETS.latin); [...'কখ'].forEach((c) => { k = draw(k, c, [box(0, 600, 500, 650), box(200, 0, 260, 650)], 0, 0); }); expect(whitesOfLine(k, 'কখ').whites[0].free).toEqual({ l: false, r: false }); expect(widenWhite(k, whitesOfLine(k, 'কখ').whites[0], 20)).toBe(k);
  });
  it('are drawn, each to be dragged', async () => { const html = plain(<WhiteBubbles project={await latin()} apply={() => {}} line="nono" />); expect(html.match(/data-white/g)).toHaveLength(3); expect(html).toContain('White between n and o'); });
});

describe('pairs worth a look', () => {
  it('those of real words first, small changes and rare pairs left out, never more than can be looked at', async () => {
    const p = await make('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'); const ids = p.glyphs.flatMap((g, i) => (g.unicodes.length && g.unicodes[0] > 64 ? [i] : [])); const list = ids.flatMap(a => ids.map(b => ({ left: a, right: b, value: -20, now: 0, change: 20 }))); const got = worthLooking(p, list);
    expect(got.list.length).toBeLessThanOrEqual(WORTH_MOST); expect(got.list.length).toBeGreaterThan(20); expect(got.left).toBe(list.length - got.list.length); const words = pairCounts('Latn'); const ch = (i) => String.fromCodePoint(p.glyphs[i].unicodes[0]); got.list.forEach(x => expect(words.has(ch(x.left) + ch(x.right))).toBe(true));
    const big = worthLooking(p, [{ left: ids[0], right: ids[1], value: -90, now: 0, change: 90 }, { left: ids[2], right: ids[3], value: -4, now: 0, change: 4 }]); expect(big.list).toHaveLength(1);
  });
});

describe('kerning by height', () => {
  const nastaliq = async () => {
    let p = await make('رب '); p = draw(p, 'ر', [box(0, -150, 60, 60), box(0, -150, 260, -80)], 20, 20); const put = (name, cs, adv, curs) => { let gid; ({ project: p, gid } = addNamed(p, { name, advance: adv })); p = setOutline(p, gid, { contours: cs }); if (curs) p = setCurs(p, [gid], curs); }; const root = p.glyphs[at(p, 'ب')].name; p = draw(p, 'ب', [box(0, 0, 400, 80)], 20, 20);
    put(`${root}.init`, [box(0, 0, 200, 80), box(140, 0, 200, 200)], 220, { exit: [0, 40] }); put(`${root}.medi`, [box(0, 0, 200, 80)], 200, { entry: [200, 160], exit: [0, 40] }); put(`${root}.fina`, [box(0, 0, 300, 80)], 300, { entry: [300, 160] });
    ['init', 'medi', 'fina'].forEach((f) => { p = { ...p, rules: [...(p.rules || []), { kind: 'sub', feature: f, input: [root], output: `${root}.${f}` }] }; }); return p;
  };
  it('a letter comes nearer to a longer group, which begins higher', async () => {
    const p = await nastaliq(); expect(stepOf(p)).toBe(120); const got = measureHeightKern(p, { bottom: -300, top: 900 }); expect(got.rows).toHaveLength(1); const [two, three, four] = got.rows[0].by; expect(four).toBeLessThanOrEqual(three); expect(three).toBeLessThanOrEqual(two); expect(four).toBeLessThan(-10); expect(setHeightKern(got.project, null).design.settings.heightKern).toBeUndefined();
  });
  it('letters on one line get none', async () => { const p = await latin(); const got = measureHeightKern(p, { bottom: -200, top: 800 }); expect(got.rows).toEqual([]); expect(heightKernOf(got.project)).toBe(null); });
  it('is in the font: a shaper sets the letter nearer the longer the group after it', async () => {
    const { project } = measureHeightKern(await nastaliq(), { bottom: -300, top: 900 }); const by = heightKernOf(project).rows[0].by; const t = buildRuleTables(project); expect(t.GPOS).toBeTruthy(); expect(t.kerns).toBe(true);
    const buffer = compileProject(project); const hb = await getHarfBuzz(); const ra = project.glyphs.findIndex(g => g.unicodes.includes(0x631)); const words = ['ربب', 'رببب', 'ربببب', 'رببببب']; const place = (file) => shapeWords(hb, file, words).map(w => w.glyphs.find(g => g.gid === ra).x); const plainly = place(compileProject(setHeightKern(project, null)));
    // (the group stands at the left end: the letter itself moves towards it)
    expect(place(buffer).map((x, i) => x - plainly[i])).toEqual([by[0], by[1], by[2], by[2]]);
  });
});
