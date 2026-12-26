// A new font as the wizard makes it, and letters "drawn" in it as the editor does (with everything that follows a change).
import { startFont } from '../src/studio/startFont.js';
import { metricsForScripts } from '../src/fontlab/engine/scripts.js';
import { replaceGlyphs } from '../src/fontlab/engine/edits.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';

export const fontOf = async (picks, scripts, more = {}) => { await loadPathOps().catch(() => {}); return (await startFont({ family: 'Fit', metrics: metricsForScripts(scripts), picks, ...more })).project; };
export const gidOf = (p, ch) => p.glyphs.findIndex(g => !g.removed && g.unicodes.includes(ch.codePointAt(0)));
const boxAt = (x, w, h) => [[{ x, y: 0, on: true }, { x: x + w, y: 0, on: true }, { x: x + w, y: h, on: true }, { x, y: h, on: true }]];
/** Draw a box in each of these letters (each of another width, so that they can be told apart). */
export const draw = (p, chars) => [...chars].reduce((q, ch, k) => { const i = gidOf(q, ch); if (i < 0) throw new Error(`no glyph for ${ch}`); return followAll(q, replaceGlyphs(q, new Map([[i, { ...q.glyphs[i], contours: boxAt(60, 300 + k * 40, 500), advance: 420 + k * 40, edited: true }]]))); }, p);
/** Empty these letters again, as Select all and Delete do. */
export const clear = (p, chars) => [...chars].reduce((q, ch) => { const i = gidOf(q, ch); return followAll(q, replaceGlyphs(q, new Map([[i, { ...q.glyphs[i], contours: [], edited: true }]]))); }, p);
