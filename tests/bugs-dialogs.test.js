import { describe, it, expect, beforeAll } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject, resolveContours } from '../src/fontlab/engine/project.js';
import { addGlyph, clearGlyphs } from '../src/fontlab/engine/edits.js';
import { boundsOfContours, exactBounds, signedArea } from '../src/fontlab/engine/outline.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { actionById, runAction, runActionSet, saveActionSet, settingOk } from '../src/fontlab/engine/effects.js';
import { runScript } from '../src/fontlab/engine/scriptApi.js';
import { makeSmallCaps } from '../src/fontlab/engine/generators.js';
import { mergeScriptResult, sheetLetters } from '../src/studio/toolHelpers.js';
import { findZones } from '../src/fontlab/engine/autohint.js';

const on = (x, y) => ({ x, y, on: true });
const off = (x, y) => ({ x, y, on: false, cubic: true });
const box = (x0, y0, x1, y1) => [on(x0, y0), on(x0, y1), on(x1, y1), on(x1, y0)];
const gid = (p, n) => p.glyphs.findIndex(g => g.name === n && !g.removed);
const part = (glyph, dx = 0, dy = 0) => ({ glyph, a: 1, b: 0, c: 0, d: 1, dx, dy });
let base;
/** The test font with a stem, an accent, and a letter built from both (and one built from that). */
const font = () => {
  let p = addGlyph(base, { name: 'stem', advance: 200, contours: [box(50, 0, 150, 400)] });
  p = addGlyph(p, { name: 'dot', advance: 120, contours: [box(20, 0, 100, 80)] });
  p = addGlyph(p, { name: 'both', advance: 200, components: [part(gid(p, 'stem')), part(gid(p, 'dot'), 40, 500)] });
  return addGlyph(p, { name: 'twice', advance: 400, components: [part(gid(p, 'both')), part(gid(p, 'stem'), 200)] });
};
const all = (p) => ['stem', 'dot', 'both', 'twice'].map(n => gid(p, n));
const run = (p, id, settings, gids) => runAction(p, actionById(id), settings, gids);
const near = (a, b, by = 1) => { expect(a.length).toBe(b.length); a.forEach((c, i) => c.forEach((pt, k) => { expect(Math.abs(pt.x - b[i][k].x)).toBeLessThanOrEqual(by); expect(Math.abs(pt.y - b[i][k].y)).toBeLessThanOrEqual(by); })); };

beforeAll(async () => { await loadPathOps(); base = await openProject(makeTestFontBuffer(), { parseCff: (b) => opentype.parse(b) }); });

describe('actions on glyphs built from others', () => {
  it('gives a composite the action once, whatever else is in the run', () => {
    const p = font();
    [['slant', { angle: 10 }], ['scale', { x: 50, y: 50 }], ['scale', { x: 80, y: 120 }], ['sides', { lsb: 30, rsb: 30 }], ['width', { width: 700 }]].forEach(([id, s]) => {
      const whole = run(p, id, s, all(p)).project; const back = run(p, id, s, all(p).reverse()).project;
      ['stem', 'both', 'twice'].forEach((n) => {
        const alone = run(p, id, s, [gid(p, n)]).project;
        near(resolveContours(whole, gid(p, n)), resolveContours(alone, gid(p, n)), 2);
        expect(whole.glyphs[gid(p, n)].advance).toBe(alone.glyphs[gid(p, n)].advance);
      });
      expect(back.glyphs).toEqual(whole.glyphs);
      expect(whole.glyphs[gid(p, 'both')].components.length).toBe(2);
    });
  });
  it('takes the accent along on a letter outside the run', () => {
    const p = font(); const both = gid(p, 'both'); const gap = (q) => { const [a, b] = resolveContours(q, both); return b[0].x - a[0].x; };
    const r = run(p, 'sides', { lsb: 80 }, [gid(p, 'stem')]);
    expect(r.changed).toEqual([gid(p, 'stem')]);
    expect(gap(r.project)).toBe(gap(p));
  });
  it('makes a composite heavier once, and leaves it linked when nothing changes', () => {
    const p = font(); const both = gid(p, 'both');
    const heavy = run(p, 'xheight', { from: 400, to: 450 }, all(p)).project;
    const alone = run(p, 'xheight', { from: 400, to: 450 }, [both]).project;
    expect(heavy.glyphs[both].contours).toEqual(alone.glyphs[both].contours);
    const same = run(p, 'directions', {}, all(p));
    expect(same.changed).toEqual([]);
    expect(same.project).toBe(p);
  });
});

