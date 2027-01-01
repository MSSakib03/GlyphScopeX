// Letters lined up beside each other (T21, T23): where the foot and the top of each letter should be, by the letters of its own
// kind, how far off it is, and moving or resizing one, a few or all of them so that they stand in one line and look one size.
//
// The lines are the ones most letters keep (the x-height and capital height set for the font while there are few); letters under
// a headline hang from it; every other script goes by the middle of its own letters. A round end is let past its line a
// little, as the eye wants it. Parts above and below (b, p, ই) have no line of their own and are only measured, not moved.

import { resolveContours } from './project';
import { exactBounds } from './outline';
import { transformGlyphs } from './edits';
import { keepLinks } from './conjunctBuilder';
import { endKind } from './optical';
import { headlineBand, headlineIn, LINED } from './headline';
import { SCRIPT_BY_ID, scriptOf } from './scripts';

const r = Math.round;
const median = (l) => { const s = l.slice().sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };
const TALL = new Set('bdfhklißþđħťďľĺľłβδζθλξφψбфђћ'); const LOW = new Set('gjpqyþçęįųβηγμρφχψξζςдруфцщ'); const FREE_FOOT = new Set('QJÇЦЩДФΦ'); const FREE_TOP = new Set('ФΦ'); const NO_TOP = new Set('ijt');
/** Scripts whose small letters share one height, and whose capitals share another. */
const hasLines = (script) => ['Latn', 'Grek', 'Cyrl'].includes(script);
/** The letters whose shapes are listed above: a to z, and the first Greek and Cyrillic ones. Any other can have a part of its own that passes a line (ð ŋ ø ç і ķ ạ). */
const isListed = (cp) => cp < 0x80 || (cp >= 0x391 && cp <= 0x3C9) || (cp >= 0x410 && cp <= 0x44F);

/** What kind of letter a glyph is: { cp, ch, kind, script } or null. kind: 'small' | 'capital' | 'figure' | 'headline' | 'other'. */
export const lineKind = (g) => {
  const cp = g.unicodes?.find(c => /[\p{L}\p{Nd}]/u.test(String.fromCodePoint(c))); if (cp === undefined || g.removed) return null; const ch = String.fromCodePoint(cp); const script = scriptOf(cp);
  if (/\p{Nd}/u.test(ch) && cp < 0x80) return { cp, ch, kind: 'figure', script: 'Latn' };
  if (/\p{Nd}/u.test(ch)) return { cp, ch, kind: 'numeral', script };
  if (/\p{Lu}/u.test(ch)) return { cp, ch, kind: 'capital', script }; if (/\p{Ll}/u.test(ch)) return { cp, ch, kind: 'small', script };
  return { cp, ch, kind: LINED.has(script) && /\p{Lo}/u.test(ch) ? 'headline' : 'other', script };
};

const kept = new WeakMap();
/**
 * Every drawn letter with its lines.
 * @returns {{ gid, ch, kind, script, group: string, top: number, foot: number, b: object, wantTop: number|null, wantFoot: number|null, offTop: number, offFoot: number, off: boolean }[]}
 *   off…: units above (+) or below (−) where it should be, with a round end's overshoot allowed; 0 when it has no line there
 */
