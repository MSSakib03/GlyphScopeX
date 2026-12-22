import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject } from '../src/fontlab/engine/project.js';
import { runActionSet, saveActionSet, listActionSets, removeActionSet, actionSetToJson, actionSetFromJson } from '../src/fontlab/engine/effects.js';

const mem = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };

describe('action sets', () => {
  it('runs steps in order as one change', async () => {
    const p = await openProject(makeTestFontBuffer(), { parseCff: (b) => opentype.parse(b) });
    const a = p.glyphs.findIndex(g => g.name === 'A');
    const res = runActionSet(p, [{ id: 'width', settings: { width: 900 } }, { id: 'sides', settings: { lsb: 50, rsb: '' } }, { id: 'nope' }], [a]);
    expect(res.changed).toEqual([a]);
    expect(res.project.glyphs[a].advance).toBeGreaterThan(0);
    expect(res.skipped).toEqual(['nope']);
  });
  it('saves, shares and removes sets', () => {
    const s = mem();
    saveActionSet('Tidy', [{ id: 'extrema' }, { id: 'roundpts' }, { id: 'bogus' }], s);
    expect(listActionSets(s)).toEqual([{ name: 'Tidy', steps: [{ id: 'extrema', settings: {} }, { id: 'roundpts', settings: {} }] }]);
    const back = actionSetFromJson(actionSetToJson(listActionSets(s)[0]));
    expect(back.steps.length).toBe(2);
    expect(() => actionSetFromJson('{"steps":[{"id":"x"}]}')).toThrow();
    removeActionSet('Tidy', s);
    expect(listActionSets(s)).toEqual([]);
  });
});