describe('action settings and results', () => {
  it('reads a decimal comma and leaves the glyph alone for anything that is no number', () => {
    const p = font(); const g = gid(p, 'stem');
    expect(boundsOfContours(run(p, 'sides', { lsb: '40,5', rsb: '' }, [g]).project.glyphs[g].contours).xMin).toBe(41);
    expect(run(p, 'width', { width: '650,0' }, [g]).project.glyphs[g].advance).toBe(650);
    [['sides', { lsb: 'x' }], ['width', { width: '' }], ['width', { width: 'wide' }], ['scale', { x: '0' }]].forEach(([id, s]) => expect(run(p, id, s, [g]).project).toBe(p));
    expect(runActionSet(p, [{ id: 'width', settings: { width: '' } }], [g]).skipped).toEqual(['width']);
    const [lsb] = actionById('sides').settings;
    expect([settingOk(lsb, ''), settingOk(lsb, '4,5'), settingOk(lsb, '4x')]).toEqual([true, true, false]);
  });
  it('keeps a letter that would be thinned away, and says so', () => {
    const p = font(); const g = gid(p, 'stem');
    const r = run(p, 'weight', { amount: -200 }, [g]);
    expect(r).toMatchObject({ changed: [], failed: [g] });
    expect(r.project.glyphs[g]).toBe(p.glyphs[g]);
  });
  it('does not count a glyph that needed nothing', () => {
    const p = font(); const g = gid(p, 'stem');
    ['extrema', 'cleanup', 'roundpts'].forEach(id => expect(run(p, id, {}, [g]).changed).toEqual([]));
    expect(run(p, 'width', { width: 200, centre: true }, [g]).changed).toEqual([]);
  });
  it('keeps the place and width of a curve whose handles reach outside it', () => {
    const p = addGlyph(base, { name: 'bowl', advance: 500, contours: [[on(100, 0), off(0, 100), off(0, 300), on(100, 400), on(400, 400), on(400, 0)]] });
    const g = gid(p, 'bowl'); const r = run(p, 'extrema', {}, [g]).project;
    expect(r.glyphs[g].advance).toBe(500);
    expect(Math.abs(exactBounds(r.glyphs[g].contours).xMin - exactBounds(p.glyphs[g].contours).xMin)).toBeLessThan(1);
  });
  it('stops a slant before the points run off', () => {
    const p = font(); const g = gid(p, 'stem');
    expect(boundsOfContours(run(p, 'slant', { angle: 90 }, [g]).project.glyphs[g].contours).xMax).toBeLessThan(1000);
  });
  it('sweeps a solid shadow in straight lines', () => {
    const shadow = (cs) => actionById('shadow').run(cs, { dx: 30, dy: 30, solid: true });
    const sq = shadow([box(0, 0, 100, 100)]);
    expect(sq.map(c => c.length)).toEqual([6]);
    expect(Math.abs(signedArea(sq[0]))).toBe(100 * 100 + 2 * 100 * 30);
    // a ring keeps what the shadow does not reach of its hole
    const ring = shadow([box(0, 0, 300, 300), box(100, 100, 200, 200).reverse()]);
    expect(ring.length).toBe(2);
    expect(Math.min(...ring.map(c => Math.abs(signedArea(c))))).toBe(70 * 70);
    // a round shape: swept area = its own + its breadth across the move times the way
    const k = 55.2; const round = shadow([[on(0, 100), off(k, 100), off(100, k), on(100, 0), off(100, -k), off(k, -100), on(0, -100), off(-k, -100), off(-100, -k), on(-100, 0), off(-100, k), off(-k, 100)]]);
    expect(round.length).toBe(1);
    expect(round[0].length).toBeLessThan(30);
    const b = exactBounds(round); expect([b.xMin, b.yMin, b.xMax, b.yMax].map(Math.round)).toEqual([-100, -130, 130, 100]);
  });
  it('says when a set could not be stored', () => {
    const full = { getItem: () => null, setItem: () => { throw new Error('quota'); } };
    expect(saveActionSet('x', [{ id: 'extrema' }], full)).toBeNull();
  });
});

