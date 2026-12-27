// Weights written with a thicker pen on the same strokes, masters of the pen that follow.
import { describe, it, expect, beforeAll } from 'vitest';
import * as opentype from 'opentype.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { exactBounds } from '../src/fontlab/engine/outline.js';
import { inkSpans } from '../src/fontlab/engine/stems.js';
import { makeStyle, penFor } from '../src/fontlab/engine/family.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { addPiece, changePieces, livePieces, strokePiece } from '../src/fontlab/engine/live.js';
import { brushById } from '../src/fontlab/engine/brushSet.js';
import { addMaster, buildFromMasters, glyphMasterStatus, interpolateGlyph } from '../src/fontlab/engine/masters.js';
import { penMaster, penShare } from '../src/fontlab/engine/penWeight.js';
import { setSource } from '../src/fontlab/engine/source.js';
import { setOutline } from '../src/fontlab/engine/edits.js';

const parseCff = (b) => opentype.parse(b); const make = (chars, metrics = METRIC_PRESETS.latin) => createFont({ family: 'Pen', upm: 1000, metrics, cps: [...chars].map(c => c.codePointAt(0)), opentype, parseCff }); const at = (p, ch) => p.glyphs.findIndex(g => g.unicodes.includes(ch.codePointAt(0)));
const bangla = async (chars) => { const p = await make(chars, METRIC_PRESETS.bangla); return setSource(p, { settings: { ...(p.design?.settings || {}), headline: 650 } }); };
beforeAll(() => loadPathOps());
const B = 'কখগঘচজতনপবমলশসহ';

/** Letters written with a round pen by lines made for this test: a headline with a stem and a bowl, an arch, a stem. */
const LINES = { n: [[[80, 40], [80, 460]], [[80, 300], [160, 440], [280, 460], [360, 380], [370, 40]]], l: [[[80, 40], [80, 660]]] }; const hung = (k) => [[[0, 610], [500, 610]], [[380, 610], [380, 40]], [[380, 480], [120 + k * 12, 330], [380, 60 + k * 10]]];
const write = (p, chars, size) => { let q = p; [...chars].forEach((ch, k) => { const gid = at(q, ch); (LINES[ch] || hung(k)).forEach((l) => { const pts = l.slice(1).flatMap((b, i) => Array.from({ length: 12 }, (_, j) => ({ x: l[i][0] + ((b[0] - l[i][0]) * j) / 12, y: l[i][1] + ((b[1] - l[i][1]) * j) / 12 }))); pts.push({ x: l.at(-1)[0], y: l.at(-1)[1] }); q = addPiece(q, gid, strokePiece({ line: pts.map((o, i) => ({ ...o, t: i * 8 })), size, brush: brushById('round') })); }); const glyphs = q.glyphs.slice(); glyphs[gid] = { ...glyphs[gid], advance: 500 }; q = { ...q, glyphs }; }); return q; };

describe('weights from the pen', () => {
  it('the Bold of Bangla letters is written again: strokes stay strokes, the headline is one line, the height stays', async () => {
    const p = write(await bangla(B), B, 80); const { project: b } = await makeStyle(p, { weight: 700, pen: true }); const top = []; const thick = [];
    [...'কঘতনবমলস'].forEach((c) => { const g = b.glyphs[at(b, c)]; expect(livePieces(g).length).toBe(livePieces(p.glyphs[at(p, c)]).length); const s = inkSpans(g.contours, 'y', 14).at(-1); top.push(Math.round(s[1])); thick.push(Math.round(s[1] - s[0])); }); expect(Math.max(...top) - Math.min(...top)).toBeLessThanOrEqual(2); expect(Math.max(...thick) - Math.min(...thick)).toBeLessThanOrEqual(3); expect(Math.abs(top[0] - 650)).toBeLessThan(8); expect(thick[0]).toBeGreaterThan(95);
  }, 60000);
  it('a master of the pen fits point for point, mixes the width, goes into a variable font and follows a changed stroke', async () => {
    let p = await make('nl'); p = write(p, 'nl', 70); const pen = penFor(p, 700); expect(pen.ratio).toBeGreaterThan(1.2); p = penMaster(addMaster(p, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }).project, 'Bold', pen); const n = at(p, 'n'); expect(glyphMasterStatus(p, n)).toEqual({ Bold: 'same' }); const wide = (cs) => { const [a, z] = inkSpans(cs, 'x', 150)[0]; return z - a; }; const mid = wide(interpolateGlyph(p, n, { wght: 550 }).contours); expect(Math.abs(mid - (wide(p.glyphs[n].contours) + wide(p.glyphs[n].meta.masters.Bold.contours)) / 2)).toBeLessThan(2); expect(buildFromMasters(p).report.problems || []).toEqual([]);
    const id = livePieces(p.glyphs[n])[0].item.id; const moved = followAll(p, changePieces(p, [n], it => (it.id === id ? { ...it, line: it.line.map(([x, y, ...m]) => [x + 60, y, ...m]) } : it))); const first = (q) => exactBounds([q.glyphs[n].meta.masters.Bold.contours[0]]).xMin; expect(first(moved)).toBeGreaterThan(first(p) + 40); expect(glyphMasterStatus(moved, n)).toEqual({ Bold: 'same' });
    const box = [[[0, 0], [0, 90], [90, 90], [90, 0]].map(([x, y]) => ({ x, y, on: true }))]; const mixed = addPiece(setOutline(p, n, { contours: box }), n, strokePiece({ line: [{ x: 200, y: 40, t: 0 }, { x: 200, y: 500, t: 90 }], size: 70, brush: brushById('round') })); expect(glyphMasterStatus(followAll(p, mixed), n)).toEqual({ Bold: 'same' });
  }, 60000);
});
