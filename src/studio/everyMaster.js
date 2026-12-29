// Letters made larger or smaller, or put on their lines, in a whole font: in every master, and beneath the designs that are on.

import { inEveryMaster, masterAsProject } from '../fontlab/engine/masters';
import { underDesigns } from '../fontlab/engine/designs';
import { editMaster } from './commands';

/**
 * `fn(shown, drawn)` looks at the letters as a master shows them and gives `drawn`, the letters as they were drawn there, changed.
 * Then the designs that are on are put on again. (Done to what is shown, a design would be drawn into every letter for good.)
 */
export const drawnInMasters = (p, fn) => underDesigns(p, (d) => {
  let there = null;
  return inEveryMaster(d, q => fn(there ? masterAsProject(p, there) : p, q), (q, name, f) => { there = name; const { project } = editMaster(q, name, f); there = null; return project; });
}).project;
