import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject, compileProject, resolveContours, isVariable } from '../src/fontlab/engine/project.js';
import { transformGlyphs, setSpacing, setOS2, setOutline } from '../src/fontlab/engine/edits.js';
import { VariationModel, buildVariable, checkMasters, compatibleQuadratic, variationInfo, guessDesignSpace, normalize, styleForLocation } from '../src/fontlab/engine/variable.js';
import { makeStaticFont, limitAxes } from '../src/fontlab/labExport.js';
import { getName } from '../src/fontlab/engine/tables/name.js';
import { subsetFont } from '../src/utils/hb.js';

const open = (b) => openProject(b, { parseCff: (x) => opentype.parse(x) });
const gidOf = (p, ch) => p.glyphs.findIndex(g => g.unicodes.includes(ch.codePointAt(0)));
const fixed = (m) => Object.fromEntries([...m].map(([k, v]) => [k, Math.round(v * 1e6) / 1e6]));

describe('Font Lab: the interpolation model', () => {
  it('gives the same regions and weights as fontTools', () => {
    const cases = [
      [[{}, { wght: -1 }, { wght: 0.5 }, { wght: 1 }], [{}, { wght: -1 }, { wght: 0.5 }, { wght: 1 }], [{}, { wght: [-1, -1, 0] }, { wght: [0, 0.5, 1] }, { wght: [0.5, 1, 1] }]],
      [[{}, { wght: 1 }, { wght: 0.4 }, { wdth: 1 }, { wght: 1, wdth: 1 }, { wght: 0.4, wdth: 1 }], [{}, { wght: 0.4 }, { wght: 1 }, { wdth: 1 }, { wght: 0.4, wdth: 1 }, { wght: 1, wdth: 1 }],
        [{}, { wght: [0, 0.4, 1] }, { wght: [0.4, 1, 1] }, { wdth: [0, 1, 1] }, { wght: [0, 0.4, 1], wdth: [0, 1, 1] }, { wght: [0.4, 1, 1], wdth: [0, 1, 1] }]],
    ];
    cases.forEach(([locs, order, supports]) => {
      const m = new VariationModel(locs, ['wght', 'wdth']);
      expect(m.locations).toEqual(order);
      expect(m.supports).toEqual(supports);
    });
    const m = new VariationModel([{}, { wght: 1 }, { wght: 0.4 }, { wdth: 1 }, { wght: 1, wdth: 1 }, { wght: 0.4, wdth: 1 }], ['wght', 'wdth']);
    expect(m.deltaWeights.map(fixed)).toEqual([{}, { 0: 1 }, { 0: 1 }, { 0: 1 }, { 0: 1, 1: 1, 3: 1 }, { 0: 1, 2: 1, 3: 1 }]);
    // every master is reproduced exactly
    const values = [10, 30, 18, 14, 40, 25];
    const deltas = m.getDeltas(values);
    const at = (loc) => m.supports.reduce((s, sup, i) => s + deltas[i] * (i === 0 ? 1 : supportScalarOf(loc, sup)), 0);
    const supportScalarOf = (loc, sup) => Object.entries(sup).reduce((s, [a, [lo, pk, hi]]) => { const v = loc[a] ?? 0; if (v === pk) return s; if (v <= lo || v >= hi) return 0; return s * (v < pk ? (v - lo) / (pk - lo) : (v - hi) / (pk - hi)); }, 1);
    [{}, { wght: 1 }, { wght: 0.4 }, { wdth: 1 }, { wght: 1, wdth: 1 }, { wght: 0.4, wdth: 1 }].forEach((loc, i) => expect(at(loc)).toBeCloseTo(values[i], 9));
    expect(normalize(300, { min: 100, default: 400, max: 900 })).toBeCloseTo(-1 / 3);
    expect(normalize(650, { min: 100, default: 400, max: 900 })).toBeCloseTo(0.5);
    expect(styleForLocation({ wght: 600, wdth: 75 }, [{ tag: 'wght' }, { tag: 'wdth' }])).toBe('SemiBold Condensed');
  });
  it('turns cubic curves into quadratic ones the same way in every master', () => {
    const c = (k) => [[{ x: 0, y: 0, on: true }, { x: 0, y: 100 * k, on: false, cubic: true }, { x: 300, y: 100 * k, on: false, cubic: true }, { x: 300, y: 0, on: true }]];
    const [a, b] = compatibleQuadratic([c(1), c(3)]);
    expect(a[0].length).toBe(b[0].length);
    expect(a[0].map(p => p.on)).toEqual(b[0].map(p => p.on));
    expect(a[0].some(p => p.cubic)).toBe(false);
  });
});

