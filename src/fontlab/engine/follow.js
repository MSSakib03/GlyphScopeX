// What follows a change: live strokes and mirrored parts, glyphs whose spacing is linked, conjuncts
// and letters built from others, colour layers made from a glyph, then the marks on them.

import { followLive } from './live';
import { followConjuncts, linkAgain } from './conjunctBuilder';
import { dress, drawnOf, followHeadline, followStyle } from './headStyle';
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
  // what is made from letters is made from their drawings; a headline style goes on afterwards
  const shown = followStyle(prev, followHeadline(prev, linkAgain(prev, followLive(prev, next)))); const plain = drawnOf(prev); seen.fill(plain); let q = drawnOf(shown); const drawn = q;
  for (let round = 0; round < 4; round++) {
    const before = q;
    steps.forEach((step, i) => { q = step(seen[i], q); seen[i] = q; });
    if (q === before) break;
  }
  q = followColours(prev, dress(q, shown, drawn)); const bare = drawnOf(q); q = dress(followMetrics(seen[0], bare), q, bare); const { masters } = mastersOf(q);
  return followMarks(prev, q, masters.length ? { there: () => masterProjects(q).slice(1).map((p, i) => ({ name: masters[i].name, p })), setThere: setMasterGlyph } : {});
};
