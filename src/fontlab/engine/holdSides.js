// A side that is held (S11, the padlock): when the letter is given another shape, the white beside it stays and the width
// follows. Without it the ink moves inside the width it had, as in every drawing program. Typing or dragging the side itself,
// or moving the whole letter, is meant and is left alone. The flag is `meta.hold`: 'l', 'r' or 'lr'.

import { setSpacing } from './edits';
import { metaOf, setMeta } from './source';
import { exactBounds } from './outline';
import { setMasterGlyph } from './masters';
import { shippedContours } from './layerOps';

const r = Math.round;
export const heldSides = (g) => ({ l: (metaOf(g).hold || '').includes('l'), r: (metaOf(g).hold || '').includes('r') });
export const holdSide = (p, gids, side, on) => gids.reduce((q, gid) => { const now = heldSides(q.glyphs[gid]); now[side] = on; return setMeta(q, [gid], { hold: `${now.l ? 'l' : ''}${now.r ? 'r' : ''}` || undefined }); }, p);

const same = (a, b) => a === b || (a.length === b.length && a.every((c, i) => c === b[i]));
/** A glyph's drawing as the font has it (a layer that is left out says nothing about the sides), in the main master or as the master's own `m`. */
const inFont = (g, m = g) => (g.meta?.layers ? { contours: shippedContours(m === g ? g : { ...g, contours: m.contours }), advance: m.advance } : m);
/** Whether an outline is another one only by its place: every point moved the same way. */
const onlyMoved = (a, b) => {
  if (a.length !== b.length || !a.length) return false; const dx = b[0][0].x - a[0][0].x; const dy = b[0][0].y - a[0][0].y;
  return a.every((c, i) => c.length === b[i].length && c.every((q, k) => Math.abs(b[i][k].x - q.x - dx) < 0.6 && Math.abs(b[i][k].y - q.y - dy) < 0.6));
};
/** The sides a reshaped drawing should have, or null when nothing is to be held. (Both as the font has them: { contours, advance }.) */
const keptSides = (hold, was, now) => {
  if (!was.contours?.length || !now.contours?.length || same(was.contours, now.contours) || onlyMoved(was.contours, now.contours)) return null; const a = exactBounds(was.contours); const b = exactBounds(now.contours); if (!a || !b) return null;
  const lsb = r(hold.l ? a.xMin : b.xMin); const rsb = r(hold.r ? was.advance - a.xMax : now.advance - b.xMax); // (a side that is not held stays where the ink left it)
  return lsb === r(b.xMin) && rsb === r(now.advance - b.xMax) ? null : { lsb, rsb };
};
/** After a change: letters that were given another shape get back the white at their held sides, in every master. */
export const followHeld = (prev, next) => {
  if (prev.glyphs === next.glyphs) return next; let q = next;
  next.glyphs.forEach((g, gid) => {
    if (!g.meta?.hold || g.removed) return; const was = prev.glyphs[gid]; if (!was || was === g || was.removed || !was.meta?.hold) return; const hold = heldSides(g);
    const want = keptSides(hold, inFont(was), inFont(g)); if (want) q = setSpacing(q, gid, want);
    Object.entries(g.meta.masters || {}).forEach(([name, m]) => { const o = was.meta?.masters?.[name]; if (!o || (o === m && was.meta.layers === g.meta.layers)) return; const now = inFont(g, m); const w = keptSides(hold, inFont(was, o), now); if (!w) return; const b = exactBounds(now.contours); const dx = w.lsb - r(b.xMin); q = setMasterGlyph(q, gid, name, { ...m, contours: dx ? m.contours.map(c => c.map(pt => ({ ...pt, x: pt.x + dx }))) : m.contours, advance: Math.max(0, w.rsb + Math.ceil(b.xMax + dx - 0.5)) }); });
  });
  return q;
};