describe('Font Lab: building and splitting variable fonts', () => {
  const masters = async () => {
    const light = setOS2(await open(makeTestFontBuffer()), { usWeightClass: 400 });
    let bold = await open(makeTestFontBuffer());
    const ids = bold.glyphs.map((_, i) => i).filter(i => bold.glyphs[i].contours.length);
    bold = transformGlyphs(bold, ids, { sx: 1.2, sy: 1.1 }, { scaleAdvance: true });
    bold = setOS2(bold, { usWeightClass: 700 });
    return [light, bold];
  };
  it('builds a font that is each master at its place and halfway between them in the middle', async () => {
    const [light, bold] = await masters();
    const ds = guessDesignSpace([light, bold]);
    expect(ds.axes).toEqual([{ tag: 'wght', name: 'Weight', min: 400, max: 700, default: 400 }]);
    const { project, report } = buildVariable([light, bold], { ...ds, instances: [{ name: 'Regular', location: { wght: 400 } }, { name: 'Bold', location: { wght: 700 } }], family: 'Test Var' });
    expect(report.problems).toEqual([]);
    const ttf = compileProject(project);
    const p = await open(ttf);
    expect(isVariable(p)).toBe(true);
    const info = variationInfo(p);
    expect(info.axes.map(a => [a.tag, a.min, a.default, a.max, a.name])).toEqual([['wght', 400, 400, 700, 'Weight']]);
    expect(info.instances.map(i => i.name)).toEqual(['Regular', 'Bold']);
    expect(p.raw.STAT).toBeTruthy();
    const A = gidOf(light, 'A');
    for (const [w, k] of [[400, 0], [550, 0.5], [700, 1]]) {
      const inst = await open(await subsetFont(ttf, { all: true, pin: { wght: w } }));
      const want = light.glyphs[A].advance + k * (bold.glyphs[A].advance - light.glyphs[A].advance);
      expect(Math.abs(inst.glyphs[A].advance - want)).toBeLessThanOrEqual(1);
      const got = resolveContours(inst, A).flat(); const lo = resolveContours(light, A).flat(); const hi = resolveContours(bold, A).flat();
      // the instance's points lie between the masters' (CFF curves became quadratic, so compare boxes)
      const box = (pts) => [Math.min(...pts.map(q => q.x)), Math.max(...pts.map(q => q.x)), Math.max(...pts.map(q => q.y))];
      box(got).forEach((v, i) => expect(Math.abs(v - (box(lo)[i] + k * (box(hi)[i] - box(lo)[i])))).toBeLessThanOrEqual(1.5));
    }
  });
  it('makes static fonts with their own names and classes, and narrows an axis', async () => {
    const [light, bold] = await masters();
    const ds = guessDesignSpace([light, bold]);
    const ttf = compileProject(buildVariable([light, bold], { ...ds, instances: [{ name: 'Regular', location: { wght: 400 } }], family: 'Test Var' }).project);
    const { buffer, fileName, name } = await makeStaticFont(ttf, { location: { wght: 600 }, name: 'SemiBold', family: 'Test Var' });
    expect(fileName).toBe('TestVar-SemiBold.ttf');
    expect(name).toBe('Test Var SemiBold');
    const s = await open(buffer);
    expect(isVariable(s)).toBe(false);
    expect(s.os2.usWeightClass).toBe(600);
    expect([1, 2, 16, 17].map(id => getName(s.names, id))).toEqual(['Test Var SemiBold', 'Regular', 'Test Var', 'SemiBold']);
    const narrow = await open(await limitAxes(ttf, { ranges: { wght: [400, 500] } }));
    expect(variationInfo(narrow).axes[0]).toMatchObject({ min: 400, max: 500 });
  });
  it('says which glyphs cannot change between masters', async () => {
    const [light, bold] = await masters();
    const B = gidOf(bold, 'B');
    const odd = setOutline(bold, B, { contours: [[{ x: 0, y: 0, on: true }, { x: 100, y: 0, on: true }, { x: 50, y: 100, on: true }]] });
    const { problems, varying } = checkMasters([light, setSpacing(odd, B, { lsb: 10 })], 0);
    expect(problems.map(p => [p.name, p.kind])).toEqual([['B', 'points']]);
    expect(varying).toBe(light.glyphs.length - 1);
  });
});
