// Side bearings proposed by themselves after a stroke (S5): a letter that has just been drawn stands
// where the hand put it, with whatever white the hand left beside it. This says what its two sides
// should be, from its ink and its script, so the letter can be set at once and set better as more
// letters exist:
//
//   a letter of a script with a headline (Bangla, Devanagari, Gurmukhi) joins the letters beside it on each side its
//     headline runs out to: 0 where a ruled bar ends at the edge of the ink, a little under 0 where a pen cut the bar's end
//     aslant or the letter reaches past it below (`headlineEnds`), so that the bars meet without a slit. That is the rule
//     of pictureFit.js `letterSides`; here it is asked of each side by itself, since খ, গ, প and others
//     leave one side of the headline open;
//   every other side is measured as the ";" key measures it (autoSides.js `autoSides`): against the
//     straight letter of the glyph's own script, once that one is drawn;
//   with no such letter yet, or for that letter itself, a side gets the script's usual white
//     (`letterSides`), and the proposal says so, to be made again when there is more to measure against.
//
// A sign of a script written in squares (Chinese characters, kana, Hangul, Bopomofo) is as wide as its square whatever its
// ink is: nothing is proposed for it, its width stays, and the ink stays where the hand put it in the square (`keepsSquare`).
//
// Nothing is proposed for a combining mark, for a letter whose sides were set by hand
// (`meta.sidesBy === 'hand'`: `sidesByHand` sets it) or by a link ("=H": meta.metrics), or without ink.

import { widthGrid } from './newFont';
import { inkBounds, resolveContours } from './project';
import { setSpacing } from './edits';
import { metaOf, setMeta, sourceOf } from './source';
import { autoSides, scriptOfGlyph, spacingRef } from './autoSides';
import { sideEdges, sideProfile, spacingZone } from './spacing';
import { letterSides } from './pictureFit';
import { headlineBand, LINED } from './headline';
import { inkSpans } from './stems';
import { scriptOf } from './scripts';
import { profileOf } from './scriptProfiles';
import { inOneGo } from './pieces';
import { formsFrom } from './ownForms';
import { isLink } from './metricsExpr';

const r = Math.round; const under = (v) => (v > 0 ? -v : 0);
const letterish = (cp) => cp !== undefined && /[\p{L}\p{N}]/u.test(String.fromCodePoint(cp));
/** The least white a measured side gets, as a share of the em: no proposal makes a side negative. */
export const LEAST_SIDE = 0.01;
const linked = (g) => Object.values(metaOf(g).metrics || {}).some(isLink);
/** Whether a glyph's sides are someone's own doing: typed, dragged, linked, or held with a padlock. */
export const sidesSetByHand = (g) => metaOf(g).sidesBy === 'hand' || !!metaOf(g).hold || linked(g);
/** Mark glyphs as spaced by hand (after the sides were typed or dragged), or take the mark off again. */
export const sidesByHand = (p, gids, by = true) => setMeta(p, gids, { sidesBy: by ? 'hand' : undefined });

/**
 * Whether a glyph is a sign of a script written in squares, which keeps the width of its square: Chinese characters, kana,
 * Hangul and Bopomofo. The half-width forms (U+FF61 to U+FFDC) are not: they are spaced like letters.
 */
export const keepsSquare = (g) => { const cp = g?.unicodes?.[0]; return cp !== undefined && !(cp >= 0xFF61 && cp <= 0xFFDC) && profileOf(scriptOf(cp)).family === 'boxed'; };

