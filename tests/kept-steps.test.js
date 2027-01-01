// The last steps kept with a project: read back they undo what they undid, and nothing comes back that does not belong.
import { describe, expect, it } from 'vitest';
import { packSteps, unpackSteps } from '../src/studio/keptSteps';
import { undoStep, withStep } from '../src/studio/useProjectDoc';
const g = (name, x = 0) => ({ name, unicodes: [], contours: x ? [[{ x, y: 0, on: true }]] : [], advance: 500, meta: {} });
const start = () => ({ project: { id: 'p', upm: 1000, raw: {}, glyphs: [g('a'), g('b'), g('c')], design: { settings: {} } }, past: [], future: [] });
const draw = (d, i, x, label) => withStep(d, { ...d.project, glyphs: d.project.glyphs.map((q, k) => (k === i ? g(q.name, x) : q)) }, null, label);
/** The project as it is after it was written and read again: nothing is the same object. */
const reread = (p) => JSON.parse(JSON.stringify(p));
describe('steps over a reload', () => {
  it('undo goes back the same way', () => {
    let d = start(); for (let i = 1; i <= 5; i++) d = draw(d, i % 2, i * 10, `step ${i}`); d = withStep(d, { ...d.project, design: { settings: { headline: 520 } } }, null, 'Set the headline');
    const again = { project: reread(d.project), past: [], future: [] }; again.past = unpackSteps(again.project, reread(packSteps(d))); expect(again.past.map(s => s.label)).toEqual(d.past.map(s => s.label));
    let a = d; let b = again; while (a.past.length) { a = undoStep(a); b = undoStep(b); expect(reread(b.project)).toEqual(reread(a.project)); } expect(b.project.glyphs.every(q => !q.contours.length)).toBe(true);
  });
  it('the last twenty, small, and only what changed', () => { let d = start(); d.project.glyphs = Array.from({ length: 400 }, (_, i) => g(`g${i}`, i + 1)); for (let i = 1; i <= 50; i++) d = draw(d, i, i, `s${i}`); const kept = packSteps(d); expect(kept.steps).toHaveLength(20); expect(kept.steps.at(-1).label).toBe('s50'); expect(JSON.stringify(kept).length).toBeLessThan(8000); expect(packSteps(d, { room: 300 }).steps.length).toBeLessThan(4); });
  it('another font, one with a glyph more or less than the list was written for, or a damaged list: no steps', () => { let d = draw(start(), 0, 5, 'x'); const kept = packSteps(d); const more = reread(d.project); more.glyphs.push(g('d')); expect(unpackSteps(more, kept)).toEqual([]); expect(unpackSteps(reread(d.project), { names: kept.names, steps: [{ was: '{' }] })).toEqual([]); expect(unpackSteps(reread(d.project), undefined)).toEqual([]); d = withStep(d, { ...d.project, glyphs: [...d.project.glyphs, g('d')] }, null, 'Added d'); expect(unpackSteps(reread(start().project), reread(packSteps(d)))).toEqual([]); });
});
