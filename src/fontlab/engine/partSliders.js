// A part with sliders of its own (C13): beside the part as it is drawn stands a second drawing of it, its other end: a longer
// tail, a wider bowl, a sharper hook. A slider goes from the one to the other, in every letter by as much as that letter wants.
// The other end is a glyph of its own that is not exported, with the same points as the part; when either is redrawn, the letters
// follow (live.js). The part knows its sliders (`meta.sliders`), a letter's piece how far each is set (`slides`).

import { addGlyph, setOutline } from './edits';
import { metaOf, setMeta } from './source';
import { sameShape } from './masters';
import { matchContours } from './matchmaker';
import { changePieces } from './live';

const byName = (p, name) => p.glyphs.findIndex(g => !g.removed && g.name === name);
/** The sliders of a part: [{ name, glyph, gid, fits }]. `fits`: the other end still has the points of the part. */
export const slidersOf = (p, part) => { const i = byName(p, part); if (i < 0) return []; const g = p.glyphs[i]; return (metaOf(g).sliders || []).flatMap((s) => { const gid = byName(p, s.glyph); return gid < 0 ? [] : [{ ...s, gid, fits: sameShape(p.glyphs[gid].contours, g.contours) }]; }); };
/** A new slider for a part: a second drawing that begins as a copy of it. @returns {{ project, gid: number }} */
export const addSlider = (p, part, name) => {
  const i = byName(p, part); const clean = String(name || '').trim().slice(0, 24); if (i < 0 || !clean) return { project: p, gid: -1 }; const g = p.glyphs[i]; const base = `${part}.${clean.replace(/[^\p{L}\p{N}_-]+/gu, '_')}`; let n = base; for (let k = 2; byName(p, n) >= 0; k++) n = `${base}${k}`;
  let q = addGlyph(p, { name: n, advance: g.advance, contours: g.contours.map(c => c.map(pt => ({ ...pt }))) }); const gid = q.glyphs.length - 1; q = setMeta(q, [gid], { tags: ['part end'], noExport: true }); q = setMeta(q, [i], { sliders: [...(metaOf(g).sliders || []), { name: clean, glyph: n }] }); return { project: q, gid };
};
/** A slider taken away; letters keep the shape of the part as it is drawn. */
export const dropSlider = (p, part, glyph) => {
  const i = byName(p, part); if (i < 0) return p; const left = (metaOf(p.glyphs[i]).sliders || []).filter(s => s.glyph !== glyph); const q = setMeta(p, [i], { sliders: left.length ? left : undefined });
  const slid = (it) => it.kind === 'part' && it.part === part && it.slides?.some(s => s[0] === glyph); const set = q.glyphs.flatMap((g, k) => (!g.removed && metaOf(g).live?.some(slid) ? [k] : []));
  return changePieces(q, set, (it) => { if (!slid(it)) return it; const { slides, ...own } = it; const rest = slides.filter(s => s[0] !== glyph); return rest.length ? { ...own, slides: rest } : own; });
};
/** Give the other end the points of the part again where they only stand in another order. The same project when they cannot be matched. */
export const matchSlider = (p, part, gid) => { const g = p.glyphs[byName(p, part)]; const m = g && matchContours(g.contours, p.glyphs[gid].contours); return m && sameShape(m.contours, g.contours) ? setOutline(p, gid, { contours: m.contours }) : p; };
/** The part between its ends. `slides`: [[glyph name, per cent], …]; ends that do not fit are passed over. */
export const slidPart = (shapeOf, part, slides) => {
  const base = shapeOf(part); if (!slides?.length || !base.length) return base; let out = base; slides.forEach(([name, v]) => { const end = shapeOf(name); if (!v || !end.length || !sameShape(end, base)) return; const t = Math.max(-50, Math.min(150, v)) / 100; out = out.map((c, i) => c.map((q, k) => ({ ...q, x: q.x + (end[i][k].x - base[i][k].x) * t, y: q.y + (end[i][k].y - base[i][k].y) * t }))); }); return out === base ? base : out.map(c => c.map(q => ({ ...q, x: Math.round(q.x), y: Math.round(q.y) })));
};
