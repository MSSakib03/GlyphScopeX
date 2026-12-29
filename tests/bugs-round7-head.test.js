// Headline styles as a function of the drawing: whatever is done under a style, the drawing takes it, As drawn brings
// exactly the drawing back, and conjuncts and other masters follow (6001, 6002); cuts of a part placed by hand (6003),
// marks in a leaning font (6004), sides and hand work in another master (6006, 6008). The letters are Kolmi's.
import fs from 'node:fs';
import { describe, it, expect, beforeAll } from 'vitest';
import * as opentype from 'opentype.js';
import { createFont, copyDrawingsFrom } from '../src/fontlab/engine/newFont.js';
import { openProject, inkBounds } from '../src/fontlab/engine/project.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { decompose, duplicateGlyphs, setOutline, setSpacing } from '../src/fontlab/engine/edits.js';
import { buildConjunct, inkOff, makeConjuncts, matchConjunct, resolveConjunct } from '../src/fontlab/engine/conjunctBuilder.js';
import { placeMarks, scriptsWithMarks } from '../src/fontlab/engine/anchors.js';
import { addMaster, glyphMasterStatus, masterAsProject, setMasterGlyph } from '../src/fontlab/engine/masters.js';
import { pushOut } from '../src/fontlab/engine/inkAxis.js';
import { setHeadline } from '../src/fontlab/engine/headline.js';
import { drawnOf, styleFrom } from '../src/fontlab/engine/headStyle.js';
import { makeStyle } from '../src/fontlab/engine/family.js';
import { addColorLayer } from '../src/fontlab/engine/color.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { editMaster } from '../src/studio/commands.js';
import { matchGlyph, masterFont, renameMaster, runInMasters } from '../src/studio/masterTools.js';
import { readGsx, writeGsx } from '../src/studio/gsxFile.js';

const parseCff = b => opentype.parse(b); const metrics = { ascender: 900, descender: -350, lineGap: 0, xHeight: 500, capHeight: 700 };
const at = (p, x) => p.glyphs.findIndex(g => !g.removed && (g.name === x || ([...x].length === 1 && g.unicodes.includes(x.codePointAt(0))) || g.meta?.conjunct?.text === x));
const step = (p, fn) => followAll(p, fn(p)); const styled = (p, [style, amount]) => step(p, q => setHeadline(q, { style, amount }).project); const plain = (p) => styled(p, ['plain']);
const STYLES = [['none'], ['broken', 5], ['wavy', 30], ['double', 30], ['weight', 60], ['weight', 160]];
const pts = (cs) => (cs || []).map(c => c.map(q => `${q.x} ${q.y} ${q.on ? 1 : 0}`));
const shapes = (p) => p.glyphs.map(g => [g.name, g.advance, pts(g.contours), Object.entries(g.meta?.masters || {}).map(([n, m]) => [n, m.advance, pts(m.contours)])]);
/** Glyphs of two projects that are drawn in another way, in any master (`by`: units that don't count; a point on a curve that needs none does not either). */
const others = (a, b, by = 0) => a.glyphs.flatMap((g, i) => {
  const h = b.glyphs[i]; const same = (x, y) => { x ||= []; y ||= []; if (x.flat().length !== y.flat().length) return inkOff(x, y) < 0.012; return x.length === y.length && x.every((c, k) => c.length === y[k].length && c.every((q, n) => Math.abs(q.x - y[k][n].x) <= by && Math.abs(q.y - y[k][n].y) <= by)); };
  return same(g.contours, h.contours) && g.advance === h.advance && Object.keys(g.meta?.masters || {}).every(n => same(g.meta.masters[n].contours, h.meta?.masters?.[n]?.contours)) ? [] : [g.meta?.conjunct?.text || g.name];
});
const foot = (l, by = 20) => q => setOutline(q, at(q, l), { contours: q.glyphs[at(q, l)].contours.map(c => c.map(z => (z.y < 150 ? { ...z, y: z.y - by } : z))) });
const move = (l) => q => setSpacing(q, at(q, l), { lsb: Math.round(inkBounds(q, at(q, l)).xMin) + 15 }); const inBold = (fn) => q => editMaster(q, 'Bold', fn).project;
const differs = (p) => p.glyphs.flatMap((g, i) => (Object.values(glyphMasterStatus(p, i)).includes('differs') ? [g.name] : []));
let one; let two;

