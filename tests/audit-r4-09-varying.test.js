// Fourth round of the deep audit: a design on a font with other masters. It drew each master by itself, with other points in each, and
// the letters no longer varied; now they keep their points where that can be, and the Designs page says beforehand which cannot.
import { describe, it, expect, beforeAll, vi } from 'vitest';
import { FONTS } from './designs-hand.js';
import { setHeadline } from '../src/fontlab/engine/headline.js';
import * as pathops from '../src/fontlab/engine/pathops.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { addMaster } from '../src/fontlab/engine/masters.js';
import { penFor } from '../src/fontlab/engine/family.js';
import { penMaster } from '../src/fontlab/engine/penWeight.js';
import { makeConjuncts } from '../src/fontlab/engine/conjunctBuilder.js';
import { designMaker, designsOn, dropDesign, noteDesign, putBy, stopVarying, useDesign as putDesign } from '../src/fontlab/engine/designs.js';
import { edgesApart, farthest, variesTo } from '../src/fontlab/engine/designThere.js';
import { serveShapes } from '../src/fontlab/engine/shapeJobs.js';
import { addLayer, layersOf, setLayer } from '../src/fontlab/engine/layers.js';
import { createShapes } from '../src/fontlab/engine/shapeWorker.js';
import { inOneGo } from '../src/fontlab/engine/pieces.js';
import { soon } from '../src/studio/afterChange.js';
import { lookForHeadlineStops, lookForStops, mayStop } from '../src/studio/stopsVarying.js';

beforeAll(async () => { await pathops.loadPathOps(); });
const step = (p, fn) => followAll(p, fn(p));
/** A font of hand-written letters with a Bold written by a thicker pen. */
const font = (name, conjuncts = []) => {
  let p = { names: [], raw: {}, ...FONTS[name]() }; if (conjuncts.length) p = { ...p, glyphs: [...p.glyphs, { name: 'uni09CD', unicodes: [0x9CD], advance: 0, contours: [], components: [] }] };
  p = step(p, x => addMaster(x, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }).project); p = step(p, x => penMaster(x, 'Bold', penFor(x, 700)));
  return conjuncts.length ? step(p, x => makeConjuncts(x, conjuncts).project) : p;
};
const put = (p, ...ids) => ids.reduce((q, id) => step(q, x => putDesign(x, id, {}).project), p);
const bold = (g) => g.meta.masters.Bold;
/** The Bold as a font of its own. */
const alone = (p) => ({ ...p, design: { settings: p.design.settings }, glyphs: p.glyphs.map(g => ({ ...g, ...(g.meta?.masters?.Bold && { contours: bold(g).contours, advance: bold(g).advance }), meta: undefined })) });
const drawn = (p) => p.glyphs.flatMap((g, i) => (i && g.contours.length ? [i] : []));
const varying = (p) => drawn(p).filter(i => variesTo(p.glyphs[i].contours, bold(p.glyphs[i]).contours));
const MENDED = { Latn: ['corners', 'traps', 'wear', 'ends', 'contrast', 'pen', 'weight', 'width', 'inline', 'shadow'], Beng: ['corners', 'traps', 'wear', 'head-reach', 'weight', 'pen'], Arab: ['corners', 'ends', 'wear', 'weight', 'dots', 'pen'], Taml: ['corners', 'wear', 'shadow', 'weight'], Hani: ['corners', 'wear'], Kana: ['ends', 'inline'] };