/** A glyph without a character of its own that hangs from the headline: a conjunct, a half form, a form after the letter. */
const linedForm = (p, g) => !!metaOf(g).conjunct || (/\.(half|post)$/.test(g?.name || '') && LINED.has(scriptOfGlyph(p, g).id));
/** Where the headline of a lined letter (or of a vowel sign with a width: া ী) touches the edges of its ink: { left, right }, or null when the glyph is no such letter or has no headline to be seen. */
export const headlineSides = (p, gid) => {
  const g = p.glyphs[gid]; const cp = g?.unicodes?.[0];
  const lined = cp !== undefined ? LINED.has(scriptOf(cp)) && /[\p{L}\p{Mc}]/u.test(String.fromCodePoint(cp)) : linedForm(p, g);
  if (!lined || !g.contours?.length) return null;
  const b = inkBounds(p, gid); if (!b) return null;
  // where the headline runs: read from the letters drawn; with too few of them, from the font's own setting; else the top of this letter
  const band = headlineBand(p); const set = sourceOf(p).settings?.headline; const thick = band?.thick || Math.max(8, p.upm * 0.05);
  // A headline written by hand is not a ruled bar: it lies a little over or under the line, and a flat pen cuts its ends
  // aslant. So every level of a band about the line is looked at, and a side joins when at some level a long run of ink
  // (longer than a stem is wide) comes to that edge of the letter.
  const slack = band ? thick / 2 : p.upm * 0.07; const hi = band ? band.hi : set || b.yMax; const lo = band ? band.lo : set ? set - thick : b.yMax - thick * 2;
  const from = Math.max(b.yMin, lo - slack); const to = Math.min(b.yMax, hi + slack); if (!(to > from)) return null;
  const tol = Math.max(2, p.upm * 0.012); const least = Math.max(thick * 1.5, (b.xMax - b.xMin) * 0.18);
  const step = Math.max(1, p.upm / 250); let left = false; let right = false; let seen = false;
  // a run of ink is a bar lying down when it is longer than the ink is tall there (a thick stem at the edge is not),
  // or when it runs across the whole letter
  const lying = (run, y) => run[1] - run[0] >= (b.xMax - b.xMin) * 0.8 || [0.25, 0.5, 0.75].some((k) => { const up = inkSpans(g.contours, 'y', run[0] + (run[1] - run[0]) * k).find(s => s[0] <= y && s[1] >= y); return up && up[1] - up[0] < (run[1] - run[0]) * 0.8; });
  for (let y = from + step / 2; y < to && !(left && right); y += step) {
    const spans = inkSpans(g.contours, 'x', y); if (!spans.length) continue; seen = true;
    const first = spans[0]; const last = spans[spans.length - 1];
    if (first[0] - b.xMin <= tol && first[1] - first[0] >= least && lying(first, y)) left = true;
    if (b.xMax - last[1] <= tol && last[1] - last[0] >= least && lying(last, y)) right = true;
  }
  return seen ? { left, right } : null;
};

const endsOf = new WeakMap(); // an outline → what was measured of it, with the headline it was measured against
/**
 * How far the bar of a lined letter lies in from the edges of its ink, and whether it joins there.
 * @returns {null | { left: { in: number, joins: boolean, unsure: boolean }, right: … }}  in: units from the edge of the ink to
 *   where the bar is whole at (nearly) every height of it, so 0 for a ruled bar at the edge; unsure: it stops short of the side by
 *   more than a pen's end and less than an open letter's
 */
