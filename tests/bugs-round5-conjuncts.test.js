// Conjuncts with other masters, the places of Bangla marks and what the pages say of drafts (round 5, 4001–4012).
// The letters are Kolmi's; the heavier master has the same points, moved out.
import fs from 'node:fs';
import { describe, it, expect, beforeAll } from 'vitest';
import * as opentype from 'opentype.js';
import { createFont, copyDrawingsFrom, metricsOf } from '../src/fontlab/engine/newFont.js';
import { openProject, inkBounds, resolveContours } from '../src/fontlab/engine/project.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { setOutline, addGlyph, setSpacing } from '../src/fontlab/engine/edits.js';
import { makeConjuncts, composeConjunct, draftConjuncts, hasOwnShape, strokeWeight } from '../src/fontlab/engine/conjunctBuilder.js';
import { BANGLA_CONJUNCTS, makeClusterForms } from '../src/fontlab/engine/conjuncts.js';
import { COMMON_BANGLA_CONJUNCTS } from '../src/fontlab/engine/ligature.js';
import { placeMarks, scriptsWithMarks, markReach } from '../src/fontlab/engine/anchors.js';
import { addMaster, buildFromMasters, glyphMasterStatus, interpolateGlyph, masterAsProject, removeMaster, setMasterGlyph } from '../src/fontlab/engine/masters.js';
import { carry } from '../src/fontlab/engine/carry.js';
import { pushOut } from '../src/fontlab/engine/inkAxis.js';
import { headlineBand, headlineIn, setHeadline } from '../src/fontlab/engine/headline.js';
import { inkSpans } from '../src/fontlab/engine/stems.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { checkProject } from '../src/fontlab/engine/health.js';
import { buildFontFile } from '../src/fontlab/labExport.js';
import { getHarfBuzz } from '../src/utils/hb.js';
import { targetSet } from '../src/studio/glyphSets.js';
import { runInMasters, masterFont, renameMaster } from '../src/studio/masterTools.js';
import { editMaster } from '../src/studio/commands.js';
import { readGsx, writeGsx } from '../src/studio/gsxFile.js';

const parseCff = b => opentype.parse(b);
const LETTER = { 'uni09B0.reph': 'reph', 'uni09B0.below': 'raphala', 'uni09AF.post': 'yaphala' };
const at = (p, x) => p.glyphs.findIndex(g => !g.removed && (g.name === x || ([...x].length === 1 && g.unicodes.includes(x.codePointAt(0)))));
let kolmi; let hb; let font; let two;
const bangla = (seeds) => {
  let p = blank; p = makeConjuncts(p, seeds.split(/\s+/)).project; p = makeClusterForms(p, 'Beng', { essential: true }).project; p = placeMarks(p, scriptsWithMarks(p)).project;
  const drawn = copyDrawingsFrom(p, kolmi).project;
  return followAll(p, { ...p, glyphs: p.glyphs.map((g, i) => { const own = kolmi.glyphs[at(kolmi, LETTER[g.name] || '')]; return LETTER[g.name] ? { ...g, contours: own.contours, components: [], advance: own.advance, edited: true } : g.meta?.conjunct ? g : drawn.glyphs[i]; }) });
};
let blank;
const BOLD = { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } };
const SLANTED = { name: 'Slanted', location: { slnt: -12 }, axis: { tag: 'slnt', name: 'Slant', default: 0 } };
const heavier = (p, name = 'Bold', d = 14) => followAll(p, p.glyphs.reduce((q, g, i) => (g.removed || !g.contours?.length || g.meta?.conjunct ? q : setMasterGlyph(q, i, name, { contours: pushOut(g.contours, () => d), advance: g.advance && g.advance + 2 * d })), p));
const joins = (p) => p.glyphs.flatMap((g, i) => (g.meta?.conjunct && !g.removed ? [i] : []));
const all = (p) => p.glyphs.flatMap((g, i) => (g.removed ? [] : [i]));
const textOf = (p, i) => p.glyphs[i].meta.conjunct.text;
const mainOf = (g) => JSON.stringify([g.contours, g.advance]); const thereOf = (name) => (g) => JSON.stringify(g.meta.masters?.[name]);
const changed = (a, b, get) => joins(a).filter(i => get(a.glyphs[i]) !== get(b.glyphs[i]));
const slant = [{ id: 'slant', settings: { angle: 12 } }]; const inView = (p, name, steps) => followAll(p, editMaster(p, name, mp => runInMasters(mp, steps, all(p), p).project).project);
const nudge = (cs, d = 4) => cs.map((c, k) => c.map((q, i) => (!k && i === 3 ? { ...q, x: q.x + d } : q)));

