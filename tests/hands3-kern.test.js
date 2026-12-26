// Kerning proposed from the shapes: the font's own rhythm (its sides as set) is the measure. A letter beside itself
// and pairs whose closest parts face each other get nothing; no value is larger than a share of the letter's width.
import { describe, expect, it } from 'vitest';
import * as opentype from 'opentype.js';
import { createFont } from '../src/fontlab/engine/newFont.js';
import { setOutline } from '../src/fontlab/engine/edits.js';
import { resolveContours } from '../src/fontlab/engine/project.js';
import { KERN_SHARE, autoKernValues } from '../src/fontlab/engine/autoKern.js';
import { autoPair } from '../src/fontlab/engine/autoSides.js';
import { groupProposals, keepProposal, keptProposal, proposalsFor, proposalNote, proposalSig, withoutGroups } from '../src/studio/kernPairs.js';
import { applyAutoKern } from '../src/fontlab/engine/autoKern.js';
import { setSpacing } from '../src/fontlab/engine/edits.js';
import { readGsx, writeGsx } from '../src/studio/gsxFile.js';

const P = (pts) => pts.map(([x, y]) => ({ x: Math.round(x), y: Math.round(y), on: true }));
const rect = (x0, y0, x1, y1) => P([[x0, y0], [x0, y1], [x1, y1], [x1, y0]]);
const oval = (cx, cy, rx, ry, n = 48) => P(Array.from({ length: n }, (_, i) => { const a = (i / n) * 2 * Math.PI; return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)]; }));
// an arch from one stem top to the other: outer and inner half ovals
const arch = (x0, x1, y, h, w, n = 16) => P([...Array.from({ length: n + 1 }, (_, i) => { const a = Math.PI - (i / n) * Math.PI; return [(x0 + x1) / 2 + ((x1 - x0) / 2) * Math.cos(a), y + h * Math.sin(a)]; }), ...Array.from({ length: n + 1 }, (_, i) => { const a = (i / n) * Math.PI; return [(x0 + x1) / 2 + ((x1 - x0) / 2 - w) * Math.cos(a), y + (h - w) * Math.sin(a)]; })]);
// letters as a drawn sans has them, with the sides a designer would set: [contours, advance]
const LETTERS = {
  n: [[rect(60, 0, 140, 500), rect(360, 0, 440, 350), arch(60, 440, 350, 160, 80)], 495],
  o: [[oval(270, 250, 230, 260), oval(270, 250, 150, 180).reverse()], 540],
  H: [[rect(70, 0, 160, 700), rect(480, 0, 570, 700), rect(160, 310, 480, 390)], 640],
  O: [[oval(345, 350, 300, 362), oval(345, 350, 210, 272).reverse()], 690],
  A: [[P([[10, 0], [270, 700], [370, 700], [630, 0], [535, 0], [470, 180], [170, 180], [105, 0]]), P([[200, 260], [440, 260], [320, 590]]).reverse()], 640],
  V: [[P([[10, 700], [105, 700], [320, 120], [535, 700], [630, 700], [370, 0], [270, 0]])], 640],
  T: [[rect(20, 615, 560, 700), rect(245, 0, 335, 615)], 580],
  L: [[rect(70, 0, 160, 700), rect(160, 0, 480, 85)], 495],
};
const font = async (sides = {}) => {
  let p = await createFont({ family: 'Kern', upm: 1000, metrics: { ascender: 800, descender: -200, lineGap: 0, xHeight: 500, capHeight: 700, winAscent: 800, winDescent: 200 }, cps: Object.keys(LETTERS).map(c => c.codePointAt(0)), opentype, parseCff: (x) => opentype.parse(x) });
  const at = (ch) => p.glyphs.findIndex(g => g.unicodes.includes(ch.codePointAt(0)));
  Object.entries(LETTERS).forEach(([ch, [contours, advance]]) => { const i = at(ch); const dx = sides[ch]?.[0] || 0; p = setOutline(p, i, { contours: contours.map(c => c.map(pt => ({ ...pt, x: pt.x + dx }))) }); p.glyphs[i] = { ...p.glyphs[i], advance: advance + dx + (sides[ch]?.[1] || 0) }; });
  return { p, at };
};
const measure = (p, at, letters = Object.keys(LETTERS), more = {}) => {
  const gids = letters.map(at); const vals = autoKernValues(p, gids.flatMap(a => gids.map(b => [a, b])), { resolve: resolveContours, bottom: -200, top: 800, ...more });
  return { vals, v: (a, b) => vals.find(x => x.left === at(a) && x.right === at(b))?.value ?? 0 };
};