describe('a design on a font with another master', () => {
  for (const [name, ids] of Object.entries(MENDED)) it(`${name}: the letters go on varying, and the Bold looks as the design makes it there`, () => {
    const p = font(name); expect(varying(p)).toEqual(drawn(p)); expect(mayStop(p)).toBe(true);
    for (const id of ids) {
      const q = put(p, id); expect([id, varying(q)]).toEqual([id, drawn(q)]); expect(stopVarying(p, q.glyphs.map((g, i) => [i, g]))).toEqual([]);
      if (id === 'pen') continue; // (the pen writes the strokes of the main master, and the Bold follows)
      const want = put(alone(p), id); drawn(q).filter(i => q.glyphs[i].meta.designed).forEach((i) => { /* (one it finds nothing to change in stays as drawn, in every master) */ const [got, own] = [bold(q.glyphs[i]).contours, want.glyphs[i].contours]; const off = [edgesApart(got, own), farthest(got, own)]; expect([id, q.glyphs[i].name, off[0] < 2.6 && off[1] < 6.5, off]).toEqual([id, q.glyphs[i].name, true, off]); });
    }
  });
  // (in a Bold much heavier than the main master a line inside broke, a shadow leaned, serifs cut into the bowl of p: such a letter keeps what the design draws there)
  it('no edge of the Bold lies where one sees that the design did not put it: those letters stop varying instead', () => {
    for (const [name, ids] of [['Beng', ['inline', 'hollow', 'shadow', 'knots', 'ends']], ['Latn', ['serifs', 'shadow', 'ends']], ['Arab', ['inline', 'contrast', 'shadow']], ['Taml', ['finish']]]) {
      const p = font(name); for (const id of ids) { const on = noteDesign(p, id, {}); const want = new Map(designMaker({ ...alone(p), design: { settings: on.design.settings } }, designsOn(on))(drawn(p))); designMaker(on, designsOn(on))(drawn(p)).forEach(([i, g]) => { if (!want.has(i)) { expect([id, g.name, variesTo(g.contours, bold(g).contours)]).toEqual([id, g.name, true]); return; } /* (it finds nothing to change in the Bold, which the pen then writes as the main one) */ const off = farthest(bold(g).contours, want.get(i).contours); expect([id, g.name, off < 6.5, off]).toEqual([id, g.name, true, off]); }); }
    }
  });
  it('two at once: most letters go on varying and the others are counted; and taken off again', async () => {
    for (const [name, a, b] of [['Beng', 'corners', 'shadow'], ['Beng', 'corners', 'wear'], ['Latn', 'wear', 'corners'], ['Arab', 'corners', 'traps']]) { const p = font(name); const q = put(p, a, b); const { gids } = await lookForStops(createShapes({ makeWorker: null }).run, p, noteDesign(noteDesign(p, a, {}), b, {})); expect([name, [...varying(q), ...gids].sort((x, y) => x - y)]).toEqual([name, drawn(q)]); if (b !== 'shadow') expect(varying(q).length * 2).toBeGreaterThan(gids.length * 2 + 1); const off = step(step(q, x => dropDesign(x, a).project), x => dropDesign(x, b).project); drawn(p).forEach((i) => { expect(off.glyphs[i].contours).toEqual(p.glyphs[i].contours); expect(bold(off.glyphs[i]).contours).toEqual(bold(p.glyphs[i]).contours); }); }
  });
  const worker = () => { const w = { postMessage: (data) => { if (!('tools' in data)) port.onmessage({ data: structuredClone(data) }); }, terminate: () => {} }; const port = { postMessage: (data) => { const copy = structuredClone(data); setTimeout(() => w.onmessage?.({ data: copy })); } }; serveShapes(port); return w; };
  it('made by the worker as on the page', async () => {
    const shapes = createShapes({ makeWorker: worker }); for (const [name, id] of [['Beng', 'inline'], ['Latn', 'weight'], ['Arab', 'hollow']]) { const on = noteDesign(font(name), id, {}); const make = designMaker(on, designsOn(on)); const ids = drawn(on); expect([...await putBy(shapes.run, make, ids)].filter(([, g]) => g)).toEqual(make(ids)); }
  });
});

describe('what follows a design that hollows a letter: conjuncts and a headline style', () => {
  // (what was made once is kept, so each way gets the modules anew; the shape tools are loaded only once)
  const fresh = async () => {
    vi.resetModules(); vi.doMock('../src/fontlab/engine/pathops.js', () => ({ ...pathops })); let all = {}; // (one after another: some of them need each other)
    for (const load of [() => import('../src/fontlab/engine/designs.js'), () => import('../src/fontlab/engine/headStyle.js'), () => import('../src/studio/afterChange.js'), () => import('../src/fontlab/engine/pieces.js'), () => import('../src/fontlab/engine/shapeJobs.js'), () => import('../src/fontlab/engine/shapeWorker.js')]) all = { ...all, ...await load() };
    return all;
  };
  it('the same whether the worker makes it or the page does', async () => {
    const p0 = font('Beng', ['ন্ব', 'ক্ত']); const p = step(p0, x => setHeadline(x, { style: 'double', amount: 40 }).project); const looks = (q) => q.glyphs.map(g => [g.name, g.contours, g.advance, g.meta?.masters]);
    for (const ids of [['hollow'], ['corners', 'shadow']]) {
      const go = async (m, how) => { const q = ids.reduce((x, id) => m.useDesign(x, id, {}).project, p); const s = m.soon(p, q); expect(!!s.rest).toBe(true); return how(m, s.rest.gen); };
      const page = await go(await fresh(), (m, gen) => m.inOneGo(gen)); let asked = 0;
      const away = await go(await fresh(), (m, gen) => { const w = () => { const x = { postMessage: (data) => { if (!('tools' in data)) port.onmessage({ data: structuredClone(data) }); }, terminate: () => {} }; const port = { postMessage: (data) => { const copy = structuredClone(data); setTimeout(() => x.onmessage?.({ data: copy })); } }; m.serveShapes(port); return x; }; const { run } = m.createShapes({ makeWorker: w }); return m.inPieces(gen, { run: (...a) => { asked++; return run(...a); } }); });
      expect(asked).toBeGreaterThan(3); /* (two conjuncts, and the style on each) */ expect(looks(away)).toEqual(looks(page));
      // (nobody there to do it: it does the job itself)
      const none = await go(await fresh(), (m, gen) => m.inPieces(gen, { run: () => Promise.reject(new Error('no worker')) })); expect(looks(none)).toEqual(looks(page));
    }
  }, 120000);
});

