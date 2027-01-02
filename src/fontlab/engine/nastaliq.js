// Nastaliq: a word steps down from the right, and its last letter stands on the line. Three things make that, and all of them
// belong only to a font whose Arabic letters are of that type (fontTypes.js); any other font is written as if this file were not here.
//
// 1. Where a letter is entered and left. Each joining form has an entry (at its right) and an exit (at its left): the exit of a
//    letter lies on the entry of the next (cursive attachment, `curs`). Both are proposed from the drawn stroke whenever it changes
//    and kept in meta.curs { entry, exit, own: ['entry'] }; one that was moved by hand (own) stays where it was put.
// 2. Forms by what follows. A first or middle form can have another shape before ر, ج, س, م, ی or an upright. Only the shape is
//    drawn, without dots (uni066E.re.init); the letters made from it, with their dots, are put together when the font is written.
// 3. Dots that keep apart. Where a dot would come too near the next letter or its dots, the letter gets a twin with its dots moved
//    a step away. These twins too are made only when the font is written, from what is drawn, and never stand in the project.

import { hasInk, inkBounds, partsFirst, resolveContours, uniName } from './project';
import { setMeta } from './source';
import { lineHits } from './contourOps';
import { asLines, boundsOfContours, exactBounds, pointInPolygon, signedArea } from './outline';
import { MARKS, ensureMark, layoutBuilt, recipeOf, splitLetter, touching } from './families';
import { IGNORE_MARKS, addNamed, joiningType } from './joining';
import { changePieces, strokesOf } from './live';
import { inkSpans } from './stems';
import { spreadDots } from './dotsApart';
import { scriptOf } from './scripts';
import { forFont, inkChanged } from './layerOps';
import { handsOf } from './fontTypes';
import { readLayout } from './layoutMerge';
import { readCoverage } from './layout';

const r = Math.round; const ch = (cp) => String.fromCodePoint(cp);
/** Whether the Arabic letters of a font are Nastaliq. */
export const isNastaliq = (p) => handsOf(p).Arab === 'nastaliq';

// --- names ------------------------------------------------------------------------------------------------

/**
 * What can follow a letter and change it, the letters by their shared shape (families.js). `like`: a letter to show it with.
 */
export const GROUPS = [
  { id: 'tall', like: 'ا', name: 'before an upright (ا ل ک گ)', shapes: [0x0627, 0x0644, 0x06A9, 0x06AF, 0x0643] },
  { id: 're', like: 'ر', name: 'before ر ز ڑ ژ', shapes: [0x0631] },
  { id: 'ye', like: 'ی', name: 'before a last ی or ے', shapes: [0x0649, 0x06D2], last: true },
  { id: 'jeem', like: 'ح', name: 'before ج چ ح خ', shapes: [0x062D] },
  { id: 'meem', like: 'م', name: 'before م', shapes: [0x0645] },
  { id: 'seen', like: 'س', name: 'before س ش', shapes: [0x0633] },
];
const GROUP = new Map(GROUPS.map(g => [g.id, g]));
const NAME = new RegExp(`^(.+?)(?:\\.(${GROUPS.map(g => g.id).join('|')}))?\\.(init|medi|fina)$`);
/** The letter a group is shown with. */
export const followerOf = (group) => GROUP.get(group)?.like || '';
/** A joining form by its name: { root, group, form }, or null. `uni066E.re.init`: the first form of ٮ before ر. */
export const nearName = (name) => { const m = NAME.exec(name || ''); return m && { root: m[1], group: m[2] || null, form: m[3] }; };
const SLIM = { 0x06BA: 0x066E, 0x0649: 0x066E, 0x066F: 0x06A1 }; // (the first and middle forms of ں ی ٯ are those of ٮ and ڡ)
/** The shape a letter is drawn with in a form: ب at the start is a ٮ, ق in the middle a ڡ. */
export const shapeOf = (cp, form) => { const base = recipeOf(cp)?.base ?? cp; return form === 'fina' ? base : SLIM[base] || base; };
const index = (p) => { const name = new Map(); const cp = new Map(); p.glyphs.forEach((g, i) => { if (g.removed) return; if (!name.has(g.name)) name.set(g.name, i); g.unicodes.forEach((c) => { if (!cp.has(c)) cp.set(c, i); }); }); return { name, cp }; };
const cpOf = (p, at, root) => { const first = root.split('_')[0]; const g = p.glyphs[at.name.get(first)]; if (g?.unicodes.length) return g.unicodes[0]; const m = /^uni([0-9A-F]{4})$/.exec(first); return m ? parseInt(m[1], 16) : undefined; };
/** The Arabic joining forms of a font that are drawn: [{ gid, root, group, form, cp }]. A form that is still a copy of its letter is not one. */
const formsIn = (p, at = index(p)) => p.glyphs.flatMap((g, gid) => {
  if (g.removed) return []; const n = nearName(g.name); if (!n) return []; const cp = cpOf(p, at, n.root); if (cp === undefined || scriptOf(cp) !== 'Arab' || joiningType(cp) === 'U') return [];
  return hasInk(p, g) && !isCopy(p, at, g, n) ? [{ gid, ...n, cp }] : [];
});
const isCopy = (p, at, g, n) => !g.contours?.length && !!g.components?.length && !g.meta?.built && g.components.some(c => c.glyph === at.name.get(n.root) || (n.root.includes('_') && nearName(p.glyphs[c.glyph]?.name)));

/** The forms that have an entry or an exit, for the Forms page: [{ gid, form, cp, group }]. */
export const joiningEnds = (p) => formsIn(p).filter(f => p.glyphs[f.gid].meta?.curs && !p.glyphs[f.gid].meta?.built);

// --- where a letter is entered and left -----------------------------------------------------------------------