export const wallOf = (p) => {
  if (kept.has(p)) return kept.get(p);
  const upm = p.upm; const band = headlineBand(p); const near = upm * 0.008; const over = upm * 0.012;
  const all = p.glyphs.flatMap((g, gid) => { const k = lineKind(g); if (!k) return []; const cs = resolveContours(p, gid); const b = exactBounds(cs); if (!b) return []; const head = k.kind === 'headline' && band ? headlineIn(cs, band) : null; return [{ gid, ...k, group: `${k.script}:${k.kind}`, b, cs, head, top: r(head ? head.hi : b.yMax), foot: r(b.yMin) }]; });
  const groups = new Map(); all.forEach(x => (groups.get(x.group) || groups.set(x.group, []).get(x.group)).push(x));
  const lines = new Map([...groups].map(([key, list]) => {
    const kind = list[0].kind; const plain = (x) => x.ch.normalize('NFD').length === 1; const flat = (list2, which) => { const l = list2.filter(plain).filter(x => endKind(x.cs, which, upm * 0.02) === 'flat').map(x => (which === 'top' ? x.top : x.foot)); return l.length > 1 ? median(l) : null; };
    // the height the letters really keep, once most of them agree on one; until then the height set for the font
    // (the flat ends near it say where the line is: most letters can be round, and those pass it)
    const agreed = (list2, key2, set) => { const own = list2.filter(plain); const at = own.map(x => x[key2]); const mid = median(at); if (at.length <= 4 || at.filter(v => Math.abs(v - mid) <= upm * 0.02).length <= at.length * 0.55) return set; const level = own.filter(x => (isListed(x.cp) || !hasLines(x.script)) && Math.abs(x[key2] - mid) <= upm * 0.03 && endKind(x.cs, key2 === 'top' ? 'top' : 'bottom', upm * 0.02) === 'flat').map(x => x[key2]); return r(level.length > 1 ? median(level) : mid); };
    if (kind === 'headline') return [key, { top: band?.hi ?? median(list.map(x => x.top)), foot: null }];
    // (another script with capitals, Armenian or Coptic, has tall and low letters of its own: only a line most of them keep is one)
    if (['small', 'capital'].includes(kind) && !hasLines(list[0].script)) return [key, { top: agreed(list, 'top', null), foot: agreed(list, 'foot', null) }];
    if (kind === 'small') { const body = list.filter(x => !TALL.has(x.ch) && !NO_TOP.has(x.ch)); return [key, { top: agreed(body, 'top', p.os2.sxHeight) || flat(body, 'top') || median(body.map(x => x.top)), foot: agreed(list.filter(x => !LOW.has(x.ch)), 'foot', 0) }]; }
    if (kind === 'capital' || kind === 'figure') return [key, { top: agreed(list, 'top', p.os2.sCapHeight) || flat(list, 'top') || median(list.map(x => x.top)), foot: agreed(list, 'foot', 0) }];
    return [key, { top: list.length > 3 ? median(list.map(x => x.top)) : null, foot: list.length > 3 ? median(list.map(x => x.foot)) : null, loose: true }];
  }));
  const out = all.map(({ cs, head, ...x }) => {
    const l = lines.get(x.group); const marked = x.ch.normalize('NFD').length > 1; const base = x.ch.normalize('NFD')[0];
    let wantTop = l.top === null || marked || (x.kind === 'headline' && !head) || (x.kind === 'small' && (TALL.has(base) || NO_TOP.has(base))) || (x.kind === 'capital' && FREE_TOP.has(x.ch)) ? null : l.top; let wantFoot = l.foot === null || (x.kind === 'small' && LOW.has(base)) || (x.kind === 'capital' && FREE_FOOT.has(x.ch)) ? null : l.foot;
    if (['small', 'capital'].includes(x.kind) && !isListed(x.cp)) { const own = (past) => past > over * 1.6 || (past < -upm * 0.06 && !hasLines(x.script)); if (wantTop !== null && own(x.top - wantTop)) wantTop = null; if (wantFoot !== null && own(wantFoot - x.foot)) wantFoot = null; }
    const by = (v, want, which) => { if (want === null) return 0; const d = v - want; const past = which === 'top' ? d : -d; if (past > 0 && past <= over * 1.6 && !head && endKind(cs, which, upm * 0.02) !== 'flat') return 0; return Math.abs(d) <= near ? 0 : r(d); };
    const offTop = by(x.top, wantTop, 'top'); const offFoot = by(x.foot, wantFoot, 'bottom'); const wide = l.loose ? upm * 0.06 : 0; // (a script without fixed lines: only what is far off is said)
    const said = (v) => (Math.abs(v) <= wide ? 0 : v); return { ...x, headed: !!head, wantTop, wantFoot, offTop: said(offTop), offFoot: said(offFoot), off: !!(said(offTop) || said(offFoot)) };
  });
  kept.set(p, out); return out;
};

/** Move letters up or down, or make them larger or smaller about the baseline; their sides keep their white. */
export const nudgeLetters = (p, gids, { up = 0, size = 1 } = {}) => {
  const list = gids.filter(i => p.glyphs[i]?.contours?.length); let q = p; // (a letter built from parts goes with its parts)
  if (size !== 1) q = transformGlyphs(q, list, { sx: size, sy: size, ox: 0, oy: 0 }, { keepSidebearings: true }); if (up) q = transformGlyphs(q, list, { dy: r(up) }); return q;
};