export const headlineEnds = (p, gid) => {
  const cs = p.glyphs[gid]?.contours; if (!cs?.length || (!LINED.has(scriptOf(p.glyphs[gid].unicodes?.[0] ?? 0)) && !linedForm(p, p.glyphs[gid]))) return null;
  const band = headlineBand(p); const key = `${band?.lo}|${band?.hi}|${sourceOf(p).settings?.headline}|${p.upm}`; const had = endsOf.get(cs); if (had && had.key === key && had.at === inkBounds(p, gid)?.xMin) return had.out;
  const out = measureEnds(p, gid); endsOf.set(cs, { key, at: inkBounds(p, gid)?.xMin, out }); return out;
};
const measureEnds = (p, gid) => {
  const touch = headlineSides(p, gid); if (!touch) return null; const g = p.glyphs[gid]; const b = inkBounds(p, gid); const wide = b.xMax - b.xMin;
  const band = headlineBand(p); const set = sourceOf(p).settings?.headline; const thick = band?.thick || Math.max(8, p.upm * 0.05); const slack = band ? thick / 2 : p.upm * 0.07;
  const hi = band ? band.hi : set || b.yMax; const lo = band ? band.lo : set ? set - thick : b.yMax - thick * 2; const from = Math.max(b.yMin, lo - slack); const to = Math.min(b.yMax, hi + slack);
  const least = Math.max(thick * 1.5, wide * 0.18); const step = Math.max(1, p.upm / 400); const bar = [];
  for (let y = from + step / 2; y < to; y += step) {
    // (the longest run that is wider than the ink is tall there: a bowl's top is short, a stem is tall)
    const run = inkSpans(g.contours, 'x', y).filter(s => s[1] - s[0] >= least).sort((s, t) => (t[1] - t[0]) - (s[1] - s[0]))[0]; if (!run) continue;
    const flat = run[1] - run[0] >= wide * 0.8 || [0.25, 0.5, 0.75].filter((k) => { const up = inkSpans(g.contours, 'y', run[0] + (run[1] - run[0]) * k).find(s => s[0] <= y && s[1] >= y); return up && up[1] - up[0] < (run[1] - run[0]) * 0.6; }).length >= 2; if (flat) bar.push(run);
  }
  if (!bar.length) return { left: { in: 0, joins: touch.left, unsure: false }, right: { in: 0, joins: touch.right, unsure: false } };
  // the outermost shreds of the bar, at its very top and foot, are left out: a corner of the pen, not the bar
  const cut = Math.floor(bar.length * 0.08); const body = bar.slice(cut, bar.length - cut); const whole = Math.max(...body.map(s => s[1] - s[0])); const real = body.filter(s => s[1] - s[0] >= whole * 0.6);
  const sign = /\p{Mc}/u.test(String.fromCodePoint(g.unicodes?.[0] ?? 0x20)); // (a vowel sign's arch or hook reaches over the letter beside it on purpose)
  const say = (edge, at) => {
    const past = edge === 'left' ? Math.min(...real.map(s => s[0])) - b.xMin : b.xMax - Math.max(...real.map(s => s[1])); const inner = edge === 'left' ? Math.max(...real.map(s => s[0])) - b.xMin : b.xMax - Math.min(...real.map(s => s[1]));
    const pen = Math.max(thick * 1.3, p.upm * 0.045); const joins = at || (!sign && past <= Math.min(wide * 0.2, p.upm * 0.13)); // (a hook or a foot reaches past the bar's end: the bar still goes on to the next letter)
    return { in: joins ? Math.ceil(past + Math.min(inner - past, pen)) : 0, joins, unsure: !joins && !sign && past < wide * 0.33 };
  };
  return { left: say('left', touch.left), right: say('right', touch.right) };
};

/**
 * How much further the bars of lined letters have to lie over each other when they are written `ratio` times as thick: a bar with
 * round or slanting ends leaves a deeper slit the thicker it is. For a letter whose bar meets its neighbours now; a letter of
 * parts goes with the one it is built on.
 * @returns {(name: string) => { left: number, right: number }}  units each side of this glyph moves in
 */
export const barLap = (p, ratio) => {
  const none = { left: 0, right: 0 }; let at = null; const near = Math.max(3, p.upm * 0.006);
  return function lap(name) {
    at ||= new Map(p.glyphs.map((g, i) => [g.name, i])); const gid = at.get(name); const g = p.glyphs[gid]; if (!g || g.removed || !(g.advance > 0)) return none;
    if (g.components?.length) { const c = g.components[0]; const base = p.glyphs[c.glyph]; return base && c.a === 1 && !c.b && !c.c && c.d === 1 && !c.dx && base.advance === g.advance ? lap(base.name) : none; }
    const ends = headlineEnds(p, gid); if (!ends) return none; const b = inkBounds(p, gid); const more = (e, side) => (e.joins && e.in > 0 && side <= near - e.in ? r(e.in * (ratio - 1)) : 0);
    return { left: more(ends.left, b.xMin), right: more(ends.right, g.advance - b.xMax) };
  };
};

/**
 * The sides on which a form joins its neighbour: a first form on the side the line goes on to, a last form on the side it comes from,
 * a middle form on both. { left, right }, or null for a glyph that is no such form.
 */
export const joinedSides = (p, g, gid = -1) => {
  const form = /\.(init|medi|med2|fina|fin2|fin3)$/.exec(g?.name || '')?.[1]; const own = form || gid < 0 ? [] : formsFrom(p, gid); if (!form && !own.length) return null;
  const on = form ? form !== 'fina' && form !== 'fin2' && form !== 'fin3' : own.some(x => x.form !== 'fina'); const back = form ? form !== 'init' : own.some(x => x.form !== 'init'); const rtl = scriptOfGlyph(p, own.length ? p.glyphs[own[0].letter] : g).dir === 'rtl';
  return rtl ? { left: on, right: back } : { left: back, right: on };
};
/**
 * How far ink lies outside the width on a side that joins, as a side bearing (0 or below): the end of a pen's stroke is round or
 * aslant, so the neighbour is met where the stroke has nearly its full thickness, not at its tip.
 */