beforeAll(async () => {
  await loadPathOps(); hb = await getHarfBuzz(); const b = fs.readFileSync('fonts/kolmi/dist/Kolmi-Regular.ttf');
  kolmi = await openProject(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), { parseCff });
  blank = await createFont({ family: 'T', metrics: { ascender: 900, descender: -350, lineGap: 0, xHeight: 500, capHeight: 700 }, cps: targetSet('lang:bn').cps, opentype, parseCff });
  font = bangla(COMMON_BANGLA_CONJUNCTS); two = heavier(followAll(font, addMaster(font, BOLD).project));
}, 120000);

describe('every conjunct in every master', () => {
  /** Each master fits the main one, and keeps the thickness its own headline has. */
  const sound = (p, names, tag) => {
    const bad = joins(p).filter(i => names.some(n => glyphMasterStatus(p, i)[n] !== 'same')).map(i => textOf(p, i)); expect(bad, `${tag}: do not fit`).toEqual([]);
    const thick = (cs, band) => { const h = headlineIn(cs, band); if (!h) return null; const mid = (band.lo + band.hi) / 2; const l = h.free.flatMap(([a, b]) => [1, 2, 3, 4, 5].map(k => inkSpans(cs, 'y', a + ((b - a) * k) / 6).find(([x, y]) => x <= mid && y >= mid)).filter(Boolean).map(([x, y]) => y - x)).sort((x, y) => x - y); return l[l.length >> 1]; };
    const main = headlineBand(p); names.filter(n => n !== 'Slanted').forEach((n) => {
      const there = masterAsProject(p, n); const band = headlineBand(there); const off = joins(p).filter((i) => { const a = thick(p.glyphs[i].contours, main); const b = thick(there.glyphs[i].contours, band); return a && b && Math.abs(a - main.thick) <= 3 && Math.abs(b - band.thick) > 8; }).map(i => textOf(p, i));
      // (in a few heavy ones another stroke touches the headline, and the two are measured as one)
      expect(off.length, `${tag} ${n}: headline ${off.join(' ')}`).toBeLessThanOrEqual(8);
    });
  };
  it('149 of them: adding, drawing, slanting and removing a master leave the others as they are (4008, 4009, 4010, 4012)', () => {
    expect(joins(font)).toHaveLength(149); const added = followAll(font, addMaster(font, BOLD).project);
    expect(changed(font, added, mainOf)).toEqual([]); expect(changed(font, two, mainOf)).toEqual([]); sound(two, ['Bold'], 'two masters');
    joins(two).forEach((i) => { const [a, b] = [two.glyphs[i].contours, two.glyphs[i].meta.masters.Bold.contours].map(strokeWeight); expect(b, textOf(two, i)).toBeGreaterThan(a * 1.12); });
    const three = inView(followAll(two, addMaster(two, SLANTED).project), 'Slanted', slant);
    expect(changed(two, three, mainOf)).toEqual([]); expect(changed(two, three, thereOf('Bold'))).toEqual([]); sound(three, ['Bold', 'Slanted'], 'three masters');
    const back = followAll(three, removeMaster(three, 'Slanted')); expect(changed(two, back, mainOf)).toEqual([]); expect(changed(two, back, thereOf('Bold'))).toEqual([]);
  }, 120000);
  it('280 of them', () => {
    const p = bangla(BANGLA_CONJUNCTS.join(' ')); expect(joins(p)).toHaveLength(280); const q = heavier(followAll(p, addMaster(p, BOLD).project), 'Bold', 20); expect(changed(p, q, mainOf)).toEqual([]); sound(q, ['Bold'], '280');
    const r = inView(followAll(q, addMaster(q, SLANTED).project), 'Slanted', slant); expect(changed(q, r, mainOf)).toEqual([]); expect(changed(q, r, thereOf('Bold'))).toEqual([]); sound(r, ['Bold', 'Slanted'], '280 slanted');
  }, 180000);
  it('slanting Regular and then Bold leaves Regular alone the second time (4010)', () => {
    const one = followAll(two, runInMasters(two, slant, all(two)).project); const both = inView(one, 'Bold', slant); expect(changed(one, both, mainOf)).toEqual([]);
    const x = joins(both).find(i => textOf(both, i) === 'ন্ন'); const stem = (cs, y) => inkSpans(cs, 'x', y).at(-1)[1]; const b = both.glyphs[x].meta.masters.Bold.contours; expect(Math.atan((stem(b, 200) - stem(b, 60)) / 140) * 180 / Math.PI).toBeCloseTo(12, -1);
  }, 60000);
});

