// What in one letter does not agree with the rest of the font: a stem a little thicker than the others, a flat top just
// past the line it stands at. And the letter whose stem a stem is measured against: H for capitals, n for small letters,
// the letters a script is spaced by for the others.

import { commonStems, evenStemWidths, explicitContours, setStemWidth, stemAt, inkSpans } from './stems';
import { SCRIPT_BY_ID, scriptOf } from './scripts';
import { sourceOf } from './source';
import { kindOf } from './quietWord';

const r = Math.round;
const chOf = (g) => (g?.unicodes?.length ? String.fromCodePoint(g.unicodes[0]) : '');
const isCap = (ch) => ch !== ch.toLowerCase();

/** The letter to measure a stem of `gid` by, and the thickness of its thickest stem: { ch, w } or null. */
export const modelStem = (p, gid) => {
  const ch = chOf(p.glyphs[gid]); if (!ch) return null; const by = SCRIPT_BY_ID[scriptOf(ch.codePointAt(0))]?.space || [];
  const cased = by.some(isCap); const list = cased ? [...by].filter(c => isCap(c) === isCap(ch)).sort((a, b) => (b === 'H' || b === 'n') - (a === 'H' || a === 'n')) : by;
  for (const c of list) {
    if (c === ch) continue; const g = p.glyphs.find(q => !q.removed && q.contours?.length && q.unicodes?.includes(c.codePointAt(0))); if (!g) continue;
    const w = evenStemWidths(g.contours, p.upm).x; if (w.length) return { ch: c, w: Math.max(...w) };
  }
  return null;
};
/** How a thickness compares with it, or null where the two are not the same kind of part: { ch, w, d }. */
export const besideModel = (model, width) => (model && width > model.w * 0.6 && width < model.w * 1.6 ? { ...model, d: r(width) - r(model.w) } : null);

/** The heights flat letters of this kind stand at and reach. */
const linesFor = (p, ch) => {
  const s = ch && SCRIPT_BY_ID[scriptOf(ch.codePointAt(0))]; if (!s) return [];
  if (s.space?.some(isCap)) return [{ y: 0, name: 'baseline' }, { y: p.os2?.sxHeight, name: 'x-height' }, { y: p.os2?.sCapHeight, name: 'height of the capitals' }].filter(l => Number.isFinite(l.y) && (l.y || l.name === 'baseline'));
  const head = sourceOf(p).settings?.headline; return Number.isFinite(head) ? [{ y: head, name: 'headline' }] : [];
};

// what the other letters of its kind have, by their outlines: a stem or a level that one of them has too is meant
const had = new WeakMap();
const partsOf = (contours, upm) => { let f = had.get(contours); if (!f) { f = { stems: evenStemWidths(contours, upm).x, levels: new Set(contours.flatMap(c => c.flatMap((q, i) => { const n = c[(i + 1) % c.length]; return q.on && n.on && q.y === n.y && Math.abs(n.x - q.x) > upm * 0.02 ? [q.y] : []; }))) }; had.set(contours, f); } return f; };
/**
 * The places of a letter that differ a little from the rest of the font, so little that it is hardly meant:
 * [{ kind: 'stem' | 'height', label, vars, at: {x, y}, ... }]. `contours`: the letter's outline.
 */
export const oddPlaces = (p, gid, contours, { most = 3, stems = null } = {}) => {
  const out = []; if (!contours.length) return out;
  const usual = (stems || commonStems(p)).x.filter(q => q.n >= 3); const ys = contours.flat().map(q => q.y); const lo = Math.min(...ys); const hi = Math.max(...ys); const least = Math.max(2, p.upm * 0.003);
  const seen = []; const kind = kindOf(p.glyphs[gid]); const like = kind ? p.glyphs.filter((g, i) => i !== gid && !g.removed && g.contours?.length && kindOf(g) === kind).slice(0, 200).map(g => partsOf(g.contours, p.upm)) : [];
  if (usual.length) [0.3, 0.5, 0.7].forEach((k) => {
    const y = lo + (hi - lo) * k;
    inkSpans(contours, 'x', y).forEach(([a, b]) => {
      const w = b - a; const x = (a + b) / 2; if (seen.some(q => Math.abs(q - x) < w / 2)) return;
      const near = usual.reduce((m, q) => (Math.abs(q.w - w) < Math.abs(m.w - w) ? q : m)); const d = r(w - near.w);
      if (Math.abs(d) < least || Math.abs(d) > near.w * 0.2 || like.some(f => f.stems.some(v => Math.abs(v - w) <= Math.max(1.5, p.upm * 0.003)))) return;
      if (!evenStemWidths(contours, p.upm).x.some(q => Math.abs(q - w) < 1.5)) return; // (a slice through a bowl is no stem)
      seen.push(x); out.push({ kind: 'stem', label: d > 0 ? 'Stem {n} thicker than the others' : 'Stem {n} thinner than the others', vars: { n: Math.abs(d) }, at: { x, y }, to: near.w, off: Math.abs(d) / near.w });
    });
  });
  const lines = linesFor(p, chOf(p.glyphs[gid])); const far = p.upm * 0.012; const levels = new Map();
  contours.forEach((c) => c.forEach((q, i) => { const n = c[(i + 1) % c.length]; if (q.on && n.on && q.y === n.y && Math.abs(n.x - q.x) > p.upm * 0.02 && !levels.has(q.y)) levels.set(q.y, { x: (q.x + n.x) / 2, y: q.y }); }));
  levels.forEach((at, y) => { const l = lines.find(q => y !== q.y && Math.abs(q.y - y) <= far); if (l && !like.some(f => f.levels.has(y))) out.push({ kind: 'height', label: y > l.y ? 'Flat end {n} above the {line}' : 'Flat end {n} below the {line}', vars: { n: r(Math.abs(y - l.y) * 10) / 10, line: l.name }, at, to: l.y, off: Math.abs(y - l.y) / p.upm * 5 }); });
  return out.sort((a, b) => b.off - a.off).slice(0, most);
};
/** One of them put right. @returns {contours | null} */
export const mendOdd = (contours, odd) => {
  if (odd.kind === 'height') return contours.map(c => c.map((q, i) => { const beside = [c[(i + 1) % c.length], c[(i - 1 + c.length) % c.length]]; return q.on && q.y === odd.at.y && beside.some(n => n.on && n.y === q.y) ? { ...q, y: odd.to } : q; }));
  const ex = explicitContours(contours); const stem = stemAt(ex, odd.at.x, odd.at.y); return stem && stem.axis === 'x' ? setStemWidth(ex, stem, odd.to) : null;
};
