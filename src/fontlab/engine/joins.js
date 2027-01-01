// Joined writing: where strokes meet the next letter, whether they meet at the same height, weight
// and angle, letters that step down as they join (Nastaliq), and the kashida that stretches a join.

import { setOutline } from './edits';
import { setMeta, metaOf } from './source';
import { resolveContours } from './project';
import { inkSpans, strokeWeight } from './stems';
import { correctDirections, exactBounds } from './outline';
import { livePieces } from './live';
import { paintStroke } from './brushes';
import { Writer } from './binary';
import { addNamed, joiningType, runsLeft } from './joining';
import { formsFrom } from './ownForms';
import { SCRIPT_BY_ID, scriptOf, scriptOfName } from './scripts';
import { LINED, headlineBand, headlineIn } from './headline';
import { smooth, warp } from './warps';
import { drawnSince, shapeKey } from './variants';
import { toolUnderDesigns } from './designs';

const r = Math.round;
const median = (l) => { const s = l.slice().sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };
/** Tells whether a joining form belongs to a script written from right to left: by its letter, or for a ligature by the letters of its rule or in its name. With no letter to tell it is taken for Arabic. */
const rtlForms = (p, byName) => {
  const parts = new Map(); (p.rules || []).forEach((x) => { if (x.kind === 'sub' && x.input.length > 1 && typeof x.output === 'string' && !parts.has(x.output)) parts.set(x.output, x.input); });
  return (form, root) => {
    const names = [root, ...(parts.get(form) || []), ...(parts.get(root) || []), ...root.split('_')].flatMap(n => [n, n.split('.')[0]]);
    const letter = names.map(n => byName.get(n)).find(g => g?.unicodes.some(cp => joiningType(cp) !== 'U')) || byName.get(root); if (letter?.unicodes.length) return letter.unicodes.some(runsLeft);
    return SCRIPT_BY_ID[scriptOfName(root)]?.dir !== undefined ? SCRIPT_BY_ID[scriptOfName(root)].dir === 'rtl' || scriptOfName(root) === 'Latn' : true;
  };
};
const inked = (g) => !g.removed && (g.contours?.length || g.components?.length);
/** Whether a joining form still waits for a drawing: it is the letter that stands alone, copied, or is built on such a copy. */
export const formWaits = (p, gid, depth = 0) => {
  const g = p.glyphs[gid]; if (!g || g.contours?.length || !g.components?.length || depth > 6) return false; const root = /^(.*)\.(init|medi|fina)$/.exec(g.name)?.[1];
  return g.components.some(c => (root !== undefined && !/\.(init|medi|fina)$/.test(p.glyphs[c.glyph]?.name || '') && !p.glyphs[c.glyph]?.components?.length && c === g.components[0]) || formWaits(p, c.glyph, depth + 1));
};

/**
 * The sides that join, by group: 'joined' (Arabic and other joining scripts, from the .init .medi
 * .fina forms, or those an opened font puts in by its own rules), 'latin' (small letters of a script hand), 'headline' (letters that share a matra).
 */
