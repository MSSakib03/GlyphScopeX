// The headline (matra, shirorekha) laid on letters that were drawn without one: one straight bar for each letter, from one
// edge of its width to the other, at the height and thickness of the font's own headline, or of the line set for it when
// no letter has one yet. Letters that keep their top half open (খ গ ণ থ ধ প শ, थ ध भ श) get it from their stem on; those
// that never have one (এ ঐ ও ঔ ঙ ঞ ৎ) are left out.
//
// The bar stays a contour of its own and is known by its form, so it goes with the letter's width: when a side or the width
// is changed, the bar is drawn again from edge to edge (`followBars`), and the letters go on meeting.

import { setOutline } from './edits';
import { metaOf, setMeta, sourceOf } from './source';
import { mastersOf, setMasterGlyph } from './masters';
import { inOneGo } from './pieces';
import { inkBounds } from './project';
import { inkSpans, commonStems } from './stems';
import { LINED, headlineBand, headlineIn } from './headline';
import { scriptOf } from './scripts';

const r = Math.round;
const NEVER = new Set('এঐওঔঙঞৎঌৡঽৼॐऽ'); const OPEN = new Set('খগণথধপশঋथधभश');
const letterOf = (g) => { const cp = g.unicodes.find(c => LINED.has(scriptOf(c)) && /\p{Lo}/u.test(String.fromCodePoint(c))); return cp === undefined ? '' : String.fromCodePoint(cp); };
/** Whether a letter usually leaves the left part of its top open. */
export const opensLeft = (g) => OPEN.has(letterOf(g));

/** Where a bar goes in this font: { lo, hi, thick, from: 'letters' | 'line' }. */
export const barLine = (p) => {
  const band = headlineBand(p); if (band) return { ...band, from: 'letters' };
  const s = sourceOf(p).settings || {}; const hi = s.headline || Math.round(p.upm * 0.62); const stem = commonStems(p, { glyphs: 40 }).x[0]?.w; const thick = s.headThick || Math.max(8, r(stem ? stem * 0.75 : p.upm * 0.05)); return { lo: hi - thick, hi, thick, from: 'line' };
};

/** The drawn letters that have no headline and could have one. */
export const barelessLetters = (p) => inOneGo(findBareless(p));
/** The same letter by letter, for `inPieces`. */
export const findBareless = function* (p) { const band = barLine(p); const one = (g, i) => { if (g.removed || g.components?.length || !g.contours?.length || metaOf(g).matra) return []; const ch = letterOf(g); return ch && !NEVER.has(ch) && !headlineIn(g.contours, band) && !(OPEN.has(ch) && pieceOf(g, band)) ? [i] : []; }; const out = []; for (let i = 0; i < p.glyphs.length; i++) { out.push(...one(p.glyphs[i], i)); yield; } return out; };
/** Whether a letter with an open top has its short piece of headline: ink along the line that comes to the right edge of the width. */
const pieceOf = (g, { lo, hi, thick }) => { const s = inkSpans(g.contours, 'x', (lo + hi) / 2).pop(); return !!s && s[1] > g.advance - thick && s[1] - s[0] > thick; };

const bar = (x0, x1, lo, hi) => [[x0, lo], [x0, hi], [x1, hi], [x1, lo]].map(([x, y]) => ({ x: r(x), y: r(y), on: true }));
const isRect = (c) => !!c && c.length === 4 && c.every(q => q.on) && new Set(c.map(q => q.x)).size === 2 && new Set(c.map(q => q.y)).size === 2;
/** The height of a bar as it is drawn. */
const lineOf = (c) => { const ys = c.map(q => q.y); return { lo: Math.min(...ys), hi: Math.max(...ys) }; };
/** Where the bar is among the contours of a letter: known by its height; in another master, which has a line of its own, by its place among the contours (`at`). */
const barIn = (contours, m, at = -1) => (isRect(contours[at]) ? at : contours.findIndex(c => isBar(c, m)));
/** The place of each letter's bar among its contours, for the same change in the other masters. */
export const barPlaces = (p) => new Map(p.glyphs.flatMap((g, i) => { const m = !g.removed && metaOf(g).matra; const at = m && g.contours?.length ? g.contours.findIndex(c => isBar(c, m)) : -1; return at < 0 ? [] : [[i, at]]; }));
const isBar = (c, m) => c.length === 4 && c.every(q => q.on && (q.y === m.lo || q.y === m.hi)) && new Set(c.map(q => q.x)).size === 2 && c.filter(q => q.y === m.lo).length === 2;
/** The left end of a letter's bar: the edge of its width, or just before its last stem when its top stays open. */
const startOf = (g, own, { lo, thick, open }) => {
  if (!open) return 0;
  const spans = [0.5, 1.2, 2].map(k => inkSpans(own, 'x', lo - thick * k)).find(s => s.length); if (!spans) return 0;
  const [a, b] = spans[spans.length - 1]; const out = a - Math.max(thick, (b - a) * 0.6); return out > g.advance * 0.12 ? out : 0;
};
const place = (g, own, m) => bar(startOf(g, own, { ...m, thick: m.hi - m.lo }), g.advance, m.lo, m.hi);