const LOW_ENTRY = new Set([0x06A9, 0x06AF, 0x0643]); // the arm of these reaches further right, and higher, than the stroke that comes in
const RIGHT_TAIL = new Set([0x06D2, 0x062D, 0x0639]); // the tail of these runs back to the right, below the stroke that comes in
/** The letter itself, without its dots: loose pieces on the side where they stand, however big (two dots written in one go are as big as a tooth), and small loose pieces. */
const bodyOf = (contours, cp, form) => {
  const how = recipeOf(cp); const at = how && ((form === 'init' || form === 'medi') && how.narrow ? how.narrow : how).at; let rest = contours;
  if ((at === 'above' || at === 'below') && !how.also) {
    const up = at === 'above' ? 1 : -1; const parts = touching(contours.filter(c => c.length > 2)).map((cs) => { const b = exactBounds(cs); return { cs, mid: (b.yMin + b.yMax) / 2, edge: up > 0 ? b.yMax : b.yMin, area: Math.abs(cs.reduce((s, c) => s + signedArea(c), 0)) }; });
    const most = Math.max(...parts.map(q => q.area)); const body = parts.filter(q => q.area >= most * 0.1).reduce((a, q) => (!a || (q.mid - a.mid) * up < 0 ? q : a), null);
    if (body && parts.length > 1) rest = parts.filter(q => q === body || (q.mid - body.edge) * up <= 0).flatMap(q => q.cs);
  }
  return splitLetter(rest)?.shape || rest;
};
/** Whether a place is in the ink: strokes lie over each other, and a hole turns the other way. */
const pointInAny = (cs, x, y) => cs.reduce((n, c) => n + (pointInPolygon(x, y, asLines(c)) ? Math.sign(signedArea(c)) : 0), 0) !== 0;
/** How thick the ink is across a stroke at a place, or 0. */
const across = (body, x, y, ux, uy) => {
  const far = 2000; const hits = lineHits(body, { x: x - uy * -far, y: y - ux * far }, { x: x + uy * -far, y: y + ux * far }).map(h => (h.t - 0.5) * 2 * far);
  for (let i = 0; i + 1 < hits.length; i++) if (hits[i] <= 0.5 && hits[i + 1] >= -0.5 && pointInAny(body, x - uy * (hits[i] + hits[i + 1]) / 2, y + ux * (hits[i] + hits[i + 1]) / 2)) return hits[i + 1] - hits[i];
  return 0;
};
/** The place in a stroke, from one of its ends, where it has come to about its full thickness: two strokes laid on such places run into each other without a waist. */
const fullPlace = (body, line, size) => {
  const step = Math.max(2, size / 12); const pts = []; let left = 0;
  for (let i = 1; i < line.length && pts.length < 60; i++) { const [ax, ay] = line[i - 1]; const [bx, by] = line[i]; const d = Math.hypot(bx - ax, by - ay); if (!d) continue; let at = left; for (; at <= d; at += step) pts.push({ x: ax + ((bx - ax) * at) / d, y: ay + ((by - ay) * at) / d, ux: (bx - ax) / d, uy: (by - ay) / d }); left = at - d; }
  const thick = pts.map(q => across(body, q.x, q.y, q.ux, q.uy)); const ahead = Math.max(1, r((size * 0.5) / step)); const most = Math.min(pts.length - 1, Math.ceil((size * 1.6) / step));
  for (let i = 0; i <= most; i++) if (thick[i] > 0 && thick[i] >= 0.75 * (thick[Math.min(pts.length - 1, i + ahead)] || thick[i])) return pts[i];
  return pts[0] || { x: line[0][0], y: line[0][1] };
};
const lengthOf = (l) => l.reduce((s, q, i) => s + (i ? Math.hypot(q[0] - l[i - 1][0], q[1] - l[i - 1][1]) : 0), 0);
/** From the lines of the hand: the end of a stroke that points to the side. */
const byStroke = (g, body, role, shape) => {
  const ends = strokesOf(g).flatMap(({ item }) => {
    const l = item.line; if (!(l?.length > 1) || lengthOf(l) < item.size * 1.2 || l.filter(q => pointInAny(body, q[0], q[1])).length < l.length * 0.5) return []; // (a dot, or two written in one go: no part of the letter itself)
    return [l, l.slice().reverse()].map((line, turned) => { let k = 1; while (k < line.length - 1 && Math.hypot(line[k][0] - line[0][0], line[k][1] - line[0][1]) < item.size * 0.8) k++; const [x, y] = line[0]; const d = Math.hypot(x - line[k][0], y - line[k][1]) || 1; return { line, item, end: turned ? 'exit' : 'entry', size: item.size, x, y, out: (x - line[k][0]) / d }; });
  });
  if (!ends.length) return null; const right = role === 'entry'; const to = ends.filter(e => (right ? e.out > 0.25 : e.out < -0.25)); const list = to.length ? to : ends;
  const high = right && !LOW_ENTRY.has(shape); const best = to.length ? list.reduce((a, b) => ((high ? b.y > a.y : b.y < a.y) ? b : a)) : list.reduce((a, b) => ((right ? b.x > a.x : b.x < a.x) ? b : a));
  return best;
};
/** From the outline alone: where the ink that reaches the side has come to its full thickness. */
const byInk = (body, role, shape, upm) => {
  const b = exactBounds(body); if (!b) return null; const right = role === 'entry'; const mid = (b.yMin + b.yMax) / 2;
  const lo = right && RIGHT_TAIL.has(shape) ? mid : -Infinity; const hi = !right && (RIGHT_TAIL.has(shape) || LOW_ENTRY.has(shape)) ? mid : Infinity;
  const step = upm / 250; const spans = (x) => inkSpans(body, 'y', x).filter(s => (s[0] + s[1]) / 2 >= lo && (s[0] + s[1]) / 2 <= hi); const at = (d) => (right ? b.xMax - d : b.xMin + d); let from = null;
  const pick = (l) => l.reduce((a, s) => ((right && !LOW_ENTRY.has(shape) ? s[1] > a[1] : s[0] < a[0]) ? s : a));
  for (let d = step / 2; d < (b.xMax - b.xMin) * 0.8; d += step) {
    const l = spans(at(d)); if (!l.length) continue; if (from === null) from = d; const s = pick(l); const next = spans(at(d + upm * 0.03)); const full = next.length ? next.reduce((a, q) => (Math.abs((q[0] + q[1] - s[0] - s[1]) / 2) < Math.abs((a[0] + a[1] - s[0] - s[1]) / 2) ? q : a)) : s;
    if (s[1] - s[0] >= (full[1] - full[0]) * 0.75 || d - from > upm * 0.06) return [r(at(d)), r((s[0] + s[1]) / 2)];
  }
  return null;
};
/** The proposed places of a joining form: { entry, exit }, each only where the form joins. */
export const proposeEnds = (p, gid, { form, cp }) => {
  const g = p.glyphs[gid]; const built = g.meta?.built && g.components?.length; const base = built && p.glyphs[g.components[0].glyph]; const by = base && nearName(base.name) && base.meta?.curs;
  // a letter put together from a shape joins where the shape does
  if (by) { const { dx, dy } = g.components[0]; return Object.fromEntries(['entry', 'exit'].flatMap(k => (by[k] ? [[k, [r(by[k][0] + dx), r(by[k][1] + dy)]]] : []))); }
  const body = bodyOf(resolveContours(p, gid), cp, form); const shape = shapeOf(cp, form); const out = {};
  const find = (role) => { const e = byStroke(g, body, role, shape); if (!e) return byInk(body, role, shape, p.upm); const runs = runningOn(e.item.brush, e.end) === e.item.brush; const q = runs ? { x: e.x, y: e.y } : fullPlace(body, e.line, e.size); return [r(q.x), r(q.y)]; }; // (two pens held alike lie on each other there; a tip is laid into the neighbour as far as it is thin)
  if (form !== 'init') { const q = find('entry'); if (q) out.entry = q; } if (form !== 'fina') { const q = find('exit'); if (q) out.exit = q; }
  return out;
};
const same = (a, b) => a === b || (!!a && !!b && a[0] === b[0] && a[1] === b[1]);
/** How far a whole outline was moved, or null when it is another one. */
const movedBy = (a, b) => {
  if (!a?.contours?.length || a.contours.length !== b.contours?.length || a.contours.some((c, i) => c.length !== b.contours[i].length)) return null; const dx = b.contours[0][0].x - a.contours[0][0].x; const dy = b.contours[0][0].y - a.contours[0][0].y;
  return a.contours.every((c, i) => c.every((q, k) => Math.abs(b.contours[i][k].x - q.x - dx) < 1.01 && Math.abs(b.contours[i][k].y - q.y - dy) < 1.01)) ? [dx, dy] : null;
};
const tabled = new WeakMap(); // a font's GPOS → the glyphs it joins itself
/** The glyphs that the own table of a variable font joins, by the weight: a place told here would be laid over it, and is the same in every weight. */
const joinedByFont = (p) => {
  const gpos = p.raw?.fvar && p.raw.GPOS; if (!gpos) return new Set(); if (tabled.has(gpos)) return tabled.get(gpos); let out = new Set();
  try { out = new Set(readLayout(gpos, 'GPOS').lookups.filter(l => l.type === 3).flatMap(l => l.subtables.flatMap(s => readCoverage(gpos, s + ((gpos[s + 2] << 8) | gpos[s + 3]))))); } catch { /* damaged: it joins nothing */ }
  tabled.set(gpos, out); return out;
};
/** After a change: the places of every form that was drawn or changed since are proposed again, those set by hand kept (they go along with a letter that is moved). Goes with the change, so one Undo takes both back. */
export const followEnds = (prev, next) => {
  const was = !!prev && isNastaliq(prev); if (!isNastaliq(next)) return was ? dropEnds(next) : next; if (was && prev.glyphs === next.glyphs) return next;
  const at = index(next); const theirs = joinedByFont(next); const list = new Map(formsIn(next, at).filter(f => !theirs.has(f.gid) || next.glyphs[f.gid].meta?.curs).map(f => [f.gid, f])); let q = next; const fresh = new Set();
  partsFirst(next, [...list.keys()]).forEach((gid) => {
    const g = q.glyphs[gid]; const old = was ? prev.glyphs[gid] : null; const touched = !old || (old !== next.glyphs[gid] && (inkChanged(old, g) || old.components !== g.components)) || !g.meta?.curs || g.components?.some(c => fresh.has(c.glyph) || prev?.glyphs[c.glyph]?.meta?.curs !== next.glyphs[c.glyph]?.meta?.curs); if (!touched) return;
    const had = g.meta?.curs || {}; const own = (had.own || []).filter(k => had[k]); const by = own.length && old ? movedBy(old, g) : null; const curs = { ...proposeEnds(q, gid, list.get(gid)) };
    own.forEach((k) => { curs[k] = by ? [r(had[k][0] + by[0]), r(had[k][1] + by[1])] : had[k]; });
    if (same(curs.entry, had.entry) && same(curs.exit, had.exit)) return; q = setMeta(q, [gid], { curs: curs.entry || curs.exit ? { ...curs, by: 'stroke', ...(own.length && { own }) } : undefined }); fresh.add(gid);
  });
  return q;
};
/** The places that were proposed here are taken out when the font becomes another type; what was set on the Joins page stays. */
const dropEnds = (p) => { const list = p.glyphs.flatMap((g, i) => (g.meta?.curs?.by === 'stroke' ? [i] : [])); return list.length ? setMeta(p, list, { curs: undefined }) : p; };
/** Move the entry or the exit of a form by hand (null: back to where the stroke says). */
export const moveEnd = (p, gid, role, to) => {
  const g = p.glyphs[gid]; const at = index(p); const n = nearName(g?.name); const cp = n && cpOf(p, at, n.root); if (!n || cp === undefined) return p; const had = g.meta?.curs || {}; const own = new Set(had.own || []); let place = to;
  if (to) own.add(role); else { own.delete(role); place = proposeEnds(p, gid, { ...n, cp })[role]; }
  const { own: _, ...rest } = had; const curs = { ...rest, by: 'stroke', [role]: place && [r(place[0]), r(place[1])], ...(own.size && { own: [...own] }) }; if (!place) delete curs[role];
  return setMeta(p, [gid], { curs });
};

