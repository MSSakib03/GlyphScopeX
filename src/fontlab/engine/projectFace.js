// The face of a project in a list: its first few drawn letters as one small path, and how far it has come. It is kept with the
// project's record, so a list of projects needs no font read.
import { boundsOfContours, contoursToPath, transformContours } from './outline';
import { resolveContours } from './project';
import { hasDrawing, isBlank } from './drawn';
import { countDrawn } from './counts';

const LETTERS = 3; const MOST_POINTS = 500; const LOOKED_AT = 6000; // (a font of tens of thousands of glyphs is not gone through at each save)
const letter = (g) => { const c = g?.unicodes?.[0]; return c > 0x40 && /^\p{L}/u.test(String.fromCodePoint(c)) ? c : 0; };

/**
 * @returns {{ d, w, h, drawn, of } | null}  path (y down, from 0 0), its room, letters drawn and letters in all; `drawn` is null
 *          in a font too large to count. Null for a font with nothing to draw.
 */
export const projectFace = (p) => {
  const few = p.glyphs.length <= LOOKED_AT; const some = few ? p.glyphs : p.glyphs.slice(0, LOOKED_AT); const own = []; const latin = []; const all = few ? countDrawn(p) : null; // (the count the status line and Progress show)
  some.forEach((g, i) => {
    if (!g || g.removed || !g.unicodes?.length || isBlank(g, p) || !hasDrawing(p, g)) return;
    const c = letter(g); if (!c) return;
    const list = c < 0x250 ? latin : own; if (list.length < 12) list.push(i);
  });
  if (all && !all.total) return null;
  const shapes = []; let x = 0;
  for (const i of [...own, ...latin]) {
    if (shapes.length === LETTERS) break; let cs; try { cs = resolveContours(p, i); } catch { continue; }
    if (!cs.length || cs.reduce((n, c) => n + c.length, 0) > MOST_POINTS) continue; const b = boundsOfContours(cs); if (!b || !(b.xMax > b.xMin) || !(b.yMax > b.yMin)) continue;
    shapes.push([cs, x - b.xMin, b]); x += b.xMax - b.xMin + p.upm * 0.12;
  }
  const count = { drawn: all ? all.total - all.empty : null, of: all ? all.total : p.glyphs.length }; if (!shapes.length) return { d: '', w: 0, h: 0, ...count };
  const top = Math.max(...shapes.map(s => s[2].yMax)); const low = Math.min(...shapes.map(s => s[2].yMin));
  return { d: shapes.map(([cs, dx]) => contoursToPath(transformContours(cs, [1, 0, 0, -1, dx, top]), 0)).join(''), w: Math.ceil(x - p.upm * 0.12), h: Math.ceil(top - low), ...count };
};