const joinReach = (p, gid, side) => {
  const cs = resolveContours(p, gid); const b = inkBounds(p, gid); const low = -p.upm * 0.12; const high = p.upm * 0.3; const at = (d) => (side === 'left' ? b.xMin + d : b.xMax - d);
  const thick = (d) => Math.max(0, ...inkSpans(cs, 'y', at(d)).filter(s => s[1] > low && s[0] < high).map(s => s[1] - s[0]));
  const step = p.upm / 200; const most = Math.min(p.upm * 0.3, (b.xMax - b.xMin) * 0.6); let from = null;
  for (let d = step / 2; d < most; d += step) { const t = thick(d); if (!t) continue; if (from === null) from = d; const full = thick(d + p.upm * 0.03) || t; if (t >= full * 0.75 || d - from > p.upm * 0.05) return -r(d); }
  return 0;
};

/**
 * The sides of a vowel sign whose arch above the headline reaches over the letter beside it (ि ी ি ী): where the arch reaches
 * further than the stem and its piece of the headline, the side is set there, and the arch lies outside the width.
 * { left, right } with a side bearing (below 0), or null for a side that is no such arch.
 */
export const archedSides = (p, gid) => {
  const none = { left: null, right: null }; const g = p.glyphs[gid]; const cp = g?.unicodes?.[0]; if (cp === undefined || !LINED.has(scriptOf(cp)) || !/\p{Mc}/u.test(String.fromCodePoint(cp))) return none;
  const band = headlineBand(p); const set = sourceOf(p).settings?.headline; const thick = band?.thick || Math.max(8, p.upm * 0.05); const hi = band ? band.hi : set; if (!hi) return none; const lo = band ? band.lo : set - thick;
  const b = inkBounds(p, gid); const cs = resolveContours(p, gid); if (!b || b.yMax < hi + p.upm * 0.05) return none; const step = Math.max(1, p.upm / 125); let from = Infinity; let to = -Infinity;
  for (let y = lo * 0.25; y < lo - thick / 2; y += step) inkSpans(cs, 'x', y).forEach(([x0, x1]) => { from = Math.min(from, x0); to = Math.max(to, x1); });
  if (!(to > from)) return none; const stem = [from, to];
  for (let y = lo - thick / 2; y <= hi; y += step) inkSpans(cs, 'x', y).filter(s => s[1] >= stem[0] && s[0] <= stem[1]).forEach(([x0, x1]) => { from = Math.min(from, x0); to = Math.max(to, x1); });
  const least = p.upm * 0.05; return { left: from - b.xMin > least ? -r(from - b.xMin) : null, right: b.xMax - to > least ? -r(b.xMax - to) : null };
};

/** A curve wants about two thirds of the white a stem wants: near its edge it is thin, and the corners above and below give white of their own. */
export const ROUND_SHARE = 2 / 3;
/**
 * Whether a side is an upright stroke: ink at its very edge over most of the height it has. A bowl, or a slanting stroke,
 * comes to its edge only in one place.
 */
export const isStraightSide = (p, gid, side) => {
  const z = spacingZone(p); const prof = sideProfile(p, gid, z.bottom, z.top); const rows = (prof?.rows || []).filter(q => q.left !== null); if (rows.length < 4) return true; const tol = p.upm * 0.015;
  return rows.filter(q => (side === 'l' ? q.left - prof.xMin : prof.xMax - q.right) <= tol).length >= rows.length * 0.55;
};
/**
 * The side bearings a freshly drawn glyph should have.
 * @returns {null | { lsb: number, rsb: number, advance: number, why: { left: string, right: string }, ref: number, settled: boolean }}
 *   why: 'headline' (0: it joins its neighbour), 'shape' (measured against the reference letter) or 'usual' (the script's usual white);
 *   ref: the reference letter's glyph id, −1 when none is drawn; settled: false while a side is only the usual white
 *   and will be measured once a reference letter exists
 */