// The pen is not lifted where one letter runs into the next: there a stroke has neither a tip nor another turn of the pen than its neighbour.
const turns = (m) => m.from === 'part' && m.to === 'angle' && m.curve?.length > 1; const endOf = (m, end) => (end === 'entry' ? 0 : m.curve.length - 1);
/** The brush as it runs on at an end: the full nib, at the angle the pen is held at. The same brush when it does already. */
const runningOn = (brush, end) => {
  const kind = brush?.ends?.[end]?.kind; const tip = kind && kind !== 'nib'; const turned = (brush?.moves || []).some(m => turns(m) && m.curve[endOf(m, end)][1]); if (!tip && !turned) return brush;
  return { ...brush, ...(tip && { ends: { ...brush.ends, [end]: { kind: 'nib' } } }), ...(turned && { moves: brush.moves.map(m => (turns(m) ? { ...m, curve: m.curve.map((q, i) => (i === endOf(m, end) ? [q[0], 0] : q)) } : m)) }) };
};
/** The ends at which joining forms should run on and do not yet: [{ gid, id, end }]. */
const tipsAtJoins = (p) => formsIn(p).flatMap(({ gid, form, cp }) => {
  const g = p.glyphs[gid]; if (!g.meta?.live?.length) return []; const body = bodyOf(resolveContours(p, gid), cp, form); const shape = shapeOf(cp, form);
  return [form !== 'init' && 'entry', form !== 'fina' && 'exit'].filter(Boolean).flatMap((role) => { const e = byStroke(g, body, role, shape); return e && runningOn(e.item.brush, e.end) !== e.item.brush ? [{ gid, id: e.item.id, end: e.end }] : []; });
});
export const tipsToOpen = (p) => new Set(tipsAtJoins(p).map(x => x.gid)).size;
/** Let the strokes run on at those ends. @returns {{ project, count }} */
export const openTips = (p) => {
  const list = tipsAtJoins(p); const by = new Map(list.map(x => [`${x.gid} ${x.id}`, []])); list.forEach(x => by.get(`${x.gid} ${x.id}`).push(x.end)); const gids = [...new Set(list.map(x => x.gid))];
  const open = (it, gid) => { if (it.kind === 'join') { const items = it.items.map(x => open(x, gid)); return items.some((x, i) => x !== it.items[i]) ? { ...it, items } : it; } const ends = by.get(`${gid} ${it.id}`); return ends ? { ...it, brush: ends.reduce(runningOn, it.brush) } : it; };
  return { project: gids.length ? changePieces(p, gids, open) : p, count: gids.length };
};