describe('kerning proposed from the shapes', () => {
  it('leaves a letter beside itself alone: nn, HH, oo, AA, TT, VV, OO are the rhythm, not kerning', async () => {
    const { p, at } = await font(); const { vals, v } = measure(p, at);
    Object.keys(LETTERS).forEach(ch => expect(v(ch, ch), ch + ch).toBe(0));
    expect(vals.some(x => x.left === x.right)).toBe(false);
  });
  it('leaves pairs whose closest parts face each other: straight and round letters in any order', async () => {
    const { p, at } = await font(); const { v } = measure(p, at);
    ['nH', 'Hn', 'no', 'on', 'Ho', 'oH', 'HO', 'OH', 'Oo', 'oO', 'nO', 'On', 'Hn', 'LH', 'HL', 'Ln', 'nL'].forEach(pair => expect(v(...pair), pair).toBe(0));
  });
  it('takes white out where the closest parts do not meet: AV, VA, AT, TA, LT, LV, To', async () => {
    const { p, at } = await font(); const { v } = measure(p, at);
    ['AV', 'VA', 'AT', 'TA', 'LT', 'LV', 'To', 'oT'].forEach(pair => expect(v(...pair), pair).toBeLessThanOrEqual(-30));
    expect(v('A', 'V')).toBeLessThanOrEqual(-60);
  });
  it('never proposes more than a share of the narrower letter’s width: nT is not −180', async () => {
    const { p, at } = await font(); const { vals, v } = measure(p, at);
    vals.forEach((x) => { const cap = Math.round(Math.min(p.glyphs[x.left].advance, p.glyphs[x.right].advance) * KERN_SHARE); expect(Math.abs(x.value), `${p.glyphs[x.left].name} ${p.glyphs[x.right].name}`).toBeLessThanOrEqual(cap); });
    expect(v('n', 'T')).toBeGreaterThanOrEqual(-Math.round(495 * KERN_SHARE)); expect(v('n', 'T')).toBeLessThan(0);
    expect(Math.min(...vals.map(x => x.value))).toBeGreaterThanOrEqual(-125);
  });
  it('proposes nothing that opens a pair unless the inks nearly touch', async () => {
    const { p, at } = await font(); const { vals } = measure(p, at);
    expect(vals.filter(x => x.value > 0)).toEqual([]);
    // a T whose bar hangs over its right edge runs into the H after it: that pair is opened, TT is still the rhythm
    const tight = await font({ T: [0, -110] }); const m = measure(tight.p, tight.at);
    expect(m.v('T', 'H')).toBeGreaterThan(0); expect(m.v('T', 'T')).toBe(0); expect(m.v('H', 'H')).toBe(0);
  });
  it('follows the sides as they are set: wider sides on n change nothing in nn, no or Hn', async () => {
    const { p, at } = await font({ n: [40, 40] }); const { v } = measure(p, at);
    ['nn', 'no', 'on', 'Hn', 'nH'].forEach(pair => expect(v(...pair), pair).toBe(0));
    expect(v('A', 'V')).toBeLessThanOrEqual(-60);
  });
  it('kerned letters never come nearer than their sides were set to come', async () => {
    const { p, at } = await font(); const { vals } = measure(p, at, Object.keys(LETTERS), { strength: 1 });
    const edge = (gid, side) => { const xs = resolveContours(p, gid).flat().map(pt => pt.x); return side === 'r' ? p.glyphs[gid].advance - Math.max(...xs) : Math.min(...xs); };
    vals.forEach(x => expect(x.value).toBeGreaterThanOrEqual(-600));
    // A V at full strength: the diagonals keep the white the two letters have at their nearest corners
    const av = vals.find(x => x.left === at('A') && x.right === at('V')).value;
    expect(edge(at('A'), 'r') + edge(at('V'), 'l')).toBe(20); expect(av).toBeGreaterThanOrEqual(-Math.round(640 * KERN_SHARE));
  });
  it('one pair asked for by itself (the key in a text tab) gets the same answer', async () => {
    const { p, at } = await font(); const { v } = measure(p, at);
    expect(autoPair(p, at('A'), at('V'), { bottom: -200, top: 800 })).toBe(v('A', 'V'));
    expect(autoPair(p, at('n'), at('n'), { bottom: -200, top: 800 })).toBe(0);
  });
  it('the proposals carry no same-letter pair, and the note says what the sides are for', async () => {
    const { p, at } = await font(); const { vals } = measure(p, at); const list = proposalsFor(p, vals);
    expect(list.length).toBeGreaterThan(5); expect(list.some(x => x.left === x.right)).toBe(false);
    expect(proposalNote(p, [at('n'), at('o'), at('H')])).toMatch(/nn, oo, HH/);
  });
});

