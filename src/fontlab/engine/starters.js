// Drafts to begin a font from (X24): the lines a hand would write for each letter, and any pen to write them with. They are the
// pen lines of Kolmi, the sample font of the Studio (fonts/kolmi), fitted to the heights of the font at hand; every line comes in
// as a stroke of the brush, to be bent, written with another brush or drawn anew. A draft is marked as one until it is changed.

import { LETTERS, SIGNS, DIGITS, MARKS_AND_POINTS } from '../../../fonts/kolmi/letters.mjs';
import { CAPS, NUMBERS, POINTS, SMALL } from '../../../fonts/kolmi/latin.mjs';
import { flatten, parseLine } from '../../../fonts/kolmi/pen.mjs';
import { addPiece, strokePiece } from './live';
import { brushById } from './brushSet';
import { metaOf, setMeta, sourceOf } from './source';
import { shapeKey } from './variants';
import { shapeMark } from './counts';
import { DRAFT_TAG } from './drafts';
import { scriptOf } from './scripts';

export const DRAFT_SCRIPTS = ['Beng', 'Latn'];
/** Whether the drafts are offered: they are the pen lines of a finished font, and its owner has yet to say that others may begin from them. */
export const DRAFTS_OFFERED = false;
const LINE = { width: 74, head: 590, foot: 36 }; // what the lines were written with
const one = (o) => Object.entries(o).filter(([k]) => [...k].length === 1);
const BANGLA = new Map([...one(LETTERS), ...one(SIGNS), ...one(DIGITS), ...one(MARKS_AND_POINTS)]); const LATIN = new Map([...one(CAPS), ...one(SMALL), ...one(NUMBERS), ...one(POINTS)]);
/** Whether there is a draft for a character. */
export const hasDraft = (ch) => BANGLA.has(ch) || LATIN.has(ch);
/** The heights of a font for the lines: where a height of the lines comes to stand, by the kind of character. */
const heightsOf = (p, ch, size) => {
  const h = size / 2; const cap = p.os2?.sCapHeight || p.upm * 0.7; const xh = p.os2?.sxHeight || p.upm * 0.5; const asc = p.hhea?.ascender || p.upm * 0.8; const head = sourceOf(p).settings?.headline || cap; const via = (pts) => (y) => { let i = pts.findIndex(([a]) => a >= y); if (i <= 0) i = i < 0 ? pts.length - 1 : 1; const [a, A] = pts[i - 1]; const [b, B] = pts[i]; return A + ((y - a) * (B - A)) / (b - a); };
  if (BANGLA.has(ch) && !LATIN.has(ch)) { const k = (head - 2 * h) / (LINE.head - LINE.foot); return { k, y: via([[LINE.foot, h], [LINE.head, head - h]]) }; }
  if (SMALL[ch]) { const k = (xh - 2 * h) / (396 - LINE.foot); const tall = Math.min(asc - h, Math.max(cap - h, xh + (614 - 396) * k)); return { k, y: (y) => (y <= 396 ? via([[LINE.foot, h], [396, xh - h]])(y) : via([[396, xh - h], [614, tall]])(y)) }; }
  const k = (cap - 2 * h) / (570 - LINE.foot); return { k, y: via([[LINE.foot, h], [570, cap - h]]) };
};
/** The strokes of a draft for this font: [{ line, size, dot }], and the width of the letter; null when there is none. */
export const draftLines = (p, ch, size) => {
  const g = LATIN.get(ch) || BANGLA.get(ch); if (!g) return null; const { k, y: at } = heightsOf(p, ch, size); const put = (q) => ({ x: Math.round(q.x * k), y: Math.round(at(q.y)) }); const out = []; const dot = (x, y, r) => out.push({ dot: true, size: Math.max(6, Math.round(2 * r * (0.45 * k + (0.55 * size) / LINE.width))), line: [put({ x, y }), { ...put({ x, y }), x: Math.round(x * k) + 1 }] });
  g.s.forEach((text) => { if (text.startsWith('o ')) { dot(...text.slice(2).split(/[ ,]+/).map(Number)); return; } const l = parseLine(text); const pts = flatten({ ...l, knots: l.knots }, 9).map(put); if (l.closed) pts[pts.length - 1] = { ...pts[0] }; out.push({ line: pts, size: Math.round(size * l.weight) }); l.knots.filter(q => q.bud).forEach(q => dot(q.x, q.y, 45)); });
  const bars = !g.m ? [] : g.m === 'all' ? [[0, g.w]] : Array.isArray(g.m[0]) ? g.m : [g.m]; bars.forEach(([a, b]) => { if (b > a) out.push({ line: [put({ x: a, y: LINE.head }), put({ x: b, y: LINE.head })], size, bar: true }); });
  return { strokes: out, advance: Math.round(g.w * k) };
};
/** The empty characters of a font that have a draft: [{ gid, ch }]. `script`: only that one's. */
export const draftable = (p, script = null) => p.glyphs.flatMap((g, gid) => { const cp = g.unicodes?.[0]; if (g.removed || cp === undefined || g.contours?.length || g.components?.length) return []; const ch = String.fromCodePoint(cp); return hasDraft(ch) && (!script || (LATIN.has(ch) ? 'Latn' : 'Beng') === script || (scriptOf(cp) === script)) ? [{ gid, ch }] : []; });
/** Put the drafts of these glyphs in, written with a brush. Needs the shape tools. @returns {{ project, made: number }} */
export const withDrafts = (p, gids, { brush, size }) => {
  let q = p; let made = 0; const round = brushById('round');
  gids.forEach((gid) => {
    const g = q.glyphs[gid]; const ch = g?.unicodes?.length ? String.fromCodePoint(g.unicodes[0]) : ''; const d = g && !g.contours?.length && !g.components?.length ? draftLines(q, ch, size) : null; if (!d) return;
    d.strokes.forEach((s) => { q = addPiece(q, gid, strokePiece({ line: s.line.map((x, i) => ({ ...x, t: i * 8 })), size: s.size, brush: s.dot ? round : brush, exact: true })); }); if (!q.glyphs[gid].contours.length) return;
    const glyphs = q.glyphs.slice(); glyphs[gid] = { ...glyphs[gid], advance: d.advance, edited: true }; q = setMeta({ ...q, glyphs }, [gid], { tags: [...new Set([...(metaOf(g).tags || []), DRAFT_TAG])], madeAs: shapeKey(glyphs[gid].contours), begun: shapeMark(glyphs[gid].contours) }); made++;
  }); return { project: q, made };
};