/**
 * Put letters on their lines: the size so that top and foot are as far apart as they should be, then the foot on its line. A
 * letter with one line only is moved to it. What would have to change by more than `most` is left (it is another shape, or badly read).
 * `into`: the letters to change when they are not the ones that are measured (as they were drawn, beneath a design).
 * @returns {{ project, changed: number[], left: number[] }}
 */
export const fitLetters = (p, gids = null, { most = 0.35, into = p } = {}) => {
  const only = gids && new Set(gids); let q = into; const changed = []; const left = [];
  wallOf(p).filter(x => x.off && (!only || only.has(x.gid))).forEach((x) => {
    if (!p.glyphs[x.gid].contours?.length) return; // it follows its parts
    let size = 1; let up = 0;
    if (x.wantTop !== null && x.wantFoot !== null) { const cs = p.glyphs[x.gid].contours; const past = p.upm * 0.012; const top = x.wantTop + (endKind(cs, 'top', p.upm * 0.02) === 'flat' ? 0 : past); const foot = x.wantFoot - (endKind(cs, 'bottom', p.upm * 0.02) === 'flat' ? 0 : past); size = (top - foot) / Math.max(1, x.top - x.foot); up = foot - x.foot * size; } else if (x.wantFoot !== null) up = -x.offFoot; else up = -x.offTop;
    if (Math.abs(size - 1) > most || Math.abs(up) > p.upm * most) { left.push(x.gid); return; }
    const next = nudgeLetters(q, [x.gid], { size, up }); if (next !== q) { q = next; changed.push(x.gid); }
  });
  return { project: q, changed, left };
};

/** Letters of a kind, for the list to pick from: [{ id, name, count, off }]. */
export const wallGroups = (wall) => { const m = new Map(); wall.forEach((x) => { const g = m.get(x.group) || m.set(x.group, { id: x.group, count: 0, off: 0, kind: x.kind, script: x.script }).get(x.group); g.count++; if (x.off) g.off++; }); const NAME = { small: 'small letters', capital: 'capitals', figure: 'figures', headline: 'letters', other: 'letters', numeral: 'figures' }; return [...m.values()].sort((a, b) => b.count - a.count).map(g => ({ ...g, name: g.kind === 'figure' ? 'Figures' : `${SCRIPT_BY_ID[g.script]?.name || g.script} ${NAME[g.kind]}` })); };

/**
 * Every letter of the font larger or smaller in one step, with the widths, the heights the font keeps (x-height, capitals,
 * headline) and the line set for the guides. The em, the line spacing and the space between words stay.
 */
export const resizeAll = (p, size) => {
  if (Math.abs(size - 1) < 0.001) return p; const gids = p.glyphs.flatMap((g, i) => (!g.removed && (g.contours?.length || g.components?.length) ? [i] : []));
  const q = keepLinks(p, transformGlyphs(p, gids, { sx: size, sy: size, ox: 0, oy: 0 }, { scaleAdvance: true }), p.glyphs.map((_, i) => i), { sx: size, sy: size }); /* (conjuncts go on following their letters) */ const s = q.design?.settings || {};
  return { ...q, os2: { ...q.os2, ...(q.os2.sxHeight && { sxHeight: r(q.os2.sxHeight * size) }), ...(q.os2.sCapHeight && { sCapHeight: r(q.os2.sCapHeight * size) }) }, ...((s.headline || s.headThick) && { design: { ...q.design, settings: { ...s, ...(s.headline && { headline: r(s.headline * size) }), ...(s.headThick && { headThick: Math.max(1, r(s.headThick * size)) }) } } }) };
};
/** How large the letters look beside another font's: the middle of their heights against each other. `theirs(ch)`: the height of the ink of a letter there, in units of an em of 1000, or null. */
export const sizeBeside = (p, wall, theirs) => { const seen = wall.filter(x => x.wantTop !== null && x.ch.normalize('NFD').length === 1).slice(0, 24).flatMap((x) => { const t = theirs(x.ch); return t > 0 ? [((x.top * 1000) / p.upm) / t] : []; }); return seen.length > 1 ? median(seen) : null; };
