import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject, compileProject } from '../src/fontlab/engine/project.js';
import { transformGlyphs, setOS2, addGlyph } from '../src/fontlab/engine/edits.js';
import { buildVariable, guessDesignSpace } from '../src/fontlab/engine/variable.js';
import { writeLayout, readLayout } from '../src/fontlab/engine/layoutMerge.js';
import { Writer } from '../src/fontlab/engine/binary.js';
import { matchMasters } from '../src/fontlab/engine/matchmaker.js';
import { getHarfBuzz } from '../src/utils/hb.js';

// A contextual adjustment, a single one, a join: a variable font moves them from style to style as the masters do.
const open = (b) => openProject(b, { parseCff: (x) => opentype.parse(x) });
const sq = (x0, y0, x1, y1) => [[{ x: x0, y: y0, on: true }, { x: x0, y: y1, on: true }, { x: x1, y: y1, on: true }, { x: x1, y: y0, on: true }]];
const shape = async (buffer, text, wght) => {
  const hb = await getHarfBuzz(); const font = new hb.Font(new hb.Face(new hb.Blob(buffer)));
  if (wght) font.setVariations([new hb.Variation('wght', wght)]);
  const buf = new hb.Buffer(); buf.addText(text); buf.guessSegmentProperties(); hb.shape(font, buf, [new hb.Feature('cpsp', 1)]);
  return buf.getGlyphPositions().map(p => [p.xAdvance, p.xOffset, p.yOffset]);
};

const cov = (w, at, gids) => { w.setU16(at, w.pos); w.u16(1).u16(gids.length); gids.forEach(g => w.u16(g)); };
const single = (list) => { const w = new Writer(64); const s = [...list].sort((a, b) => a[0] - b[0]); w.u16(2).u16(0).u16(5).u16(s.length); s.forEach(([, x, adv]) => w.i16(x).i16(adv)); cov(w, 2, s.map(x => x[0])); return { type: 1, subtables: [w.toBytes()] }; };
/** Pairs by class: every glyph of `ls` before every one of `rs`. */
const classPairs = (ls, rs, value) => {
  const w = new Writer(64); w.u16(2).u16(0).u16(4).u16(0).u16(0).u16(0).u16(1).u16(2).i16(0).i16(value); cov(w, 2, ls);
  w.setU16(8, w.pos); w.u16(2).u16(0); w.setU16(10, w.pos); w.u16(2).u16(rs.length); rs.forEach(g => w.u16(g).u16(g).u16(1)); return { type: 2, subtables: [w.toBytes()] };
};
const chain3 = (before, input, after, calls) => {
  const w = new Writer(64); w.u16(3); const fix = [];
  [before, input, after].forEach((list) => { w.u16(list.length); list.forEach((gids) => { fix.push([w.pos, gids]); w.u16(0); }); });
  w.u16(calls.length); calls.forEach(([i, l]) => w.u16(i).u16(l)); fix.forEach(([at, gids]) => cov(w, at, gids)); return w.toBytes();
};
/** Rules by class (format 2 of a plain context): `first` then `next`. */
const context2 = (first, next, calls) => {
  const w = new Writer(64); w.u16(2).u16(0).u16(0).u16(2).u16(0).u16(0); cov(w, 2, first); w.setU16(4, w.pos); w.u16(2).u16(next.length); [...next].sort((a, b) => a - b).forEach(g => w.u16(g).u16(g).u16(1));
  const set = w.pos; w.setU16(8, set); w.u16(1).u16(4).u16(2).u16(calls.length).u16(1); calls.forEach(([i, l]) => w.u16(i).u16(l)); return w.toBytes();
};
const cursive = (list) => { const w = new Writer(64); w.u16(1).u16(0).u16(list.length); const rec = list.map(() => { const at = w.pos; w.u16(0).u16(0); return at; }); cov(w, 2, list.map(x => x[0])); list.forEach(([, a, b], i) => [a, b].forEach((p, k) => { if (p) { w.setU16(rec[i] + k * 2, w.pos); w.u16(1).i16(p[0]).i16(p[1]); } })); return { type: 3, subtables: [w.toBytes()] }; };

