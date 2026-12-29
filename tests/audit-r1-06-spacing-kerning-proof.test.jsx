// Spacing, kerning and proof looked over once more: kerning by height, forms that stand in for letters, linked sides, a change in every master, pairs typed in the list.
import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import * as opentype from 'opentype.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { setOutline, setSpacing } from '../src/fontlab/engine/edits.js';
import { addNamed } from '../src/fontlab/engine/joining.js';
import { setCurs } from '../src/fontlab/engine/joins.js';
import { addMaster, inEveryMaster, masterAsProject, setMasterGlyph } from '../src/fontlab/engine/masters.js';
import { kernGroupOf, setKernGroup, setMeta, setSource, sourceOf } from '../src/fontlab/engine/source.js';
import { flattenKerning, kernFor, setKern } from '../src/fontlab/engine/kerning.js';
import { measureHeightKern, heightKernOf } from '../src/fontlab/engine/heightKern.js';
import { shapeFrom, shapesMeet, shapeWords } from '../src/fontlab/engine/collisions.js';
import { proposeSides, sidesSetByHand, sidesState, staleSides } from '../src/fontlab/engine/sidesAfterStroke.js';
import { rhythmInMasters } from '../src/fontlab/engine/rhythm.js';
import { fitLetters, nudgeLetters, resizeAll, wallOf } from '../src/fontlab/engine/lineUp.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { compileProject, openProject } from '../src/fontlab/engine/project.js';
import { endKind, opticalCheck } from '../src/fontlab/engine/optical.js';
import { specimenOf } from '../src/fontlab/specimenPage.js';
import { verticalFrame } from '../src/fontlab/labUtils.js';
import { decodeFontFile } from '../src/utils/fontLoader.js';
import { getHarfBuzz } from '../src/utils/hb.js';
import { editMaster } from '../src/studio/commands.js';
import { setSideLink, sidesOf } from '../src/studio/sideLinks.js';
import { barredLetters, layBars, liftBars } from '../src/fontlab/engine/matraBar.js';
import { shownRow } from '../src/studio/kernPairs.js';
import { posterLetters } from '../src/studio/poster.js';
import { unitsInPixel, whitesOfLine, widenWhite } from '../src/studio/whites.js';
import KernProposals from '../src/studio/KernProposals.jsx';