describe('a kerning proposal is kept with the project', () => {
  const proposed = async () => { const { p, at } = await font(); const gids = Object.keys(LETTERS).map(at); const list = proposalsFor(p, measure(p, at).vals); return { p, at, gids, state: { list, total: list.length, mode: 'groups', replace: false, names: gids.map(i => p.glyphs[i].name), sig: proposalSig(p, gids) } }; };
  it('what was taken and what was left is there after the project is saved and opened again', async () => {
    const { p, state } = await proposed(); const groups = groupProposals(p, state.list); const first = groups[0]; const second = groups[1];
    // take the first letter's pairs, leave the second's
    let q = keepProposal(applyAutoKern(p, first.items), { ...state, list: withoutGroups(state.list, [first]) });
    q = keepProposal(q, { ...keptProposal(q), list: withoutGroups(keptProposal(q).list, [second]) });
    const left = state.list.length - first.items.length - second.items.length;
    const open = await readGsx(new File([writeGsx({ name: 'x', project: q })], 'x.gsx'), { parseCff: (x) => opentype.parse(x) });
    const back = keptProposal(open);
    expect(back).toBeTruthy(); expect(back.list).toHaveLength(left); expect(back.total).toBe(state.total); expect(back.stale).toBe(false); expect(back.mode).toBe('groups');
    const key = (x, proj) => `${proj.glyphs[x.left].name} ${proj.glyphs[x.right].name} ${x.value}`;
    expect(back.list.map(x => key(x, open)).sort()).toEqual(withoutGroups(state.list, [first, second]).map(x => key(x, p)).sort());
    expect(back.list.every(x => x.now === 0 && x.change === Math.abs(x.value))).toBe(true);
  });
  it('is forgotten when closed, and says when a measured letter changed since', async () => {
    const { p, at, state } = await proposed(); const q = keepProposal(p, state);
    expect(keptProposal(p)).toBeNull(); expect(keptProposal(keepProposal(q, null))).toBeNull(); expect(keepProposal(p, null)).toBe(p);
    // a list with nothing left in it is not kept: it would come back as an empty panel when the project is opened again
    expect(keptProposal(keepProposal(q, { ...state, list: [] }))).toBeNull(); expect(keepProposal(q, { ...state, list: [] }).design.settings.kernProposal).toBeUndefined();
    expect(keptProposal(q).stale).toBe(false);
    expect(keptProposal(setSpacing(q, at('n'), { lsb: 90 })).stale).toBe(true);
    const gone = { ...q, glyphs: q.glyphs.map((g, i) => (i === at('V') ? { ...g, removed: true } : g)) };
    expect(keptProposal(gone).list.some(x => x.left === at('V') || x.right === at('V'))).toBe(false); expect(keptProposal(gone).stale).toBe(true);
  });
});