export const proposeSides = (p, gid) => {
  // (a form that stands before its letter and reaches under it, the Khmer r, keeps the width it was drawn in)
  const g = p.glyphs[gid]; if (!g || g.removed || sidesSetByHand(g) || keepsSquare(g) || /\.pre$/.test(g.name)) return null;
  const b = inkBounds(p, gid); if (!b) return null;
  const cp = g.unicodes?.[0]; const joined = joinedSides(p, g, gid); const arch = archedSides(p, gid);
  if (joined?.left && joined.right) { const lsb = joinReach(p, gid, 'left'); const rsb = joinReach(p, gid, 'right'); return { lsb, rsb, advance: r(lsb + (b.xMax - b.xMin) + rsb), why: { left: 'joins', right: 'joins' }, ref: -1, settled: true }; }
  // by the shape, where there is a letter to measure against (marks and the like are not spaced: nothing is proposed for them)
  const { ref } = spacingRef(p, gid); let shape = null;
  // (a font whose letters all have one width: the first letter keeps it too, as it was drawn over the pale one, with nothing yet to measure against)
  if (!(ref >= 0 && ref !== gid)) { const grid = widthGrid(p); if (grid && g.advance > 0 && g.advance === grid.fit(g.advance)) return null; }
  if (ref >= 0 && ref !== gid) {
    const res = autoSides(p, [gid]);
    if (!res.changed.includes(gid)) return null;
    const nb = inkBounds(res.project, gid); shape = { lsb: r(nb.xMin), rsb: r(res.project.glyphs[gid].advance - nb.xMax) };
  } else if (g.advance <= 0 || (cp !== undefined && /\p{M}/u.test(String.fromCodePoint(cp)))) {
    // a vowel sign with a width of its own (া ি ী), drawn before the letters it stands beside: the usual white where letters
    // meet, so that it comes to stand by its consonant and not where the pale sign stood. An arch keeps its reach. It is
    // measured once a letter is there.
    if (cp === undefined || g.advance <= 0 || !/\p{Mc}/u.test(String.fromCodePoint(cp))) return null;
    const e = sideEdges(p, gid, spacingZone(p)); const white = r(p.upm * 0.06); const ends = headlineEnds(p, gid); const head = ends && { left: ends.left.joins, right: ends.right.joins }; const lsb = arch.left ?? (head?.left ? under(ends.left.in) : r(white - (e.left - b.xMin))); const rsb = arch.right ?? (head?.right ? under(ends.right.in) : r(white - (b.xMax - e.right)));
    const [onLeft, onRight] = [arch.left !== null || head?.left, arch.right !== null || head?.right]; return { lsb, rsb, advance: r(lsb + (b.xMax - b.xMin) + rsb), why: { left: onLeft ? 'headline' : 'usual', right: onRight ? 'headline' : 'usual' }, ref, settled: !!(onLeft && onRight) };
  }
  const least = r(p.upm * LEAST_SIDE);
  const usual = letterSides(p, cp) || (LINED.has(scriptOf(cp ?? 0)) ? r(p.upm * 0.06) : 0);
  const head = headlineEnds(p, gid); const why = {}; const unsure = []; let curved = false; const side = (key, at) => {
    if (joined?.[at]) { why[at] = 'joins'; return joinReach(p, gid, at); }
    if (arch[at] !== null) { why[at] = 'headline'; return arch[at]; }
    if (head?.[at].joins) { why[at] = 'headline'; return under(head[at].in); }
    if (head?.[at].unsure) unsure.push(at);
    // (what was measured never gives a negative side: an open shape such as L, T or V keeps a little white of its own)
    if (shape) { why[at] = 'shape'; return Math.max(least, shape[key]); }
    // (a script with a headline has no white of its own in `letterSides`: an open side gets the white other scripts use)
    why[at] = 'usual'; if (head) return usual; const white = letterSides(p, cp); if (!white || !letterish(cp) || isStraightSide(p, gid, key === 'lsb' ? 'l' : 'r')) return white; curved = true; return r(white * ROUND_SHARE);
  };
  const lsb = side('lsb', 'left'); const rsb = side('rsb', 'right');
  return { lsb, rsb, advance: r(lsb + (b.xMax - b.xMin) + rsb), why, ref, settled: why.left !== 'usual' && why.right !== 'usual', ...(curved && { curved }), ...(unsure.length && { unsure }) };
};

/**
 * The project with the proposed sides set on these glyphs; glyphs spaced by hand, marks and empty
 * glyphs stay as they are. The same project comes back when nothing changes.
 * @returns {{ project, changed: number[], proposals: object }}  proposals: gid → what `proposeSides` said
 */
