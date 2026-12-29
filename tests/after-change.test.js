// A letter that stands in many conjuncts is on the page at once; the conjuncts come after it, a few milliseconds at a time, and are
// what they would have been in one go. Nothing reads or changes the project while one is behind (src/studio/afterChange.js).
import fs from 'node:fs';
import { describe, it, expect, beforeAll } from 'vitest';
import * as opentype from 'opentype.js';
import { createFont, copyDrawingsFrom } from '../src/fontlab/engine/newFont.js';
import { openProject } from '../src/fontlab/engine/project.js';
import { followAll, followSoon } from '../src/fontlab/engine/follow.js';
import { setOutline } from '../src/fontlab/engine/edits.js';
import { makeConjuncts } from '../src/fontlab/engine/conjunctBuilder.js';
import { placeMarks, scriptsWithMarks } from '../src/fontlab/engine/anchors.js';
import { addMaster } from '../src/fontlab/engine/masters.js';
import { setHeadline } from '../src/fontlab/engine/headline.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { gestureBegan, gestureEnded, resetGestures } from '../src/fontlab/gesture.js';
import { layersOf, lockShapes } from '../src/fontlab/engine/layers.js';
import { makeRest, soon } from '../src/studio/afterChange.js';
import { undoStep, withStep } from '../src/studio/useProjectDoc.js';

const parseCff = b => opentype.parse(b); const metrics = { ascender: 900, descender: -350, lineGap: 0, xHeight: 500, capHeight: 700 };
const at = (p, x) => p.glyphs.findIndex(g => !g.removed && (([...x].length === 1 && g.unicodes.includes(x.codePointAt(0))) || g.meta?.conjunct?.text === x));
const step = (p, fn) => followAll(p, fn(p)); const wait = (ms) => new Promise(go => { setTimeout(go, ms); });
const foot = (l, by = 20) => q => setOutline(q, at(q, l), { contours: q.glyphs[at(q, l)].contours.map(c => c.map(z => (z.y < 150 ? { ...z, y: z.y - by } : z))) });
const all = (p) => [p.glyphs.map(g => [g.name, g.advance, g.contours, g.meta]), p.anchors];
let font;
beforeAll(async () => {
  await loadPathOps(); const b = fs.readFileSync('fonts/kolmi/dist/Kolmi-Regular.ttf'); const kolmi = await openProject(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), { parseCff });
  let p = await createFont({ family: 'T', metrics, cps: [...'কতনপলঁ্'].map(c => c.codePointAt(0)), opentype, parseCff }); p = makeConjuncts(p, ['ক্ত', 'ক্ন', 'ক্ল', 'প্ত']).project; const d = copyDrawingsFrom(p, kolmi).project;
  p = step(p, q => ({ ...q, glyphs: q.glyphs.map((g, i) => (g.meta?.conjunct ? g : d.glyphs[i])) })); p = step(p, q => placeMarks(q, scriptsWithMarks(q)).project);
  font = step(step(p, q => addMaster(q, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }).project), q => setHeadline(q, { style: 'wavy', amount: 30 }).project);
}, 60000);
/** A document as useProjectDoc keeps it. */
const open = () => {
  resetGestures(); const docRef = { current: { project: font, past: [], future: [] } }; const errors = []; const seen = []; const rest = makeRest({ docRef, put: (d) => { docRef.current = d; seen.push(d.project); }, failed: e => errors.push(e) });
  const apply = (fn) => { rest.finish(); const d = docRef.current; const got = soon(d.project, fn(d.project)); docRef.current = withStep(d, got.project, fn, 'Change'); if (got.rest) rest.begin(got.rest, d); };
  return { docRef, rest, apply, errors, seen };
};

