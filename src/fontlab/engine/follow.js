// What follows a change: live strokes and mirrored parts, glyphs whose spacing is linked, conjuncts
// and letters built from others, colour layers made from a glyph, then the marks on them.

import { followLive } from './live';
import { followConjuncts } from './conjunctBuilder';
import { followBuilt } from './families';
import { followJoined } from './joining';
import { followMarks } from './anchors';
import { masterProjects, mastersOf, onlyRenamed, setMasterGlyph } from './masters';
import { followMetrics } from './metricsExpr';
import { followColours } from './color';

/** `next` with everything that depends on what changed since `prev` brought up to date. */
export const followAll = (prev, next) => {
  if (!prev || !next || next === prev || onlyRenamed(prev, next)) return next;
  // each step looks at what changed since it last ran, and one can give another more to do: a letter
  // that takes a linked width changes its conjuncts, and those the glyphs linked to them
  const steps = [followMetrics, followConjuncts, followBuilt, followJoined]; const seen = steps.map(() => prev);
  let q = followLive(prev, next);
  for (let round = 0; round < 4; round++) {
    const before = q;
    steps.forEach((step, i) => { q = step(seen[i], q); seen[i] = q; });
    if (q === before) break;
  }
  q = followMetrics(seen[0], followColours(prev, q)); const { masters } = mastersOf(q);
  return followMarks(prev, q, masters.length ? { there: () => masterProjects(q).slice(1).map((p, i) => ({ name: masters[i].name, p })), setThere: setMasterGlyph } : {});
};