export const withProposedSides = (p, gids) => {
  let q = p; const changed = []; const proposals = {};
  gids.forEach((gid) => {
    const now = proposeSides(q, gid); if (!now) return; proposals[gid] = now;
    const b = inkBounds(q, gid); const g = q.glyphs[gid];
    const same = r(b.xMin) === now.lsb && r(g.advance - b.xMax) === now.rsb;
    if (!same) { q = setSpacing(q, gid, { lsb: now.lsb, rsb: now.rsb }); changed.push(gid); }
    // the letter's sides are set now, by a proposal: the status of the glyph says so (sidesState)
    if (metaOf(q.glyphs[gid]).sidesBy !== 'proposal') q = setMeta(q, [gid], { sidesBy: 'proposal' });
  });
  // The letter the others are measured against has just been drawn: those that got their sides before it are measured now
  gids.filter(gid => proposals[gid] && spacingRef(q, gid).ref === gid).forEach((ref) => {
    const again = staleSides(q).filter(x => x.ref === ref && !gids.includes(x.gid));
    if (!again.length) return;
    again.forEach((x) => { q = setSpacing(q, x.gid, { lsb: x.lsb, rsb: x.rsb }); }); changed.push(...again.map(x => x.gid));
    proposals[ref] = { ...proposals[ref], again: again.length };
  });
  return { project: q, changed, proposals };
};

/**
 * The letters whose sides were proposed earlier and would be proposed differently now that more letters are drawn. Never one
 * whose sides were set by hand.
 * @returns {{ gid: number, ref: number, lsb: number, rsb: number, was: { lsb: number, rsb: number } }[]}
 */
export const staleSides = (p, gids = p.glyphs.map((_, i) => i)) => gids.flatMap((gid) => {
  const g = p.glyphs[gid]; if (!g || g.removed || metaOf(g).sidesBy !== 'proposal') return [];
  const now = proposeSides(p, gid); const b = now && inkBounds(p, gid); if (!b) return [];
  const was = { lsb: r(b.xMin), rsb: r(g.advance - b.xMax) }; const off = Math.max(2, p.upm * 0.002);
  return Math.abs(was.lsb - now.lsb) > off || Math.abs(was.rsb - now.rsb) > off ? [{ gid, ref: now.ref, lsb: now.lsb, rsb: now.rsb, was }] : [];
});

const charOfGlyph = (p, g) => (g?.unicodes?.length ? String.fromCodePoint(g.unicodes[0]) : g?.name || '');
/**
 * What was set, in a few words, for the message after a new letter is left: "Sides set: 60 · 70, measured against n".
 * @param proposal what `proposeSides` (or `withProposedSides(...).proposals[gid]`) said
 */
export const sidesSaid = (p, gid, proposal) => {
  if (!proposal) return '';
  const { why, ref } = proposal; const refChar = ref >= 0 && ref !== gid ? charOfGlyph(p, p.glyphs[ref]) : '';
  const met = proposal.lsb < 0 || proposal.rsb < 0; // (the ends of the bar overlap)
  const how = why.left === 'joins' && why.right === 'joins' ? 'so that both sides join the letters beside it' : why.left === 'joins' || why.right === 'joins' ? `one side joins the next letter, the other ${why.left === 'shape' || why.right === 'shape' ? `measured against ${refChar}` : 'with the usual white'}` : why.left === 'headline' && why.right === 'headline' ? (met ? 'the headline meets the next letter’s' : '0 where the headline joins the next letter')
    : why.left === 'headline' || why.right === 'headline' ? `${met ? 'the headline meets the next letter’s' : '0 where the headline joins'}, the open side ${why.left === 'shape' || why.right === 'shape' ? `measured against ${refChar}` : 'with the usual white'}`
      : why.left === 'shape' ? `measured against ${refChar}`
        : `the usual white${proposal.curved ? ', two thirds of it beside a curve' : ''}, until there is a letter to measure against`;
  const again = proposal.again ? `. ${proposal.again} earlier ${proposal.again === 1 ? 'letter is' : 'letters are'} spaced against it now` : '';
  const short = proposal.unsure ? `. The headline stops short of the ${proposal.unsure.join(' and the ')} side: draw it out, or it stays open there` : '';
  return `Sides set: ${proposal.lsb} · ${proposal.rsb}, ${how}${short}${again}`;
};

