import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { compileProject, openProject } from '../src/fontlab/engine/project.js';
import { addGlyph, setOutline, setSpacing } from '../src/fontlab/engine/edits.js';
import { addMaster, glyphMasterStatus, setMasterGlyph } from '../src/fontlab/engine/masters.js';
import { checkProject, inkReach } from '../src/fontlab/engine/health.js';
import { fixAllProblems } from '../src/fontlab/engine/batch.js';
import { turnInMasters } from '../src/fontlab/engine/tidyMasters.js';
import { reverseContour, signedArea } from '../src/fontlab/engine/outline.js';
import { addLayer, layersOf } from '../src/fontlab/engine/layers.js';
import { shippedContours } from '../src/fontlab/engine/layerOps.js';
import { findOverlaps, loadPathOps, removeOverlapsIn } from '../src/fontlab/engine/pathops.js';
import { actionById, runAction } from '../src/fontlab/engine/effects.js';
import { inOneGo } from '../src/fontlab/engine/pieces.js';
import { addToSet, setsOf, swapShapes } from '../src/fontlab/engine/stylisticSets.js';
import { setMeta } from '../src/fontlab/engine/source.js';
import { followConjuncts, makeConjuncts } from '../src/fontlab/engine/conjunctBuilder.js';
import { addPiece, formOf, strokePiece, strokesOf } from '../src/fontlab/engine/live.js';
import { brushById } from '../src/fontlab/engine/brushes.js';
import { drawnOf, setHeadline } from '../src/fontlab/engine/headStyle.js';
import { masterFont } from '../src/studio/masterTools.js';
import { emptySlots } from '../src/studio/exportTools.js';

const open = () => openProject(makeTestFontBuffer(), { parseCff: (b) => opentype.parse(b) });
const at = (p, name) => p.glyphs.findIndex(g => !g.removed && g.name === name);
const box = (x, y, w, h) => [[x, y], [x, y + h], [x + w, y + h], [x + w, y]].map(([a, b]) => ({ x: a, y: b, on: true }));
const pts = (l) => l.map(([x, y, on = true]) => ({ x, y, on }));
const bold = (p) => addMaster(p, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }).project;
const wider = (cs, k = 1.2) => cs.map(c => c.map(q => ({ ...q, x: Math.round(q.x * k) })));
const issue = (p, id) => checkProject(p).find(i => i.id === id);
/** The test font with one drawing in A, and a wider one in Bold. */
const withA = async (contours, there = wider(contours)) => { let p = bold(await open()); const a = at(p, 'A'); p = setMasterGlyph(setOutline(p, a, { contours }), a, 'Bold', { contours: there, advance: 700 }); return { p, a }; };

describe('a glyph that came empty in an opened font', () => {
  it('stays in the file when only its width was changed, also after saving', async () => {
    let p = addGlyph(await open(), { name: 'null.alt', advance: 0 }); const i = at(p, 'null.alt'); const a = at(p, 'A'); // (a font's rules can put it in place of a letter that goes away)
    p = { ...p, opened: true, glyphs: p.glyphs.map(({ edited: _, ...g }) => g) }; expect(emptySlots(p)).toEqual([]);
    for (const q of [runAction(p, actionById('width'), { width: 600 }, [i]).project, setSpacing(p, i, { advance: 600 })]) {
      expect(q.glyphs[i].advance).toBe(600); expect(emptySlots(q)).toEqual([]);
      const again = await openProject(compileProject(q, { forStorage: true }), { parseCff: (b) => opentype.parse(b) }); expect(again.glyphs[i]).toMatchObject({ advance: 600, edited: 'width' }); expect(emptySlots(again)).toEqual([]);
    }
    expect(emptySlots(setOutline(setOutline(p, a, { contours: [] }), i, { contours: [] }))).toEqual([i]); // (rubbed out here: a place to draw in)
  });
});