describe('what follows and what stays', () => {
  const ka = () => at(two, 'ক'); const uses = (ch) => joins(two).filter(i => textOf(two, i).includes(ch));
  it('a letter changed in one master changes its conjuncts there only', () => {
    const own = two.glyphs[ka()].meta.masters.Bold; const p = followAll(two, setMasterGlyph(two, ka(), 'Bold', { ...own, contours: nudge(own.contours, 8) }));
    expect(changed(two, p, mainOf)).toEqual([]); const did = changed(two, p, thereOf('Bold')); expect(did.length).toBeGreaterThan(5); did.forEach(i => expect(uses('ক')).toContain(i));
    const q = followAll(two, setOutline(two, ka(), { contours: nudge(two.glyphs[ka()].contours, 2) })); expect(changed(two, q, mainOf).length).toBeGreaterThan(5); expect(joins(q).every(i => interpolateGlyph(q, i, { wght: 550 }))).toBe(true);
  });
  it('a conjunct drawn by hand in Bold is not built again, under another name of the master too', () => {
    const i = uses('ক')[0]; const own = two.glyphs[i].meta.masters.Bold; const mine = { ...own, contours: nudge(own.contours, 60) };
    let p = followAll(two, setMasterGlyph(two, i, 'Bold', mine)); expect(p.glyphs[i].meta.conjunct.masters).toEqual({ Bold: { hand: true } }); expect(p.glyphs[i].meta.conjunct.live).toBe(true);
    p = followAll(p, renameMaster(p, 'Bold', 'Heavy')); const letter = p.glyphs[ka()].meta.masters.Heavy; p = followAll(p, setMasterGlyph(p, ka(), 'Heavy', { ...letter, contours: nudge(letter.contours, 9) })); expect(p.glyphs[i].meta.masters.Heavy.contours).toEqual(mine.contours);
    p = followAll(p, removeMaster(p, 'Heavy')); expect(p.glyphs[i].meta.conjunct.masters).toBeUndefined();
  });
  it('side bearings set in Bold stay there and in Bold only', () => {
    const i = uses('ক')[0]; const b = inkBounds(masterAsProject(two, 'Bold'), i); let p = followAll(two, editMaster(two, 'Bold', mp => setSpacing(mp, i, { lsb: Math.round(b.xMin) + 31 })).project); expect(p.glyphs[i].meta.conjunct.masters.Bold.lsb).toBe(Math.round(b.xMin) + 31);
    const own = p.glyphs[ka()].meta.masters.Bold; p = followAll(p, setMasterGlyph(p, ka(), 'Bold', { ...own, contours: nudge(own.contours, 7) })); expect(Math.round(inkBounds(masterAsProject(p, 'Bold'), i).xMin)).toBe(Math.round(b.xMin) + 31); expect(mainOf(p.glyphs[i])).toBe(mainOf(two.glyphs[i]));
  });
  it('a drawing that comes with a master stays; one that is what would be built takes the points of the main one', () => {
    const source = removeMaster(masterAsProject(two, 'Bold'), 'Bold'); const i = uses('ক')[0]; const j = uses('ক')[1]; const mine = [pushOut(font.glyphs[at(font, 'গ')].contours, () => 9)][0];
    const alone = { ...source, glyphs: source.glyphs.map((g, k) => (k === i ? { ...g, contours: mine } : k === j ? { ...g, contours: composeConjunct(source, g.meta.conjunct, { own: k }).contours } : g)) };
    const p = followAll(font, addMaster(font, { ...BOLD, source: alone }).project); expect(p.glyphs[i].meta.conjunct.masters?.Bold).toEqual({ hand: true }); expect(p.glyphs[i].meta.masters.Bold.contours).toHaveLength(mine.length);
    expect(p.glyphs[j].meta.conjunct.masters).toBeUndefined(); expect(glyphMasterStatus(p, j).Bold).toBe('same');
  });
  it('a headline style is given to Bold too and taken off again there, and saving keeps all of it', async () => {
    const p = followAll(two, setHeadline(two, { style: 'none' }).project); expect(changed(two, p, thereOf('Bold'))).toEqual(changed(two, p, mainOf)); const back = followAll(p, setHeadline(p, { style: 'plain' }).project); expect(changed(two, back, thereOf('Bold'))).toEqual([]); expect(changed(two, back, mainOf)).toEqual([]);
    const s = await readGsx(new File([writeGsx({ name: 'x', project: two })], 'x.gsx'), { parseCff }); expect(changed(two, s, mainOf)).toEqual([]); expect(followAll(s, { ...s, glyphs: s.glyphs.slice() }).glyphs).toEqual(s.glyphs);
  });
  it('an outline carried between equal letters is the same outline', () => {
    const cs = font.glyphs[joins(font)[0]].contours; expect(carry(cs, [{ from: cs, to: cs }])).toBe(cs); const moved = cs.map(c => c.map(q => ({ ...q, x: q.x + 25, y: q.y - 10 }))); expect(carry(cs, [{ from: cs, to: moved }])).toEqual(moved);
  });
});