/**
 * Where a glyph's side bearings come from, for the status line and the Problems list:
 *   state  'empty' nothing drawn · 'mark' a combining mark, which has no sides · 'linked' they follow another glyph ·
 *          'hand' typed or dragged · 'proposed' set by a proposal when the letter was left ·
 *          'made' it came with the font (.notdef, the dotted circle) ·
 *          'own' the sides the font was opened with ·
 *          'square' a sign of a script written in squares: its width is the square's, whatever the ink ·
 *          'model' drawn, but the sides are still what the pale letter's width left: nobody set them
 *   lsb, rsb  as they are now; negative: one of them is below 0 (ink reaches out of the width)
 *   note   a sentence for the screen when there is something to say, else ''
 * (A letter that is drawn anew in an opened font has 'proposed' ones as soon as it is left.)
 */
export const sidesState = (p, gid) => {
  const g = p.glyphs[gid]; const b = g && !g.removed ? inkBounds(p, gid) : null;
  if (!b) return { state: 'empty', lsb: null, rsb: null, negative: false, note: '' };
  const lsb = r(b.xMin); const rsb = r(g.advance - b.xMax); const cp = g.unicodes?.[0];
  if (g.advance <= 0 || (cp !== undefined && /\p{M}/u.test(String.fromCodePoint(cp)))) return { state: 'mark', lsb, rsb, negative: false, note: '' };
  // (the two glyphs every new font comes with are nobody's letters)
  if (g.name === '.notdef' || cp === 0x25CC) return { state: 'made', lsb, rsb, negative: false, note: '' };
  const by = metaOf(g).sidesBy; const state = linked(g) ? 'linked' : by === 'hand' ? 'hand' : by === 'proposal' ? 'proposed' : keepsSquare(g) ? 'square' : p.opened ? 'own' : 'model';
  // under a headline a side goes below 0 by as much as the bar's end is cut or the letter reaches past it: that is how it joins
  const ends = headlineEnds(p, gid); const low = (v, e) => v < 0 && !(e?.joins && -v <= e.in + (e.in ? Math.max(3, p.upm * 0.006) : 1));
  const joined = joinedSides(p, g, gid); const negative = (!joined?.left && low(lsb, ends?.left)) || (!joined?.right && low(rsb, ends?.right));
  // the bars of two letters do not meet: a slit, or a side that is open though the headline nearly reaches it
  const slit = (v, e) => !!e && (e.joins ? v > -e.in + Math.max(3, p.upm * 0.006) : e.unsure); const open = ends && state !== 'linked' && state !== 'own' ? ['left', 'right'].filter((k, i) => slit(i ? rsb : lsb, ends[k])) : [];
  const note = state === 'model' ? `Sides not set yet (${lsb} · ${rsb}): they are what the pale letter left${negative ? ', and the ink reaches out of its width' : ''}`
    : negative && state !== 'linked' && state !== 'own' ? `A side is below 0 (${lsb} · ${rsb}): the ink reaches out of its width`
      : open.length ? `The headline is open at the ${open.join(' and the ')}: a slit of white stands between this letter and the next` : '';
  return { state, lsb, rsb, negative, note, ...(open.length && !negative && state !== 'model' && { open }) };
};
/** The letters whose headline does not meet the next one's: [{ gid, open }]. */
export const openHeadlines = (p) => inOneGo(findOpenHeadlines(p));
/** The same letter by letter (pieces.js). */
export const findOpenHeadlines = function* (p) {
  const out = [];
  for (let gid = 0; gid < p.glyphs.length; gid++) { const g = p.glyphs[gid]; if (g.removed || !g.contours?.length) continue; if (headlineEnds(p, gid)) { const s = sidesState(p, gid); if (s.open) out.push({ gid, open: s.open }); } yield gid; }
  return out;
};
/** The project with those sides set so that the bars meet; a side the headline does not reach stays as it is. */
export const closeHeadlines = (p, gids) => gids.reduce((q, gid) => { const e = headlineEnds(q, gid); const b = inkBounds(q, gid); if (!e || !b) return q; const g = q.glyphs[gid]; return setSpacing(q, gid, { lsb: e.left.joins ? -e.left.in : r(b.xMin), rsb: e.right.joins ? -e.right.in : r(g.advance - b.xMax) }); }, p);
/** The drawn glyphs whose sides nobody set, or that have a negative side: [{ gid, ...sidesState }], for a list of things to look at. */
export const sidesToCheck = (p, gids = p.glyphs.map((_, i) => i)) => gids.map(gid => ({ gid, ...sidesState(p, gid) })).filter(x => x.note);
