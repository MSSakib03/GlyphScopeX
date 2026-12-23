import { describe, it, expect, beforeAll } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject, glyphBounds, compileProject } from '../src/fontlab/engine/project.js';
import { loadPathOps, strokeContours, offsetOutline } from '../src/fontlab/engine/pathops.js';
import { boundsOfContours } from '../src/fontlab/engine/outline.js';
import { ACTIONS, actionById, defaultsOf, settingOk, runAction, roundCorners, roughen } from '../src/fontlab/engine/effects.js';

const open = (buf) => openProject(buf, { parseCff: (b) => opentype.parse(b) });
const gid = (p, n) => p.glyphs.findIndex(g => g.name === n);
const on = (x, y) => ({ x, y, on: true });
const square = [[on(0, 0), on(0, 100), on(100, 100), on(100, 0)]];

describe('effects', () => {
  beforeAll(async () => { await loadPathOps(); });

  it('makes outlines heavier and lighter by the amount on each side', () => {
    const b = boundsOfContours(offsetOutline(square, 10));
    expect([b.xMin, b.yMin, b.xMax, b.yMax]).toEqual([-10, -10, 110, 110]);
    const l = boundsOfContours(offsetOutline(square, -10));
    expect([l.xMin, l.yMin, l.xMax, l.yMax]).toEqual([10, 10, 90, 90]);
  });

  it('strokes an outline into a hollow band', () => {
    const band = strokeContours(square, 20);
    expect(band.length).toBe(2); // the outer and inner edge
  });

  it('rounds corners between lines only', () => {
    const out = roundCorners(square, 20)[0];
    expect(out.length).toBe(12);
    expect(out.filter(p => !p.on).map(p => [p.x, p.y])).toEqual([[0, 0], [0, 100], [100, 100], [100, 0]]);
    expect(roughen(square, 0)).toEqual(square);
  });

  it('runs actions on glyphs and keeps the side bearings', async () => {
    const p = await open(makeTestFontBuffer());
    const B = gid(p, 'B');
    const b0 = glyphBounds(p, B);
    const bolder = actionById('weight');
    const r = runAction(p, bolder, { amount: 20, keepHeight: true }, [B]);
    expect(r.changed).toEqual([B]);
    const b1 = glyphBounds(r.project, B);
    expect(b1.xMin).toBe(b0.xMin);
    expect([b1.yMin, b1.yMax]).toEqual([b0.yMin, b0.yMax]);
    expect(b1.xMax - b1.xMin).toBe(b0.xMax - b0.xMin + 40);
    expect(r.project.glyphs[B].advance).toBe(p.glyphs[B].advance + 40);
    const w = runAction(p, actionById('width'), { width: 700, centre: true }, [B]).project;
    const bw = glyphBounds(w, B);
    expect(w.glyphs[B].advance).toBe(700);
    expect(bw.xMin).toBe(Math.round((700 - (b0.xMax - b0.xMin)) / 2));
    const s = runAction(p, actionById('slant'), { angle: 12 }, [B]).project;
    expect(glyphBounds(s, B).xMin).toBe(b0.xMin);
    expect(compileProject(r.project).byteLength).toBeGreaterThan(0);
  });

  it('has defaults for every action', () => {
    ACTIONS.forEach(a => (a.settings || []).forEach(s => expect(settingOk(s, defaultsOf(a)[s.key]), `${a.id} ${s.key}`).toBe(true)));
    ACTIONS.forEach(a => (a.settings || []).filter(s => s.type === 'bool').forEach(s => expect(typeof defaultsOf(a)[s.key]).toBe('boolean')));
  });
});
