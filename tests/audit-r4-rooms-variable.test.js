// Rules in context that only some masters have: the variable font has at every master what that master has as a font of its own.
import { beforeAll, describe, expect, it } from 'vitest';
import { compileProject } from '../src/fontlab/engine/project.js';
import { setKernIn } from '../src/fontlab/engine/contextKern.js';
import { setKernGroup } from '../src/fontlab/engine/source.js';
import { applyFea, parseFea } from '../src/fontlab/engine/fea.js';
import { addMaster, buildFromMasters, masterAsProject } from '../src/fontlab/engine/masters.js';
import { getHarfBuzz } from '../src/utils/hb.js';
import { boxFont, shaperOf, spelled } from './fea-font.helper.js';

let hb; let f; beforeAll(async () => { hb = await getHarfBuzz(); f = await boxFont('latn'); });
const varying = (project) => { const font = new hb.Font(new hb.Face(new hb.Blob(compileProject(project)))); return (text, w) => { font.setVariations([new hb.Variation('wght', w)]); const u = new hb.Buffer(); u.addText(text); u.guessSegmentProperties(); hb.shape(font, u); return u.getGlyphPositions().map(x => [x.xAdvance, x.xOffset]); }; };
const statics = (p) => { const s = shaperOf(hb, compileProject(p)); return (text) => s(text).map(g => [g[1], g[3]]); };
const turned = (p) => ({ ...p, glyphs: [p.glyphs[0], ...p.glyphs.slice(1).reverse()] });
const withMaster = (p, name, wght, source) => addMaster(p, { name, location: { wght }, source, axis: { tag: 'wght', default: 400 } }).project;
const texts = ['T.A', 'V.A', 'B.A', 'T.T', 'T,A', 'T\u0301A', 'T\u0323A', 'TA', 'V.T.A', 'a.b'];
const coded = (p, fea) => { const parsed = parseFea(spelled(fea), p); expect(parsed.problems || []).toEqual([]); return applyFea(p, parsed); };
/** The variable font of a project against the static font of each master. */
const alike = (p, places) => {
  const { project, report } = buildFromMasters(p, { family: 'T' }); const both = varying(project);
  Object.entries(places).forEach(([name, w]) => { const one = statics(masterAsProject(p, name, { layout: true })); texts.forEach(t => expect([name, t, both(t, w)]).toEqual([name, t, one(t)])); });
  return { both, report };
};

describe('rooms of three letters that only the font of a master has', () => {
  it('are in the variable font, also with a mark between, and the default has none', () => {
    const own = setKernIn(setKernIn(f, 'T', 'period', 'A', [-100, -30]), 'T', 'acutecomb', 'A', [-70, 0]); const plain = statics(f);
    [own, turned(own)].forEach((source) => {
      const p = withMaster(f, 'Bold', 700, source); const { both, report } = alike(p, { Bold: 700 }); texts.forEach(t => expect(both(t, 400)).toEqual(plain(t)));
      expect(both('T.A', 700).map((x, i) => x[0] - plain('T.A')[i][0])).toEqual([-100, -30, 0]); expect(both('T\u0301A', 700).map((x, i) => x[0] - plain('T\u0301A')[i][0]).reduce((a, b) => a + b)).toBe(-70);
      expect(both('T.A', 550)[0][0] - plain('T.A')[0][0]).toBe(-50); expect(report.layout.skipped).toEqual([]);
    });
  });
  it('take the place of those of the project, not add to them', () => {
    const base = setKernIn(setKernGroup(setKernGroup(f, 'T', 'left', 'T'), 'V', 'left', 'T'), 'T', 'period', 'A', [-40, -16]); // a group: T and V
    const own = setKernIn(setKernIn(setKernGroup(setKernGroup(f, 'T', 'left', 'T'), 'V', 'left', 'T'), 'T', 'period', 'A', [-90, -10]), 'T', 'period', 'A', [-7, 3], { exception: true });
    const { report } = alike(withMaster(base, 'Bold', 700, own), { Bold: 700 }); expect(report.layout.skipped).toEqual([]);
  });
  it('hold for three masters that differ, and after a change in the project', () => {
    const one = setKernIn(f, 'V', 'period', 'A', [-20, 5]); const two = setKernIn(setKernIn(f, 'B', 'period', 'A', [11, 0]), 'T', 'dotbelowcomb', 'A', [-60, 0]);
    const none = f; const three = withMaster(withMaster(withMaster(setKernIn(f, 'T', 'period', 'A', [-40, -16]), 'Bold', 700, one), 'Black', 900, turned(two)), 'Light', 300, none); const at = { Bold: 700, Black: 900, Light: 300 };
    expect(alike(three, at).report.layout.skipped).toEqual([]); alike(setKernIn(three, 'T', 'period', 'A', [-55, 0]), at); alike(setKernIn(three, 'T', 'comma', 'A', [-31, 8]), at);
  });
  it('are not forgotten where a third master lacks one of the letters', () => {
    const own = setKernIn(f, 'T', 'period', 'A', [-100, -30]); const less = { ...f, glyphs: f.glyphs.filter(g => g.name !== 'period') };
    alike(withMaster(withMaster(setKernIn(f, 'T', 'period', 'A', [-40, -16]), 'Bold', 700, setKernIn(own, 'V', 'period', 'A', [-9, 0])), 'Light', 300, less), { Bold: 700 });
  });
  it('are kept for a letter whose drawing does not vary', () => {
    const own = setKernIn(f, 'T', 'period', 'A', [-100, -30]); const other = { ...own, glyphs: own.glyphs.map(g => (g.name === 'T' ? { ...g, contours: [...g.contours, g.contours[0].map(q => ({ ...q, x: q.x / 2 + 60, y: q.y / 2 + 60 })).reverse()] } : g)) };
    const plain = statics(f); const { project } = buildFromMasters(withMaster(f, 'Bold', 700, other), { family: 'T' }); expect(varying(project)('T.A', 700)[0][0] - plain('T.A')[0][0]).toBe(-100);
  });
  it('rules in context that call pairs vary too; those that place marks are told of', () => {
    const own = coded(f, "lookup p { pos A B -44; pos B A 13; } p; feature kern { pos T' lookup p A' lookup p B' lookup p; pos A' lookup p B' T; } kern;"); const p = withMaster(f, 'Bold', 700, own);
    const { project, report } = buildFromMasters(p, { family: 'T' }); const one = statics(masterAsProject(p, 'Bold', { layout: true })); ['TAB', 'ABT', 'BA'].forEach(t => expect(varying(project)(t, 700)).toEqual(one(t))); expect(report.layout.skipped).toEqual([]);
    const marks = coded(f, "markClass acutecomb <anchor 100 500> @TOP; lookup m { pos base [a A] <anchor 250 520> mark @TOP; } m; feature mark { pos a acutecomb' lookup m; } mark;"); expect(buildFromMasters(withMaster(f, 'Bold', 700, marks), { family: 'T' }).report.layout.skipped).toEqual(['rules in context for marks that only Bold has', 'marks that only Bold places']);
  });
});