/**
 * Lay the headline on letters.
 * @param {number[]} gids  @param {{ thick?: number, share?: number, open?: boolean, places?: Map }} opts  thick: another thickness, hanging from the same top; share: that many times the font's own; open: leave the top of খ গ প … open at the left; places: in another master, where the bars are (barPlaces of the main one)
 * @returns {{ project, changed: number[], short: number[] }}  short: letters whose strokes end below the bar and do not touch it
 */
export const layBars = (p, gids, { thick = null, share = 1, open = true, places = null } = {}) => {
  const line = barLine(p); const size = thick || (share !== 1 && (line.hi - line.lo) * share); const lo = size ? line.hi - r(size) : line.lo; const hi = line.hi; let q = p; const changed = []; const short = [];
  gids.forEach((gid) => {
    const g = q.glyphs[gid]; if (!g || g.removed || g.components?.length || !g.contours?.length || g.advance <= 0) return;
    const old = metaOf(g).matra; const was = old ? barIn(g.contours, old, places?.get(gid)) : -1; const own = g.contours.filter((_, i) => i !== was); if (!own.length) return;
    const m = { lo, hi, open: open && (old ? old.open : opensLeft(g)) };
    if (Math.max(...own.flat().map(c => c.y)) < lo) short.push(gid);
    q = setMeta(setOutline(q, gid, { contours: [...own, place(g, own, m)] }), [gid], { matra: m }); changed.push(gid);
  });
  return { project: q, changed, short };
};
/** Open or close the left part of one letter's bar. */
export const openBar = (p, gid, open, places = null) => { const g = p.glyphs[gid]; const m = metaOf(g).matra; if (!m) return p; const at = barIn(g.contours, m, places?.get(gid)); if (at < 0 && places) return p; const own = g.contours.filter((_, i) => i !== at); const now = { ...m, ...(at >= 0 && lineOf(g.contours[at])), open }; return setMeta(setOutline(p, gid, { contours: [...own, place(g, own, now)] }), [gid], { matra: now }); };
/** Take the bars laid here off again. */
export const liftBars = (p, gids, places = null) => gids.reduce((q, gid) => { const g = q.glyphs[gid]; const m = metaOf(g).matra; if (!m) return q; const at = barIn(g.contours, m, places?.get(gid)); return setMeta(setOutline(q, gid, { contours: g.contours.filter((_, i) => i !== at) }), [gid], { matra: undefined }); }, p);
export const barredLetters = (p) => p.glyphs.flatMap((g, i) => (!g.removed && metaOf(g).matra ? [i] : []));

/** After a change: a bar laid here goes from edge to edge of the width its letter has now. A bar that was redrawn by hand, or wears a headline style, is a drawing like any other and is left. */
export const followBars = (prev, next) => {
  let q = next; if (prev.glyphs === next.glyphs) return next;
  next.glyphs.forEach((g, gid) => {
    const m = g.meta?.matra; const was = prev.glyphs[gid]; if (!m || g === was || g.removed || g.meta.headed || !g.contours?.length || (was && was.contours === g.contours && was.advance === g.advance)) return;
    const at = g.contours.findIndex(c => isBar(c, m)); if (at < 0) { if (g.meta.designed?.base) return; /* (a design is on it: its drawing has the bar, and shows it again when the design is taken back) */ q = setMeta(q, [gid], { matra: undefined }); return; }
    const own = g.contours.filter((_, i) => i !== at); if (!own.length) return;
    const b = inkBounds(next, gid); if (!b) return; const to = place(g, own, m); const now = g.contours[at];
    if (to.every(t => now.some(c => c.x === t.x && c.y === t.y))) return;
    q = setOutline(q, gid, { contours: g.contours.map((c, i) => (i === at ? to : c)) });
  });
  return followThere(prev, next, q);
};
/** The same for a width that changed in another master: its bar has a line of its own, and is known by its place among the contours. */
const followThere = (prev, next, q) => {
  const names = mastersOf(next).masters.map(x => x.name); if (!names.length) return q;
  next.glyphs.forEach((g, gid) => {
    const m = g.meta?.matra; const was = prev.glyphs[gid]; if (!m || !was || g === was || g.removed || g.meta.headed || g.meta.designed || was.meta?.masters === g.meta.masters || !was.meta?.matra) return;
    const at = g.contours.findIndex(c => isBar(c, m)); if (at < 0) return;
    names.forEach((n) => {
      const a = was.meta.masters?.[n]; const b = g.meta.masters?.[n]; if (!a || !b || a === b || !isRect(a.contours[at]) || !isRect(b.contours[at]) || a.contours.length !== b.contours.length) return;
      const barOf = (x) => { const own = x.contours.filter((_, i) => i !== at); return own.length ? place(x, own, { ...lineOf(x.contours[at]), open: m.open }) : null; }; const same = (c, o) => c.every(t => o.some(s => Math.abs(s.x - t.x) <= 1 && s.y === t.y));
      const wide = (x) => { const xs = x.contours[at].map(s => s.x); return Math.max(...xs) - Math.min(...xs); }; if (Math.abs(wide(a) - wide(b)) > 1) return; // (one that is redrawn by hand is left)
      const [from, to] = [barOf(a), barOf(b)]; if (!from || !to || !same(from, a.contours[at]) || same(to, b.contours[at])) return;
      q = setMasterGlyph(q, gid, n, { ...b, contours: b.contours.map((c, i) => (i === at ? to : c)) });
    });
  });
  return q;
};