describe('fixes of Problems in a font with masters', () => {
  const ring = [box(50, 0, 500, 700), box(150, 100, 300, 500)];
  it('a conjunct goes on following its letters once its contours are turned', async () => {
    let p = await open(); const add = (name, cp, contours) => { p = addGlyph(p, { name, unicodes: [cp], advance: 600, contours }); };
    add('ka', 0x995, ring); add('ssa', 0x9B7, [box(50, 0, 400, 600)]); add('hasanta', 0x9CD, [box(0, -150, 200, 60)]);
    p = makeConjuncts(p, ['ক্ষ']).project; const c = p.glyphs.findIndex(g => g.meta?.conjunct); expect(c).toBeGreaterThan(0);
    const i = issue(p, 'direction'); expect(i.glyphs).toContain(c); const q = followConjuncts(p, i.fixes[0].apply(p)); expect(q.glyphs[c].meta.conjunct.live).not.toBe(false);
  });
  it('turns a contour in every master, so the letter still varies', async () => {
    const { p, a } = await withA(ring); const i = issue(p, 'direction'); expect(i.glyphs).toContain(a);
    const q = i.fixes[0].apply(p); expect(issue(q, 'direction')).toBeUndefined();
    [q.glyphs[a].contours, q.glyphs[a].meta.masters.Bold.contours].forEach(([o, h]) => expect(Math.sign(signedArea(o))).toBe(-Math.sign(signedArea(h))));
    expect(q.glyphs[a].meta.masters.Bold.contours[1]).toEqual(reverseContour(p.glyphs[a].meta.masters.Bold.contours[1]));
    expect(glyphMasterStatus(q, a).Bold).toBe('same');
  });
  it('turns only the master that is looked at when it has other points', async () => {
    const { p, a } = await withA([box(50, 0, 500, 700)], ring); const q = turnInMasters(p, [a], { shown: 'Bold' });
    expect(q.glyphs[a].contours).toBe(p.glyphs[a].contours); expect(q.glyphs[a].meta.masters.Bold.contours[1]).toEqual(reverseContour(ring[1]));
  });
  it('leaves a counter that reaches a little out of its letter, and a stroke that lies in another in the font as it came', async () => {
    const outer = box(0, 0, 500, 700); const past = reverseContour(box(100, 100, 420, 300)); const p = await open(); const a = at(p, 'A');
    expect(issue(setOutline(p, a, { contours: [outer, past] }), 'direction')?.glyphs || []).not.toContain(a); // turned, the counter would be ink
    const came = { ...p, opened: true, glyphs: p.glyphs.map((g, i) => (i === a ? { ...g, contours: ring } : g)) }; expect(issue(came, 'direction')?.glyphs || []).not.toContain(a);
    const run = (q) => runAction(q, actionById('directions'), {}, [a]).project.glyphs[a].contours; expect(run(came)).toEqual(ring); expect(run(setOutline(p, a, { contours: [outer, past] }))).toEqual([outer, past]);
    const out = reverseContour(box(700, 0, 100, 100)); const q = setOutline(p, a, { contours: [outer, past, out] }); // a shape beside it that runs the wrong way is still turned
    expect(issue(q, 'direction').fixes[0].apply(q).glyphs[a].contours).toEqual([outer, past, reverseContour(out)]);
  });
  it('the action "Fix contour directions" turns every master', async () => {
    const { p, a } = await withA(ring); const q = runAction(p, actionById('directions'), {}, [a]).project;
    [q.glyphs[a].contours, q.glyphs[a].meta.masters.Bold.contours].forEach(([o, h]) => expect(Math.sign(signedArea(o))).toBe(-Math.sign(signedArea(h))));
    expect(q.glyphs[a].meta.masters.Bold.contours[1]).toEqual(reverseContour(p.glyphs[a].meta.masters.Bold.contours[1]));
  });
  it.each([
    ['outline-extrema', pts([[0, 0], [0, 400], [150, 700, false], [300, 400], [300, 0]])],
    ['outline-close', pts([[0, 0], [0, 700], [300, 700], [300, 699], [300, 0]])],
    ['outline-straight', pts([[0, 0], [4, 700], [120, 702, false], [240, 640], [300, 500, false], [360, 200], [360, 0]])],
    ['outline-flat', pts([[0, 0], [0, 700], [150, 700, false], [300, 700], [300, 0]])],
    ['outline-kink', pts([[0, 0], [0, 300], [40, 500, false], [200, 600], [400, 721, false], [500, 300], [500, 0]])],
  ])('%s: the letter has the same points in every master', async (id, contour) => {
    const { p, a } = await withA([contour]); const i = issue(p, id); expect(i?.glyphs).toContain(a);
    const q = i.fixes[0].apply(p); expect(q.glyphs[a].contours).not.toBe(p.glyphs[a].contours); expect(issue(q, id)?.glyphs || []).not.toContain(a);
    expect(glyphMasterStatus(q, a).Bold).toBe('same');
  });
  it('a stroke stays a stroke when it gets points at its extremes', async () => {
    await loadPathOps(); const p = await open(); const a = at(p, 'A');
    const line = Array.from({ length: 40 }, (_, i) => { const t = i / 39; return { x: 40.3 + 535.9 * t, y: 119.6 + 298.2 * t + Math.sin(t * Math.PI) * 37, t: i * 12 }; });
    const q = addPiece(setOutline(p, a, { contours: [] }), a, strokePiece({ line, size: 70, brush: brushById('round') })); const cs = q.glyphs[a].contours;
    // (a side of it that runs on in one long curve, as a stroke drawn with another pen can have)
    const long = cs.map((c, k) => (k ? c : pts([[0, 0], [0, 400], [150, 700, false], [300, 400], [300, 0]]))); const live = q.glyphs[a].meta.live.map(x => ({ ...x, at: long.map(formOf) })); const s = setMeta(setOutline(q, a, { contours: long }), [a], { live });
    expect(strokesOf(s.glyphs[a])).toHaveLength(1); const i = issue(s, 'outline-extrema'); expect(i.glyphs).toContain(a);
    const r = i.fixes[0].apply(s); expect(r.glyphs[a].contours).not.toBe(s.glyphs[a].contours); expect(strokesOf(r.glyphs[a])).toHaveLength(1);
  });
  it('under a headline style the drawings are fixed, and still fit their masters', async () => {
    await loadPathOps(); let p = await open(); const arch = (k) => [box(0, 600, 500, 80), pts([[100, 0], [100, 640], [170, 640], [170, 300 + k], [250, 470, false], [340, 300], [343, 0]])];
    [0x995, 0x996, 0x997, 0x998, 0x99A, 0x99C, 0x9A8, 0x9AE].forEach((cp, k) => { p = addGlyph(p, { name: `b${k}`, unicodes: [cp], advance: 500, contours: arch(k) }); }); p = bold(p);
    p.glyphs.forEach((g, i) => { if (/^b\d$/.test(g.name)) p = setMasterGlyph(p, i, 'Bold', { contours: g.contours.map(c => c.map(q => ({ ...q, x: Math.round(q.x * 1.1) }))), advance: 550 }); });
    const res = setHeadline(p, { style: 'none', amount: 20 }); const h = res.project || res; expect(h.glyphs.filter(g => g.meta?.headed).length).toBeGreaterThan(4);
    const found = checkProject(h).filter(i => i.outline && i.fixes && i.glyphs.some(g => h.glyphs[g].meta?.headed)); expect(found.map(i => i.outline)).toContain('straight');
    found.forEach((i) => { const q = i.fixes[0].apply(h); i.glyphs.forEach((g) => { expect(glyphMasterStatus(q, g).Bold).toBe('same'); expect(glyphMasterStatus(drawnOf(q), g).Bold).toBe('same'); expect(!!q.glyphs[g].meta?.headed).toBe(!!h.glyphs[g].meta?.headed); }); });
  });
  it('leaves a letter that would look different in another master', async () => {
    const flat = [pts([[0, 0], [0, 700], [150, 700, false], [300, 700], [300, 0]])]; const round = [pts([[0, 0], [0, 700], [150, 800, false], [300, 700], [300, 0]])];
    const { p, a } = await withA(flat, round); const i = issue(p, 'outline-flat'); const q = i.fixes[0].apply(p);
    expect(q.glyphs[a]).toBe(p.glyphs[a]); expect(glyphMasterStatus(q, a).Bold).toBe('same');
  });
});

