// Ornaments made from numbers: flowers, dividers, a frame, and swashes to go under a word. Each
// takes the weight of the font's own strokes and lands on its Unicode character, or in the private
// area when there is none, so it can be typed.

import { setOutline } from './edits';
import { addNamed } from './joining';
import { setMeta } from './source';
import { commonStems } from './stems';
import { ORNAMENTS, ornamentShape } from './ornamentShapes';

export { ORNAMENTS };

const PRIVATE = [0xE000, 0xF8FF];
/** The glyph of an ornament in a font, or -1. In the private area a character says nothing, so there it is known by its name. */
export const ornamentGid = (p, it) => p.glyphs.findIndex(g => !g.removed && (it.cp < PRIVATE[0] ? g.unicodes.includes(it.cp) : g.name === `orn.${it.id}` || (g.unicodes.includes(it.cp) && g.meta?.tags?.includes('ornament'))));
/** Its character, or another free private one when the font has a glyph of its own there. */
const codeFor = (p, it) => { const used = new Set(p.glyphs.flatMap(g => (g.removed ? [] : g.unicodes))); let cp = it.cp; if (cp >= PRIVATE[0]) while (used.has(cp) && cp < PRIVATE[1]) cp++; return cp; };

const kept = new Map(); // drawn once for a weight and a size: the page shows them, then they are put in the font
const keep = (key, made) => { if (kept.size > 200) kept.clear(); kept.set(key, made); return made; };
/** What an ornament is drawn from in this font: { id, e, t, cap }. */
export const ornamentAsk = (p, id) => { const e = p.upm; return { id, e, t: Math.max(e * 0.03, Math.min(e * 0.09, commonStems(p, { glyphs: 30 }).x[0]?.w || e * 0.055)), cap: p.os2?.sCapHeight || e * 0.68 }; };
const keyOf = ({ id, e, t, cap }) => [id, e, t, cap].join();
/** An ornament's contours, standing on the baseline (dividers in the middle of the small letters). */
export const drawOrnament = (p, id) => { const ask = ornamentAsk(p, id); const key = keyOf(ask); return kept.has(key) ? kept.get(key) : keep(key, ornamentShape(ask)); };
/** The same, drawn by `run` (shapeWorker.js): the swashes take a fifth of a second each. */
export const drawOrnamentBy = async (run, p, id, opts) => { const ask = ornamentAsk(p, id); const key = keyOf(ask); return kept.has(key) ? kept.get(key) : keep(key, await run('ornament', ask, opts)); };
/** Put ornaments in the font (one that is drawn already stays, unless `again`). Needs PathKit. */
export const addOrnaments = (p, ids, { again = false } = {}) => {
  let q = p; let made = 0; const gids = [];
  ids.forEach((id) => {
    const it = ORNAMENTS.find(x => x.id === id); let gid = ornamentGid(q, it);
    if (gid >= 0 && (q.glyphs[gid].contours.length || q.glyphs[gid].components?.length) && !again) { gids.push(gid); return; }
    const d = drawOrnament(q, id); if (!d) return;
    if (gid < 0) ({ project: q, gid } = addNamed(q, { name: `orn.${it.id}`, unicodes: [codeFor(q, it)], advance: d.advance }));
    q = setOutline(q, gid, { contours: d.contours }); q = { ...q, glyphs: q.glyphs.map((g, i) => (i === gid ? { ...g, advance: d.advance } : g)) }; q = setMeta(q, [gid], { tags: ['ornament'] }); made++; gids.push(gid);
  });
  return { project: q, made, gids };
};
