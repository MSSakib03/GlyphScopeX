// Letters that came as a draft (starters.js) and were not changed yet: they are marked, and lose the mark with the first change.

import { cleanMeta, setMeta } from './source';
import { setOutline } from './edits';
import { drawnSince } from './variants';

export const DRAFT_TAG = 'draft';
/** Letters that are still a draft: marked as one, and not changed since. */
export const draftsLeft = (p) => p.glyphs.flatMap((g, i) => (!g.removed && (g.meta?.tags || []).includes(DRAFT_TAG) && g.meta.madeAs !== undefined && !drawnSince(g) ? [i] : []));
/** After a change: a draft that was changed is a drawing of one's own, and loses the mark. */
export const settleDrafts = (prev, next) => { if (prev.glyphs === next.glyphs) return next; let glyphs = null; next.glyphs.forEach((g, i) => { if (g === prev.glyphs[i] || !(g.meta?.tags || []).includes(DRAFT_TAG) || g.contours === prev.glyphs[i]?.contours || !drawnSince(g)) return; glyphs ||= next.glyphs.slice(); const tags = g.meta.tags.filter(t => t !== DRAFT_TAG); glyphs[i] = { ...g, meta: cleanMeta({ ...g.meta, madeAs: undefined, begun: undefined, tags: tags.length ? tags : undefined }) || undefined }; }); return glyphs ? { ...next, glyphs } : next; };
/** The drafts nobody changed taken out again: their letters are empty as before. */
export const dropDrafts = (p) => draftsLeft(p).reduce((q, i) => setMeta(setOutline(q, i, { contours: [] }), [i], { live: undefined, tags: undefined, madeAs: undefined, begun: undefined, sidesBy: undefined }), p);
