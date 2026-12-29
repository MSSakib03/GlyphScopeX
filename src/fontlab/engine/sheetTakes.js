// The letters of a sheet looked through once they are in the font (T19): which of them have another drawing from the sheet, and
// changing one for the next. The drawing that goes away is kept as a version, so pressing on comes round to it again.

import { dropVersion, keepVersion, restoreVersion } from './versions';

export const SHEET_TAKES = ['Another from the sheet', 'From the sheet', 'Before the sheet'];
/** The other drawings of a letter that a press can bring: its versions from the sheet, the oldest first. */
export const otherTakes = (g) => (g?.meta?.versions || []).filter(v => SHEET_TAKES.includes(v.name));
/** The letter with its next drawing. The project itself when it has only one. */
export const nextTake = (p, gid, { now = Date.now() } = {}) => {
  const v = otherTakes(p.glyphs[gid])[0]; if (!v) return p;
  // the one that comes leaves the list before the one that goes is put in: a full list would let go of its oldest, which is often this very one
  const list = keepVersion(dropVersion(p, gid, v.id), gid, v.name === 'Before the sheet' ? 'From the sheet' : 'Another from the sheet', { now }).project.glyphs[gid].meta?.versions || [];
  const q = restoreVersion(p, gid, v.id); const g = q.glyphs[gid]; const { versions: _, ...rest } = g.meta || {}; const glyphs = q.glyphs.slice(); glyphs[gid] = { ...g, meta: list.length ? { ...rest, versions: list } : rest }; return { ...q, glyphs };
};
