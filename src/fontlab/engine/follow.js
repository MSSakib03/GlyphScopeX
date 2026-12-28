// What follows a change: live strokes and mirrored parts, glyphs whose spacing is linked, conjuncts
// and letters built from others, colour layers made from a glyph, then the marks on them, and last
// the drawing layers of every glyph whose outline is another one now.

import { followLive } from './live';
import { keepAsleep } from './asleep';
import { followEffects } from './layerEffects';
import { followConjuncts, linkAgain } from './conjunctBuilder';
import { dress, drawnOf, followHeadline, followStyle } from './headStyle';
import { followBuilt } from './families';
import { followJoined } from './joining';
import { followEnds } from './nastaliq';
import { followMarks } from './anchors';
import { masterProjects, mastersOf, onlyRenamed, setMasterGlyph } from './masters';
import { followMetrics } from './metricsExpr';
import { followColours } from './color';
import { followLayers } from './layers';
import { followBars } from './matraBar';
import { followHeld } from './holdSides';
import { followPen } from './penWeight';

/** `next` with everything that depends on what changed since `prev` brought up to date. */
export const followAll = (prev, next) => {
  if (!prev || !next || next === prev || onlyRenamed(prev, next)) return next;
  // each step looks at what changed since it last ran, and one can give another more to do: a letter
  // that takes a linked width changes its conjuncts, and those the glyphs linked to them
  next = followEffects(prev, next); // (a layer with lasting effects: what was drawn into it gets them too)
  next = keepAsleep(prev, next); // (a stroke whose outline was changed by hand keeps what it was made from)
  next = followPen(prev, next); // (a master written with a thicker pen has the strokes of the main one)
  next = followHeld(prev, next); // (a side with a padlock keeps its white when the letter gets another shape)
  next = followBars(prev, next); // (a headline laid by the Studio reaches from edge to edge of its letter, whatever its width is now)
  const steps = [followMetrics, followConjuncts, followBuilt, followJoined]; const seen = steps.map(() => prev);
  // what is made from letters is made from their drawings; a headline style goes on afterwards
  const shown = followStyle(prev, followHeadline(prev, linkAgain(prev, followLive(prev, next)))); const plain = drawnOf(prev); seen.fill(plain); let q = drawnOf(shown); const drawn = q;
  for (let round = 0; round < 4; round++) {
    const before = q;
    steps.forEach((step, i) => { q = step(seen[i], q); seen[i] = q; });
    if (q === before) break;
  }
  q = followEnds(plain, q); // (in Nastaliq: where each form is entered and left)
  q = followColours(prev, dress(q, shown, drawn)); const bare = drawnOf(q); q = dress(followMetrics(seen[0], bare), q, bare); const { masters } = mastersOf(q);
  // (the layers come last: the steps above redraw outlines too, and none of them looks at layers)
  return followLayers(prev, followMarks(prev, q, masters.length ? { there: () => masterProjects(q).slice(1).map((p, i) => ({ name: masters[i].name, p })), setThere: setMasterGlyph } : {}));
};
