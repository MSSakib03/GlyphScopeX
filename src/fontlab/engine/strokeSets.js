// Strokes changed together: what the Brush's own sliders do to the stroke painted last (D82), the smoothing of every
// stroke of a letter (D30), and the strokes that were painted with an earlier form of a brush (D81).

import { brushNow } from './brushSet';
import { livePieces } from './live';

/** The step of a "Smooth" slider in units: 20 steps from "as drawn" to very smooth, whatever the units of the em. */
export const smoothStep = (upm) => upm * 0.006;
export const smoothOf = (item, upm) => Math.min(20, Math.round((item?.steady || 0) / smoothStep(upm)));
/** Whether a stroke has a shake to take out: not one of two places, which is straight as it is. */
export const canSmooth = (item) => item?.kind === 'stroke' && item.line?.length > 2;
/** A stroke smoothed so much; 0: as the hand drew it. The same stroke where nothing changes. */
export const smoothed = (item, level, upm) => {
  if (!canSmooth(item) || smoothOf(item, upm) === level) return item;
  const next = { ...item, steady: Math.round(level * smoothStep(upm) * 10) / 10 }; if (!level) delete next.steady; return next;
};
/** How smooth the strokes of a letter are: { n, level (of the first), mixed }. */
export const smoothOfAll = (items, upm) => { const l = items.filter(canSmooth).map(x => smoothOf(x, upm)); return { n: l.length, level: l.length ? Math.round(l.reduce((a, b) => a + b, 0) / l.length) : 0, mixed: l.some(v => v !== l[0]) }; };

/**
 * What a change of the Brush's own settings means for a stroke that is there: { size?, brush?, steady? }, or null when it
 * means nothing for it.
 * @param patch  the change of the tab: brush (width), brushTip (the brush), brushSteady (0 to 10)
 * @param reach  (level) → how far that takes the shake out, in units
 */
export const strokePatch = (patch, reach) => {
  const out = {};
  if (Number.isFinite(patch?.brush)) out.size = patch.brush; if (patch?.brushTip) out.brush = patch.brushTip; if (Number.isFinite(patch?.brushSteady)) out.steady = Math.round(reach(patch.brushSteady) * 10) / 10 || undefined;
  return Object.keys(out).length ? out : null;
};

// --- strokes painted with an earlier form of a brush --------------------------------------------------------------

const texts = new WeakMap();
/** What a brush paints, as text: its name and description do not matter, and an amount of 0 is the same as none. */
const paints = (b) => { let t = texts.get(b); if (t === undefined) { const { name: _n, about: _a, group: _g, own: _o, ...rest } = b; Object.keys(rest).forEach((k) => { if (rest[k] === undefined || rest[k] === null || rest[k] === 0) delete rest[k]; }); t = JSON.stringify(Object.keys(rest).sort().map(k => [k, rest[k]])); texts.set(b, t); } return t; };
/** Whether a stroke was painted with this brush as it was earlier: the same brush by its name, with other settings. */
export const isEarlier = (item, brush) => item?.kind === 'stroke' && !!item.brush && !!brush && item.brush.id === brush.id && brushNow(item.brush.name) === brushNow(brush.name) && paints(item.brush) !== paints(brush);
const strokesIn = (list) => (list || []).flatMap(it => (it.kind === 'join' ? it.items : it.kind === 'stroke' ? [it] : []));
/** The letters with strokes of an earlier form of the brush in hand: { here (strokes of glyph `gid`), all, gids }. */
export const earlierStrokes = (p, brush, gid = -1) => {
  const out = { here: 0, all: 0, gids: [] };
  p.glyphs.forEach((g, i) => {
    if (g.removed || !g.meta?.live?.length || !strokesIn(g.meta.live).some(it => isEarlier(it, brush))) return;
    const n = strokesIn(livePieces(g).map(x => x.item)).filter(it => isEarlier(it, brush)).length; if (!n) return; // (only strokes that are still whole)
    out.all += n; out.gids.push(i); if (i === gid) out.here = n;
  });
  return out;
};
/** Such a stroke with the brush as it is now; any other as it is. Its own width stays. */
export const updated = (brush) => item => (isEarlier(item, brush) ? { ...item, brush } : item);