it('actions on a glyph built from a part are done in every master (4011)', () => {
  let p = setOutline(blank, at(blank, 'ক'), { contours: [[{ x: 0, y: 0, on: true }, { x: 0, y: 500, on: true }, { x: 400, y: 500, on: true }, { x: 400, y: 0, on: true }]] }); const a = at(p, 'ক');
  p = addGlyph(p, { name: 'built', advance: 500, components: [{ glyph: a, a: 1, b: 0, c: 0, d: 1, dx: 20, dy: 0 }] }); const c = p.glyphs.length - 1; p = addMaster(p, BOLD).project;
  p = setMasterGlyph(p, a, 'Bold', { contours: p.glyphs[a].contours.map(k => k.map(q => ({ ...q, x: q.x * 1.5 }))), advance: 700 });
  const res = runInMasters(p, [{ id: 'round', settings: { radius: 20 } }], [a, c]); expect(res.also).toEqual(['Bold']); expect(res.lost).toEqual([]);
  [a, c].forEach((i) => { expect(glyphMasterStatus(res.project, i).Bold).toBe('same'); expect(resolveContours(masterAsProject(res.project, 'Bold'), i).flat()).toHaveLength(resolveContours(res.project, i).flat().length); });
});

describe('where Bangla marks stand', () => {
  const shaped = (buffer, p, text, axes = null) => { const f = new hb.Font(new hb.Face(new hb.Blob(buffer))); if (axes) f.setVariations(axes.map(a => new hb.Variation(a.tag, a.value))); const b = new hb.Buffer(); b.addText(text); b.guessSegmentProperties(); hb.shape(f, b); const pos = b.getGlyphPositions(); let x = 0; return b.getGlyphInfos().map(({ codepoint: gid }, k) => { const g = { gid, name: p.glyphs[gid].name, x: x + pos[k].xOffset, y: pos[k].yOffset }; x += pos[k].xAdvance; const i = inkBounds(p, gid); return { ...g, ink: i && { xMin: i.xMin + g.x, xMax: i.xMax + g.x, yMin: i.yMin + g.y, yMax: i.yMax + g.y } }; }); };
  /** The ink of a shaped glyph on a line across or down. */
  const spans = (p, g, axis, v) => inkSpans(resolveContours(p, g.gid), axis, v - (axis === 'x' ? g.y : g.x)).map(s => s.map(q => q + (axis === 'x' ? g.x : g.y)));
  const check = (p, buffer) => {
    'পগবমনক'.split('').forEach((c) => { // the ra-phala runs into the stem (4004)
      const [on, ra] = shaped(buffer, p, `${c}\u09CDর`); expect(ra.name).toBe('uni09B0.below'); const y = (on.ink.yMin + ra.ink.yMax) / 2; expect(ra.ink.yMax, c).toBeGreaterThan(on.ink.yMin + 15); const a = spans(p, on, 'x', y); const b = spans(p, ra, 'x', y); expect(a.some(([s, e]) => b.some(([t, f]) => Math.min(e, f) - Math.max(s, t) > 25)), `${c} meets its ra-phala`).toBe(true);
    });
    ['কর\u09CDমী', 'প\u09CDরার\u09CDথী', 'কর\u09CDণৌ'].forEach((w) => { const l = shaped(buffer, p, w); expect(l.some(g => g.name === 'uni09B0.reph'), w).toBe(false); expect(l.filter(g => /^uni09(C0|D7)\.reph$/.test(g.name)), w).toHaveLength(1); }); // (4003)
    ['সি\u0981', 'পি\u0981', 'বি\u0981'].forEach((w) => { const l = shaped(buffer, p, w); const arch = l[0]; const moon = l.find(g => g.name === 'uni0981.high'); expect(moon, w).toBeDefined(); for (let x = moon.ink.xMin; x < moon.ink.xMax; x += 12) spans(p, arch, 'y', x).forEach(([, top]) => expect(top, w).toBeLessThan(moon.ink.yMin)); }); // (4005)
    expect(shaped(buffer, p, 'চা\u0981').some(g => g.name === 'uni0981')).toBe(true);
  };
  it('the reph, the ra-phala and the chandrabindu, in Regular and in Bold (4003, 4004, 4005)', async () => {
    check(font, await buildFontFile(font)); const bold = masterFont(two, 'Bold'); check(bold, await buildFontFile(bold));
    const ii = at(two, 'uni09C0.reph'); expect(two.glyphs[ii].meta.masters.Bold.parts).toHaveLength(2); expect(glyphMasterStatus(two, ii).Bold).toBe('same');
  }, 60000);
  it('the places vary with the masters in a variable font', async () => {
    const { project } = buildFromMasters(two); const vf = await buildFontFile(project); const bold = masterFont(two, 'Bold'); const own = await buildFontFile(bold);
    ['প\u09CDর', 'সি\u0981', 'র\u09CDক'].forEach((w) => { const a = shaped(vf, bold, w, [{ tag: 'wght', value: 700 }]); const b = shaped(own, bold, w); a.forEach((g, i) => { expect(Math.abs(g.y - b[i].y), w).toBeLessThanOrEqual(1); expect(Math.abs(g.x - b[i].x), w).toBeLessThanOrEqual(1); }); });
  }, 60000);
  it('a place moved in the view of Bold moves as much in every master, and one moved by hand stays', () => {
    const id = font.anchors.find(c => c.auto.place === 'phala').id; const n = 'uni09AA'; const of = (p) => p.anchors.find(c => c.id === id).bases[n]; const there = of(masterAsProject(two, 'Bold')); const was = of(two); expect(there).not.toEqual(was);
    const p = editMaster(two, 'Bold', mp => ({ ...mp, anchors: mp.anchors.map(c => (c.id === id ? { ...c, bases: { ...c.bases, [n]: [there[0] + 10, there[1] - 5] }, own: { bases: [n] } } : c)) })).project;
    expect(of(p)).toEqual([was[0] + 10, was[1] - 5]); p.anchors.filter(c => c.id !== id).forEach((c, k) => expect(c).toBe(two.anchors.filter(x => x.id !== id)[k])); const q = followAll(p, setOutline(p, at(p, 'প'), { contours: nudge(p.glyphs[at(p, 'প')].contours) })); expect(of(q)).toEqual([was[0] + 10, was[1] - 5]);
  });
  it('a project from before keeps its marks where they were until the places are worked out again', () => {
    const old = { ...font, anchors: font.anchors.filter(c => !c.auto.place).map(c => (/below-base/.test(c.id) ? { ...c, marks: { ...c.marks, 'uni09B0.below': [-100, 34] } } : c)), rules: font.rules.filter(r => r.kind !== 'ctx' && !/^uni09(C0|D7)\.reph$/.test(r.output)), glyphs: font.glyphs.filter(g => !/\.high$|^uni09(C0|D7)\.reph$/.test(g.name)) };
    const q = followAll(old, setOutline(old, at(old, 'uni09B0.below'), { contours: nudge(old.glyphs[at(old, 'uni09B0.below')].contours) })); expect(q.anchors.some(c => c.auto.place)).toBe(false); expect(q.glyphs).toHaveLength(old.glyphs.length); expect(q.anchors.find(c => /below-base/.test(c.id)).marks['uni09B0.below']).toBeDefined();
    const r = placeMarks(q, ['Beng']).project; expect(r.anchors.filter(c => c.auto.place)).toHaveLength(3); expect(r.anchors.find(c => /below-base/.test(c.id)).marks['uni09B0.below']).toBeUndefined();
  });
});