// --- forms by what follows --------------------------------------------------------------------------------------

/** Everyday Urdu words, to tell which forms are met most. */
export const WORDS = ('اور کے کی میں ہے کا سے کو یہ ہیں پر نے کہ وہ اس ایک نہیں بھی تھا ہو تو کر گیا کیا لیے تھے تھی ہی یا جو کہا اپنے ان ہم بعد جس کچھ رہا ہوئے ساتھ کوئی دو کرنے وقت لوگ اب تک بہت پاکستان حکومت ملک دیا سکتا ہوا تمام دن سال کام بات آپ ہر گئی گئے رہے جب پھر لیکن صرف اگر جا دی لئے بار نام پہلے زیادہ سب '
  + 'کتاب محبت پانی گھر بچے بچہ شہر لاہور کراچی اردو زبان قلم سکول استاد طالب علم مدرسہ تعلیم نستعلیق خط تحریر خبر اخبار سیاست وزیر صدر عوام قوم زندگی دنیا انسان خدا رحمت سلام شکریہ مہربانی دوست بھائی بہن ماں باپ بیٹا بیٹی عورت مرد ہاتھ آنکھ چہرہ دل جسم کھانا روٹی چائے دودھ پھل پھول درخت پہاڑ دریا سمندر آسمان زمین سورج چاند ستارے بارش ہوا موسم گرمی سردی صبح شام رات '
  + 'مسجد نماز قرآن بازار دکان قیمت پیسے سفر گاڑی سڑک راستہ منزل تصویر رنگ سفید سیاہ سرخ سبز نیلا بڑا چھوٹا نیا پرانا اچھا برا خوش غم امید یقین سچ جھوٹ تاریخ جنگ امن قانون عدالت پولیس فوج جمہوریت آزادی حق فرض محنت کامیابی ممکن مشکل آسان ضروری اہم خاص عام پنجاب سندھ بلوچستان پشاور کشمیر اسلام مسلمان ہندوستان انگریزی چیز طرح طرف جگہ درمیان سامنے اندر باہر اوپر نیچے قریب دور پاس بغیر مطلب سوال جواب بیان تجربہ شخص').split(' ');
const GAIN = (shape, group) => (shape === 0x066E ? 1 : LOW_ENTRY.has(shape) ? (group === 'tall' ? 1 : 0) : ['re', 'jeem', 'meem', 'ye'].includes(group) && ![0x0637, 0x0647].includes(shape) ? 0.4 : 0);
const joins = (a, b) => joiningType(a) === 'D' && joiningType(b) !== 'U';
/** Which group the next letter of a word is of (`last`: it ends the joined group). */
const groupOf = (cp, last) => { const s = shapeOf(cp, 'fina'); const k = [0x06BE].includes(cp) ? null : GROUPS.find(g => g.shapes.includes(s) && (!g.last || last)); return k?.id || null; };
let counted = null;
/**
 * The forms worth drawing, the most useful first: [{ shape, group, form, words, share, like }]. `words`: in how many of the
 * everyday words it stands; `like`: one of them.
 */
export const nearWorth = () => {
  if (counted) return counted; const by = new Map();
  WORDS.forEach((w) => { const l = [...w].map(c => c.codePointAt(0)); const seen = new Set(); l.forEach((cp, i) => {
    const next = l[i + 1]; if (next === undefined || !joins(cp, next)) return; const last = !(i + 2 < l.length && joins(next, l[i + 2])); const group = groupOf(next, last); const form = i > 0 && joins(l[i - 1], cp) ? 'medi' : 'init'; const shape = shapeOf(cp, form); if (!group || !GAIN(shape, group)) return;
    const k = `${shape} ${group} ${form}`; if (seen.has(k)) return; seen.add(k); if (!by.has(k)) by.set(k, { shape, group, form, words: 0, like: w }); by.get(k).words++;
  }); });
  counted = [...by.values()].map(x => ({ ...x, share: x.words / WORDS.length, worth: x.words * GAIN(x.shape, x.group) })).filter(x => x.words > 1).sort((a, b) => b.worth - a.worth); return counted;
};
export const nearGlyphName = (p, { shape, group, form }) => { const at = index(p); return `${p.glyphs[at.cp.get(shape)]?.name || uniName(shape)}.${group}.${form}`; };
/** Put such a form into the font, empty, to be drawn; the dots its letters need come along. @returns {{ project, gid }} */
export const addNearForm = (p, x) => {
  const name = nearGlyphName(p, x); let q = p; const at = index(p);
  if (!at.cp.has(x.shape)) q = addNamed(q, { name: uniName(x.shape), unicodes: [x.shape], advance: r(p.upm * 0.6) }).project;
  const keys = new Set([...at.cp.keys()].filter(cp => scriptOf(cp) === 'Arab' && joiningType(cp) === 'D' && shapeOf(cp, x.form) === x.shape).flatMap((cp) => { const h = recipeOf(cp); return h ? [(h.narrow || h).mark, h.also?.mark].filter(Boolean) : []; })); keys.forEach((k) => { q = ensureMark(q, k).project; });
  const there = index(q).name.get(name); if (there !== undefined) return { project: q, gid: there }; const made = addNamed(q, { name, advance: r(p.upm * 0.55) }); return { project: made.project, gid: made.gid };
};

// --- what the font gets besides ------------------------------------------------------------------------------------