beforeAll(async () => {
  await loadPathOps(); const b = fs.readFileSync('fonts/kolmi/dist/Kolmi-Regular.ttf'); const kolmi = await openProject(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), { parseCff });
  let p = await createFont({ family: 'T', metrics, cps: [...new Set([...'কতনপমসলঁু্'].map(c => c.codePointAt(0)))], opentype, parseCff }); p = makeConjuncts(p, ['ক্ত', 'ন্ত', 'স্প', 'ক্ল']).project; const d = copyDrawingsFrom(p, kolmi).project;
  p = step(p, q => ({ ...q, glyphs: q.glyphs.map((g, i) => (g.meta?.conjunct ? g : d.glyphs[i])) })); one = step(p, q => placeMarks(q, scriptsWithMarks(q)).project);
  two = step(step(one, q => addMaster(q, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }).project), q => q.glyphs.reduce((x, g, i) => (!g.contours?.length || g.meta?.conjunct ? x : setMasterGlyph(x, i, 'Bold', { contours: pushOut(g.contours, () => 12), advance: g.advance && g.advance + 24 })), q));
}, 60000);

describe('a style is a function of the drawing', () => {
  const EDITS = [['a foot', foot('ক')], ['a move', move('ন')], ['a foot in Bold', inBold(foot('ত'))], ['a conjunct moved by hand', q => setOutline(q, at(q, 'ক্ত'), { contours: q.glyphs[at(q, 'ক্ত')].contours.map(c => c.map(z => ({ ...z, x: z.x + 12 }))) })], ['a conjunct redrawn', foot('স্প', 9)]];
  it.each(STYLES)('%s %s: every master fits, and what is done under it reaches the drawing', async (...s) => {
    const on = styled(two, s); expect(others(on, two).length).toBeGreaterThan(8); expect(differs(on)).toEqual([]); expect(shapes(plain(on))).toEqual(shapes(two)); expect(shapes(drawnOf(on))).toEqual(shapes(two));
    const again = await readGsx(new File([writeGsx({ name: 'x', project: on })], 'x.gsx'), { parseCff }); expect(shapes(again)).toEqual(shapes(on)); expect(shapes(plain(again))).toEqual(shapes(two));
    EDITS.forEach(([name, fn]) => { const want = step(two, fn); const got = step(on, fn); expect([name, others(plain(got), want)]).toEqual([name, []]); expect([name, others(got, styled(want, s), 3)]).toEqual([name, []]); expect(differs(got)).toEqual([]); });
  }, 60000);
  it('another style starts from the drawing, also after a correction', () => { const p = step(styled(one, ['wavy', 30]), foot('ক')); const want = step(one, foot('ক')); STYLES.forEach(s => expect(shapes(styled(p, s))).toEqual(shapes(styled(want, s)))); });
  it('a point put in goes into the drawing; one of the wave pulled by hand stays out of it', () => {
    const on = styled(one, ['wavy', 30]); const i = at(on, 'ক'); const cs = on.glyphs[i].contours; const c = cs.findIndex(l => l.some((q, k) => q.on && l[(k + 1) % l.length].on && q.y < 300 && l[(k + 1) % l.length].y < 700)); const k = cs[c].findIndex((q, n, l) => q.on && l[(n + 1) % l.length].on && q.y < 300); const [a, b] = [cs[c][k], cs[c][(k + 1) % cs[c].length]];
    const more = step(on, q => setOutline(q, i, { contours: cs.map((l, n) => (n === c ? [...l.slice(0, k + 1), { x: Math.round((a.x + b.x) / 2) - 9, y: Math.round((a.y + b.y) / 2), on: true }, ...l.slice(k + 1)] : l)) })); const base = plain(more).glyphs[i].contours; expect(base.flat().length).toBe(one.glyphs[i].contours.flat().length + 1); expect(inkOff(base, one.glyphs[i].contours)).toBeLessThan(0.05);
    const top = Math.max(...cs.flat().filter(q => q.on).map(q => q.y)); const pulled = step(on, q => setOutline(q, i, { contours: cs.map(l => l.map(z => (z.on && z.y === top ? { ...z, y: z.y + 30 } : z))) })); expect(Math.max(...pulled.glyphs[i].contours.flat().filter(q => q.on).map(q => q.y))).toBe(top + 30); expect(shapes(plain(pulled))).toEqual(shapes(one));
    expect(others(plain(step(pulled, foot('ক'))), step(one, foot('ক')))).toEqual([]);
  });
  it('copies, new conjuncts, a new master, a tool on the whole font and a renamed master go on having the drawings', () => {
    const on = styled(one, ['wavy', 30]); const dup = plain(step(on, q => duplicateGlyphs(q, [at(q, 'ক')]))); expect(pts(dup.glyphs.at(-1).contours)).toEqual(pts(one.glyphs[at(one, 'ক')].contours));
    const made = step(on, q => makeConjuncts(q, ['প্ল']).project); expect(made.glyphs[at(made, 'প্ল')].meta.headed.style).toBe('wavy'); expect(shapes(plain(made))).toEqual(shapes(step(one, q => makeConjuncts(q, ['প্ল']).project)));
    const grown = step(on, q => addMaster(q, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 }, source: masterFont(two, 'Bold') }).project); expect(differs(grown)).toEqual([]); expect(others(plain(grown), two)).toEqual([]);
    const all = one.glyphs.flatMap((g, i) => (g.contours?.length ? [i] : [])); const small = (q) => runInMasters(q, [{ id: 'scale', settings: { x: 90, y: 90 } }], all).project; expect(others(plain(step(on, small)), step(one, small), 1)).toEqual([]);
    const named = step(styled(two, ['none']), q => renameMaster(q, 'Bold', 'Heavy')); expect(shapes(plain(named)).map(l => l[2])).toEqual(shapes(two).map(l => l[2])); expect(differs(plain(named))).toEqual([]); const drawnIn = (q, n) => masterAsProject(q, n).glyphs.map(g => pts(g.contours)); expect(drawnIn(plain(named), 'Heavy')).toEqual(drawnIn(two, 'Bold'));
  });
  it('a letter that an older version left the wave in gets its drawing back', () => {
    const on = styled(one, ['wavy', 30]); const i = at(on, 'ক'); const baked = foot('ক')(on); expect(baked.glyphs[i].meta.headed).toBe(on.glyphs[i].meta.headed); // (saved without the drawing following)
    expect(followAll(baked, { ...baked, glyphs: baked.glyphs.slice() }).glyphs[i].contours).toBe(baked.glyphs[i].contours); expect(others(plain(baked), step(one, foot('ক')))).toEqual([]);
  });
  it('colour layers show the style and lose it again; a Bold and an Italic made under a style have it from their own headline', async () => {
    const lay = step(one, q => addColorLayer(q, at(q, 'ক')).project); const on = styled(lay, ['none']); expect(pts(on.glyphs.at(-1).contours)).toEqual(pts(on.glyphs[at(on, 'ক')].contours)); expect(shapes(plain(on))).toEqual(shapes(lay));
    for (const style of [{ weight: 700, italic: false }, { weight: 400, italic: true, angle: 10 }]) {
      const [a, b] = [(await styleFrom(styled(one, ['wavy', 30]), p => makeStyle(p, style))).project, (await styleFrom(one, p => makeStyle(p, style))).project]; expect(shapes(plain(a))).toEqual(shapes(b)); expect(others(a, styled(b, ['wavy', 30]))).toEqual([]); expect(others(step(a, foot('ন', 10)), styled(step(b, foot('ন', 10)), ['wavy', 30]), 3)).toEqual([]);
    }
  }, 30000);
  it('a letter that a tool takes off the headline is as drawn in every master, so it goes on fitting', () => {
    const small = (q) => runInMasters(q, [{ id: 'scale', settings: { x: 90, y: 90 } }], [at(q, 'ক')]).project; const want = step(two, small); expect(differs(want)).toEqual([]);
    STYLES.forEach((s) => { const got = step(styled(two, s), small); expect([s, differs(got)]).toEqual([s, []]); expect([s, others(plain(got), want)]).toEqual([s, []]); });
  }, 30000);
  it('a glyph of parts that is drawn out under a style has a drawing', () => {
    const parts = step(one, (q) => { const n = duplicateGlyphs(q, [at(q, 'ক')]); const i = n.glyphs.length - 1; return { ...n, glyphs: n.glyphs.map((g, k) => (k === i ? { ...g, contours: [], components: [{ glyph: at(q, 'ক'), a: 1, b: 0, c: 0, d: 1, dx: 0, dy: 0 }] } : g)) }; });
    expect(pts(plain(step(styled(parts, ['wavy', 30]), q => decompose(q, q.glyphs.length - 1))).glyphs.at(-1).contours)).toEqual(pts(one.glyphs[at(one, 'ক')].contours));
  });
});