describe('what the pages go by', () => {
  it('Kolmi has room for its own words, and its TTF is checked like its project (4001, 4002)', async () => {
    const p = await readGsx({ text: async () => fs.readFileSync('fonts/kolmi/dist/Kolmi.gsx', 'utf8') }, { parseCff }); [p, kolmi].forEach((f) => { expect(checkProject(f).filter(i => i.severity !== 'info').map(i => [i.id, i.severity])).toEqual([['line-clip', 'warning']]); expect([f.hhea.ascender, f.hhea.descender, f.os2.sTypoAscender, f.os2.sTypoDescender, f.os2.usWinAscent, f.os2.usWinDescent]).toEqual([1026, -335, 1026, -335, 1056, 587]); }); // (the height of the line is its maker's choice)
    const low = (f) => ({ ...f, os2: { ...f.os2, usWinAscent: 1036, usWinDescent: 345 } }); const reach = [p, kolmi].map(f => checkProject(low(f)).find(i => i.id === 'win-clip')?.fixes[0].label); expect(reach[0]).toBeDefined(); expect(reach[1]).toBe(reach[0]);
    expect(Math.min(...markReach(kolmi, i => inkBounds(kolmi, i)).map(m => m.yMin))).toBeLessThan(-460);
  });
  it('conjuncts with a shape of their own are drafts until they are placed, drawn or said to be right (4006)', () => {
    ['ক্ষ', 'জ্ঞ', 'ঞ্চ', 'হ্ম', 'ক্ষ্ম', 'ন্ত্র', 'ত্ত্ব'].forEach(t => expect(hasOwnShape(t), t).toBe(true)); ['ন্ন', 'ল্ল', 'ক্ব', 'ম্প', 'স্ক', 'ক্য'].forEach(t => expect(hasOwnShape(t), t).toBe(false));
    const list = draftConjuncts(font); expect(list.length).toBeGreaterThan(20); const { gid } = list[0]; const having = (patch) => draftConjuncts({ ...font, glyphs: font.glyphs.map((g, i) => (i === gid ? { ...g, meta: { ...g.meta, conjunct: { ...g.meta.conjunct, ...patch } } } : g)) }).length;
    [{ ok: true }, { live: false }, { auto: false }].forEach(x => expect(having(x)).toBe(list.length - 1)); expect(checkProject(font, { madeHere: true }).some(i => /draft/i.test(i.title))).toBe(false);
  });
  it('a font started from another takes the headline of its letters (4007)', () => {
    expect(metricsOf(kolmi).headline).toBeCloseTo(620, -1); expect(metricsOf(blank).headline).toBeUndefined();
  });
});