/** How a letter is put together in a slim form, when it was not made from a shared shape itself: ب drawn whole can still have its ٮ before ر. */
const planFor = (p, at, cp, form, letter) => {
  const had = p.glyphs[at.name.get(`${letter}.${form}`)]?.meta?.built; if (had) return had; const h = recipeOf(cp); if (!h) return { n: 0 }; const use = h.narrow ? { ...h, ...h.narrow } : h; if (!use.n) return { n: 0 }; const named = (k) => MARKS[k]?.name || p.glyphs[at.cp.get(MARKS[k]?.cp)]?.name; const mark = named(use.mark); if (!mark || !at.name.has(mark)) return null; const other = use.also && named(use.also.mark); if (use.also && (!other || !at.name.has(other))) return null;
  return { mark, n: use.n, at: use.at, ...(use.stacked && { stacked: use.stacked }), ...(use.also && { also: { ...use.also, mark: other } }) };
};
const nearKept = new WeakMap(); // a shape → the letters made from it, the same as long as nothing about them changes
/** The letters before their neighbours: glyphs with dots put together from the drawn shapes, and the rule that picks them. */
const withNear = (p) => {
  const at = index(p); const forms = formsIn(p, at); const shapes = forms.filter(f => f.group && f.form !== 'fina' && f.cp === shapeOf(f.cp, f.form)); if (!shapes.length) return p; const glyphs = p.glyphs.slice(); const cases = []; const letters = [...at.cp].filter(([cp]) => scriptOf(cp) === 'Arab' && joiningType(cp) !== 'U');
  shapes.forEach(({ gid, root, group, form, cp: shape }) => {
    const from = []; const to = [];
    letters.forEach(([cp, i]) => {
      if (joiningType(cp) !== 'D' || shapeOf(cp, form) !== shape) return; const letter = p.glyphs[i].name; const plain = `${letter}.${form}`; if (!at.name.has(plain)) return; const name = `${letter}.${group}.${form}`;
      if (!(at.name.has(name) && hasInk(p, p.glyphs[at.name.get(name)]))) {
        if (at.name.has(name) || letter === root) return; const plan = planFor(p, at, cp, form, letter); if (!plan) return; const built = { ...plan, base: p.glyphs[gid].name, dx: 0, dy: 0, off: undefined, shift: 0, wider: 0 }; const lay = layoutBuilt(p, built, at); if (!lay) return;
        const [{ dx, dy }] = lay.components; const c = p.glyphs[gid].meta?.curs; const move = (q) => q && [q[0] + dx, q[1] + dy];
        const keep = nearKept.get(p.glyphs[gid]) || nearKept.set(p.glyphs[gid], new Map()).get(p.glyphs[gid]); const key = JSON.stringify([lay, c]); if (keep.get(name)?.key !== key) keep.set(name, { key, glyph: { name, unicodes: [], advance: lay.advance, contours: [], components: lay.components, overlap: false, instructions: null, vars: null, edited: true, meta: { built, ...(c && { curs: { ...(c.entry && { entry: move(c.entry) }), ...(c.exit && { exit: move(c.exit) }) } }) } } }); glyphs.push(keep.get(name).glyph);
      }
      from.push(plain); to.push(name);
    });
    const g = GROUP.get(group); const next = letters.filter(([cp]) => g.shapes.includes(shapeOf(cp, 'fina'))).flatMap(([, i]) => ['medi', 'fina'].filter(f => !g.last || f === 'fina').map(f => `${p.glyphs[i].name}.${f}`)).filter(n => at.name.has(n));
    if (from.length && next.length) cases.push({ from, to, next });
  });
  return cases.length ? { ...p, glyphs, rules: [...(p.rules || []), { kind: 'near', feature: 'calt', flag: IGNORE_MARKS, input: cases[0].from, output: cases[0].to.join(' '), cases }] } : p;
};

// Dots -----------------------------------------------------------------------------------------------