export const joinGroups = (p) => { let g = grouped.get(p); if (!g) { g = groupsOf(p); grouped.set(p, g); } return g; };
const grouped = new WeakMap(); // (every step of a tool asks for them)
const groupsOf = (p) => {
  const out = { joined: [], latin: [], headline: [] }; const byName = new Map(p.glyphs.map(g => [g.name, g]));
  const band = headlineBand(p); const formRtl = rtlForms(p, byName);
  p.glyphs.forEach((g, gid) => {
    if (!inked(g)) return;
    const m = /^(.*)\.(init|medi|fina)$/.exec(g.name); const root = m && byName.get(m[1]);
    if (m && (!root || !root.unicodes.length || root.unicodes.some(cp => joiningType(cp) !== 'U'))) {
      const [before, after] = formRtl(g.name, m[1]) ? ['right', 'left'] : ['left', 'right'];
      if (m[2] !== 'fina') out.joined.push({ gid, side: after, role: 'exit' });
      if (m[2] !== 'init') out.joined.push({ gid, side: before, role: 'entry' });
      return;
    }
    const own = formsFrom(p, gid).filter(x => p.glyphs[x.letter].unicodes.some(cp => joiningType(cp) !== 'U'));
    if (own.length) {
      const [before, after] = p.glyphs[own[0].letter].unicodes.some(runsLeft) ? ['right', 'left'] : ['left', 'right'];
      if (own.some(x => x.form !== 'fina')) out.joined.push({ gid, side: after, role: 'exit' });
      if (own.some(x => x.form !== 'init')) out.joined.push({ gid, side: before, role: 'entry' });
    } else if (g.unicodes.some(cp => cp < 0x250 && /\p{Ll}/u.test(String.fromCodePoint(cp)))) out.latin.push({ gid, side: 'left', role: 'entry' }, { gid, side: 'right', role: 'exit' });
    else if (band && g.contours.length && (g.unicodes.some(cp => LINED.has(scriptOf(cp)) && /\p{Lo}/u.test(String.fromCodePoint(cp))) || metaOf(g).conjunct) && headlineIn(g.contours, band)) out.headline.push({ gid, side: 'left', role: 'entry' }, { gid, side: 'right', role: 'exit' });
  });
  return out;
};

/** The stroke at a side of a glyph: { lo, hi, mid, thick, slope }, or null when no ink reaches it. */
export const strokeAtSide = (contours, advance, side, near = null) => {
  const dir = side === 'left' ? 1 : -1; const x = side === 'left' ? 2 : advance - 2; const pick = (at, y) => { const l = inkSpans(contours, 'y', at); return l.length ? (y === null ? l[0] : l.reduce((b, s) => (Math.abs((s[0] + s[1]) / 2 - y) < Math.abs((b[0] + b[1]) / 2 - y) ? s : b))) : null; };
  const s = pick(x, near); if (!s) return null;
  const mid = (s[0] + s[1]) / 2; const run = 24; const t = pick(x + dir * run, mid);
  return { lo: s[0], hi: s[1], mid, thick: s[1] - s[0], slope: t ? (((t[0] + t[1]) / 2 - mid) / run) * dir : 0 };
};

/**
 * Whether the letters of a group meet as they should.
 * Only drawn letters are judged; `waiting`: forms that are a copy of their letter so far.
 * @returns {{ usual: { lo, hi, mid, thick, slope }|null, rows: { gid, side, kind: 'gap'|'height'|'weight'|'angle', by: number }[], checked: number, waiting: number }}
 */