describe('A letter in many conjuncts', () => {
  it('is there at once, the conjuncts are as before, and in the end all is as in one go', () => {
    const next = foot('ক')(font); const { project, held, rest } = followSoon(font, next);
    expect(held.map(i => font.glyphs[i].meta.conjunct.text).sort()).toEqual(['ক্ত', 'ক্ন', 'ক্ল'].sort()); held.forEach(i => expect(project.glyphs[i].contours).toEqual(font.glyphs[i].contours)); expect(project.glyphs[at(font, 'ক')].contours).not.toEqual(font.glyphs[at(font, 'ক')].contours);
    let r; let pieces = 0; do { r = rest.next(); pieces++; } while (!r.done); expect(pieces).toBeGreaterThan(9); const whole = followAll(font, next);
    expect(all(r.value)).toEqual(all(whole)); expect(whole.glyphs[held[0]].contours).not.toEqual(font.glyphs[held[0]].contours);
  });
  it('a conjunct with a locked shape stays as it is drawn, and it is told; the others follow', () => {
    resetGestures(); const g = at(font, 'ক্ত'); const other = at(font, 'ক্ন'); const locked = { ...font, glyphs: font.glyphs.map((x, i) => (i === g ? lockShapes(x, layersOf(x).find(l => l.kind === 'ink').id, [0]) : x)) }; expect(locked.glyphs[g]).not.toBe(font.glyphs[g]);
    const docRef = { current: { project: locked, past: [], future: [] } }; const told = []; const rest = makeRest({ docRef, put: (d) => { docRef.current = d; }, failed: e => { throw e; }, told: k => told.push(...k) });
    const go = (opts) => { const d = docRef.current; const got = soon(d.project, foot('ক')(d.project), opts); docRef.current = withStep(d, got.project, null, 'Change'); if (got.rest) rest.begin(got.rest, d); rest.finish(); return docRef.current.project; };
    const now = go(); expect(now.glyphs[g]).toBe(locked.glyphs[g]); expect(told.map(k => k.gid)).toEqual([g]); expect(now.glyphs[other].contours).not.toEqual(locked.glyphs[other].contours);
    docRef.current = { project: locked, past: [], future: [] }; expect(go({ over: true }).glyphs[g].contours).not.toEqual(locked.glyphs[g].contours);
  });
  it('a letter in one conjunct has it at once', () => { const { project, rest } = followSoon(font, foot('প')(font)); expect(rest).toBe(null); expect(all(project)).toEqual(all(followAll(font, foot('প')(font)))); });
  it('comes by itself, in the same step', async () => {
    const o = open(); o.apply(foot('ক')); expect(o.rest.waits(at(font, 'ক্ত'))).toBe(true); expect(o.rest.waits(at(font, 'ক'))).toBe(false);
    for (let k = 0; k < 200 && o.rest.waits(); k++) await wait(20); expect(all(o.docRef.current.project)).toEqual(all(followAll(font, foot('ক')(font)))); expect(o.docRef.current.past).toHaveLength(1); expect(undoStep(o.docRef.current).project).toBe(font);
  });
  it('a second change begins from the whole of the first', () => {
    const o = open(); o.apply(foot('ক')); o.apply(foot('ত')); o.rest.finish(); const first = followAll(font, foot('ক')(font));
    expect(all(o.docRef.current.project)).toEqual(all(followAll(first, foot('ত')(first)))); expect(all(o.docRef.current.past[1].project)).toEqual(all(first));
  });
  it('the letter is not put on the page anew while a stroke is drawn', async () => {
    const o = open(); o.apply(foot('ক')); gestureBegan(); await wait(900); expect(o.seen).toHaveLength(0); expect(o.rest.waits()).toBe(true); gestureEnded(); for (let k = 0; k < 100 && o.rest.waits(); k++) await wait(20); expect(o.seen).toHaveLength(1); resetGestures();
  }, 15000);
  it('a rest that fails takes the step back, and another project is let be', () => {
    const o = open(); const d = o.docRef.current; const other = { ...font }; o.docRef.current = withStep(d, other, x => x, 'Change'); o.rest.begin({ held: [], prev: font, gen: (function* () { yield; throw new Error('no'); })() }, d); o.rest.finish(); expect(o.errors).toHaveLength(1); expect(o.docRef.current.project).toBe(font); expect(o.docRef.current.past).toHaveLength(0);
    o.apply(foot('ক')); const away = { project: font, past: [], future: [] }; o.rest.drop(); o.docRef.current = away; o.rest.finish(); expect(o.docRef.current).toBe(away);
  });
});
