// Actions and Transform in a font with designs on. What reshapes a letter is done to the letter as it was drawn, and its designs are put on
// again: done to what is shown, a design would be in the drawing for good, and the next one would come on top of it.

import { actionById, runAction } from './effects';
import { designsOn, followTidied, toolUnderDesigns } from './designs';
import { drawnOf } from './headStyle';
import { followingConjuncts } from './conjunctBuilder';
import { inOneGo } from './pieces';

/** A conjunct with another drawing, and nothing that says how its letters make it: it is a drawing of its own now, to be given the designs as a letter is. */
const cutOff = (g, was) => { const c = g.meta?.conjunct; return c && c.live !== false && c === was?.meta?.conjunct && g.contours !== was.contours ? { ...g, meta: { ...g.meta, conjunct: { ...c, live: false } } } : g; };
/** An action that takes conjuncts off their letters (Round corners, Shadow …) finds them as the letters without designs (`d`) make them, or a design would stay in them. */
export const onDrawnConjuncts = (shown, d, list, gids, run) => {
  if (!list.some(s => !['slant', 'scale', 'condense', 'weight'].includes(s.id)) || !gids.some(i => d.glyphs[i]?.meta?.conjunct)) return run(d, list, gids);
  const at = inOneGo(followingConjuncts(drawnOf(shown), d)); const r = run(at, list, gids); return { ...r, project: { ...r.project, glyphs: r.project.glyphs.map((g, i) => (g === at.glyphs[i] ? d.glyphs[i] : cutOff(g, at.glyphs[i]))) } };
};
/** Whether an action gives a letter another shape (and does not only tidy its points, or move and space it). */
export const reshapes = (s) => { const a = actionById(s.id); return !!a && a.group !== 'Contours' && !['width', 'sides'].includes(a.id); };
/** One action in the main master, under the designs when it reshapes letters. */
export const actionBeneath = (p, action, settings, gids) => {
  const run = (d) => runAction(d, action, settings, gids); if (!designsOn(p).length) return run(p); const step = { id: action.id, settings };
  if (!reshapes(step)) { const res = run(p); return { ...res, project: followTidied(p, res.project) }; }
  return toolUnderDesigns(p, d => onDrawnConjuncts(p, d, [step], gids, run));
};
/** Whether a transform (makeMatrix) only moves: that is done to what is shown, and the designs go along. */
export const onlyMoved = (spec) => Object.entries(spec || {}).every(([k, v]) => ['dx', 'dy', 'ox', 'oy', 'keepSb'].includes(k) || (['sx', 'sy'].includes(k) ? v === 1 : !v));