// Letters that have no dots: a loose stroke in them (the arm of ک, the upright of ط) is part of the letter.
const PLAIN = new Set([0x066E, 0x06BA, 0x0649, 0x062D, 0x062F, 0x0631, 0x0633, 0x0635, 0x0637, 0x0639, 0x06A1, 0x066F, 0x0643, 0x06A9, 0x06AA, 0x06AF, 0x0627, 0x0644, 0x0645, 0x0648, 0x0647, 0x06C1, 0x06BE, 0x06D2, 0x06D5]);
/** The marks of a letter in a form, by its recipe: null when it has none; {} when that is not known here. */
const marksOf = (cp, form) => { if (PLAIN.has(cp)) return null; const how = recipeOf(cp); if (!how) return {}; const m = (form === 'init' || form === 'medi') && how.narrow ? how.narrow : how; return !m.mark && !how.markCp ? null : m.mark === 'bar' ? null : { at: how.also ? null : m.at, shape: how.shape }; };
const byName = new WeakMap(); const namesOf = (p) => { if (!byName.has(p.glyphs)) byName.set(p.glyphs, index(p)); return byName.get(p.glyphs); };
/** The marks of a glyph: those of its letter, or of any letter in one that is written as several. */
const marksIn = (p, g) => {
  const n = nearName(g.name.replace(TWIN, '')); const cps = n ? n.root.split('_').map(x => cpOf(p, namesOf(p), x)) : g.unicodes.slice(0, 1); if (!cps.length || cps.includes(undefined)) return {};
  if (cps.length > 1) return cps.some(cp => marksOf(cp, n.form)) ? {} : null; return marksOf(cps[0], n?.form);
};
/** The letter and its dots, each a list of contours: which loose pieces are dots its recipe says, not how big they are. */
const cutDots = (contours, marks) => {
  if (!marks) return { shape: contours, marks: [] }; const parts = touching(contours.filter(c => c.length > 2)).map((cs) => { const b = exactBounds(cs); return { cs, b, mid: (b.yMin + b.yMax) / 2, high: b.yMax - b.yMin, area: Math.abs(cs.reduce((s, c) => s + signedArea(c), 0)) }; }); if (parts.length < 2) return { shape: contours, marks: [] };
  const most = Math.max(...parts.map(q => q.area)); const up = marks.at === 'above' ? 1 : marks.at === 'below' ? -1 : 0; const edge = (q) => (up > 0 ? q.b.yMax : q.b.yMin);
  const main = up ? parts.filter(q => q.area >= most * 0.1).reduce((a, q) => (!a || (q.mid - a.mid) * up < 0 ? q : a), null) : parts.find(q => q.area === most); const own = new Set([main]); const loose = () => parts.filter(q => !own.has(q));
  if (marks.shape === 'kaf' || marks.shape === 'gaf') { // the arm begins at the top of the upright, a second one lies along the first
    const top = main.cs.flat().reduce((a, q) => (q.y > a.y ? q : a)); let from = [top]; const reach = (main.b.yMax - main.b.yMin) * 0.25;
    for (let k = 0; k < (marks.shape === 'gaf' ? 2 : 1); k++) { const near = loose().map(q => ({ q, d: Math.min(...q.cs.flat().flatMap(a => from.map(b => Math.hypot(a.x - b.x, a.y - b.y)))) })).filter(x => x.d <= reach).sort((a, b) => a.d - b.d)[0]; if (!near) break; own.add(near.q); from = near.q.cs.flat(); }
  }
  if (marks.shape === 'tah') { const tall = loose().sort((a, b) => b.high - a.high)[0]; if (tall && tall.high > main.high * 0.8) own.add(tall); }
  const dots = loose().filter(q => q.area < (up ? main.area : most) * 0.35 || (up && (q.mid - edge(main)) * up > 0)); return { shape: parts.filter(q => !dots.includes(q)).flatMap(q => q.cs), marks: dots.map(q => q.cs) };
};
/** How the parts of a letter put together are shared out: the arm of گ belongs to the letter. */
const isBar = (p, c) => p.glyphs[c.glyph]?.name === MARKS.bar.name;
const cache = new WeakMap(); // a glyph → its pieces, for as long as it and its parts are the same
/** The letter without its dots, and each dot, as lines of points with their boxes. */
const piecesOf = (p, gid) => {
  const g = p.glyphs[gid]; const parts = (g.components || []).map(c => p.glyphs[c.glyph]); const had = cache.get(g); if (had && had.parts.every((q, i) => q === parts[i])) return had;
  let body; let dots; const moved = (c) => resolveContours(p, c.glyph).map(k => k.map(q => ({ ...q, x: q.x + c.dx, y: q.y + c.dy })));
  if (g.meta?.built && g.components?.length) { const bars = g.components.filter((c, i) => !i || isBar(p, c)); body = bars.flatMap(moved); dots = g.components.filter(c => !bars.includes(c)).map(moved); } else { const cut = cutDots(resolveContours(p, gid), marksIn(p, g)); body = cut.shape; dots = cut.marks; }
  const line = (cs) => { const lines = cs.map(asLines); return { lines, box: boundsOfContours(lines) }; }; const b = line(body); const out = { parts, body: b, dots: dots.map(line), above: null, kept: new WeakMap() };
  if (dots.length) { const all = boundsOfContours(dots.flat()); const x = (all.xMin + all.xMax) / 2; const y = (all.yMin + all.yMax) / 2; const ys = lineHits(body, { x: x + 0.13, y: -1e4 }, { x: x + 0.13, y: 1e4 }).map(h => h.y); const mid = ys.length ? (Math.min(...ys) + Math.max(...ys)) / 2 : (b.box.yMin + b.box.yMax) / 2; out.above = y >= mid; out.all = all; }
  cache.set(g, out); return out;
};
const seg = (px, py, a, b) => { const dx = b.x - a.x; const dy = b.y - a.y; const t = Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(a.x + dx * t - px, a.y + dy * t - py); };
/** The white between two pieces, the second moved by (dx, dy): 0 where they touch; no more than `most` is told. */
const between = (A, B, dx, dy, most) => {
  const a = A.box; const b = B.box; if (!a || !b) return most; const gx = Math.max(a.xMin - b.xMax - dx, b.xMin + dx - a.xMax, 0); const gy = Math.max(a.yMin - b.yMax - dy, b.yMin + dy - a.yMax, 0); if (Math.hypot(gx, gy) >= most) return most;
  const inside = (P, L, sx, sy) => L.reduce((n, l) => n + (pointInPolygon(P.x + sx, P.y + sy, l) ? 1 : 0), 0) % 2 === 1; if (A.lines.some(l => inside(l[0], B.lines, -dx, -dy)) || B.lines.some(l => inside(l[0], A.lines, dx, dy))) return 0;
  let best = most; const run = (from, sx, sy, to, box) => from.forEach(l => l.forEach((q) => { const x = q.x + sx; const y = q.y + sy; if (x < box.xMin - best || x > box.xMax + best || y < box.yMin - best || y > box.yMax + best) return; to.forEach((m) => { for (let i = 0; i < m.length; i++) { const d = seg(x, y, m[i], m[(i + 1) % m.length]); if (d < best) best = d; } }); }));
  run(A.lines, -dx, -dy, B.lines, b); run(B.lines, dx, dy, A.lines, a); return best;
};
/** How far a dot is moved at most, in halves of its height, and how much a step in each direction costs: away from the letter first. */
const STEPS = (() => { const l = []; for (let y = 0; y <= 5; y++) for (let x = -4; x <= 4; x++) if (x || y) l.push([x, y, Math.abs(x) * 1.25 + y]); return l.sort((a, b) => a[2] - b[2]); })();
/** Where nothing nearer is free, dots below go down past the stroke that runs under them, as under the long tail of ے: the least way down first. */
const PAST = (() => { const l = []; for (let y = 6; y <= 12; y++) for (let x = -4; x <= 4; x++) l.push([x, y, Math.abs(x) * 1.25 + y]); return l.sort((a, b) => a[2] - b[2]); })();
/** The white the dots of a font keep from the next letter and from its dots. */
export const dotWhite = (p) => { const h = dotHeight(p); return Math.max(p.upm * 0.015, h * 0.3); };
const dotHeight = (p) => { const i = p.glyphs.findIndex(g => !g.removed && g.name === MARKS.dot.name); const b = i >= 0 ? inkBounds(p, i) : null; if (b) return b.yMax - b.yMin; const l = p.glyphs.flatMap((g, gid) => (nearName(g.name) && !g.removed && hasInk(p, g) ? piecesOf(p, gid).dots.map(d => d.box.yMax - d.box.yMin) : [])).sort((a, b2) => a - b2); return l.length ? l[Math.floor(l.length / 2)] : p.upm * 0.1; };

/**
 * Where dots come too near in two letters that follow each other, and how far they have to move.
 * @returns {{ twins: Map<string, { gid, dx, dy, name }>, cases: object[], left: { a: string, b: string }[] }}  left: pairs no step helps
 */