describe('conjuncts', () => {
  const byHand = (p, flags = true) => step(p, (q) => { const i = at(q, 'ন্ত'); const c = q.glyphs[i].meta.conjunct; const parts = resolveConjunct(q, c).items.map(x => (flags ? x.part : { ...x.part, crop: { ...x.part.crop, auto: undefined } })); return buildConjunct(q, i, { ...c, auto: false, parts: parts.map((x, k) => (k ? { ...x, x: x.x + 6 } : x)) }); });
  const wide = (p) => p.glyphs[at(p, 'ন্ত')].advance;
  const thicker = (q) => ['ত', 'ন'].reduce((y, c) => { const cs = y.glyphs[at(y, c)].contours; const top = Math.max(...cs.flat().map(v => v.y)); return setOutline(y, at(y, c), { contours: cs.map(k => k.map(v => (v.y < top - 1 && v.y > top - 75 ? { ...v, y: v.y - 16 } : v))) }); }, q);
  it('the headline cut from a part placed by hand follows the letter, in a project from before too (6003)', () => {
    [true, false].forEach((flags) => { const p = byHand(one, flags); expect(Math.abs(wide(step(p, thicker)) - wide(p))).toBeLessThan(12); });
    const bold = masterFont(byHand(two, false), 'Bold'); expect(Math.abs(wide(step(bold, foot('ন', 10))) - wide(bold))).toBeLessThan(12);
    const set = byHand(one); const i = at(set, 'ন্ত'); const c = set.glyphs[i].meta.conjunct; const own = buildConjunct(set, i, { ...c, parts: c.parts.map((x, k) => (k ? { ...x, crop: { t: 0.3, r: 0, b: 0, l: 0 } } : x)) }); expect(step(own, thicker).glyphs[i].meta.conjunct.parts[1].crop).toEqual({ t: 0.3, r: 0, b: 0, l: 0 });
  });
  it('sides set in Regular stay out of Bold for good (6006)', () => {
    const i = at(two, 'ক্ত'); const p = step(two, q => setSpacing(q, i, { lsb: 10, rsb: 20 })); const bold = (q) => q.glyphs[i].meta.masters.Bold.advance; expect(bold(p)).toBe(bold(two)); const q = step(p, inBold(foot('ক', 1))); expect(Math.abs(bold(q) - bold(two))).toBeLessThan(5); expect(Math.abs(bold(step(p, foot('ক', 1))) - bold(two))).toBeLessThan(5);
  });
  it('Match points leaves a retouched drawing alone (6008)', () => {
    const i = at(two, 'ক্ত'); const { Bold } = two.glyphs[i].meta.masters; const off = (by) => { const cs = Bold.contours.map(c => c.map(z => (z.y < 60 ? { ...z, y: z.y - by } : z))); return { ...two, glyphs: two.glyphs.map((g, k) => (k === i ? { ...g, meta: { ...g.meta, masters: { Bold: { ...Bold, contours: [...cs.map(c => [...c.slice(0, 1), { ...c[0], x: c[0].x + 1 }, ...c.slice(1)])] } } } } : g)) }; };
    expect(matchConjunct(off(0), i, 'Bold').ok).toBe(true); expect(matchConjunct(off(70), i, 'Bold').ok).toBe(false); const kept = matchGlyph(off(70), i, 'Bold'); expect(Math.min(...kept.project.glyphs[i].meta.masters.Bold.contours.flat().map(q => q.y))).toBe(Math.min(...off(70).glyphs[i].meta.masters.Bold.contours.flat().map(q => q.y)));
  });
});

it('in an Italic a corrected letter keeps its signs where the others have them (6004)', async () => {
  const { project: p } = await makeStyle(one, { weight: 400, italic: true, angle: 10 }); const q = step(p, foot('ন', 10)); const seat = (x, n) => x.anchors.filter(c => c.bases[p.glyphs[at(p, n)].name]).map(c => c.bases[p.glyphs[at(p, n)].name]);
  seat(q, 'ন').forEach(([x, y], k) => { const [a, b] = seat(p, 'ন')[k]; expect(Math.abs(x - a)).toBeLessThan(6); expect(Math.abs(y - b)).toBeLessThan(12); });
  const fresh = placeMarks({ ...p, anchors: [] }, scriptsWithMarks(p)).project; fresh.anchors.forEach(c => { const old = p.anchors.find(x => x.id === c.id); Object.entries(c.bases).forEach(([n, [x]]) => { const m = Object.keys(c.marks)[0]; expect(Math.abs(x - c.marks[m][0] - (old.bases[n][0] - old.marks[m][0]))).toBeLessThan(25); }); });
});
