import { describe, it, expect } from 'vitest';
import { startFont } from '../src/studio/startFont.js';
import { metricsForScripts } from '../src/fontlab/engine/scripts.js';
import { hasScriptGuides, withScriptGuides, withoutScriptGuides, withStartGuides, controlLetters } from '../src/fontlab/engine/scriptProfiles.js';
import { drawGroups } from '../src/studio/drawingOrder.js';

const make = (picks, scripts, more = {}) => startFont({ family: 'Start', picks, metrics: metricsForScripts(scripts), ...more });
const guides = (p) => p.design?.settings?.guides || [];

describe('a new font starts from its script', () => {
  it('a Bangla font gets the locked lines of its script that its own lines do not show', async () => {
    const { project } = await make(['lang:bn'], ['Beng']); const l = guides(project); expect(l.length).toBeGreaterThan(0); expect(l.every(g => g.locked && String(g.id).startsWith('script-Beng-') && Number.isFinite(g.y))).toBe(true); expect(new Set(l.map(g => g.y)).size).toBe(l.length);
  }, 60000);
  it('Latin fonts begin with the lines they always had and no guides', async () => {
    for (const [picks, scripts] of [[['lang:en'], ['Latn']]]) {
      const { project, notes } = await make(picks, scripts); expect(guides(project), picks.join()).toEqual([]); expect(notes.join(' ')).not.toMatch(/guide/);
      expect(withStartGuides(project)).toBe(project);
    }
  }, 60000);
  it('an Arabic, Thai or Tamil font gets the lines of its script its own lines do not show', async () => {
    const ar = await make(['lang:ar'], ['Arab']); const names = guides(ar.project).map(g => g.label);
    expect(names).toContain('Top of the teeth'); expect(names.length).toBeGreaterThan(1); expect(ar.notes.join(' | ')).toMatch(/\d guides for the lines of Arabic/);
    expect(guides(ar.project).every(g => String(g.id).startsWith('script-Arab-') && g.locked && Number.isFinite(g.y))).toBe(true);
    // none lies on a line the font shows already
    const p = ar.project; const own = [0, p.hhea.ascender, p.hhea.descender, p.os2.sxHeight, p.os2.sCapHeight];
    guides(p).forEach(g => own.forEach(y => expect(Math.abs(g.y - y), g.label).toBeGreaterThan(10)));
    expect(hasScriptGuides(p, 'Arab')).toBe(true); expect(hasScriptGuides(p, 'Latn')).toBe(false);
    // Design takes them away again, or lays all of them
    expect(guides(withoutScriptGuides(p))).toEqual([]); expect(guides(withScriptGuides(p)).length).toBeGreaterThan(guides(p).length);
    for (const [picks, id] of [[['lang:th'], 'Thai'], [['lang:ta'], 'Taml']]) { const r = await make(picks, [id]); expect(guides(r.project).length, id).toBeGreaterThan(0); expect(guides(r.project).every(g => g.id.startsWith(`script-${id}-`))).toBe(true); }
  }, 60000);
  it('a Japanese font gets the middle of the square, and not the lines a few units from its character face', async () => {
    const ja = await make(['lang:ja'], ['Hani']); expect(guides(ja.project).map(g => g.label)).toEqual(['Middle of the square']);
  }, 60000);
  it('a font of icons gets none, and the first letters to draw are the script’s own', async () => {
    const icons = await make([], [], { kind: 'icons', metrics: metricsForScripts([]) }); expect(guides(icons.project)).toEqual([]);
    for (const [picks, id] of [[['lang:ar'], 'Arab'], [['lang:th'], 'Thai'], [['lang:ta'], 'Taml'], [['lang:bn'], 'Beng'], [['lang:en'], 'Latn']]) {
      const { project } = await make(picks, [id]); const first = drawGroups(project)[0].glyphs.map(x => x.ch); expect(first.slice(0, controlLetters(id).length), id).toEqual(controlLetters(id));
    }
  }, 60000);
});
