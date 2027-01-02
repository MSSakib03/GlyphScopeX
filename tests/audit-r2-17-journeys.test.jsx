// Faults found by going through the built app as a person does (audit round 2, area 17).
import { readdirSync, readFileSync } from 'fs';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { describe, it, expect, beforeAll } from 'vitest';
import * as opentype from 'opentype.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { makeStyle, penFor } from '../src/fontlab/engine/family.js';
import { addPiece, strokePiece } from '../src/fontlab/engine/live.js';
import { brushById } from '../src/fontlab/engine/brushSet.js';
import { addMaster, masterAsProject } from '../src/fontlab/engine/masters.js';
import { fitMade, penMaster } from '../src/fontlab/engine/penWeight.js';
import { openHeadlines, sidesState, sidesToCheck, withProposedSides } from '../src/fontlab/engine/sidesAfterStroke.js';
import { setSource } from '../src/fontlab/engine/source.js';
import { svgToContours } from '../src/fontlab/engine/svgImport.js';
import { startFont, svgLeft } from '../src/studio/startFont.js';
import { WeakSpots } from '../src/studio/PointAids.jsx';
import { sameToasts, standing } from '../src/toasts.js';

const parseCff = (b) => opentype.parse(b);
beforeAll(() => loadPathOps());

describe('a heavier style of letters written with a round pen', () => {
  const at = (p, ch) => p.glyphs.findIndex(g => g.unicodes.includes(ch.codePointAt(0)));
  const chars = 'কনবল'; let font = null;
  const line = (pts) => pts.slice(1).flatMap((b, i) => Array.from({ length: 13 }, (_, j) => ({ x: pts[i][0] + ((b[0] - pts[i][0]) * j) / 12, y: pts[i][1] + ((b[1] - pts[i][1]) * j) / 12, t: (i * 13 + j) * 8 })));
  beforeAll(async () => {
    let p = await createFont({ family: 'Pen', upm: 1000, metrics: METRIC_PRESETS.bangla, cps: [...chars].map(c => c.codePointAt(0)), opentype, parseCff });
    p = setSource(p, { settings: { ...(p.design?.settings || {}), headline: 650 } });
    [...chars].forEach((ch, k) => { [[[20, 610], [500, 610]], [[380, 610], [380, 40]], [[380, 480], [120 + k * 12, 330], [380, 60 + k * 10]]].forEach((l) => { p = addPiece(p, at(p, ch), strokePiece({ line: line(l), size: 80, brush: brushById('round') })); }); });
    font = withProposedSides(p, [...chars].map(c => at(p, c))).project;
  }, 60000);
  const open = (p) => openHeadlines(p).map(x => p.glyphs[x.gid].name);

  it('keeps its headline whole from letter to letter, written again or grown', async () => {
    expect(open(font)).toEqual([]);
    for (const style of [{ weight: 700, pen: true }, { weight: 900, pen: true }, { weight: 700 }, { weight: 300, pen: true }]) { const { project } = await makeStyle(font, style); expect(open(project), JSON.stringify(style)).toEqual([]); }
  }, 60000);
  it('the letters of a font that was opened have their own sides: nothing is said of them until they are changed here', () => {
    const at0 = at(font, 'ক'); const bare = { ...font, glyphs: font.glyphs.map(g => (g.meta?.sidesBy ? { ...g, meta: { ...g.meta, sidesBy: undefined } } : g)) };
    expect(sidesState(bare, at0).note).toMatch(/^Sides not set yet/); const opened = { ...bare, opened: true };
    expect(sidesState(opened, at0)).toMatchObject({ state: 'own', note: '' }); expect(sidesToCheck(opened)).toEqual([]); expect(openHeadlines(opened)).toEqual([]);
  });
  it('and so do the masters made from it', async () => {
    const pen = penFor(font, 700); const withPen = penMaster(addMaster(font, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }).project, 'Bold', pen);
    expect(open(masterAsProject(withPen, 'Bold'))).toEqual([]);
    const made = fitMade(font, (await makeStyle(font, { weight: 700, from: 400 })).project, pen);
    expect(open(masterAsProject(addMaster(font, { name: 'Bold', location: { wght: 700 }, source: made, axis: { tag: 'wght', name: 'Weight', default: 400 } }).project, 'Bold'))).toEqual([]);
  }, 60000);
});

describe('messages after the Studio was left', () => {
  // react-hot-toast 2.6: a hook that goes takes the first listener off the list, not its own; after two parts had gone, the Toaster heard nothing more
  it('only what is always on the screen listens to the library itself', () => {
    const files = (d) => readdirSync(d, { withFileTypes: true }).flatMap(x => (x.isDirectory() ? files(`${d}/${x.name}`) : /\.jsx?$/.test(x.name) ? [`${d}/${x.name}`] : []));
    expect(files('src').filter(f => /\buse(ToasterStore|Toaster)\b/.test(readFileSync(f, 'utf8')))).toEqual(['src/ToastRoom.jsx']);
  });
  it('the others hear of each message once, and when it goes', () => {
    const one = { id: '1', visible: true, type: 'success', message: 'Done', createdAt: 5, dismissed: false }; let told = 0; const off = standing.subscribe(() => { told++; });
    standing.set([one]); standing.set([{ ...one }]); expect(told).toBe(1); expect(sameToasts([one], [{ ...one, height: 30 }])).toBe(true);
    standing.set([{ ...one, visible: false }]); expect(told).toBe(2); standing.set([]); expect(told).toBe(3); off();
  });
});