export const checkJoins = (p, group) => { let m = checked.get(p); if (!m) { m = new Map(); checked.set(p, m); } if (!m.has(group)) m.set(group, checkOf(p, group)); return m.get(group); };
const checked = new WeakMap(); // (a page asks for it several times while a project is the same)
/** The usual join of a font. A finished font says it by a hundred of its forms, taken evenly: asking them all would keep the page waiting. */
const usualJoin = (p) => { let u = usuals.get(p); if (u === undefined) { const all = joinGroups(p).joined; const own = all.filter(x => formsFrom(p, x.gid).length); const nth = Math.ceil(own.length / 100); const some = new Set(own.filter((_, i) => i % nth)); u = checkOf(p, 'joined', all.filter(x => !some.has(x))).usual; usuals.set(p, u); } return u; };
const usuals = new WeakMap();
const checkOf = (p, group, all = joinGroups(p)[group] || []) => {
  const drawn = new Map(); const shape = (gid) => { if (!drawn.has(gid)) drawn.set(gid, resolveContours(p, gid)); return drawn.get(gid); }; const waits = new Set(group === 'joined' ? all.filter(x => formWaits(p, x.gid)).map(x => x.gid) : []); const waiting = waits.size;
  const seen = all.filter(x => !waits.has(x.gid)).map(x => ({ ...x, s: strokeAtSide(shape(x.gid), p.glyphs[x.gid].advance, x.side) }));
  // letters say what is usual; conjuncts are made from them
  const letters = seen.filter(x => !metaOf(p.glyphs[x.gid]).conjunct); const some = (letters.length > 1 ? letters : seen).filter(x => x.s); if (some.length < 2) return { usual: null, rows: [], checked: seen.length, waiting };
  const mid = median(some.map(x => x.s.mid));
  const again = seen.map(x => ({ ...x, s: strokeAtSide(shape(x.gid), p.glyphs[x.gid].advance, x.side, mid) }));
  const ok = again.filter(x => x.s && some.some(o => o.gid === x.gid)); const usual = { mid: median(ok.map(x => x.s.mid)), thick: median(ok.map(x => x.s.thick)), slope: { left: median(ok.filter(x => x.side === 'left').map(x => x.s.slope)), right: median(ok.filter(x => x.side === 'right').map(x => x.s.slope)) } };
  usual.lo = usual.mid - usual.thick / 2; usual.hi = usual.mid + usual.thick / 2;
  const tol = p.upm * 0.006; const rows = [];
  again.forEach(({ gid, side, role, s }) => {
    const row = (kind, by) => rows.push({ gid, side, role, kind, by: r(by) });
    if (metaOf(p.glyphs[gid]).curs && group === 'joined') return; // its joins have places of their own
    const { conjunct } = metaOf(p.glyphs[gid]); if (conjunct && conjunct.live !== false) return; // built again with its letters: bending it would not last
    // (in a finished font a letter may begin with its own upright, higher than the join: the join runs into it all the same)
    if (s && group === 'joined' && s.lo <= usual.lo + tol && s.hi >= usual.hi - tol && formsFrom(p, gid).length) return;
    if (!s) { if (group !== 'headline') row('gap', 0); return; } // some letters end their headline early, as খ and গ do
    if (Math.abs(s.mid - usual.mid) > tol) row('height', s.mid - usual.mid);
    else if (Math.abs(s.thick - usual.thick) > Math.max(tol, usual.thick * 0.12)) row('weight', s.thick - usual.thick);
    else { const d = (Math.atan(s.slope) - Math.atan(usual.slope[side])) * (180 / Math.PI); if (Math.abs(d) > 12) row('angle', d); }
  });
  return { usual, rows, checked: seen.length, waiting };
};

/** How thick a level stroke of the pen is that wrote these letters, or null when none was written with a brush. */
const levelStroke = (p, gids) => {
  const got = new Map(); const l = gids.flatMap(i => livePieces(p.glyphs[i]).flatMap(x => (x.item.kind === 'join' ? x.item.items : [x.item]))).filter(it => it.kind === 'stroke' && it.line.length > 1 && Math.max(...[0, 1].map(k => Math.max(...it.line.map(q => q[k])) - Math.min(...it.line.map(q => q[k])))) > it.size * 1.5).map((it) => {
    const key = `${it.size}|${JSON.stringify(it.brush)}`; if (!got.has(key)) { const s = inkSpans(paintStroke(Array.from({ length: 41 }, (_, i) => ({ x: i * it.size * 0.2, y: 0, t: i * 8, p: 0.5 })), it.size, it.brush), 'y', it.size * 4)[0]; got.set(key, s ? s[1] - s[0] : it.size); } return got.get(key);
  }); return l.length ? median(l) : null;
};
/**
 * The join to begin joining forms with: as thick as a level stroke of the pen, on the line the drawn letters stand on. Forms
 * that are drawn already say it better, as long as what they say can be right for this pen.
 * @returns {{ thick: number, height: number }}  height: the middle of the stroke
 */
export const joinFor = (p, gids = null) => {
  const letters = (gids || p.glyphs.map((_, i) => i)).filter((i) => { const g = p.glyphs[i]; return !g.removed && g.contours?.length && g.unicodes.some(cp => joiningType(cp) !== 'U' && /\p{L}/u.test(String.fromCodePoint(cp))); }).slice(0, 40);
  const pen = Math.max(10, r(levelStroke(p, letters.slice(0, 12)) ?? (median(letters.map(i => strokeWeight(p.glyphs[i].contours)).filter(Boolean)) || p.upm * 0.08)));
  const usual = usualJoin(p); if (usual && usual.thick > pen * 0.5 && usual.thick < pen * 1.7 && usual.mid > -p.upm * 0.2 && usual.mid < p.upm * 0.25) return { thick: r(usual.thick), height: r(usual.mid) };
  // the body of a letter, without its dots; one that goes down below the line (ع ن) does not say where the line is
  const feet = letters.map((i) => { const b = p.glyphs[i].contours.map(c => exactBounds([c])).sort((a, z) => (z.xMax - z.xMin) * (z.yMax - z.yMin) - (a.xMax - a.xMin) * (a.yMax - a.yMin))[0]; return b.yMin; }).filter(y => Math.abs(y) < p.upm * 0.08);
  return { thick: pen, height: r(median(feet) + pen / 2) };
};

