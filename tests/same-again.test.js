// What is there already, put in again, is no step: nothing to undo, and what could be redone stays. And a difference on the Summary says where it is shown.
import { describe, expect, it } from 'vitest';
import * as opentype from 'opentype.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { sameProject } from '../src/fontlab/engine/equal.js';
import { ensurePalette, palettesOf, setPalettes } from '../src/fontlab/engine/color.js';
import { setOS2 } from '../src/fontlab/engine/edits.js';
import { setSource, sourceOf } from '../src/fontlab/engine/source.js';
import { setDot } from '../src/fontlab/engine/families.js';
import { keyDifferences } from '../src/utils/compare.js';

const font = () => createFont({ family: 'T', cps: [0x61, 0x62, 0x628], opentype, metrics: METRIC_PRESETS.latin });
describe('the same again', () => {
  it('a colour, a table value, a setting and a dot given their own value', async () => {
    const p = ensurePalette(await font()); const colour = (q, c) => setPalettes(q, palettesOf(q).map(l => l.map((x, i) => (i ? x : c)))); const own = palettesOf(p)[0][0];
    expect(sameProject(p, colour(p, own))).toBe(true); expect(sameProject(p, colour(p, `${own.slice(0, 7)}80`))).toBe(false);
    expect(sameProject(p, setOS2(p, { panose: [...(p.os2.panose || [])] }))).toBe(true); expect(sameProject(p, setOS2(p, { panose: [2, 9, 9, 9, 9, 9, 9, 9, 9, 9] }))).toBe(false);
    const s = setSource(p, { settings: { ...(sourceOf(p).settings || {}), note: 'x' } }); expect(sameProject(s, setSource(s, { settings: { ...sourceOf(s).settings, note: 'x' } }))).toBe(true); expect(sameProject(p, s)).toBe(false);
    const d = setDot(p, { shape: 'square', size: 100 }); expect(sameProject(d, setDot(d, { shape: 'square', size: 100 }))).toBe(true); expect(sameProject(d, setDot(d, { shape: 'round', size: 100 }))).toBe(false);
  });
  it('looks into every kind of value', () => {
    expect(sameProject({ a: undefined, m: new Map([[1, [2]]]), s: new Set([1]), t: new Uint8Array([1, 2]) }, { m: new Map([[1, [2]]]), s: new Set([1]), t: new Uint8Array([1, 2]) })).toBe(true);
    [[{ a: 1 }, { a: 1, b: null }], [{ t: new Uint8Array([1]) }, { t: new Uint8Array([2]) }], [[1], [1, 2]], [{ m: new Map([[1, 2]]) }, { m: new Map([[1, 3]]) }], [null, {}], [{ x: 0.1 }, { x: 0.2 }]].forEach(([a, b]) => expect(sameProject(a, b)).toBe(false)); expect(sameProject({ x: 0, n: NaN }, { x: -0, n: NaN })).toBe(true);
  });
});
it('every difference shown on the Summary itself says where', () => {
  const m = (weightClass) => ({ upm: 1000, weightClass }); const l = keyDifferences({ names: ['A', 'B'], metrics: [m(400), m(700)], features: [new Set(['liga']), new Set(['kern'])], scripts: [new Set(['latn']), new Set(['beng'])], axes: [['wght'], []] });
  expect(l.filter(x => x.mode === 'overview').map(x => [x.id, x.at])).toEqual([['weight', 'Weight class'], ['featA', 'features'], ['featB', 'features'], ['scrA', 'scripts'], ['scrB', 'scripts'], ['variable', 'Variable axes']]);
});