const P = (pts) => pts.map(([x, y]) => ({ x, y, on: true }));
const box = (x0, y0, x1, y1) => P([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
const at = (p, ch) => p.glyphs.findIndex(g => g.unicodes.includes(ch.codePointAt(0)));
const nm = (p, ch) => p.glyphs[at(p, ch)].name;
const make = (chars) => createFont({ family: 'Audit', upm: 1000, metrics: METRIC_PRESETS.latin, cps: [...chars].map(c => c.codePointAt(0)), opentype, parseCff: (b) => opentype.parse(b) });
const draw = (p, ch, cs, l = 60, r = 60) => { const i = at(p, ch); return setSpacing(setOutline(p, i, { contours: cs, components: [] }), i, { lsb: l, rsb: r }); };
const sides = (p, ch) => { const s = sidesOf(p, at(p, ch)); return [s.lsb, s.rsb]; };
const N = [box(0, 0, 80, 500), box(300, 0, 380, 500), box(0, 420, 380, 500)];
const latin = async () => { let p = await make('nomé '); p = draw(p, 'n', N); p = draw(p, 'o', N, 40, 40); return draw(p, 'm', N, 50, 50); };
const part = (glyph) => ({ glyph, a: 1, b: 0, c: 0, d: 1, dx: 0, dy: 0 });
const built = (p) => ({ ...p, glyphs: p.glyphs.map((g, i) => (i === at(p, 'é') ? { ...g, contours: [], components: [part(at(p, 'n'))], advance: p.glyphs[at(p, 'n')].advance } : g)) }); // é, built from n here

describe('kerning by height in a right-to-left font', () => {
  it('moves the letter towards the group after it, not the letters before it towards the letter', async () => {
    let p = await make('رب '); p = draw(p, 'ر', [box(0, -150, 60, 60), box(0, -150, 260, -80)], 20, 20); p = draw(p, 'ب', [box(0, 0, 400, 80)], 20, 20); const root = nm(p, 'ب');
    [['init', [box(0, 0, 200, 80), box(140, 0, 200, 200)], 220, { exit: [0, 40] }], ['medi', [box(0, 0, 200, 80)], 200, { entry: [200, 160], exit: [0, 40] }], ['fina', [box(0, 0, 300, 80)], 300, { entry: [300, 160] }]].forEach(([f, cs, advance, curs]) => {
      let gid; ({ project: p, gid } = addNamed(p, { name: `${root}.${f}`, advance })); p = setCurs(setOutline(p, gid, { contours: cs }), [gid], curs); p = { ...p, rules: [...(p.rules || []), { kind: 'sub', feature: f, input: [root], output: `${root}.${f}` }] };
    });
    const { project } = measureHeightKern(p, { bottom: -300, top: 900 }); const by = heightKernOf(project).rows[0].by[1]; expect(by).toBeLessThan(0); const hb = await getHarfBuzz(); const ra = at(p, 'ر');
    const gaps = (q) => { const [w] = shapeWords(hb, compileProject(q), ['ررببب']); const [first, before] = w.glyphs.filter(g => g.gid === ra).map(g => g.x).sort((a, b) => a - b); return { first, between: before - first }; };
    const plain = gaps(p); const kerned = gaps(project); expect(kerned.first - plain.first).toBe(by); expect(kerned.between).toBe(plain.between);
  });
});

describe('forms that stand in for a letter', () => {
  const forms = async () => { let k = await make('nom'); ['n.a', 'o.a', 'o.a.b'].forEach((name) => { ({ project: k } = addNamed(k, { name, advance: 500 })); }); return { ...k, rules: [{ kind: 'cycle', sets: [[nm(k, 'n'), 'n.a'], [nm(k, 'o'), 'o.a']] }, { kind: 'edge', pairs: [['o.a', 'o.a.b']] }] }; };
  const inFont = (k, l, r) => { const id = (n) => k.glyphs.findIndex(g => g.name === n); return (flattenKerning(k).get(id(l)) || []).find(x => x[0] === id(r))?.[1] ?? 0; };
  it('are kerned in the font as they are shown, whichever pair was made first and however many steps they are from the letter', async () => {
    const k = await forms(); const [n, o] = [nm(k, 'n'), nm(k, 'o')]; const both = [n, 'n.a'].flatMap(l => [o, 'o.a', 'o.a.b'].map(r => [l, r]));
    [{ [`${n}|${o}`]: -10 }, { [`${n}|${o}`]: -10, [`${n}|o.a`]: -90 }, { [`${n}|o.a`]: -90, [`${n}|${o}`]: -10 }].forEach((kerning) => { const q = setSource(k, { kerning }); both.forEach(([l, r]) => { expect(kernFor(q, l, r).value, `${l} ${r}`).not.toBe(0); expect(inFont(q, l, r), `${l} ${r}`).toBe(kernFor(q, l, r).value); }); });
  });
  it('that stand in for each other do not go round for ever', async () => {
    const k = await latin(); const [n, m, o] = ['n', 'm', 'o'].map(c => nm(k, c)); const q = { ...setKern(k, n, o, -50), rules: [{ kind: 'cycle', sets: [[n, m]] }, { kind: 'cycle', sets: [[m, n]] }] };
    expect(kernFor(q, m, m).value).toBe(0); expect(kernFor(q, m, o).value).toBe(-50); expect(inFont(q, m, o)).toBe(-50);
  });
});

describe('kerning groups', () => {
  it('a bar in a group’s name does not lose its pairs in the font', async () => {
    let p = await latin(); p = setKernGroup(p, nm(p, 'n'), 'left', 'A|V'); expect(kernGroupOf(p, nm(p, 'n'), 'left')).toBe('A_V'); p = setKern(p, nm(p, 'n'), nm(p, 'o'), -40); expect([...flattenKerning(p)]).toEqual([[at(p, 'n'), [[at(p, 'o'), -40]]]]);
  });
});

describe('the list of pairs', () => {
  it('two letters typed are shown themselves where a class gives them their value; a row of their own, or one picked, is shown as it is', async () => {
    let p = await latin(); const [n, o, m] = ['n', 'o', 'm'].map(c => nm(p, c)); ['m', 'n'].forEach((c) => { p = setKernGroup(p, nm(p, c), 'left', 'N'); }); p = setKern(p, n, o, -40); const typed = { left: at(p, 'n'), right: at(p, 'o') };
    const rowsOf = (q) => Object.entries(sourceOf(q).kerning).map(([key, value]) => { const [left, right] = key.split('|'); return { key, left, right, value }; }); const rows = rowsOf(p); expect(rows.map(x => x.key)).toEqual([`@kern1.N|${o}`]);
    expect(shownRow(p, rows, null, typed)).toEqual({ row: null, at: 0 }); expect(shownRow(p, rows, rows[0].key, typed)).toEqual({ row: rows[0], at: 0 }); expect(shownRow(p, rows, null, null)).toEqual({ row: rows[0], at: 0 }); expect(shownRow(p, [], null, null)).toEqual({ row: null, at: -1 });
    const q = setKern(p, n, o, -10, { exception: true }); const list = rowsOf(q); expect(shownRow(q, list, null, typed).row.key).toBe(`${n}|${o}`); expect(shownRow(q, list, null, { left: at(p, 'm'), right: at(p, 'o') })).toEqual({ row: null, at: 0 }); expect(kernFor(q, m, o).value).toBe(-40);
  });
  it('the pairs of a proposed group can be pressed', async () => {
    const p = await latin(); const list = ['o', 'm'].map(c => ({ left: at(p, 'n'), right: at(p, c), value: -20, now: 0, change: 20 })); const seen = []; const props = { project: p, frame: verticalFrame(p), list, total: 2, mode: 'groups', onMode: () => {}, onAccept: () => {}, onReject: () => {}, onClose: () => {}, onShow: x => seen.push(x) };
    expect(renderToString(<KernProposals {...props} />)).toContain('Click to see it in a text tab'); const src = readFileSync('src/studio/KerningTab.jsx', 'utf8'); expect(src).toMatch(/<KernProposals [^\n]*onShow=/); // (what the list does with it is asked of the page)
  });
});

describe('linked sides', () => {
  it('are nobody’s to propose, as sides set by hand are not', async () => {
    let p = await latin(); p = setMeta(setSideLink(p, at(p, 'm'), 'l', 'o'), [at(p, 'm')], { sidesBy: 'proposal' }); const m = at(p, 'm');
    expect(sidesSetByHand(p.glyphs[m])).toBe(true); expect(proposeSides(p, m)).toBeNull(); expect(staleSides(p)).toEqual([]); expect(sidesState(p, m).state).toBe('linked');
  });
  it('follow a letter that is built from a linked one', async () => {
    let p = built(await latin()); p = setSideLink(p, at(p, 'n'), 'l', 'o'); p = setSideLink(p, at(p, 'm'), 'l', 'é'); expect([sides(p, 'n')[0], sides(p, 'é')[0], sides(p, 'm')[0]]).toEqual([40, 40, 40]);
    const q = followAll(p, setSpacing(p, at(p, 'o'), { lsb: 90 })); expect([sides(q, 'n')[0], sides(q, 'é')[0], sides(q, 'm')[0]]).toEqual([90, 90, 90]);
  });
});

describe('the same change in every master', () => {
  // n is drawn in Bold, o is not: there it goes by the main one
  const twoMasters = async () => { let p = addMaster(await latin(), { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }).project; p = setMeta(p, [at(p, 'o'), at(p, 'm')], { masters: undefined }); return setMasterGlyph(p, at(p, 'n'), 'Bold', { contours: p.glyphs[at(p, 'n')].contours, advance: 500 }); };
  const bold = (p) => masterAsProject(p, 'Bold'); const edit = (q, name, fn) => editMaster(q, name, fn).project;
  it('a letter that is not drawn there is spaced once and goes on following the main one', async () => {
    const p = await twoMasters(); const q = rhythmInMasters(p, { letters: 20 }, edit); [q, bold(q)].forEach((x) => { expect(sides(x, 'n')).toEqual([70, 70]); expect(sides(x, 'o')).toEqual([50, 50]); }); expect(q.glyphs[at(q, 'o')].meta?.masters).toBeUndefined();
  });
  it('and moved, sized and put on the line once; the headline is made larger once', async () => {
    const p = setSource(await twoMasters(), { settings: { headline: 600 } }); const foot = (x, c) => Math.min(...x.glyphs[at(x, c)].contours.flat().map(k => k.y)); const gids = ['n', 'o'].map(c => at(p, c));
    const up = inEveryMaster(p, x => nudgeLetters(x, gids, { up: 10 }), edit); expect([up, bold(up)].flatMap(x => [foot(x, 'n'), foot(x, 'o')])).toEqual([10, 10, 10, 10]);
    const big = inEveryMaster(p, x => resizeAll(x, 1.1), edit); expect(sourceOf(big).settings.headline).toBe(660); expect(bold(big).glyphs[at(p, 'o')].advance).toBe(big.glyphs[at(p, 'o')].advance);
    const fit = inEveryMaster(up, x => fitLetters(x, gids).project, edit); expect(fit.glyphs[at(p, 'o')].meta?.masters).toBeUndefined();
  });
  it('a headline laid on letters gets another thickness, and is taken off, in each of them', async () => {
    let p = await make('কখ'); ['ক', 'খ'].forEach((c) => { p = draw(p, c, [box(100, 0, 160, 600)]); }); p = setSource(p, { settings: { headline: 640 } }); p = addMaster(p, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }).project; p = setMeta(p, [at(p, 'খ')], { masters: undefined });
    const gids = ['ক', 'খ'].map(c => at(p, c)); const count = (q) => [q, bold(q)].map(x => gids.map(i => x.glyphs[i].contours.length)); const lay = (q, thick) => inEveryMaster(q, x => layBars(x, gids, { thick }).project, edit);
    const thin = lay(p, 40); expect(count(thin)).toEqual([[2, 2], [2, 2]]); const thick = lay(thin, 90); expect(count(thick)).toEqual([[2, 2], [2, 2]]); const off = inEveryMaster(thick, x => liftBars(x, gids), edit); expect(count(off)).toEqual([[1, 1], [1, 1]]); expect(barredLetters(off)).toEqual([]);
  });
  it('a letter built from one that is drawn there goes along with it', async () => {
    const p = built(await twoMasters()); const q = rhythmInMasters(p, { letters: 20 }, edit); expect(sides(q, 'é')).toEqual(sides(q, 'n')); expect(sides(bold(q), 'é')).toEqual(sides(bold(q), 'n'));
  });
});

describe('letters on their line', () => {
  const round = (y0 = -12, y1 = 512) => [[[0, 250], [0, y1], [240, y1], [480, y1], [480, 250], [480, y0], [240, y0], [0, y0]].map(([x, y], i) => ({ x, y, on: i % 2 === 0 }))];
  const font = async () => { let p = await make('nxzoecsauçðøі17230689'); [...'nxz'].forEach((c) => { p = draw(p, c, N); }); [...'oecsau'].forEach((c) => { p = draw(p, c, round()); }); [...'17'].forEach((c) => { p = draw(p, c, [box(0, 0, 90, 700)]); }); p = draw(p, '2', [box(0, 0, 400, 90), box(0, 600, 400, 700)]); [...'30689'].forEach((c) => { p = draw(p, c, round(-12, 712)); });
    p = draw(p, 'ç', [...round(), box(200, -220, 260, 0)]); p = draw(p, 'ð', [...round(), box(300, 400, 380, 720)]); p = draw(p, 'ø', [...round(), box(220, -40, 260, 540)]); return draw(p, 'і', [box(0, 0, 80, 500), box(0, 620, 80, 700)]); };
  it('flat letters are not off it where most of the letters are round, and a part that passes the line belongs to the letter', async () => {
    const p = await font(); const wall = wallOf(p); expect(wall.filter(x => x.off).map(x => x.ch)).toEqual([]); expect(wall.find(x => x.ch === 'n')).toMatchObject({ wantTop: 500, wantFoot: 0 }); expect(wall.find(x => x.ch === '1').wantFoot).toBe(0); expect(fitLetters(p).project).toBe(p);
  });
  it('a letter that stands off it is still put back', async () => {
    const p = nudgeLetters(await font(), [at(await font(), 'x')], { up: 40 }); expect(wallOf(p).filter(x => x.off).map(x => x.ch)).toEqual(['x']); const q = fitLetters(p).project; expect(wallOf(q).filter(x => x.off)).toEqual([]);
  });
});

describe('what the eye sees', () => {
  it('a level top that goes over into a bowl (D, B, P) is not asked to pass the line; a round letter is', async () => {
    let p = await make('HEDO'); const D = [[0, 0, 1], [0, 700, 1], [220, 700, 1], [460, 700, 0], [460, 350, 1], [460, 0, 0], [220, 0, 1]].map(([x, y, on]) => ({ x, y, on: !!on })); const O = [[0, 350], [0, 700], [250, 700], [500, 700], [500, 350], [500, 0], [250, 0], [0, 0]].map(([x, y], i) => ({ x, y, on: i % 2 === 0 }));
    p = draw(p, 'H', [box(0, 0, 90, 700), box(300, 0, 390, 700)]); p = draw(p, 'E', [box(0, 0, 90, 700), box(0, 610, 350, 700), box(0, 0, 350, 90)]); p = draw(p, 'D', [D]); p = draw(p, 'O', [O]); expect(endKind([D], 'top', 20)).toBe('flat'); expect(endKind([O], 'top', 20)).toBe('round');
    expect(opticalCheck(p, { parts: ['shape'] }).rows.filter(x => x.kind === 'overshoot').map(x => `${String.fromCodePoint(p.glyphs[x.gid].unicodes[0])} ${x.which}`)).toEqual(['O top', 'O bottom']);
  });
});

describe('the whites of a line', () => {
  it('a white dragged by hand is not taken back by a proposal', async () => {
    let p = await latin(); p = setMeta(p, [at(p, 'o'), at(p, 'm')], { sidesBy: 'proposal' }); const l = whitesOfLine(p, 'om'); const q = widenWhite(p, l.whites[0], 60); expect(q.glyphs[at(q, 'o')].meta.sidesBy).toBe('hand'); expect(q.glyphs[at(q, 'm')].meta.sidesBy).toBe('hand'); expect(staleSides(q)).toEqual([]);
  });
  it('a drag goes by the size the line is shown at, not by the width of its box', () => { expect(unitsInPixel({ getScreenCTM: () => ({ a: 0.25 }) })).toBe(4); expect(unitsInPixel(null)).toBe(1); });
  it('letters spaced again by the button are proposals still, so they get better as more are drawn', () => {
    const label = /`(Side bearings set for )\$\{plural\(stale/.exec(readFileSync('src/studio/RhythmPage.jsx', 'utf8'))?.[1]; const editor = readFileSync('src/studio/StudioEditor.jsx', 'utf8'); expect(label).toBe(/SIDES_LABEL = '([^']+)'/.exec(editor)[1]); expect(new RegExp(/BY_HAND = \/(.+?)\/;/.exec(editor)[1]).test(`${label}3 letters`)).toBe(false);
  });
});

describe('collisions', () => {
  it('the second dot of a mark that lies wholly in the ink of a letter is found', () => {
    const letter = shapeFrom([box(0, 0, 400, 400)]); const dots = shapeFrom([box(500, 100, 520, 120), box(100, 100, 120, 120)]); expect(shapesMeet(letter, dots, 0, 0, 0)).toMatchObject({ distance: 0, x: 100, y: 100 }); expect(shapesMeet(dots, letter, 0, 0, 0)).toMatchObject({ distance: 0, x: 100, y: 100 });
  });
});

describe('pictures of the font', () => {
  it('a poster shows the letters built from others too', async () => { expect(posterLetters(built(await latin()))).toContain('é'); });
  it('a short line of a specimen is shown whole', async () => {
    const text = 'Ξεσκεπάζω την ψυχοφθόρα βδελυγμία.'; let p = await make([...new Set(text)].join('')); [...new Set(text)].filter(c => c !== ' ').forEach((c) => { p = draw(p, c, N); }); expect(specimenOf(p).line).toBe(text);
  });
  it('a packed font can be measured beside one’s own', async () => {
    const b = readFileSync('public/models/abril-fatface-latin-400-normal.woff2'); const [face] = await decodeFontFile(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); expect((await openProject(face.buffer, { parseCff: (x) => opentype.parse(x) })).glyphs.length).toBeGreaterThan(100);
    expect(readFileSync('src/studio/MeasurePage.jsx', 'utf8')).toMatch(/decodeFontFile\(await f\.arrayBuffer\(\)\)/);
  });
});