/** Bend the end of a stroke at a side so that it runs from `lo` to `hi` there; the letter stays. */
export const bendSide = (contours, advance, side, from, to) => {
  const reach = Math.max(20, advance * 0.3); const mid = (from.lo + from.hi) / 2; const thick = Math.max(1, from.hi - from.lo);
  return warp(contours, (x, y) => {
    const d = side === 'left' ? x : advance - x; const w = 1 - smooth(d / reach); if (w <= 0) return [0, 0];
    const far = Math.max(0, Math.abs(y - mid) - thick * 0.75) / (thick * 2); const t = Math.max(0, Math.min(1, (y - from.lo) / thick));
    return [0, w * (1 - smooth(far)) * (to.lo - from.lo + (to.hi - to.lo - thick) * t)];
  });
};
/** Move the ends that are at another height or weight to the usual one. @returns {{ project, fixed }} */
export const fixJoins = (p, group, rows = null) => toolUnderDesigns(p, d => joinsFixed(d, group, rows));
const joinsFixed = (p, group, rows) => {
  const res = checkJoins(p, group); if (!res.usual) return { project: p, fixed: 0 };
  let q = p; let fixed = 0;
  (rows || res.rows).forEach((x) => {
    const g = q.glyphs[x.gid]; if (!['height', 'weight', 'gap'].includes(x.kind) || !g.contours.length) return;
    if (x.kind === 'gap') { // the end stops short of the side: it is drawn out to it
      const ink = exactBounds(g.contours); if (!ink) return; const edge = x.side === 'left' ? ink.xMin : ink.xMax; /* (the ink, not a handle that stands out over it) */ const by = x.side === 'left' ? -edge - 4 : g.advance + 4 - edge;
      if (Math.abs(by) > g.advance * 0.25) return;
      const reach = Math.max(20, g.advance * 0.35); q = setOutline(q, x.gid, { contours: warp(g.contours, (px) => [by * (1 - smooth(Math.abs(px - edge) / reach)), 0]) }); fixed++; return;
    }
    const s = strokeAtSide(g.contours, g.advance, x.side, res.usual.mid); if (!s) return;
    q = setOutline(q, x.gid, { contours: bendSide(g.contours, g.advance, x.side, s, res.usual) }); fixed++;
  });
  return { project: q, fixed };
};

// --- cursive attachment --------------------------------------------------------------------------------

