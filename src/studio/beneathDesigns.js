// Changes to a whole font that belong to the letters as they were drawn, beneath the designs and headline styles that are on: letters made
// larger or put on their lines, in every master, and side bearings that are worked out from the shapes.

import { inEveryMaster, masterAsProject } from '../fontlab/engine/masters';
import { drawnBefore, underDesigns } from '../fontlab/engine/designs';
import { drawnOf } from '../fontlab/engine/headStyle';
import { inkBounds, partsFirst } from '../fontlab/engine/project';
import { setSpacing } from '../fontlab/engine/edits';
import { setMeta } from '../fontlab/engine/source';
import { staleSides, withProposedSides } from '../fontlab/engine/sidesAfterStroke';
import { editMaster } from './commands';

/**
 * `fn(shown, drawn)` looks at the letters as a master shows them and gives `drawn`, the letters as they were drawn there, changed.
 * Then the designs that are on are put on again. (Done to what is shown, a design would be drawn into every letter for good.)
 */
export const drawnInMasters = (p, fn) => underDesigns(p, (d) => {
  let there = null;
  return inEveryMaster(d, q => fn(there ? masterAsProject(p, there) : p, q), (q, name, f) => { there = name; const { project } = editMaster(q, name, f); there = null; return project; });
}).project;

const asDrawn = (p) => drawnBefore(drawnOf(p));
/** The letters that would get other sides now that more are drawn (sidesAfterStroke.js `staleSides`): asked of the drawings, as a design that leans or thickens every letter says nothing of that. */
export const staleAsDrawn = (p) => staleSides(asDrawn(p));
/** `withProposedSides` by the letters as they were drawn: what they show moves by as much. */
export const proposedAsDrawn = (p, gids) => {
  const d = asDrawn(p); const res = withProposedSides(d, gids); if (d.glyphs === p.glyphs) return res;
  const sides = (q, i) => { const b = inkBounds(q, i); return b && { lsb: b.xMin, rsb: q.glyphs[i].advance - b.xMax }; };
  const moved = partsFirst(p, [...new Set(res.changed)]).reduce((q, i) => { const [now, was, to] = [p, d, res.project].map(x => sides(x, i)); return now && was && to ? setSpacing(q, i, { lsb: Math.round(now.lsb + to.lsb - was.lsb), rsb: Math.round(now.rsb + to.rsb - was.rsb) }) : q; }, p);
  const said = Object.keys(res.proposals).map(Number).filter(i => p.glyphs[i].meta?.sidesBy !== 'proposal'); return { ...res, project: said.length ? setMeta(moved, said, { sidesBy: 'proposal' }) : moved };
};