describe('a font begun from SVG files', () => {
  it('says which files, and which lines, did not come in', async () => {
    const svg = (inner) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${inner}</svg>`; const bar = '<rect y="10" width="100" height="12"/>'; const ring = '<circle cx="50" cy="60" r="30" fill="none" stroke="#000" stroke-width="10"/>';
    const svgs = [{ name: 'a.svg', text: svg(bar) }, { name: 'b.svg', text: svg(bar + ring) }, { name: 'c.svg', text: svg(ring) }, { name: 'd.svg', text: '<svg><bad' }];
    const { notes, left } = await startFont({ family: 'Set', metrics: METRIC_PRESETS.latin, picks: [], extra: 'abcd', svgs });
    expect(notes).toContain('2 drawings placed'); expect(left).toBe('No filled shape was found in c.svg, d.svg. Lines were left out of b.svg. Turn strokes into outlines in your drawing program, and import those drawings again.');
    expect((await startFont({ family: 'Set', metrics: METRIC_PRESETS.latin, picks: [], extra: 'a', svgs: svgs.slice(0, 1) })).left).toBe('');
    expect(svgLeft({ skipped: ['1', '2', '3', '4', '5'], lines: [] })).toMatch(/in 1, 2, 3 and 2 more\./);
  }, 30000);
  it('counts a line element as a line', () => { const of = (x) => svgToContours(`<svg viewBox="0 0 10 10">${x}</svg>`).strokes; expect(of('<line x1="1" y1="1" x2="9" y2="9" stroke="black"/>')).toBe(1); expect(of('<line x1="1" y1="1" x2="9" y2="9"/>')).toBe(0); });
});

describe('what a phone and small text need', () => {
  it('the words at a weak spot end inside the window, and do not lie over each other', () => {
    const spots = [{ ci: 0, i: 0, kind: 'handle', label: 'Handle too long (loop)', at: 0 }, { ci: 0, i: 1, kind: 'stem', label: 'Stem {n} thinner than the others', vars: { n: 4 }, at: 0 }];
    const html = renderToString(<WeakSpots spots={spots} at={() => ({ x: 380, y: 300 })} size={{ w: 390, h: 500 }} onMend={() => {}} />);
    const at = [...html.matchAll(/<button[^>]*style="left:(\d+)px;top:(\d+)px"/g)].map(m => [Number(m[1]), Number(m[2])]); expect(at.length).toBe(2);
    expect(at[0][0]).toBeLessThanOrEqual(390 - 195); expect(at[1][0]).toBeLessThanOrEqual(390 - 240); expect(at[1][1] - at[0][1]).toBeGreaterThanOrEqual(34);
  });
  it('the gray of small text can be read on the pale grounds', async () => {
    const css = (await import('node:fs')).readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
    const light = (rgb) => rgb.map(v => v / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0);
    const ratio = (a, b) => { const [x, y] = [light(a), light(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
    // the two sets of colours the style sheet has, light and dark: one for every page (a second sheet for the first pages is gone)
    const sets = [...css.matchAll(/\{([^{}]*--(?:gray-50|ink):[^{}]*)\}/g)].map(m => Object.fromEntries([...m[1].matchAll(/--([\w-]+):\s*(\d+) (\d+) (\d+)/g)].map(x => [x[1], x.slice(2).map(Number)])));
    expect(sets).toHaveLength(2); expect(css).not.toContain('one-ink'); let seen = 0;
    sets.forEach((c) => {
      if (c['gray-50'] && c['gray-500'] && light(c['gray-500']) < 0.2) { seen++; [c['gray-50'], c['gray-100'], [255, 255, 255], [254, 242, 242]].forEach(on => expect(ratio(on, c['gray-500']), `gray on ${on}`).toBeGreaterThanOrEqual(4.5)); }
      if (c.ink && c.paper) { seen++; ['ink', 'quiet'].forEach(t => ['paper', 'wash'].forEach(on => expect(ratio(c[on], c[t]), `${t} on ${on}`).toBeGreaterThanOrEqual(4.5))); expect(ratio(c.press, c.onpress)).toBeGreaterThanOrEqual(4.5); }
    });
    expect(seen).toBe(3);
    const [day, night] = sets; const mix = (top, under, part) => top.map((v, i) => v * part + under[i] * (1 - part));
    // the quiet grays and the words of what is chosen, on the grounds they stand on
    ['gray-300', 'gray-400', 'gray-500', 'brand-300', 'brand-400'].forEach(t => ['gray-900', 'gray-800'].forEach(on => expect(ratio(night[on], night[t]), `dark: ${t} on ${on}`).toBeGreaterThanOrEqual(4.5)));
    ['brand-300', 'gray-300', 'gray-400'].forEach(t => expect(ratio(mix(night['brand-900'], night.paper, 0.5), night[t]), `dark: ${t} on a chosen row`).toBeGreaterThanOrEqual(4.5));
    ['brand-700', 'gray-500'].forEach(t => ['brand-50', 'paper'].forEach(on => expect(ratio(day[on], day[t]), `${t} on ${on}`).toBeGreaterThanOrEqual(4.5)));
    sets.forEach(c => expect(ratio(c['brand-600'], c.onpress)).toBeGreaterThanOrEqual(4.5));
    // the light theme has no gray and no accent of another hue than the ink's; in the dark one the grounds are a warm black and the accent is green
    Object.entries(day).filter(([k]) => k !== 'mark').forEach(([k, [red, green, blue]]) => expect(red <= green && green <= blue, k).toBe(true));
    Object.entries(night).forEach(([k, [red, green, blue]]) => expect(/^brand|^press/.test(k) ? green > blue && green > red : red >= green && green >= blue, `dark: ${k}`).toBe(true));
  });
});