export const setCurs = (p, gids, curs) => setMeta(p, gids, { curs: curs && (curs.entry || curs.exit) ? curs : undefined });
/** Entry and exit points of every joining form, where its strokes really meet the sides. */
export const cursFromDrawings = (p) => {
  const by = new Map(); joinGroups(p).joined.forEach((x) => { const s = strokeAtSide(resolveContours(p, x.gid), p.glyphs[x.gid].advance, x.side); if (!s) return; const c = by.get(x.gid) || by.set(x.gid, {}).get(x.gid); c[x.role] = [x.side === 'left' ? 0 : p.glyphs[x.gid].advance, r(s.mid)]; });
  let q = p; by.forEach((c, gid) => { q = setCurs(q, [gid], c); });
  return { project: q, count: by.size };
};
/** Letters that step down as they join: each join leaves `drop` units lower than it came in. */
export const cascade = (p, drop) => cursFromDrawings(toolUnderDesigns(p, d => ({ project: endsBent(d, drop) })).project);
const endsBent = (p, drop) => {
  const list = joinGroups(p).joined; let q = p;
  list.forEach(({ gid, side, role }) => {
    const g = q.glyphs[gid]; if (!g.contours.length) return; const s = strokeAtSide(g.contours, g.advance, side); if (!s) return; const by = role === 'entry' ? drop / 2 : -drop / 2;
    q = setOutline(q, gid, { contours: bendSide(g.contours, g.advance, side, s, { lo: s.lo + by, hi: s.hi + by }) });
  });
  return q;
};
export const hasCurs = (p) => p.glyphs.some(g => !g.removed && (g.meta?.curs?.entry || g.meta?.curs?.exit));
/** The `curs` lookup (GPOS type 3), or null. In right-to-left writing the last letter stays on the line. */
export const cursLookup = (p) => {
  const list = p.glyphs.flatMap((g, i) => (!g.removed && (g.meta?.curs?.entry || g.meta?.curs?.exit) ? [[i, g.meta.curs]] : [])); if (!list.length) return null;
  const w = new Writer(64 + list.length * 20); w.u16(1).u16(0).u16(list.length);
  const at = list.map(() => { const o = w.pos; w.u16(0).u16(0); return o; });
  w.setU16(2, w.pos); w.u16(1).u16(list.length); list.forEach(([i]) => w.u16(i));
  list.forEach(([, c], k) => ['entry', 'exit'].forEach((n, j) => { if (!c[n]) return; w.setU16(at[k] + j * 2, w.pos); w.u16(1).i16(r(c[n][0])).i16(r(c[n][1])); }));
  if (w.pos > 0xFFFF) return null;
  const byName = new Map(p.glyphs.map(g => [g.name, g]));
  const formRtl = rtlForms(p, byName); const rtl = list.some(([i]) => { const g = p.glyphs[i]; const m = /^(.*)\.(init|medi|fina)$/.exec(g.name); return m ? formRtl(g.name, m[1]) : [g, ...formsFrom(p, i).map(x => p.glyphs[x.letter])].some(x => x.unicodes.some(cp => joiningType(cp) !== 'U' && runsLeft(cp))); });
  return { type: 3, flag: rtl ? 9 : 8, subtables: [w.toBytes()] };
};

// --- kashida ---------------------------------------------------------------------------------------------

const TATWEEL = 0x0640;
/** A join `w` wide between two letters, sagging by `sag`. */
const kashidaShape = (w, lo, hi, sag) => {
  const over = 6; const k = w * 0.36; const c = (x, y) => ({ x: r(x), y: r(y), on: false, cubic: true }); const o = (x, y) => ({ x: r(x), y: r(y), on: true });
  if (!sag) return correctDirections([[o(-over, lo), o(-over, hi), o(w + over, hi), o(w + over, lo)]]);
  return correctDirections([[o(-over, lo), o(-over, hi), o(0, hi), c(k * 0.6, hi), c(w / 2 - k * 0.5, hi - sag), o(w / 2, hi - sag), c(w / 2 + k * 0.5, hi - sag), c(w - k * 0.6, hi), o(w, hi), o(w + over, hi), o(w + over, lo), o(w, lo), c(w - k * 0.6, lo), c(w / 2 + k * 0.5, lo - sag * 0.9), o(w / 2, lo - sag * 0.9), c(w / 2 - k * 0.5, lo - sag * 0.9), c(k * 0.6, lo), o(0, lo)]]);
};
/** Whether a tatweel is one made here: a plain bar a little wider than its glyph. */
const plainBar = (g) => { const c = g.contours; if (g.components?.length || c.length !== 1 || c[0].length !== 4) return false; const xs = c[0].map(q => q.x); return Math.min(...xs) === -6 && Math.max(...xs) === g.advance + 6; };
/**
 * The tatweel (ـ) and longer kashidas (two, three and four typed together become one long curve),
 * as thick as the joins of the letters. A tatweel that is drawn already stays.
 */
