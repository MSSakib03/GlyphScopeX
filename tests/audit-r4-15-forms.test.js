// The Shaping test of the Features page makes the forms consonants take in clusters, and says what it made.
import { describe, expect, it } from 'vitest';
import * as opentype from 'opentype.js';
import { createFont } from '../src/fontlab/engine/newFont.js';
import { makeClusterForms } from '../src/fontlab/engine/conjuncts.js';
import { clusterForms, endsOnMany, formsMade, runTool, staying } from '../src/studio/scriptTools.js';
import { addLayer, setLayer } from '../src/fontlab/engine/layers.js';
import { keepLocked } from '../src/fontlab/engine/lockedLayers.js';
import { findCorners } from '../src/fontlab/engine/corners.js';

const font = (...cps) => createFont({ family: 'T', metrics: { ascender: 800, descender: -200, lineGap: 0, xHeight: 500, capHeight: 700 }, cps, opentype });
const fresh = (p, res) => res.project.glyphs.slice(p.glyphs.length).filter(g => !g.unicodes.length);

describe('the forms of a script in the Shaping test', () => {
  it('are made in an opened Sinhala font without the zero-width joiner too: the joiner comes with them', async () => {
    const whole = await font(0x0D9A, 0x0DBB, 0x0DBA, 0x0DCA); // (a font begun here has the joiner; one that was opened may lack it)
    const p = { ...whole, glyphs: whole.glyphs.map(g => (g.unicodes.includes(0x200D) ? { ...g, unicodes: g.unicodes.filter(c => c !== 0x200D) } : g)) }; expect(makeClusterForms(p, 'Sinh').rules).toBe(0); // (said to be there already)
    const res = clusterForms(p, 'Sinh'); expect(res.rules).toBeGreaterThan(0); expect(res.project.glyphs.some(g => g.unicodes.includes(0x200D))).toBe(true);
  });
  it('are said to be copies or empty, as they are', async () => {
    const all = await Promise.all([[0x0915, 0x0930, 0x0937, 0x094D], [0x1780, 0x179A, 0x1781, 0x17D2], [0x0D9A, 0x0DBB, 0x0DBA, 0x0DCA]].map(async (cps, i) => { const p = await font(...cps); const res = clusterForms(p, ['Deva', 'Khmr', 'Sinh'][i]); const made = fresh(p, res); return { said: formsMade(p, res), n: made.length, bare: made.filter(g => !g.components.length && !g.contours.length).length }; }));
    all.forEach(({ said, n, bare }) => {
      expect(n).toBeGreaterThan(0); expect(said.startsWith(`${n} form`)).toBe(true); expect(/empty/.test(said)).toBe(bare > 0); expect(/cop(y|ies)/.test(said)).toBe(bare < n);
    });
    expect(all.some(x => x.bare)).toBe(true); // (each was called a copy)
  });
});

describe('a tool for many letters, some of which have a locked layer', () => {
  const box = (x, y, w = 200) => [[x, y], [x, y + w], [x + w, y + w], [x + w, y]].map(([px, py]) => ({ x: px, y: py, on: true }));
  const letter = (ch, lock) => setLayer(addLayer({ name: ch, unicodes: [ch.codePointAt(0)], advance: 600, contours: [box(50, 0)], components: [], meta: {} }, { name: 'Top', contours: [box(300, 200, 120)] }), 'i1', { lock });
  const fontOf = (...locks) => ({ upm: 1000, design: { axes: [], masters: [], settings: {} }, glyphs: [{ name: '.notdef', unicodes: [], contours: [], components: [], advance: 500, meta: {} }, ...locks.map((l, i) => letter('abc'[i], l))] });
  const spots = (g) => findCorners(g.contours, { least: 10 }); const how = { end: 'cut', size: 100, corner: true, unit: 20 };
  it('counts only those that were changed', () => {
    const p = fontOf(true, false, false); const { project, n } = endsOnMany(p, [1, 2, 3], spots, how);
    expect(keepLocked(p, project).kept.map(k => k.gid)).toEqual([1]); expect(n).toBe(2); expect(staying(p, project, [1, 2, 3])).toEqual([2, 3]);
  });
  it('says nothing of its own where every letter was given back: that was said already', async () => {
    const say = async (p) => { const said = []; const apply = (fn) => { const { project } = keepLocked(p, fn(p)); return project === p ? false : undefined; }; runTool(apply, q => endsOnMany(q, [1, 2], spots, how), 'Set the corners', r => said.push(r.n)); await new Promise((ok) => { setTimeout(ok, 5); }); return said; };
    expect(await say(fontOf(true, true))).toEqual([]); expect(await say(fontOf(true, false))).toEqual([1]);
    expect(await say({ ...fontOf(), glyphs: fontOf(false, false).glyphs.map(g => ({ ...g, contours: [], meta: {} })) })).toEqual([0]); // (no corner found: told)
  });
});
