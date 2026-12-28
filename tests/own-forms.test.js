// An opened font's joining forms are the glyphs its own rules put in (Arial's first ب is uniFE91), not only those named for them.
import { beforeAll, describe, expect, it } from 'vitest';
import * as opentype from 'opentype.js';
import { existsSync, readFileSync } from 'node:fs';
import { METRIC_PRESETS, createFont } from '../src/fontlab/engine/newFont.js';
import { clearGlyphs, setOutline } from '../src/fontlab/engine/edits.js';
import { compileProject, openProject } from '../src/fontlab/engine/project.js';
import { formOf, formsFrom } from '../src/fontlab/engine/ownForms.js';
import { formsOf, joinedLigature, joiningSamples, joiningType, makeJoiningForms, makeLamAlef } from '../src/fontlab/engine/joining.js';
import { cursFromDrawings, cursLookup, joinGroups, makeKashida } from '../src/fontlab/engine/joins.js';
import { featureGaps } from '../src/fontlab/engine/gaps.js';
import { joinedSides } from '../src/fontlab/engine/sidesAfterStroke.js';
import { lettersWithoutForms } from '../src/studio/formsOffer.js';
import { getHarfBuzz, layoutLine } from '../src/utils/hb.js';

let hb; beforeAll(async () => { hb = await getHarfBuzz(); });
const parseCff = (b) => opentype.parse(b); const box = (x0, y0, x1, y1) => [{ x: x0, y: y0, on: true }, { x: x0, y: y1, on: true }, { x: x1, y: y1, on: true }, { x: x1, y: y0, on: true }];
const at = (p, cp) => p.glyphs.findIndex(g => !g.removed && g.unicodes.includes(cp)); const [BEH, SEEN, ALEF, LAM] = [0x628, 0x633, 0x627, 0x644];
/** ب س ا ل with drawn forms and لا, downloaded and opened again with names that tell nothing. */
const opened = async () => {
  let p = await createFont({ family: 'T', upm: 1000, metrics: METRIC_PRESETS.latin, cps: [0x20, BEH, SEEN, ALEF, LAM], opentype, parseCff });
  p = makeJoiningForms(p).project; p.glyphs.forEach((g, i) => { if (g.name !== '.notdef' && g.name !== 'space') p = setOutline(p, i, { contours: [box(0, 0, 400 + i, 80), box(100, 0, 180, 300 + i)], components: [] }); });
  const q = await openProject(compileProject(p), { parseCff, fileName: 't.ttf' }); return { ...q, glyphs: q.glyphs.map((g, i) => (i ? { ...g, name: `glyph${i}` } : g)) };
};

describe('the joining forms of an opened font', () => {
  it('are found by its own rules, whatever they are called', async () => {
    const p = await opened(); const beh = at(p, BEH); expect(p.rules).toEqual([]);
    ['init', 'medi', 'fina'].forEach((f) => { const id = formOf(p, beh, f); const got = layoutLine(hb, compileProject(p), joiningSamples(BEH)[f], { fontSize: 100 }).glyphs.map(g => g.id); expect(got).toContain(id); expect(id).not.toBe(beh); expect(formsFrom(p, id)).toEqual([{ form: f, letter: beh }]); });
    expect(formOf(p, at(p, ALEF), 'init')).toBeUndefined();
    expect(makeJoiningForms(p)).toMatchObject({ added: 0, rules: 0 }); expect(makeJoiningForms(p).project).toBe(p); expect(makeLamAlef(p).added).toBe(0);
    expect(lettersWithoutForms(p, [beh])).toEqual([]); expect(featureGaps(p).filter(x => x.id.startsWith('joining'))).toEqual([]);
  });
  it('are the ones whose joins are checked, given places and lengthened', async () => {
    const p = await opened(); const beh = at(p, BEH); const [init, medi, fina] = ['init', 'medi', 'fina'].map(f => formOf(p, beh, f)); const { joined } = joinGroups(p);
    expect(joined.filter(x => [init, medi, fina].includes(x.gid)).map(x => [x.gid, x.side, x.role]).sort()).toEqual([[init, 'left', 'exit'], [medi, 'left', 'exit'], [medi, 'right', 'entry'], [fina, 'right', 'entry']].sort());
    expect(joinedSides(p, p.glyphs[init], init)).toEqual({ left: true, right: false }); expect(makeKashida(p).made).toBe(3);
    expect(cursLookup(cursFromDrawings(p).project).flag).toBe(9); // from right to left
  });
  it('one that was deleted is made again under its name', async () => {
    const p = await opened(); const beh = at(p, BEH); const q = clearGlyphs(p, [formOf(p, beh, 'init')]); expect(formOf(q, beh, 'init')).toBeUndefined();
    const r = makeJoiningForms(q, [BEH]); expect(r.added).toBe(1); expect(r.project.glyphs[formOf(r.project, beh, 'init')].name).toBe(`${p.glyphs[beh].name}.init`);
  });
  it('go into the rules of a new ligature', async () => {
    const p = await opened(); const r = joinedLigature(p, 'بس'); expect(r.gids).toHaveLength(4); const buf = compileProject(r.project);
    expect(layoutLine(hb, buf, 'بس', { fontSize: 100 }).glyphs.map(g => g.id)).toEqual([r.gids[0]]);
  });
  ['arial.ttf', 'times.ttf', 'tahoma.ttf', 'segoeui.ttf'].map(f => [f, `C:/Windows/Fonts/${f}`]).filter(([, f]) => existsSync(f)).forEach(([name, f]) => it(`${name}: the same glyphs as in a set line`, async () => {
    const raw = readFileSync(f); const p = await openProject(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength), { parseCff, fileName: name }); const buf = compileProject(p); const wrong = []; let lack = 0;
    p.glyphs.forEach((g, gid) => g.unicodes.filter(cp => joiningType(cp) !== 'U').forEach(cp => formsOf(cp).forEach((form) => { const id = formOf(p, gid, form); if (id === undefined) lack++; const got = layoutLine(hb, buf, joiningSamples(cp)[form], { fontSize: 100 }).glyphs.map(x => x.id); if (!got.includes(id ?? gid)) wrong.push(`${g.name} ${form}`); })));
    expect(wrong).toEqual([]); expect(lack).toBeLessThan(150); expect(makeJoiningForms(p, [BEH, SEEN]).added).toBe([BEH, SEEN].flatMap(cp => formsOf(cp).filter(f => formOf(p, at(p, cp), f) === undefined)).length); expect(joinGroups(p).joined.length).toBeGreaterThan(300); expect(makeKashida(p).made).toBeGreaterThan(2);
    const t0 = performance.now(); formOf({ ...p, raw: { ...p.raw, GSUB: p.raw.GSUB.slice() } }, 5, 'init'); expect(performance.now() - t0).toBeLessThan(40);
  }, 60000));
});