const id = (p, name) => p.glyphs.findIndex(g => g.name === name);
const build = async (tables) => {
  const make = async (weight, table) => {
    let p = await open(makeTestFontBuffer());
    p = addGlyph(p, { name: 'T', unicodes: [0x54], advance: 500, contours: sq(20, 0, 480, 700) });
    if (weight > 400) p = transformGlyphs(p, p.glyphs.map((_, i) => i).filter(i => p.glyphs[i].contours.length), { sx: 1.2 }, { scaleAdvance: true });
    p = setOS2(p, { usWeightClass: weight }); const { kern: _, ...raw } = p.raw;
    return open(compileProject({ ...p, raw: { ...raw, GPOS: table((n) => id(p, n)) } }));
  };
  const masters = [await make(400, tables[0]), await make(700, tables[1])];
  const made = buildVariable(masters, { ...guessDesignSpace(masters), instances: [{ name: 'Regular', location: { wght: 400 } }, { name: 'Bold', location: { wght: 700 } }] });
  return { files: masters.map(m => compileProject(m)), font: compileProject(made.project), report: made.report.layout, project: made.project };
};
/** The variable font shapes as each master at its place, and between them halfway. */
const agrees = async ({ files, font }, texts) => {
  for (const text of texts) {
    const light = await shape(files[0], text); const bold = await shape(files[1], text);
    expect(await shape(font, text, 400), `${text} at 400`).toEqual(light);
    expect(await shape(font, text, 700), `${text} at 700`).toEqual(bold);
    (await shape(font, text, 550)).forEach((g, i) => g.forEach((v, k) => expect(Math.abs(v - (light[i][k] + bold[i][k]) / 2), `${text} at 550`).toBeLessThanOrEqual(1.5)));
  }
};
const gpos = (features, lookups) => writeLayout('GPOS', ['DFLT', 'latn'], features, lookups);

describe('Variable fonts: adjustments that vary beside kerning and marks', () => {
  it('a single adjustment and a pair that rules in context call', async () => {
    const table = (x, adv, pair) => (g) => gpos([{ tag: 'kern', lookups: [0] }], [
      { type: 8, subtables: [chain3([], [[g('A')], [g('V')]], [[g('B')]], [[0, 1]]), chain3([[g('T')]], [[g('A')], [g('V')]], [], [[0, 2]])] }, single([[g('A'), x, adv]]), classPairs([g('A')], [g('V')], pair)]);
    const made = await build([table(-10, -20, -40), table(-30, -90, -140)]);
    expect(made.report).toMatchObject({ adjustments: 2, skipped: [] });
    await agrees(made, ['AVB', 'TAV', 'AV', 'AVT']);
    expect((await shape(made.font, 'TAV', 550))[1][0] - (await shape(made.font, 'AVT', 550))[0][0]).toBe(-90);
  });
  it('one lookup called by two rules, whose values part in the other master', async () => {
    const rules = (g, l) => ({ type: 8, subtables: [chain3([], [[g('A')]], [[g('V')]], [[0, 1]]), chain3([], [[g('A')]], [[g('T')]], [[0, l]])] });
    const one = (adv) => (g) => gpos([{ tag: 'kern', lookups: [0] }], [rules(g, 1), single([[g('A'), 0, adv]])]);
    const two = (a, b) => (g) => gpos([{ tag: 'kern', lookups: [0] }], [rules(g, 2), single([[g('A'), 0, a]]), single([[g('A'), 0, b]])]);
    const made = await build([one(-20), two(-20, -80)]); expect(made.report.skipped).toEqual([]);
    await agrees(made, ['AV', 'AT', 'AB']); expect(readLayout(made.project.raw.GPOS, 'GPOS').lookups).toHaveLength(3);
    await agrees(await build([two(-20, -80), one(-20)]), ['AV', 'AT', 'AB']);
    await agrees(await build([one(-20), two(-60, -80)]), ['AV', 'AT', 'AB']);
  });
  it('rules by class, an adjustment that a feature lists, and one only some glyphs have', async () => {
    const table = (adv, extra) => (g) => gpos([{ tag: 'cpsp', lookups: [1] }, { tag: 'kern', lookups: [0] }], [{ type: 7, subtables: [context2([g('A'), g('V')], [g('B'), g('T')], [[1, 2]])] }, single([[g('B'), 0, adv]]), single([[g('T'), 5, adv * 2], ...extra.map(([n, v]) => [g(n), 0, v])])]);
    const made = await build([table(10, []), table(30, [['B', 44]])]); expect(made.report.skipped).toEqual([]);
    await agrees(made, ['AT', 'AB', 'VT', 'B', 'BT']);
  });
  it('the places where letters join', async () => {
    const table = (y) => (g) => gpos([{ tag: 'curs', lookups: [0] }], [cursive([[g('A'), null, [600, y]], [g('B'), [0, 0], null]])]);
    const made = await build([table(40), table(140)]); expect(made.report.adjustments).toBe(1); await agrees(made, ['AB']);
  });
  it('says so where the masters do not match, and keeps the default one’s', async () => {
    const table = (adv, next) => (g) => gpos([{ tag: 'kern', lookups: [0] }], [{ type: 8, subtables: [chain3([], [[g('A')]], [[g(next)]], [[0, 1]])] }, single([[g('A'), 0, adv]])]);
    const made = await build([table(-20, 'V'), table(-90, 'T')]);
    expect(made.report).toMatchObject({ adjustments: 0, skipped: ['position adjustments that the default font does not have', 'position lookup 2'] });
    expect((await shape(made.font, 'AV', 700))[0][0] - (await shape(made.font, 'AB', 700))[0][0]).toBe(-20);
  });
  it('masters that say the same leave the table as it is', async () => {
    const table = (g) => gpos([{ tag: 'kern', lookups: [0] }], [{ type: 8, subtables: [chain3([], [[g('A')]], [[g('V')]], [[0, 1]])] }, single([[g('A'), 0, -20]])]);
    const made = await build([table, table]); expect(made.report).toMatchObject({ adjustments: 0, skipped: [] }); await agrees(made, ['AV']);
  });
});

