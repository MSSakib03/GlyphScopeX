// Chinese characters from parts. Most are two or three simpler ones in a fixed arrangement
// (明 = 日 beside 月), which Unicode writes with the ideographic description characters ⿰⿱⿴…
// Each part is a component scaled into its box, so redrawing 日 redraws every character it is in.

import { replaceGlyphs } from './edits';
import { hasInk, uniName } from './project';
import { addNamed, madeFrom } from './joining';
import { designsOn, drawnBefore, partsPlaced } from './designs';

/** The arrangements: how many parts, and their boxes ([x0, y0, x1, y1] of the em box) for a share k of the first part; `most`: the largest share that leaves the middle part room. */
export const LAYOUTS = [
  { id: '⿰', label: 'Side by side', share: 0.42, boxes: k => [[0, 0, k, 1], [k, 0, 1, 1]] },
  { id: '⿱', label: 'One above the other', share: 0.42, boxes: k => [[0, 1 - k, 1, 1], [0, 0, 1, 1 - k]] },
  { id: '⿲', label: 'Three across', share: 0.33, most: 0.45, boxes: k => [[0, 0, k, 1], [k, 0, 1 - k, 1], [1 - k, 0, 1, 1]] },
  { id: '⿳', label: 'Three down', share: 0.33, most: 0.45, boxes: k => [[0, 1 - k, 1, 1], [0, k, 1, 1 - k], [0, 0, 1, k]] },
  { id: '⿴', label: 'All round', share: 0.2, most: 0.45, boxes: k => [[0, 0, 1, 1], [k, k, 1 - k, 1 - k]] },
  { id: '⿵', label: 'Round, open below', share: 0.2, most: 0.45, boxes: k => [[0, 0, 1, 1], [k, 0.04, 1 - k, 0.68]] },
  { id: '⿸', label: 'From the upper left', share: 0.28, boxes: k => [[0, 0, 1, 1], [k, 0, 1, 1 - k]] },
  { id: '⿺', label: 'From the lower left', share: 0.28, boxes: k => [[0, 0, 1, 1], [k, k, 1, 1]] },
  { id: '⿹', label: 'From the upper right', share: 0.28, boxes: k => [[0, 0, 1, 1], [0, 0, 1 - k, 1 - k]] },
];

/** Read 明=⿰日月 (or ⿰日月): { char, layout, parts } or null. */
export const parseIds = (text) => {
  const m = /^(?:(.)\s*=\s*)?([⿰-⿻])\s*(.+)$/u.exec((text || '').trim()); const lay = m && LAYOUTS.find(l => l.id === m[2]); if (!lay) return null;
  const parts = [...m[3].replace(/\s/g, '')]; return parts.length === lay.boxes(lay.share).length ? { char: m[1] || null, layout: lay.id, parts } : null;
};

/**
 * Put a character together from parts of the font. One drawn by hand is only replaced with `redo`
 * (the answer then has `drawn`).
 * @returns {{ project, gid }|{ project, error, drawn? }}
 */
export const composeCharacter = (p, char, layout, parts, { share, redo = false } = {}) => {
  const lay = LAYOUTS.find(l => l.id === layout); const by = new Map(); p.glyphs.forEach((g, i) => { if (!g.removed) g.unicodes.forEach(cp => { if (!by.has(cp)) by.set(cp, i); }); });
  const ids = parts.map(c => by.get(c.codePointAt(0))); const lacks = parts.filter((_, i) => ids[i] === undefined || !hasInk(p, p.glyphs[ids[i]]));
  if (!lay || lacks.length) return { project: p, error: lacks.length ? `Draw these first: ${lacks.join(' ')}` : 'No such arrangement' };
  const cp = char.codePointAt(0); let gid = by.get(cp); if (parts.includes(char) || (gid !== undefined && ids.some(i => madeFrom(p, i, gid)))) return { project: p, error: 'A character can’t be built from itself.' };
  if (gid !== undefined && p.glyphs[gid].contours?.length && !redo) return { project: p, drawn: true, error: `${char} is drawn by hand.` };
  let q = p; const u = p.upm; if (gid === undefined) ({ project: q, gid } = addNamed(q, { name: uniName(cp), unicodes: [cp], advance: u }));
  const k = Math.min(share ?? lay.share, lay.most ?? 1); const bare = drawnBefore(p); // (sized by the drawings: with designs on it goes with them like its parts, there and back)
  const components = lay.boxes(k).map(([x0, y0, x1, y1], i) => { const a = ((x1 - x0) * u) / (bare.glyphs[ids[i]].advance || u); const d = y1 - y0; return { glyph: ids[i], a: +a.toFixed(4), b: 0, c: 0, d: +d.toFixed(4), dx: Math.round(x0 * u), dy: Math.round((y0 - 0.12) * u + 0.12 * u * d) }; });
  const { masters: _, designed: _was, recipe: _old, ...meta } = q.glyphs[gid].meta || {}; // (the parts stand alike in every master, so what it had of its own there goes)
  q = replaceGlyphs(q, new Map([[gid, { ...q.glyphs[gid], meta, contours: [], components, advance: u, edited: true }]]));
  return { project: bare === p ? q : partsPlaced(q, designsOn(p), [gid]), gid };
};