describe('scripts', () => {
  const script = (code, p = font()) => runScript(p, code);
  it('refuses values that would break a glyph', () => {
    [["font.setWidth('stem', 'x')", /width must be a number/], ["font.setSidebearings('stem', 'x', 1)", /left side bearing/], ["font.setContours('stem', [[{ y: 0 }]])", /x of a point/],
      ["font.setUnicodes('stem', ['ab'])", /not a character/], ["font.setUnicodes('stem', 0x110000)", /not a character/], ["font.setKern('A', 'V', 'x')", /kerning must be/], ["font.setKern('A', 'nope', 5)", /No glyph nope/],
      ["font.addRule('liga', 'A', 'nope')", /No glyph nope/], ["font.rename('A', 'B')", /already/], ["font.rename('A', '')", /can’t be a name/], ["font.transform('A', { dx: 'x' })", /dx must be/],
      ["font.action('round', { radius: 'x' }, 'A')", /radius/], ["font.action('round', {}, ['A', 'nope'])", /No glyph nope/]].forEach(([code, re]) => expect(script(code).error, code).toMatch(re));
  });
  it('takes one character or code point, and one name for an action', () => {
    const p = font();
    const r = script("font.setUnicodes('stem', 'ß'); font.setUnicodes('dot', 0x2D9); font.action('scale', { x: 50 }, 'stem');", p);
    expect(r.error).toBeNull();
    expect([r.project.glyphs[gid(p, 'stem')].unicodes, r.project.glyphs[gid(p, 'dot')].unicodes]).toEqual([[0xDF], [0x2D9]]);
  });
  it('replaces the parts of a glyph by the contours it is given', () => {
    const p = font(); const r = script("font.setContours('both', font.outline('stem'));", p);
    expect(r.project.glyphs[gid(p, 'both')]).toMatchObject({ components: [] });
    expect(r.project.glyphs[gid(p, 'both')].contours.length).toBe(1);
  });
  it('leaves deleted glyphs out', () => {
    const p = font(); const g = gid(p, 'twice'); const q = clearGlyphs(p, [g]);
    expect(script(`print(font.count, font.glyph(${g}));`, q).output).toEqual([`${q.glyphs.filter(x => !x.removed).length} null`]);
    const named = script("font.rename('stem', 'twice');", q).project;
    expect(named.glyphs.filter(x => x.name === 'twice').length).toBe(1);
  });
  it('says how much of the output is left out', () => {
    const { output } = script('for (let i = 0; i < 2500; i++) print(i);');
    expect(output[output.length - 1]).toBe('… 500 more lines');
  });
});

it('makes small capitals again under the same names after they were deleted', () => {
  const p = { ...base, os2: { ...base.os2, sCapHeight: 700, sxHeight: 500 } };
  const once = makeSmallCaps(p); const gone = clearGlyphs(once.project, once.made.map(n => gid(once.project, n)));
  const again = makeSmallCaps(gone);
  expect(again.made).toEqual(once.made);
  again.made.forEach(n => expect(again.project.glyphs[gid(again.project, n)].contours.length).toBeGreaterThan(0));
  expect(again.project.rules.length).toBe(once.project.rules.length);
});

it('keeps the baseline zone when one letter reaches far below it', () => {
  let p = base;
  [...'oscOSC'].forEach((ch) => { const low = ch === 'C' ? -60 : -12; const cp = ch.codePointAt(0); const at = p.glyphs.findIndex(g => g.unicodes.includes(cp)); if (at >= 0) p = clearGlyphs(p, [at]); p = addGlyph(p, { name: `t${cp}`, unicodes: [cp], advance: 500, contours: [box(50, low, 450, 500)] }); });
  expect(findZones(p).find(z => z.name === 'baseline')).toMatchObject({ flat: 0, round: -12 });
});

describe('dialog helpers', () => {
  it('reads the characters of a sheet one for each box', () => {
    const p = addGlyph(addGlyph(base, { unicodes: [0x9DF] }), { unicodes: [0x200C] });
    expect(sheetLetters(p, 'e\u0301 \u09AF\u09BC\u200C\u25CC a \u09BE')).toEqual({ letters: ['é', '\u09DF', 'a', '\u09BE'], loose: false });
    expect(sheetLetters(p, 'কা')).toEqual({ letters: ['ক', 'া'], loose: true });
  });
  it('lays a script’s changed glyphs over the project', () => {
    const p = font(); const r = runScript(p, "font.setWidth('stem', 321)").project; const g = gid(p, 'stem');
    const reply = { ...r, raw: null, glyphs: r.glyphs.map((x, i) => (x === p.glyphs[i] ? null : x)) };
    // the glyph built from it follows
    expect(reply.glyphs.flatMap((x, i) => (x ? [i] : []))).toEqual([g, gid(p, 'both')]);
    const q = mergeScriptResult(p, reply);
    expect(q.glyphs[g].advance).toBe(321);
    expect(q.glyphs.every((x, i) => reply.glyphs[i] ? x === reply.glyphs[i] : x === p.glyphs[i])).toBe(true);
    expect(q.raw).toBe(p.raw);
  });
});
