// What the layers of a glyph need of the shape tools (pathops.js), and the outline a glyph has in the font.
//
// layers.js knows no shape tools: the functions that join, cut out and keep the overlap are handed to it. They
// are there once the shape tools have loaded (`loadPathOps`); before that a layer that is cut out or kept is
// simply left out of what is shown, and a font is never made without them (`readyForFont`).

import { loadPathOps, pathOpsReady, removeOverlaps, combine } from './pathops';
import { matchContours } from './matchmaker';
import { exportContours, forExport, layersNeedShapes } from './layers';

const OPS = {
  join: removeOverlaps,
  subtract: (a, b) => combine(a, b, 'difference'),
  intersect: (a, b) => combine(a, b, 'intersect'),
  match: (main, there) => matchContours(main, there)?.contours, // a master's result in the main one's order
};
/** The functions layers.js takes for merging, flattening and the font: all of them once the shape tools have loaded, none before. */
export const layerOps = () => (pathOpsReady() ? OPS : {});

const shipped = new WeakMap(); // a glyph → its outline in the font, and whether the shape tools were there when it was made
/** The contours of a glyph as they go into the font: `glyph.contours` itself unless a layer is cut out, kept or left out. */
export const shippedContours = (g) => {
  if (!g?.meta?.layers) return g?.contours || [];
  const ready = pathOpsReady(); const had = shipped.get(g);
  if (had && had.ready === ready) return had.contours;
  const contours = exportContours(g, layerOps());
  shipped.set(g, { ready, contours });
  return contours;
};
const samePoints = (a, b) => a === b || (a.length === b.length && a.every((c, i) => c === b[i] || (c.length === b[i].length && c.every((q, k) => { const o = b[i][k]; return q.x === o.x && q.y === o.y && !q.on === !o.on && !q.cubic === !o.cubic; }))));
/** Whether a glyph has another outline in the font than it had: drawn anew, or a layer of it was cut out, kept, left out of the font or put back in. */
export const inkChanged = (was, g) => was.contours !== g.contours || (was.meta?.layers !== g.meta?.layers && !samePoints(shippedContours(was), shippedContours(g)));
/** The project as the font is made from it (layers.js `forExport`). */
export const forFont = (p) => forExport(p, layerOps());
const alone = new WeakMap(); // a glyph → the same as it goes into the font, and whether the shape tools were there when it was made
/** The project with one glyph, and what it is built from, as the font has them: enough to show that glyph. */
export const forFontAt = (p, gid) => {
  const seen = new Set(); let glyphs = null;
  const add = (i, depth = 0) => {
    const g = p.glyphs[i]; if (!g || seen.has(i) || depth > 16) return; seen.add(i); g.components?.forEach(c => add(c.glyph, depth + 1)); if (!g.meta?.layers) return;
    const ready = pathOpsReady(); let had = alone.get(g); if (had?.ready !== ready) { had = { ready, g: forExport({ glyphs: [g] }, layerOps()).glyphs[0] }; alone.set(g, had); }
    if (had.g !== g) { glyphs ||= p.glyphs.slice(); glyphs[i] = had.g; }
  };
  add(gid); return glyphs ? { ...p, glyphs } : p;
};
/** Wait for the shape tools when the layers of this project need them for the font. */
export const readyForFont = (p) => (p && !pathOpsReady() && layersNeedShapes(p) ? loadPathOps() : Promise.resolve());
