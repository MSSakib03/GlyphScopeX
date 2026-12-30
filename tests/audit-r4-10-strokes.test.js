// Audit round 4, area 10: strokes of the brush.
import { beforeAll, describe, expect, it } from 'vitest';
import * as opentype from 'opentype.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { inkSpans } from '../src/fontlab/engine/stems.js';
import { makeStyle, penFor } from '../src/fontlab/engine/family.js';
import { addPiece, livePieces, strokePiece } from '../src/fontlab/engine/live.js';
import { brushById } from '../src/fontlab/engine/brushSet.js';
import { addMaster } from '../src/fontlab/engine/masters.js';
import { penMaster } from '../src/fontlab/engine/penWeight.js';

const parseCff = (b) => opentype.parse(b); const make = (chars) => createFont({ family: 'Pen', upm: 1000, metrics: METRIC_PRESETS.latin, cps: [...chars].map(c => c.codePointAt(0)), opentype, parseCff });
const at = (p, ch) => p.glyphs.findIndex(g => g.unicodes.includes(ch.codePointAt(0)));
beforeAll(() => loadPathOps());
const upright = (x, nibs) => ({ ...strokePiece({ line: Array.from({ length: 13 }, (_, i) => ({ x, y: 40 + i * 50, t: i * 8 })), size: 70, brush: brushById('round') }), ...(nibs && { nibs }) });
const WIDER = [{ at: 0.1, size: 70 }, { at: 0.5, size: 126 }, { at: 0.9, size: 70 }]; // (as the width handles leave it: 1.8 times as wide in the middle)
/** How wide the ink is half way up. */
const middle = (cs) => { const [a, z] = inkSpans(cs, 'x', 340)[0]; return z - a; };

describe('a stroke with a width set by hand', () => {
  it('is as much wider in a Bold written with the pen as every other place', async () => {
    let p = await make('lI'); p = addPiece(p, at(p, 'l'), upright(120)); p = addPiece(p, at(p, 'I'), upright(150, WIDER));
    const [l, I] = [at(p, 'l'), at(p, 'I')]; expect(middle(p.glyphs[I].contours)).toBeGreaterThan(middle(p.glyphs[l].contours) * 1.6);
    const pen = penFor(p, 700); expect(pen.ratio).toBeGreaterThan(1.2);
    const q = penMaster(addMaster(p, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }).project, 'Bold', pen); const grown = (i) => middle(q.glyphs[i].meta.masters.Bold.contours) / middle(p.glyphs[i].contours);
    expect(grown(l)).toBeCloseTo(pen.ratio, 1); expect(grown(I)).toBeCloseTo(pen.ratio, 1);
    const { project: b } = await makeStyle(p, { weight: 700, pen: true }); expect(middle(b.glyphs[I].contours) / middle(p.glyphs[I].contours)).toBeCloseTo(middle(b.glyphs[l].contours) / middle(p.glyphs[l].contours), 1);
    expect(livePieces(b.glyphs[I])[0].item.nibs.map(o => Math.round(o.size))).toEqual(WIDER.map(o => Math.round(o.size * pen.ratio)));
  }, 60000);
});
