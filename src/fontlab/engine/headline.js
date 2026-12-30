// The line letters hang from (matra, shirorekha) and the signs that reach over a letter.
//
// Headline styles: none, broken between letters, wavy, double, thinner or thicker (headStyle.js puts them on). Where the
// headline runs is read from the letters as they were drawn, whatever style they show.
//
// Sign widths: the arch of ি or ী reaches over its letter; a narrow and a wide letter need
// different ones. Several widths of the sign are made and the font picks one by the letter beside it.

import { setOutline, addGlyph, replaceGlyphs } from './edits';
import { setMeta, metaOf } from './source';
import { resolveContours } from './project';
import { exactBounds } from './outline';
import { inkSpans } from './stems';
import { SCRIPT_BY_ID, scriptOf, scriptOfName, isConsonant } from './scripts';
import { drawnInMasters } from './generators';
import { drawnSince, shapeKey } from './variants';
import { drawnOf, headedBase } from './headStyle';
import { toolUnderDesigns } from './designs';
import { lateDesigns } from './lateDesigns';
import { refreshConjuncts } from './conjunctBuilder';
import { masterGlyph } from './masters';

const r = Math.round;
export const LINED = new Set(['Beng', 'Deva', 'Guru']);
const inked = (g) => !g.removed && g.contours?.length;
const median = (l) => { const s = l.slice().sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
const linedLetter = (g) => g.unicodes.some(cp => LINED.has(scriptOf(cp)) && /\p{L}/u.test(String.fromCodePoint(cp)));

const bandCache = new WeakMap();
// what each letter's outline says about it: most changes leave these letters as they are
const topsOf = new WeakMap();
const letterTops = (g, upm, before = null) => {
  const cs = before || headedBase(g) || g.contours; const had = topsOf.get(cs); if (had && had.advance === g.advance && had.upm === upm) return had.seen;
  const seen = []; for (let k = 1; k < 10; k++) inkSpans(cs, 'y', (g.advance * k) / 10).forEach(([a, b]) => { if (b - a < upm * 0.2 && a > upm * 0.2) seen.push([a, b]); });
  topsOf.set(cs, { advance: g.advance, upm, seen }); return seen;
};
let lastBand = { upm: 0, tops: [], out: null };
/** Where the headline runs: { lo, hi, thick } from the letters drawn, or null without one. */
export const headlineBand = (p) => {
  if (bandCache.has(p.glyphs)) return bandCache.get(p.glyphs);
  const letters = []; for (const g of p.glyphs) { if (inked(g) && linedLetter(g)) letters.push(g); if (letters.length === 24) break; }
  const late = lateDesigns(p); const at = late && new Map(p.glyphs.map((g, i) => [g, i])); // (a hollow letter has two lines where its headline was: read as it was before)
  const tops = letters.map(g => letterTops(g, p.upm, late?.letter(at.get(g))?.contours)); const same = lastBand.upm === p.upm && lastBand.tops.length === tops.length && tops.every((t, i) => t === lastBand.tops[i]);
  if (same) { bandCache.set(p.glyphs, lastBand.out); return lastBand.out; }
  const seen = tops.flat();
  let out = null;
  if (seen.length) {
    const bins = new Map(); const step = p.upm / 100; seen.forEach(s => { const k = Math.round(s[1] / step); bins.set(k, (bins.get(k) || 0) + 1); });
    const [top, n] = [...bins].map(([k]) => [k, (bins.get(k - 1) || 0) + bins.get(k) + (bins.get(k + 1) || 0)]).sort((a, b) => b[1] - a[1])[0];
    const near = seen.filter(s => Math.abs(s[1] - top * step) <= step * 1.5);
    if (n >= letters.length * 2) { const lo = r(median(near.map(s => s[0]))); const hi = r(median(near.map(s => s[1]))); out = { lo, hi, thick: hi - lo }; }
  }
  lastBand = { upm: p.upm, tops, out }; bandCache.set(p.glyphs, out); return out;
};

const bandsOf = new WeakMap(); // glyphs → master → its headline
/** The same in another master (null: the main one). */
export const bandIn = (p, master = null) => {
  if (!master) return headlineBand(p);
  const m = bandsOf.get(p.glyphs) || bandsOf.set(p.glyphs, new Map()).get(p.glyphs);
  const late = m.has(master) ? null : lateDesigns(p); let n = 0; const beforeLast = (g, i) => { if (!late || !inked(g) || !linedLetter(g) || n++ >= 24) return null; const e = late.letter(i); return e && (e.masters[master] || (g.meta?.masters?.[master] ? null : e)); };
  if (!m.has(master)) m.set(master, headlineBand({ upm: p.upm, glyphs: p.glyphs.map((g, i) => { const was = beforeLast(g, i); if (was) return { ...g, ...was, meta: undefined }; if (!g.meta?.masters?.[master]) return g; const { contours, advance } = masterGlyph(p, i, master); return { ...g, contours: headedBase(g, master) || contours, advance, meta: undefined }; }) }));
  return m.get(master);
};

/** After a change of one glyph that is no letter (a conjunct): the headline runs where it did. */
export const keepBands = (from, to) => { if (bandCache.has(from)) bandCache.set(to, bandCache.get(from)); if (!bandsOf.has(from)) bandsOf.set(from, new Map()); bandsOf.set(to, bandsOf.get(from)); };

const headIn = new WeakMap(); // contours → its headline in the last band asked for
const lookedAt = (contours, band) => {
  const had = headIn.get(contours); if (had && had.lo === band.lo && had.hi === band.hi) return had;
  const now = { lo: band.lo, hi: band.hi, head: null, high: false, ...findHeadline(contours, band) }; headIn.set(contours, now); return now;
};
/** The headline of one drawing: where it runs, how high its own lies (lo, hi), and the columns where a stroke crosses or meets it. */
export const headlineIn = (contours, band) => (band ? lookedAt(contours, band).head : null);
/** Whether a drawing is as high as the line: it has a headline, or a round top there (এ ও ৎ). */
export const reachesLine = (contours, band) => !!band && lookedAt(contours, band).high;
/**
 * The round top of a bowl (এ ও ৎ ং) runs through the line's height as well, and is no part of the line: there the stroke bends
 * down on both sides, with little that is level between. Its columns [x, kind, foot, top] get the kind 3.
 */
const passBowls = (contours, cols, step, { thick }) => {
  for (let i = 0; i < cols.length; i++) {
    if (cols[i][1] !== 1) continue; let j = i; while (cols[j + 1]?.[1] === 1) j++; const run = cols.slice(i, j + 1); const peak = run.reduce((m, c) => (c[3] > m[3] ? c : m)); const [, , sole, crest] = peak;
    if (run.filter(c => c[3] >= crest - thick * 0.05).length * step < thick * 1.6) {
      /** The stroke followed to one side: the column at which it has gone down, or -1 (it ends, or runs into a stem). */
      const down = (from, d) => { let [, , foot, top] = cols[from]; for (let k = from + d; cols[k] && Math.abs(k - from) * step <= thick * 1.5; k += d) { const s = inkSpans(contours, 'y', cols[k][0]).find(([lo, hi]) => lo < top && hi > foot); if (!s || s[1] > crest + thick * 0.1) return -1; [foot, top] = s; if (top < crest - thick * 0.3 && foot < sole - thick * 0.3) return k; } return -1; };
      let a = down(i, -1); let b = a < 0 ? -1 : down(j, 1);
      if (b >= 0) { while (cols[a - 1]?.[1] === 2 && cols[a - 1][3] <= cols[a][3]) a--; while (cols[b + 1]?.[1] === 2 && cols[b + 1][3] <= cols[b][3]) b++; for (let k = a; k <= b; k++) if (cols[k][1]) cols[k][1] = 3; }
    }
    i = j;
  }
};
const findHeadline = (contours, band) => {
  const b = exactBounds(contours); if (!b) return null;
  const { lo, hi, thick } = band; const mid = (lo + hi) / 2; const step = Math.max(2, thick / 12); const cols = []; const own = [];
  for (let x = b.xMin + step / 2; x < b.xMax; x += step) {
    const s = inkSpans(contours, 'y', x).find(([a, c]) => a <= mid && c >= mid); if (!s) { cols.push([x, 0, 0, 0]); continue; }
    const kind = s[0] < lo - thick * 0.35 || s[1] > hi + thick * 0.35 ? 2 : 1; cols.push([x, kind, s[0], s[1]]);
  }
  const level = cols.filter(c => c[1] === 1).length * step; const wide = Math.max(thick * 1.2, (b.xMax - b.xMin) * 0.2); const high = level >= wide; passBowls(contours, cols, step, band); cols.forEach(c => { if (c[1] === 1) own.push([c[2], c[3]]); });
  const on = cols.filter(c => c[1] === 1 || c[1] === 2); const flat = cols.filter(c => c[1] === 1);
  const runs = (want) => { const out = []; cols.forEach(([x, k]) => { if (!want(k)) return; const last = out[out.length - 1]; if (last && x - last[1] < step * 1.6) last[1] = x + step / 2; else out.push([x - step / 2, x + step / 2]); }); return out; };
  // (a letter with a round top has a short piece of the line at one side, as গ and প at the right and ঙ at the left)
  const beside = () => { const at = cols.filter(c => c[1]); return cols.some(c => c[1] === 3) && runs(k => k === 1).some(([x0, x1]) => x1 - x0 > thick * 0.7 && (x0 < at[0][0] || x1 > at[at.length - 1][0])); };
  if (flat.length * step < wide && !beside()) return { high };
  // a line a little higher, lower or thicker than the usual one is styled where it is
  const at = (k, usual) => { const v = median(own.map(s => s[k])); return Math.abs(v - usual) > Math.max(2, thick * 0.12) ? r(v) : usual; };
  const head = { lo: at(0, lo), hi: at(1, hi), x0: on[0][0] - step / 2, x1: on[on.length - 1][0] + step / 2, free: runs(k => k === 1), stems: runs(k => k === 2), above: (x) => inkSpans(contours, 'y', x).some(([a, c]) => a <= mid && c > hi + thick * 0.35) };
  return { head, high };
};

export const HEADLINE_STYLES = [
  { id: 'plain', name: 'As drawn', about: 'The headline of your drawing.' },
  { id: 'none', name: 'None', about: 'Letters without a headline.' },
  { id: 'broken', name: 'Broken', about: 'A gap after every letter.', amount: ['Gap', 5, 1, 20] },
  { id: 'wavy', name: 'Wavy', about: 'A wave that runs on from letter to letter.', amount: ['Height of the wave', 30, 10, 80] },
  { id: 'double', name: 'Double', about: 'Two thin lines with a gap.', amount: ['Gap', 30, 10, 60] },
  { id: 'weight', name: 'Thinner or thicker', about: 'Only the headline changes its weight.', amount: ['Weight %', 60, 20, 220] },
];

/** Whether a glyph can have a headline: by its character, or for a form or conjunct by the letters it is made from. */
export const canHang = (byName) => (g) => {
  const lined = (cp) => LINED.has(scriptOf(cp)); if (g.unicodes.length) return g.unicodes.some(lined); if (g.name.startsWith('.')) return false;
  const text = metaOf(g).conjunct?.text; if (text) return [...text].some(c => lined(c.codePointAt(0)));
  const roots = g.name.split('.')[0].split('_').map(n => byName.get(n)).filter(x => x?.unicodes.length); if (roots.length) return roots.some(x => x.unicodes.some(lined));
  const id = scriptOfName(g.name); return !id || LINED.has(id) || (id === 'Latn' && !/^[A-Za-z]([._]|$)/.test(g.name)); // (a plain name, "kassa", reads as Latin; "a.ss01" is Latin)
};
export { beforeHeadline, headedBase, headedMeta, headlineNow, restyleHeadline, setHeadline } from './headStyle';

// --- sign widths --------------------------------------------------------------------------------------

/** Signs with an arch over the letter: before it in the glyph order (ি) or after it (ী). */
const ARCHED = [[0x09BF, 'before'], [0x093F, 'before'], [0x0A3F, 'before'], [0x0ABF, 'before'], [0x09C0, 'after'], [0x0940, 'after'], [0x0A40, 'after'], [0x0AC0, 'after']];

/** The letters and conjuncts a sign can stand by, with their widths. */
const hosts = (p, script) => {
  const made = new Set((p.rules || []).filter(x => x.kind === 'sub' && x.input?.length > 1).map(x => x.output));
  return p.glyphs.flatMap((g, i) => {
    if (g.removed || !g.advance || !(g.contours?.length || g.components?.length)) return [];
    const letter = g.unicodes.some(cp => scriptOf(cp) === script && (isConsonant(script, cp) || /\p{Lo}/u.test(String.fromCodePoint(cp))));
    return letter || (!g.unicodes.length && (made.has(g.name) || metaOf(g).conjunct)) ? [{ i, name: g.name, w: g.advance }] : [];
  });
};
/** How far a sign's arch reaches past its own width, and the stem it starts from. */
const archOf = (p, gid, side) => {
  const cs = resolveContours(p, gid); const b = exactBounds(cs); if (!b) return null; const g = p.glyphs[gid];
  const spans = inkSpans(cs, 'x', (b.yMin + b.yMax) * 0.4); if (!spans.length) return null;
  return side === 'before' ? { cs, reach: b.xMax - g.advance, pivot: spans[spans.length - 1][1], tip: b.xMax, stem: spans[0][1] - spans[0][0] } : { cs, reach: -b.xMin, pivot: spans[0][0], tip: b.xMin, stem: spans[0][1] - spans[0][0] };
};
/** The arch made to reach as far as `reach`; what is at its tip keeps its form. */
const reachTo = (a, side, by) => {
  const dir = side === 'before' ? 1 : -1; const len = Math.abs(a.tip - a.pivot); const hold = Math.min(a.stem * 1.3, len * 0.35); const room = len - hold; const k = (room + by) / room;
  return a.cs.map(c => c.map((q) => { const d = (q.x - a.pivot) * dir; if (d <= 0) return { ...q }; return { ...q, x: r(a.pivot + dir * (d <= room ? d * k : d + by)) }; }));
};
/**
 * Make `steps` widths of every arched sign in the font and the rules that pick them.
 * @returns {{ project, signs: string[], short: string[], made: number }} short: signs whose arch does not reach over the letter
 */
export const makeSignWidths = (p, o) => { const { glyphs } = drawnOf(p); return toolUnderDesigns(p, d => widthsOf(d, o, d.glyphs === glyphs ? d : refreshConjuncts(d))); };
/** `wide`: the font whose letters say how wide they are (conjuncts are built again of letters without designs). */
const widthsOf = (p, { steps = 4 } = {}, wide = p) => {
  let q = p; const signs = []; const short = []; let made = 0; const inMasters = drawnInMasters(p);
  ARCHED.forEach(([cp, side]) => {
    const gid = p.glyphs.findIndex(g => !g.removed && g.unicodes.includes(cp)); if (gid < 0) return;
    const ch = String.fromCodePoint(cp); const g = p.glyphs[gid]; const a = archOf(p, gid, side); if (!a) return;
    const list = hosts(wide, scriptOf(cp)); if (list.length < 3) return; const ruled = (x) => x.kind === 'fit' && x.sign === g.name; const none = () => { if (q.rules?.some(ruled)) q = { ...q, rules: q.rules.filter(x => !ruled(x)) }; }; // (one width fits all now: what an earlier run made is not picked any more)
    if (a.reach < p.upm * 0.12) { short.push(ch); none(); return; }
    const usual = median(list.map(x => x.w)); const lo = Math.min(...list.map(x => x.w)); const hi = list.map(x => x.w).sort((x, y) => x - y)[Math.floor(list.length * 0.97)];
    if (hi - lo < p.upm * 0.08) { none(); return; }
    const cases = [];
    for (let k = 0; k < steps; k++) {
      const from = lo + ((hi - lo) * k) / steps; const to = lo + ((hi - lo) * (k + 1)) / steps;
      const near = list.filter(x => (k === 0 || x.w >= from) && (k === steps - 1 || x.w < to)); if (!near.length) continue;
      const by = r((a.reach * median(near.map(x => x.w))) / usual - a.reach);
      if (Math.abs(by) < p.upm * 0.015) continue; // the sign as drawn fits these
      if (a.reach + by < a.stem) continue;
      const name = `${g.name}.wide${k + 1}`; const contours = reachTo(a, side, by); const old = q.glyphs.findIndex(x => x.name === name && !x.removed);
      if (old >= 0 && drawnSince(q.glyphs[old])) { cases.push({ to: name, near: near.map(x => x.name) }); continue; }
      if (old >= 0) { q = setOutline(q, old, { contours }); if (q.glyphs[old].advance !== g.advance) q = replaceGlyphs(q, new Map([[old, { ...q.glyphs[old], advance: g.advance }]])); } else q = addGlyph(q, { name, advance: g.advance, contours });
      const id = old >= 0 ? old : q.glyphs.length - 1; q = setMeta(q, [id], { tags: ['sign width'], madeAs: shapeKey(contours) }); made++;
      q = inMasters(q, id, gid, (m) => { const there = archOf(m, gid, side); return there && { contours: reachTo(there, side, by), advance: m.glyphs[gid].advance }; });
      cases.push({ to: name, near: near.map(x => x.name) });
    }
    if (!cases.length) { none(); return; }
    signs.push(ch);
    q = { ...q, rules: [...(q.rules || []).filter(x => !ruled(x)), { kind: 'fit', feature: 'psts', side, sign: g.name, input: [g.name], output: cases.map(c => c.to).join(' '), cases }] };
  });
  return { project: q, signs, short, made };
};
export const signScripts = (p) => ARCHED.filter(([cp]) => p.glyphs.some(g => !g.removed && g.unicodes.includes(cp))).map(([cp]) => SCRIPT_BY_ID[scriptOf(cp)]?.name).filter((n, i, l) => l.indexOf(n) === i);
/** Subtables of a 'fit' rule, as formSubtables gives them. Marks between the two are stepped over. */
export const fitSubtables = (p, rule, at) => {
  const sign = at.get(rule.sign); if (sign === undefined) return [];
  const marks = p.glyphs.flatMap((g, i) => (!g.removed && !g.unicodes.length && i !== sign && /reph|phala|rakar|\.below|\.above|blwf|pstf|rphf/i.test(g.name) ? [i] : []));
  return rule.cases.flatMap((c) => {
    const near = c.near.map(n => at.get(n)).filter(x => x !== undefined); const to = at.get(c.to); if (!near.length || to === undefined) return [];
    return [[], ...(marks.length ? [[marks]] : [])].map(gap => ({ backtrack: rule.side === 'after' ? [near, ...gap] : [], input: [[sign]], lookahead: rule.side === 'before' ? [...gap, near] : [], map: new Map([[sign, to]]) }));
  });
};