export const makeKashida = (p, o) => toolUnderDesigns(p, d => kashidaMade(d, o));
const kashidaMade = (p, { width = null, sag = 12 } = {}) => {
  if (!joinGroups(p).joined.length) return { project: p, made: 0 }; const j = joinFor(p); const usual = usualJoin(p) || { thick: j.thick, lo: j.height - j.thick / 2, hi: j.height + j.thick / 2 }; // (no form drawn yet: as the pen writes)
  const w = r(width || p.upm * 0.18); const lo = r(usual.lo); const hi = r(usual.hi); const deep = (usual.thick * sag) / 100;
  let q = p; let made = 3; let gid = p.glyphs.findIndex(g => !g.removed && g.unicodes.includes(TATWEEL));
  const put = (id, adv, cs) => { q = setOutline(q, id, { contours: cs, components: [] }); q = { ...q, glyphs: q.glyphs.map((g, i) => (i === id ? { ...g, advance: adv, edited: true } : g)) }; };
  if (gid < 0) ({ project: q, gid } = addNamed(q, { name: 'uni0640', unicodes: [TATWEEL], advance: w }));
  if (!inked(q.glyphs[gid]) || plainBar(q.glyphs[gid])) { put(gid, w, kashidaShape(w, lo, hi, 0)); made++; }
  const base = q.glyphs[gid].name; const rules = [];
  [2, 3, 4].forEach((n) => {
    const name = `${base}.long${n}`; let id = q.glyphs.findIndex(g => g.name === name && !g.removed); if (id < 0) ({ project: q, gid: id } = addNamed(q, { name, advance: w * n }));
    if (!drawnSince(q.glyphs[id])) { const cs = kashidaShape(w * n, lo, hi, deep * n); put(id, w * n, cs); q = setMeta(q, [id], { madeAs: shapeKey(cs) }); } rules.push({ kind: 'sub', feature: 'rlig', input: Array(n).fill(base), output: q.glyphs[id].name });
  });
  const mine = new Set(rules.map(x => x.output));
  return { project: { ...q, rules: [...(q.rules || []).filter(x => !mine.has(x.output)), ...rules] }, made };
};

const set = (s) => new Set(s);
const SEEN = set('سشصض'); const TALL = set('اأإآكلطظگ'); const ROUND = set('هةد ذ'.replace(' ', '')); const TAIL = set('رزيىو'); const LAST = set('عغحخجقف');
/** How well a kashida stands between two letters (Microsoft's order of places); 0: it cannot. */
const placeWorth = (a, b, last) => {
  if (joiningType(a.codePointAt(0)) !== 'D' || joiningType(b.codePointAt(0)) === 'U' || (a === 'ل' && 'اأإآ'.includes(b))) return 0;
  if (SEEN.has(a)) return 7; if (last && ROUND.has(b)) return 6; if (last && TALL.has(b)) return 5; if (last && TAIL.has(b)) return 4; if (last && LAST.has(b)) return 3; return 'بتثنيـ'.includes(a) ? 2 : 1;
};
/** A line of Arabic made `target` wide by lengthening joins, at most `most` tatweels in one place. */
export const justifyLine = (text, target, measure, { most = 4 } = {}) => {
  const chars = [...text]; const letter = (c) => c && !/\p{M}/u.test(c); const spots = []; let word = 0;
  chars.forEach((c, i) => {
    if (/\s/.test(c)) { word++; return; } if (!letter(c)) return; let j = i + 1; while (j < chars.length && !letter(chars[j])) j++; const b = chars[j]; if (!b || /\s/.test(b)) return;
    let k = j + 1; while (k < chars.length && !letter(chars[k])) k++; const worth = placeWorth(c, b, !chars[k] || !/\p{L}/u.test(chars[k])); if (worth) spots.push({ at: j, worth, word, n: 0 });
  });
  const build = () => { const add = new Map(spots.map(s => [s.at, s.n])); return chars.map((c, i) => 'ـ'.repeat(add.get(i) || 0) + c).join(''); };
  // one place in a word, its best; the later one of two alike
  const best = new Map(); spots.forEach((s) => { const b = best.get(s.word); if (!b || s.worth >= b.worth) best.set(s.word, s); });
  const order = [...best.values()].sort((a, b) => b.worth - a.worth || b.word - a.word); let line = text; let width = measure(text);
  for (let round = 0; round < most && width < target; round++) for (const s of order) { s.n++; const next = build(); const w = measure(next); if (w > target) { s.n--; continue; } line = next; width = w; }
  return { text: line, width };
};
