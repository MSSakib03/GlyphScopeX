// Joined writing for scripts whose shaper knows no joining (F9): cursive Latin, Cyrillic, Greek. One drawing of a letter gives
// four forms: alone (the letter itself), first, middle and last, with a stroke that leaves at the right and one that comes in at
// the left, all meeting at one height. The font picks them itself, by what stands beside a letter (contextual alternates,
// `calt`): three rules in context, kept with the others and marked `made: 'joined'`.

import { addGlyph, setOutline } from './edits';
import { metaOf, setMeta } from './source';
import { resolveContours } from './project';
import { exactBounds, correctDirections } from './outline';
import { inkSpans, strokeWeight } from './stems';
import { combine } from './pathops';
import { drawnSince, letterGids, shapeKey } from './variants';
import { drawnInMasters } from './generators';
import { IGNORE_MARKS } from './joining';
import { toolUnderDesigns } from './designs';

const r = Math.round; const median = (l) => { const s = l.slice().sort((a, b) => a - b); return s.length ? s[s.length >> 1] : 0; };
export const JOIN_FORMS = ['init', 'medi', 'fina'];
/** Small letters and others that join in a written hand: not capitals, which mostly stand by themselves. */
export const joinedLetters = (p) => letterGids(p).filter(i => p.glyphs[i].unicodes.some(cp => { const c = String.fromCodePoint(cp); return /\p{L}/u.test(c) && c === c.toLowerCase(); }));
/** A height and a thickness for the joins that suit the letters drawn: thinner than their strokes, a quarter up the small letters. */
export const joinDefaults = (p) => { const w = median(letterGids(p).slice(0, 12).map(i => strokeWeight(resolveContours(p, i))).filter(Boolean)) || p.upm * 0.08; return { thick: r(w * 0.75), height: r((p.os2?.sxHeight || p.upm * 0.5) * 0.28) }; };

/** A stroke `t` thick that runs level into both its ends. */
const band = ([x0, y0], [x1, y1], t) => { const d = (x1 - x0) / 2; const h = t / 2; const o = (x, y) => ({ x: r(x), y: r(y), on: true }); const c = (x, y) => ({ x: r(x), y: r(y), on: false, cubic: true }); return [[o(x0, y0 - h), o(x0, y0 + h), c(x0 + d, y0 + h), c(x1 - d, y1 + h), o(x1, y1 + h), o(x1, y1 - h), c(x1 - d, y1 - h), c(x0 + d, y0 - h)]]; };
/** Where a stroke can take hold of a letter at one side: near the height of the join, else lower down or higher up; [x, y], or null. */
const holdAt = (cs, b, side, height, t) => {
  const w = b.xMax - b.xMin; const ys = [height, t * 0.7, height * 0.6, height * 1.6, (b.yMin + b.yMax) / 2]; let best = null;
  (side === 'right' ? [ys[1], ...ys] : ys).forEach((y) => { if (y <= b.yMin || y >= b.yMax) return; const l = inkSpans(cs, 'x', y); if (!l.length) return; const x = side === 'right' ? l[l.length - 1][1] : l[0][0]; const off = side === 'right' ? b.xMax - x : x - b.xMin; if (!best || off < best.off - w * 0.12) best = { x, y, off }; }); return best && [best.x, best.y];
};
/** The three forms of one drawing. */
const formsMade = (cs, advance, { height, thick, reach }) => {
  const b = exactBounds(cs); if (!b) return null; const far = reach ?? thick * 1.3; const rsb = Math.max(0, advance - b.xMax); const R = holdAt(cs, b, 'right', height, thick); const L = holdAt(cs, b, 'left', height, thick); if (!R || !L) return null; const dx = r(far - b.xMin); const inside = Math.min(thick * 0.5, 30);
  const end = b.xMax + far; const out = band([R[0] - inside, R[1]], [end, height], thick); const shift = (l) => l.map(c => c.map(q => ({ ...q, x: q.x + dx }))); const come = band([0, height], [L[0] + dx + inside, L[1]], thick); const join = (...l) => correctDirections(l.slice(1).reduce((a, c) => combine(a, c, 'union'), l[0]));
  return { init: { contours: join(cs, out), advance: r(end) }, medi: { contours: join(shift(cs), come, shift(out)), advance: r(end + dx) }, fina: { contours: join(shift(cs), come), advance: r(b.xMax + dx + rsb) } };
};
const isMine = (x) => x.made === 'joined';
export const joinedRules = (p) => (p.rules || []).filter(isMine);
export const dropJoined = (p) => ({ ...p, rules: (p.rules || []).filter(x => !isMine(x)) });
/**
 * First, middle and last forms of letters, with their joining strokes, and the rules that pick them. A form made here is drawn
 * again (another height or thickness); one that was changed by hand is never touched. Needs the shape tools.
 * @returns {{ project, made: number, kept: number, skipped: string[] }}
 */
export const cursiveForms = (p, gids, o) => toolUnderDesigns(p, d => cursiveOn(d, gids, o));
const cursiveOn = (p, gids, o) => {
  let q = p; let made = 0; let kept = 0; const skipped = []; const at = new Map(p.glyphs.flatMap((g, i) => (g.removed ? [] : [[g.name, i]]))); const inMasters = drawnInMasters(p); const names = new Set(joinedRules(p)[0]?.of || []);
  gids.forEach((gid) => {
    const g = q.glyphs[gid]; const forms = formsMade(resolveContours(q, gid), g.advance, o); if (!forms) { skipped.push(g.name); return; }
    JOIN_FORMS.forEach((f) => {
      const name = `${g.name}.${f}`; let id = at.get(name); const x = forms[f]; if (id !== undefined && q.glyphs[id].contours?.length && (drawnSince(q.glyphs[id]) || metaOf(q.glyphs[id]).madeAs === undefined)) { kept++; return; }
      if (id === undefined) { q = addGlyph(q, { name, advance: x.advance, contours: x.contours }); id = q.glyphs.length - 1; at.set(name, id); } else { q = setOutline(q, id, { contours: x.contours, components: [] }); q = { ...q, glyphs: q.glyphs.map((y, i) => (i === id ? { ...y, advance: x.advance } : y)) }; }
      made++; q = setMeta(q, [id], { tags: ['joining form'], madeAs: shapeKey(x.contours) }); q = inMasters(q, id, gid, m => formsMade(resolveContours(m, gid), m.glyphs[gid].advance, o)?.[f] || x);
    });
    names.add(g.name);
  });
  const L = [...names].filter(n => at.has(n) && JOIN_FORMS.every(f => at.has(`${n}.${f}`))); const as = (f) => L.map(n => `${n}.${f}`); q = dropJoined(q); if (!L.length) return { project: q, made, kept, skipped };
  const ctx = (f, backtrack, lookahead) => ({ kind: 'ctx', feature: 'calt', flag: IGNORE_MARKS, made: 'joined', ...(f === 'medi' && { of: L }), input: [L], output: as(f), backtrack, lookahead });
  // the middle ones first, from left to right: the letter before may have its form already, the one after has not (accents typed on a letter are stepped over)
  return { project: { ...q, rules: [...(q.rules || []), ctx('medi', [[...L, ...as('medi')]], [L]), ctx('fina', [[...L, ...as('medi')]], []), ctx('init', [], [[...as('medi'), ...as('fina')]])] }, made, kept, skipped };
};
