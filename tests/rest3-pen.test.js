// Weights written with a thicker pen on the same strokes, masters of the pen that follow, and drafts to begin from.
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
import { draftable, hasDraft, withDrafts } from '../src/fontlab/engine/starters.js';
import { draftsLeft, dropDrafts } from '../src/fontlab/engine/drafts.js';

const parseCff = (b) => opentype.parse(b); const make = (chars, metrics = METRIC_PRESETS.latin) => createFont({ family: 'Pen', upm: 1000, metrics, cps: [...chars].map(c => c.codePointAt(0)), opentype, parseCff }); const at = (p, ch) => p.glyphs.findIndex(g => g.unicodes.includes(ch.codePointAt(0)));
const bangla = async (chars) => { const p = await make(chars, METRIC_PRESETS.bengali); return setSource(p, { settings: { ...(p.design?.settings || {}), headline: 650 } }); };
beforeAll(() => loadPathOps());
const B = 'কখগঘচজতনপবমলশসহ';

describe('drafts', () => {
  it('Bangla and Latin letters stand on the heights of the font, as strokes, and are marked', async () => {
    const p = await bangla(B); const all = draftable(p).filter(x => B.includes(x.ch)); expect(all).toHaveLength([...B].length); const { project: q, made } = withDrafts(p, all.map(x => x.gid), { brush: brushById('round'), size: 80 }); expect(made).toBe(all.length); expect(draftsLeft(q)).toHaveLength(made); expect(penShare(q)).toBe(1);
    [...'কবজ'].forEach((c) => { const cs = q.glyphs[at(q, c)].contours; const s = inkSpans(cs, 'y', q.glyphs[at(q, c)].advance * 0.5).at(-1); expect(Math.abs(s[1] - 650)).toBeLessThan(6); expect(Math.abs(exactBounds(cs).yMin)).toBeLessThan(150); });
    const l = await make('nHg.'); const r = withDrafts(l, draftable(l).map(x => x.gid), { brush: brushById('round'), size: 70 }).project; expect(Math.abs(exactBounds(r.glyphs[at(r, 'n')].contours).yMax - l.os2.sxHeight)).toBeLessThan(14); expect(Math.abs(exactBounds(r.glyphs[at(r, 'H')].contours).yMax - l.os2.sCapHeight)).toBeLessThan(14); expect(hasDraft('你')).toBe(false);
  }, 30000);
  it('a letter that is changed is one’s own; the rest can be taken out', async () => {
    const p = await bangla('কবত'); const q = withDrafts(p, draftable(p).map(x => x.gid), { brush: brushById('round'), size: 80 }).project; const k = at(q, 'ক'); const changed = followAll(q, changePieces(q, [k], it => ({ ...it, size: it.size + 10 }))); expect(draftsLeft(changed)).not.toContain(k); expect(changed.glyphs[k].meta.tags).toBeUndefined(); const out = dropDrafts(changed); expect(out.glyphs[k].contours.length).toBeGreaterThan(0); expect(out.glyphs[at(q, 'ব')].contours).toEqual([]);
  }, 30000);
});

describe('weights from the pen', () => {
  it('the Bold of Bangla letters is written again: strokes stay strokes, the headline is one line, the height stays', async () => {
    const p0 = await bangla(B); const p = withDrafts(p0, draftable(p0).filter(x => B.includes(x.ch)).map(x => x.gid), { brush: brushById('round'), size: 80 }).project; const { project: b } = await makeStyle(p, { weight: 700, pen: true }); const top = []; const thick = [];
    [...'কঘতনবমলস'].forEach((c) => { const g = b.glyphs[at(b, c)]; expect(livePieces(g).length).toBe(livePieces(p.glyphs[at(p, c)]).length); const s = inkSpans(g.contours, 'y', 14).at(-1); top.push(Math.round(s[1])); thick.push(Math.round(s[1] - s[0])); }); expect(Math.max(...top) - Math.min(...top)).toBeLessThanOrEqual(2); expect(Math.max(...thick) - Math.min(...thick)).toBeLessThanOrEqual(3); expect(Math.abs(top[0] - 650)).toBeLessThan(8); expect(thick[0]).toBeGreaterThan(95);
  }, 60000);
  it('a master of the pen fits point for point, mixes the width, goes into a variable font and follows a changed stroke', async () => {
    let p = await make('nl'); p = withDrafts(p, draftable(p).map(x => x.gid), { brush: brushById('round'), size: 70 }).project; const pen = penFor(p, 700); expect(pen.ratio).toBeGreaterThan(1.2); p = penMaster(addMaster(p, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }).project, 'Bold', pen); const n = at(p, 'n'); expect(glyphMasterStatus(p, n)).toEqual({ Bold: 'same' }); const wide = (cs) => { const [a, z] = inkSpans(cs, 'x', 150)[0]; return z - a; }; const mid = wide(interpolateGlyph(p, n, { wght: 550 }).contours); expect(Math.abs(mid - (wide(p.glyphs[n].contours) + wide(p.glyphs[n].meta.masters.Bold.contours)) / 2)).toBeLessThan(2); expect(buildFromMasters(p).report.problems || []).toEqual([]);
    const id = livePieces(p.glyphs[n])[0].item.id; const moved = followAll(p, changePieces(p, [n], it => (it.id === id ? { ...it, line: it.line.map(([x, y, ...m]) => [x + 60, y, ...m]) } : it))); const first = (q) => exactBounds([q.glyphs[n].meta.masters.Bold.contours[0]]).xMin; expect(first(moved)).toBeGreaterThan(first(p) + 40); expect(glyphMasterStatus(moved, n)).toEqual({ Bold: 'same' });
    const box = [[[0, 0], [0, 90], [90, 90], [90, 0]].map(([x, y]) => ({ x, y, on: true }))]; const mixed = addPiece(setOutline(p, n, { contours: box }), n, strokePiece({ line: [{ x: 200, y: 40, t: 0 }, { x: 200, y: 500, t: 90 }], size: 70, brush: brushById('round') })); expect(glyphMasterStatus(followAll(p, mixed), n)).toEqual({ Bold: 'same' });
  }, 60000);
});