describe('a button of Problems pressed twice', () => {
  it('adds the characters a script needs once', async () => {
    let p = await open(); for (let cp = 0x995; cp < 0x9B0; cp++) if (/\p{L}/u.test(String.fromCodePoint(cp))) p = addGlyph(p, { name: `l${cp}`, unicodes: [cp], advance: 500, contours: [box(50, 0, 300, 600)] });
    const { fixes: [fix] } = issue(p, 'missing-chars'); const q = fix.apply(p); expect(q.glyphs.length).toBeGreaterThan(p.glyphs.length); expect(fix.apply(q)).toBe(q);
  });
});

describe('height limits of a font with masters', () => {
  it('count every master, in Problems and under Metrics', async () => {
    const { p, a } = await withA([box(50, 0, 500, 700)], [box(50, -900, 500, 3000)]);
    const cut = (q) => checkProject(q).filter(i => ['win-clip', 'line-clip'].includes(i.id) && i.glyphs.includes(a)).map(i => i.id);
    expect(cut(p)).toEqual(['win-clip', 'line-clip']); expect(inkReach(p)).toEqual({ yMin: -900, yMax: 2100 });
    const q = fixAllProblems(p); expect(cut(q)).toEqual([]); expect(cut(masterFont(q, 'Bold'))).toEqual([]);
  });
});