const dotMoves = (p) => {
  const at = index(p); const forms = formsIn(p, at).filter(f => p.glyphs[f.gid].meta?.curs); const white = dotWhite(p); const unit = dotHeight(p) / 2; const twins = new Map();
  const firsts = forms.filter(f => f.form !== 'fina' && p.glyphs[f.gid].meta.curs.exit); const nexts = forms.filter(f => f.form !== 'init' && p.glyphs[f.gid].meta.curs.entry);
  const drawnNear = new Set(firsts.filter(f => f.group).map(f => `${f.root} ${f.group} ${f.form}`));
  const twin = (gid, x, y) => { const name = twinName(p.glyphs[gid].name, x, y); if (!twins.has(name)) twins.set(name, { gid, dx: r(x * unit), dy: r(y * unit * (piecesOf(p, gid).above ? 1 : -1)), name }); return name; };
  // the least step that sets the dots of one letter free of the other; the other stands at (ox, oy) from it
  // (kept with the letter: only what was redrawn since is measured again)
  const freed = (me, other, ox, oy) => {
    if (!me.kept || !other.kept) return measured(me, other, ox, oy); const had = me.kept.get(other); const key = `${ox} ${oy} ${white} ${unit}`; if (had?.key === key) return had.move; const move = measured(me, other, ox, oy); me.kept.set(other, { key, move }); return move;
  };
  const measured = (me, other, ox, oy) => {
    const gap = (dx, dy) => Math.min(...me.dots.map(d => Math.min(between(d, other.body, ox - dx, oy - dy, white), ...other.dots.map(e => between(d, e, ox - dx, oy - dy, white))))); const now = gap(0, 0); if (now >= white) return null;
    const own = Math.min(white, ...me.dots.map(d => between(d, me.body, 0, 0, white))); const dir = me.above ? 1 : -1; let best = null;
    for (const [x, y] of STEPS) { const dx = x * unit; const dy = y * unit * dir; if (Math.min(...me.dots.map(d => between(d, me.body, -dx, -dy, white))) < own - 0.5) continue; const g = gap(dx, dy); if (g >= white) return { x, y }; if (g > now + 1 && (!best || g > best.g + 1)) best = { x, y, g }; }
    const past = me.above ? null : PAST.find(([x, y]) => gap(x * unit, y * unit * dir) >= white); if (past) return { x: past[0], y: past[1] };
    return { ...best, short: true, stuck: !best };
  };
  const ahead = new Map(); const behind = new Map(); const put = (map, key, from, to, beside) => { const k = `${key}`; if (!map.has(k)) map.set(k, new Map()); const m = map.get(k); if (!m.has(from)) m.set(from, { to, beside: [] }); m.get(from).beside.push(beside); };
  const meets = (a, b) => { const group = groupOf(b.cp, b.form === 'fina'); return a.group ? a.group === group : !(group && drawnNear.has(`${a.root} ${group} ${a.form}`)); }; // whether these two ever stand together: a form before a certain letter is taken where it is drawn
  const stood = { ahead: new Map(), behind: new Map() }; const note = (map, name, beside, m) => { if (!map.has(name)) map.set(name, new Map()); map.get(name).set(beside, { x: m.x, y: m.y }); };
  firsts.forEach((a) => {
    const A = piecesOf(p, a.gid); const { exit } = p.glyphs[a.gid].meta.curs; const nameA = p.glyphs[a.gid].name;
    nexts.forEach((b) => {
      if (!meets(a, b)) return;
      const B = piecesOf(p, b.gid); if (!A.dots.length && !B.dots.length) return; const { entry } = p.glyphs[b.gid].meta.curs; const ox = exit[0] - entry[0]; const oy = exit[1] - entry[1]; const nameB = p.glyphs[b.gid].name; let now = A; let nowName = nameA;
      if (A.dots.length) { const m = freed(A, B, ox, oy); if (m && !m.stuck) { nowName = twin(a.gid, m.x, m.y); put(ahead, `${m.x},${m.y}`, nameA, nowName, nameB); note(stood.ahead, nameA, nameB, m); const { dx, dy } = twins.get(nowName); now = { ...A, kept: null, dots: A.dots.map(d => shifted(d, dx, dy)) }; } }
      // then the dots of the next letter against this one (its body, and dots that could not go far enough)
      if (B.dots.length) { const m = freed(B, now, -ox, -oy); if (m && !m.stuck) { put(behind, `${m.x},${m.y}`, nameB, twin(b.gid, m.x, m.y), nowName); note(stood.behind, nameB, nowName, m); } }
    });
  });
  // what is still too near, or comes too near a letter further on
  const { cases, left } = spreadDots({ ...stood, meets, white, unit, steps: STEPS, past: PAST, between, shifted, nameOf: (f, x, y) => (x || y ? twin(f.gid, x, y) : f.name), forms: forms.map((f) => { const g = p.glyphs[f.gid]; return { ...f, name: g.name, P: piecesOf(p, f.gid), entry: g.meta.curs.entry, exit: g.meta.curs.exit }; }) });
  // letters that move alike beside the same letters share a case
  const gather = (map, side) => [...map.values()].flatMap((m) => { const by = new Map(); m.forEach(({ to, beside }, from) => { const k = [...new Set(beside)].sort().join(' '); if (!by.has(k)) by.set(k, { from: [], to: [], [side]: k.split(' ') }); const c = by.get(k); c.from.push(from); c.to.push(to); }); return [...by.values()]; });
  return { twins, ahead: gather(ahead, 'next'), behind: gather(behind, 'before'), apart: cases, left };
};
/** The twin of a form keeps the end of its name: uni067E.init with its dots a step down is uni067E.d0_1.init. */
const twinName = (name, x, y) => name.replace(/\.(init|medi|fina)$/, `.d${x < 0 ? `m${-x}` : x}_${y}.$1`);
const TWIN = /\.d(m?\d+_\d+)(?=\.(init|medi|fina)$)/;
const shifted = (d, dx, dy) => ({ lines: d.lines.map(l => l.map(q => ({ ...q, x: q.x + dx, y: q.y + dy }))), box: { xMin: d.box.xMin + dx, xMax: d.box.xMax + dx, yMin: d.box.yMin + dy, yMax: d.box.yMax + dy } });
const withDots = (p) => {
  const { twins, ahead, behind, apart } = dotMoves(p); if (!twins.size) return p; const glyphs = p.glyphs.slice();
  twins.forEach(({ gid, dx, dy, name }) => {
    const g = p.glyphs[gid]; const base = { ...g, name, unicodes: [], vars: null, instructions: null, edited: true, meta: { curs: g.meta.curs } };
    if (g.meta?.built && g.components?.length) { glyphs.push({ ...base, components: g.components.map((c, i) => (i && !isBar(p, c) ? { ...c, dx: c.dx + dx, dy: c.dy + dy } : c)) }); return; }
    const cut = cutDots(resolveContours(p, gid), marksIn(p, g)); glyphs.push({ ...base, components: [], contours: [...cut.shape, ...cut.marks.flat().map(c => c.map(q => ({ ...q, x: q.x + dx, y: q.y + dy })))] });
  });
  const rule = (cases) => ({ kind: 'near', feature: 'calt', flag: IGNORE_MARKS, input: cases[0].from, output: cases[0].to.join(' '), cases });
  return { ...p, glyphs, rules: [...(p.rules || []), ...(ahead.length ? [rule(ahead)] : []), ...(behind.length ? [rule(behind)] : []), ...(apart.length ? [rule(apart)] : [])] };
};