describe('Variable fonts: letters that stay whole between the styles', () => {
  const at = (x, y) => ({ x, y, on: true });
  const inkAt = async (bytes, gid, wght) => {
    const hb = await getHarfBuzz(); const font = new hb.Font(new hb.Face(new hb.Blob(bytes))); font.setVariations([new hb.Variation('wght', wght)]);
    const pts = font.glyphToJson(gid).filter(c => c.type !== 'Z').map(c => c.values.slice(-2)); return Math.abs(pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
  };
  const family = async (bars, extra = [[], []]) => Promise.all([400, 700].map(async (w, k) => {
    let p = await open(makeTestFontBuffer()); p = addGlyph(p, { name: 'acute', unicodes: [0xB4], advance: 300, contours: [bars[k]] });
    extra[k].forEach((g) => { p = addGlyph(p, g(p)); }); return setOS2(await open(compileProject(p)), { usWeightClass: w });
  }));
  const thin = [at(100, 600), at(200, 750), at(260, 750), at(140, 600)]; const thick = [at(80, 600), at(180, 760), at(300, 760), at(170, 600)]; const turned = [...thick.slice(2), ...thick.slice(0, 2)];
  const vary = (ps) => buildVariable(ps, { ...guessDesignSpace(ps), instances: [] });
  it('an acute that starts at its other end in the Bold', async () => {
    const ps = await family([thin, turned]); const raw = vary(ps); const g = id(raw.project, 'acute');
    expect(raw.report.problems).toContainEqual({ gid: g, name: 'acute', kind: 'folds', masters: [1] }); expect(await inkAt(compileProject(raw.project), g, 550)).toBeCloseTo(await inkAt(compileProject(raw.project), g, 400), 0);
    const { projects, fixed } = matchMasters(ps, 0); expect(fixed).toEqual(['acute']); const good = compileProject(vary(projects).project); const [a, m, b] = await Promise.all([400, 550, 700].map(w => inkAt(good, g, w)));
    expect(m).toBeGreaterThan(a); expect(m).toBeLessThan(b);
  });
  it('a letter of parts whose letter does not match keeps its accent too', async () => {
    const parts = (n) => [() => ({ name: 'a', unicodes: [97], advance: 500, contours: n === 4 ? sq(50, 0, 450, 500) : [[at(40, 0), at(40, 500), at(250, 520), at(460, 500), at(460, 0)]] }), (p) => ({ name: 'aacute', unicodes: [0xE1], advance: 500, contours: [], components: [['a', 0], ['acute', 60]].map(([name, dx]) => ({ glyph: id(p, name), a: 1, b: 0, c: 0, d: 1, dx, dy: 0 })) })];
    const ps = await family([thin, thick], [parts(4), parts(5)]); const { project, report } = vary(ps); const g = id(project, 'aacute');
    expect(report.problems.filter(x => x.name.startsWith('a')).map(x => x.kind)).toEqual(['points', 'parts']);
    const bytes = compileProject(project); expect(await inkAt(bytes, g, 700)).toBe(await inkAt(bytes, g, 400)); expect(project.glyphs[g].components).toHaveLength(0);
  });
});