describe('letters with a layer that is cut out, kept or left out of the font', () => {
  const area = (g) => Math.round(Math.abs(shippedContours(g).reduce((s, c) => s + signedArea(c), 0)));
  const layered = async (spec, contours) => { await loadPathOps(); const p = await open(); const a = at(p, 'A'); const q = setOutline(p, a, { contours }); return { a, p: { ...q, glyphs: q.glyphs.map((g, i) => (i === a ? addLayer(g, spec) : g)) } }; };
  const SPECS = [['cut', { mode: 'cut', contours: [box(100, 100, 100, 100)] }], ['kept', { mode: 'keep', contours: [box(100, 100, 100, 100)] }], ['left out', { out: false, contours: [box(100, 100, 100, 2000)] }]];
  it.each(SPECS)('%s: it is no overlap, and joining shapes leaves it as it is', async (_, spec) => {
    const { p, a } = await layered(spec, [box(50, 0, 300, 700)]); expect(inOneGo(findOverlaps(p))).not.toContain(a); const was = area(p.glyphs[a]);
    [removeOverlapsIn(p, [a]).project, runAction(p, actionById('overlaps'), {}, [a]).project].forEach((q) => { expect(area(q.glyphs[a])).toBe(was); expect(layersOf(q.glyphs[a]).filter(l => l.kind === 'ink')).toHaveLength(2); });
  });
  it.each(SPECS)('%s: the shapes under it are joined, and stay a layer', async (_, spec) => {
    const { p, a } = await layered(spec, [box(50, 0, 300, 700), box(50, 300, 600, 100)]); expect(inOneGo(findOverlaps(p))).toContain(a); const was = area(removeOverlapsIn(p, [a]).project.glyphs[a]);
    const q = removeOverlapsIn(p, [a]).project.glyphs[a]; expect(layersOf(q).filter(l => l.kind === 'ink').map(l => [l.n, l.mode, l.out])).toEqual([[1, 'add', true], [1, spec.mode || 'add', spec.out !== false]]);
    expect(was).toBe({ cut: 230000, keep: 10000 }[spec.mode] || 240000);
  });
  it.each(SPECS)('%s: Problems says nothing of it', async (_, spec) => {
    const { p, a } = await layered(spec, [box(50, 0, 300, 700)]); expect(checkProject(p).filter(i => ['win-clip', 'line-clip', 'direction'].includes(i.id) && i.glyphs.includes(a))).toEqual([]);
  });
});

describe('another shape of a letter', () => {
  it('begins as a full copy: its layers, the other masters and the places for marks', async () => {
    await loadPathOps(); const { p: made, a } = await withA([box(50, 0, 300, 700)]); let p = { ...made, glyphs: made.glyphs.map((g, i) => (i === a ? addLayer(g, { mode: 'cut', contours: [box(100, 100, 100, 100)] }) : g)) };
    p = { ...p, anchors: [{ id: 'top', name: 'top', feature: 'mark', kind: 'base', marks: { acute: [0, 700] }, bases: { A: [200, 720] } }] };
    const { project: q, made: [alt] } = addToSet(p, [a], 'ss01'); const [g, h] = [q.glyphs[a], q.glyphs[alt]];
    expect([h.name, h.unicodes]).toEqual(['A.ss01', []]); expect(shippedContours(h)).toEqual(shippedContours(g)); expect(h.meta.masters.Bold.contours).toEqual(g.meta.masters.Bold.contours);
    expect(q.anchors[0].bases['A.ss01']).toEqual([200, 720]); expect(setsOf(q)[0].items).toEqual([{ base: a, alt }]);
  });
  it('changes places with the usual one together with its places for marks', async () => {
    const p = { ...await open(), anchors: [{ id: 'top', name: 'top', feature: 'mark', kind: 'base', marks: { acute: [0, 700] }, bases: { A: [200, 720] } }] }; const a = at(p, 'A');
    let { project: q, made: [alt] } = addToSet(p, [a], 'ss01'); q = { ...q, anchors: q.anchors.map(c => ({ ...c, bases: { ...c.bases, 'A.ss01': [90, 500] }, own: { bases: ['A.ss01'] } })) }; q = setMeta(q, [alt], { curs: { exit: [1, 2] } });
    const s = swapShapes(q, a, alt); expect(s.anchors[0].bases).toEqual({ A: [90, 500], 'A.ss01': [200, 720] }); expect(s.anchors[0].own.bases).toEqual(['A']); expect(s.glyphs[a].meta.curs).toEqual({ exit: [1, 2] }); expect(s.glyphs[alt].meta?.curs).toBeUndefined();
  });
});