/** A pair written as one (لا) that is still its two letters side by side would stand level: until it is drawn, the letters join as any others do. */
const withoutPlainPairs = (p) => {
  const at = index(p); const rules = (p.rules || []).filter((x) => { if (x.kind !== 'sub' || x.feature !== 'rlig' || typeof x.output !== 'string' || x.input.length < 2) return true; const g = p.glyphs[at.name.get(x.output)]; return !(g && !g.contours?.length && g.components?.length === x.input.length && x.input.every(n => g.components.some(c => p.glyphs[c.glyph]?.name === n)) && x.input.some(n => p.glyphs[at.name.get(n)]?.meta?.curs)); });
  return rules.length === (p.rules || []).length ? p : { ...p, rules };
};
const joinsUp = (p) => isNastaliq(p) && p.glyphs.some(g => !g.removed && g.meta?.curs);
/** The project with the letters that stand before their neighbours among its glyphs, and the rule that picks them: for a variable font, whose tables are made before the font is written (masters.js). Any other font comes back as it is. */
export const withNearForms = (p) => (joinsUp(p) ? withNear(withoutPlainPairs(p)) : p);
const done = new WeakMap(); const DONE = Symbol('nastaliq');
/** The project as the font gets it: with the forms before their neighbours and the twins with moved dots behind its own glyphs. Any other font comes back as it is. */
export const withNastaliq = (p) => {
  if (p[DONE] || !joinsUp(p)) return p; const had = done.get(p.glyphs); if (had && had.rules === p.rules && had.design === p.design) return { ...p, glyphs: had.q.glyphs, rules: had.q.rules, [DONE]: true };
  const near = withNearForms(p); const q = p.raw?.fvar ? near : withDots(near); // (in a variable font a moved dot would not follow the weights)
  done.set(p.glyphs, { rules: p.rules, design: p.design, q }); return { ...q, [DONE]: true };
};
/** Pairs whose dots still come too near when all steps are tried: [{ a, b }], names of glyphs. */
export const dotsLeft = (p) => (isNastaliq(p) ? dotMoves(withNear(p)).left : []);
/** Where dots still come too near in a line as it is set (collisions.js `shapeWords`): [{ a, b, white }], names of glyphs, the nearest first. */
export const dotsNear = (p, line) => {
  const q = asWritten(p); const white = dotWhite(q); const l = line.glyphs.filter(g => q.glyphs[g.gid] && hasInk(q, q.glyphs[g.gid])).map(g => ({ g, n: q.glyphs[g.gid].name, s: piecesOf(q, g.gid) })); const out = [];
  l.forEach((a, i) => l.forEach((b, k) => { if (k === i || !a.s.dots.length) return; const dx = b.g.x - a.g.x; const dy = b.g.y - a.g.y; const gap = Math.min(...a.s.dots.map(d => Math.min(between(d, b.s.body, dx, dy, white), ...(k > i ? b.s.dots.map(e => between(d, e, dx, dy, white)) : [])))); if (gap < white - 1) out.push({ a: a.n, b: b.n, white: r(gap) }); }));
  return out.sort((x, y) => x.white - y.white);
};
/** Subtables of a 'near' rule, as formSubtables gives them. Vowel marks between two letters are stepped over (the lookup says so). */
const maps = new WeakMap();
export const nearSubtables = (rule, at) => {
  // letters that take the same step share one substitution
  if (!maps.has(rule)) maps.set(rule, new Map()); const kept = maps.get(rule); const known = (n) => at.has(n);
  return rule.cases.flatMap((c) => {
    const i = c.from.map((_, k) => k).filter(k => known(c.from[k]) && known(c.to[k])); const ids = l => l.filter(known).map(n => at.get(n)); const around = c.of ? { before: c.before.map(ids), next: c.next.map(ids) } : { before: c.before ? [ids(c.before)] : [], next: c.next ? [ids(c.next)] : [] }; if (!i.length || [...around.before, ...around.next].some(q => !q.length)) return [];
    const map = new Map(i.map(k => [at.get(c.from[k]), at.get(c.to[k])])); const key = [...map].join(';'); if (!kept.has(key)) kept.set(key, map);
    return [{ backtrack: around.before, input: [[...map.keys()]], lookahead: around.next, map: kept.get(key) }];
  });
};

const written = new WeakMap(); const besides = new WeakMap();
const asWritten = (p) => { const had = written.get(p.glyphs); if (had?.p === p) return had.q; const q = withNastaliq(forFont(p)); written.set(p.glyphs, { p, q }); return q; };
/** Which parts of a glyph are its dots or other marks, and which the letter: numbers of pieces and their boxes. */
export const dotsOf = (p, gid) => { const { body, dots } = piecesOf(p, gid); return { letter: body.box, marks: dots.map(d => d.box) }; };
/** The project with the glyphs its font shows, to look up what a shaped word is made of. Any font but Nastaliq comes back as it is. */
export const shownProject = (p) => (isNastaliq(p) ? asWritten(p) : p);
/** The glyph a font shows that is not in the project (a number past its last glyph): { of: gid of what is drawn for it, contours, advance }. */
export const shownBesides = (p, id) => {
  if (id < p.glyphs.length || !isNastaliq(p)) return null; const q = asWritten(p); const g = q.glyphs[id]; if (!g) return null; const had = besides.get(g); if (had) return had; const name = g.name.replace(TWIN, ''); let of = q.glyphs.findIndex(x => !x.removed && x.name === name); if (of < 0 || of >= p.glyphs.length) of = g.components?.[0]?.glyph ?? -1; // (a letter put together from a shape before its neighbour: that shape)
  const out = of < 0 || of >= p.glyphs.length ? null : { of, contours: resolveContours(q, id), advance: g.advance }; if (out && !g.components?.length) besides.set(g, out); return out;
};
/** How many glyphs the font gets besides the project's own: letters before their neighbours, and twins with moved dots. */
export const addedBy = (p) => { const q = asWritten(p); const extra = q.glyphs.slice(p.glyphs.length); const twins = extra.filter(g => TWIN.test(g.name)).length; return { near: extra.length - twins, twins }; };
export const letterOfShape = (x) => `${ch(x.shape)}${GROUP.get(x.group).like}`;