describe('what the Designs page says before a design is put on', () => {
  const run = createShapes({ makeWorker: null }).run;
  it('counts the very letters and conjuncts that stop, and none where none does', async () => {
    let some = 0;
    for (const [name, conjuncts, ids] of [['Beng', ['ন্ব', 'ক্ত'], ['hollow', 'width', 'corners', 'head-cut']], ['Arab', [], ['hollow', 'corners']], ['Latn', [], ['serifs', 'wear']]]) {
      const p = font(name, conjuncts);
      for (const id of ids) {
        const { gids } = await lookForStops(run, p, noteDesign(p, id, {})); const q = put(p, id); const before = varying(p); const after = varying(q); expect([id, gids.slice().sort((a, b) => a - b)]).toEqual([id, before.filter(i => !after.includes(i))]);
        some += gids.length; if (id === 'corners' || id === 'wear') expect(gids).toEqual([]);
      }
    }
    expect(some).toBeGreaterThan(5);
  });
  it('a letter with a locked layer stays as it is, so it goes on varying: it is not counted, nor the conjunct built of it', async () => {
    const box = [[200, 100], [200, 160], [260, 160], [260, 100]].map(([x, y]) => ({ x, y, on: true })); const p0 = font('Beng', ['ন্ব']); const gid = p0.glyphs.findIndex(g => g.unicodes.includes(0x9A8));
    const p = step(p0, x => ({ ...x, glyphs: x.glyphs.map((g, i) => { if (i !== gid) return g; const q = addLayer(g, { kind: 'ink', contours: [box] }); return setLayer(q, layersOf(q).filter(l => l.kind === 'ink')[0].id, { lock: true }); }) }));
    const { gids } = await lookForStops(run, p, noteDesign(p, 'hollow', {})); expect(gids.length).toBeGreaterThan(0); expect(gids).not.toContain(gid); const kept = soon(p, putDesign(p, 'hollow', {}).project); const all = kept.rest ? inOneGo(kept.rest.gen) : kept.project; expect(kept.kept.map(k => k.gid)).toEqual([gid]); expect(gids.slice().sort((a, b) => a - b)).toEqual(varying(p).filter(i => !varying(all).includes(i)));
  });
  it('with a headline style on, and before one is put on: Shadow and Double together stop letters that vary with either', async () => {
    const p = font('Beng', ['ন্ব']); const style = (q, how) => step(q, x => setHeadline(x, { style: how, amount: 40 }).project); const lost = (a, b) => { const l = varying(b); return varying(a).filter(i => !l.includes(i)); }; const sorted = (l) => l.slice().sort((a, b) => a - b);
    const styled = style(p, 'double'); const shadowed = put(p, 'shadow'); const [one, two] = [put(styled, 'shadow'), style(shadowed, 'double')]; expect(lost(p, styled)).toEqual([]); expect(lost(shadowed, two).length).toBeGreaterThan(0);
    expect(sorted((await lookForStops(run, styled, noteDesign(styled, 'shadow', {}))).gids)).toEqual(lost(styled, one)); expect(sorted((await lookForHeadlineStops(run, shadowed, { style: 'double', amount: 40 })).gids)).toEqual(lost(shadowed, two)); expect((await lookForHeadlineStops(run, p, { style: 'double', amount: 40 })).gids).toEqual([]);
  });
  it('nothing in a font without other masters, and it stops when it is not wanted', async () => {
    const p = { names: [], raw: {}, ...FONTS.Latn() }; expect(mayStop(p)).toBe(false); const halt = new AbortController(); halt.abort(); const q = font('Latn'); expect(await lookForStops(run, q, noteDesign(q, 'hollow', {}), { signal: halt.signal })).toBe(null);
  });
});
