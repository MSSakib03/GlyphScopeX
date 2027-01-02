// What follows a change: live strokes and mirrored parts, glyphs whose spacing is linked, conjuncts
// and letters built from others, colour layers made from a glyph, then the marks on them, and last
// the drawing layers of every glyph whose outline is another one now.

import { followLive } from './live';
import { keepAsleep } from './asleep';
import { followEffects } from './layerEffects';
import { followingConjuncts, linkAgain } from './conjunctBuilder';
import { inOneGo } from './pieces';
import { dressing, drawnOf, followHeadline, followStyle } from './headStyle';
import { followBuilt } from './families';
import { followJoined } from './joining';
import { followEnds } from './nastaliq';
import { followMarks, placesAhead } from './anchors';
import { followPlaces, masterProjects, mastersOf, onlyRenamed, setMasterGlyph } from './masters';
import { followMetrics } from './metricsExpr';
import { followColours } from './color';
import { followLayers } from './layers';
import { followBars } from './matraBar';
import { followHeld } from './holdSides';
import { followPen, penReordered } from './penWeight';
import { followParts, followTidied, withCopies } from './designs';

/** `next` with everything that depends on what changed since `prev` brought up to date. */
export const followAll = (prev, next) => inOneGo(following(prev, next));
/**
 * The same for a change made by hand: a letter that stands in many conjuncts is there at once, and they come after it.
 * @returns {{ project, held: number[], rest: Generator|null }} `rest` gives, piece by piece, what followAll gives; until then the glyphs `held` are as they were
 */
export const followSoon = (prev, next) => {
  const hold = { held: [] }; const project = inOneGo(following(prev, next, { hold })); const { held } = hold;
  return held.length ? { project, held, rest: following(prev, next, { gently: true }) } : { project, held, rest: null };
};
const following = function* (prev, next, { hold = null, gently = false } = {}) {
  if (!prev || !next || next === prev || onlyRenamed(prev, next)) return next;
  // each step looks at what changed since it last ran, and one can give another more to do: a letter
  // that takes a linked width changes its conjuncts, and those the glyphs linked to them
  next = followPlaces(prev, next); // (a glyph of parts that is drawn now has no places for them any more)
  next = followEffects(prev, next); // (a layer with lasting effects: what was drawn into it gets them too)
  next = keepAsleep(prev, next); // (a stroke whose outline was changed by hand keeps what it was made from)
  const plain = drawnOf(prev); if (plain === prev) next = followPen(prev, next); // (a master written with a thicker pen has the strokes of the main one)
  next = followHeld(prev, next); // (a side with a padlock keeps its white when the letter gets another shape)
  next = followBars(prev, next); // (a headline laid by the Studio reaches from edge to edge of its letter, whatever its width is now)
  const steps = [followMetrics, null, followBuilt, followJoined]; const seen = steps.map(() => prev);
  // what is made from letters is made from their drawings; a headline style goes on afterwards
  const shown = followStyle(prev, followHeadline(prev, linkAgain(prev, followLive(prev, next)))); seen.fill(plain); const drawn = drawnOf(shown); let q = withCopies(followTidied(plain, followParts(plain, plain === prev ? drawn : followPen(plain, drawn)))); // (the pen wrote the drawings, not what a headline style makes of them)
  for (let round = 0; round < 4; round++) {
    const before = q;
    for (let i = 0; i < steps.length; i++) { q = steps[i] ? steps[i](seen[i], q) : yield* followingConjuncts(seen[i], q, hold); seen[i] = q; if (gently) yield; }
    if (q === before) break;
  }
  q = followEnds(plain, q); // (in Nastaliq: where each form is entered and left)
  q = followColours(prev, yield* dressing(q, shown, drawn)); const bare = drawnOf(q); q = yield* dressing(followMetrics(seen[0], bare), q, bare); const { masters } = mastersOf(q);
  // (the marks' places are kept with the outlines: looked at one by one here, followMarks has them)
  if (gently) for (let i = 0; i < q.glyphs.length; i++) if (prev.glyphs[i]?.contours !== q.glyphs[i].contours) { yield; placesAhead(q, [i]); }
  // (the layers come last: the steps above redraw outlines too, and none of them looks at layers)
  const marked = followMarks(prev, q, masters.length ? { there: () => masterProjects(q).slice(1).map((p, i) => ({ name: masters[i].name, p })), setThere: setMasterGlyph } : {});
  return penReordered(marked, followLayers(prev, marked));
};
