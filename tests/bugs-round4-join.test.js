import { describe, expect, it } from 'vitest';
import * as opentype from 'opentype.js';
import { matches } from '../src/editor/glyphSearch.js';
import { undrawnChars, withoutUndrawn } from '../src/studio/exportTools.js';
import { needsDrawing } from '../src/fontlab/engine/drawn.js';
import { undrawnOutputs } from '../src/fontlab/engine/rules.js';
import { checkProject } from '../src/fontlab/engine/health.js';
import { setMeta, setSource } from '../src/fontlab/engine/source.js';
import { renameGlyph, setNames } from '../src/fontlab/engine/edits.js';
import { fileOf, keepFile } from '../src/fontlab/labUtils.js';
import { METRIC_PRESETS, copyDrawingsFrom, createFont } from '../src/fontlab/engine/newFont.js';
import { compileProject, openProject } from '../src/fontlab/engine/project.js';

const parseCff = (b) => opentype.parse(b);
const box = [{ x: 50, y: 0, on: true }, { x: 50, y: 500, on: true }, { x: 450, y: 500, on: true }, { x: 450, y: 0, on: true }];
const at = (p, ch) => p.glyphs.findIndex(g => !g.removed && g.unicodes.includes(ch.codePointAt(0)));
const font = async (chars, drawn = chars) => {
  const p = await createFont({ family: 'T', metrics: METRIC_PRESETS.latin, cps: [...chars].map(c => c.codePointAt(0)), opentype });
  return { ...p, glyphs: p.glyphs.map(g => (g.unicodes.length && drawn.includes(String.fromCodePoint(g.unicodes[0])) ? { ...g, contours: [box], advance: 500 } : g)) };
};
const again = (p) => openProject(compileProject(p, { forStorage: true }), { parseCff });

describe('one rule for what is not drawn yet', () => {
  it('goes for the search, the checks and the rules of the font alike', async () => {
    const made = { ...await font('abc', 'ac') }; const b = at(made, 'b');
    const p = { ...made, rules: [{ id: 'r', kind: 'sub', feature: 'liga', input: [made.glyphs[at(made, 'a')].name], output: made.glyphs[b].name }] };
    const says = (q) => [needsDrawing(q.glyphs[b], q), matches(q, b, 'is:empty'), checkProject(q).some(i => i.glyphs?.includes(b) && i.id === 'empty'), undrawnOutputs(q).size === 1, undrawnChars(q).includes(b)];
    expect(says(p)).toEqual([true, true, true, true, true]);
    expect(says({ ...p, opened: true })).toEqual([false, false, false, false, false]);
    const layered = setMeta(p, [b], { colorLayers: [{ glyph: p.glyphs[at(p, 'a')].name, color: 0 }] });
    expect(says(layered)).toEqual([false, false, false, false, false]); expect(matches(layered, b, 'is:drawn')).toBe(true);
  });
  it('is the same when a project of an opened font is opened again, with or without its original', async () => {
    const p = { ...await font('ab', 'a'), opened: true }; const q = await again(p);
    expect(q.opened).toBe(true); expect(undrawnChars(q)).toEqual([]); expect((await again(await font('ab', 'a'))).opened).toBe(undefined);
    expect(await openProject(compileProject(p), { parseCff }).then(x => x.opened)).toBe(undefined); // not in a download
  });
  it('a font begun from the shapes of another has only what was copied', async () => {
    const src = { ...await font('abc', 'ac'), opened: true }; const { project } = copyDrawingsFrom(await font('abcd', ''), src);
    expect(project.opened).toBe(undefined); expect(undrawnChars(project).map(i => String.fromCodePoint(project.glyphs[i].unicodes[0]))).toEqual(['b', 'd']);
    const out = withoutUndrawn(project); expect([...'abcd'].map(c => at(out, c) >= 0)).toEqual([true, false, true, false]);
  });
});

describe('a big font kept as the file it came from', () => {
  it('is written anew after any change, and opens again as it was', async () => {
    const small = await font('ab'); const many = { ...small, glyphs: [...small.glyphs, ...Array.from({ length: 3000 }, (_, i) => ({ name: `x${i}`, unicodes: [], advance: 500, contours: [], components: [], instructions: null, vars: null }))] };
    const file = compileProject(many); const p = { ...await openProject(file, { parseCff }), opened: true }; keepFile(p, file); expect(fileOf(p)).toBe(file);
    const a = at(p, 'a');
    const changes = [setNames(p, { 1: 'Other' }), renameGlyph(p, a, 'alpha'), setMeta(p, [a], { note: 'n' }), setMeta(p, [a], { tags: ['t'] }), setMeta(p, [a], { flag: 'red' }), setSource(p, { targets: ['bn'] }), setSource(p, { settings: { grid: 10 } })];
    changes.forEach(q => expect(fileOf(q)).toBe(null));
    const q = await again(changes.slice(2, 5).reduce((acc, _, i) => setMeta(acc, [a], [{ note: 'n' }, { tags: ['t'] }, { flag: 'red' }][i]), changes[5]));
    expect(q.glyphs[a].meta).toEqual({ note: 'n', tags: ['t'], flag: 'red' }); expect(q.design.targets).toEqual(['bn']);
    const back = await openProject(fileOf(p), { parseCff }); expect(back.glyphs).toEqual(p.glyphs); expect(back.names).toEqual(p.names);
  }, 30000);
  it('is read in stretches when asked, with the same result', async () => {
    const p = await font([...Array(200).keys()].map(i => String.fromCodePoint(0x4E00 + i)).join('')); const file = compileProject(p); let n = 0;
    const q = await openProject(file, { parseCff, pause: async () => { n++; } }); expect(n).toBeGreaterThan(2);
    expect(q.glyphs).toEqual((await openProject(file, { parseCff })).glyphs);
  });
});
