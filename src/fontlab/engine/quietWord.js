// While a letter is drawn: the one thing about it that agrees least with the rest of the font, in plain words, for the
// line under the canvas (StudioEditor.jsx). Said only where it is clear: a stem a little off the usual one, a flat or a
// round end a little off the height of the others, a stem that leans where the others stand, a stroke painted with the pen
// held another way. Nothing is
// said where another letter of the same kind does the same: then it is meant (measured on fifty fonts of good makers).

import { metaOf } from './source';
import { SCRIPT_BY_ID, scriptOf } from './scripts';

const r = Math.round;
const DEG = 180 / Math.PI;

/** Which letters a letter is measured against: capitals with capitals, small letters with small ones, the letters of a script without case with each other; null for all else. */
export const kindOf = (g) => {
  const ch = g?.unicodes?.length ? String.fromCodePoint(g.unicodes[0]) : ''; if (!ch || !/\p{L}/u.test(ch)) return null; const id = scriptOf(ch.codePointAt(0)); if (!SCRIPT_BY_ID[id]) return null;
  return `${id}:${/\p{Lu}/u.test(ch) ? 'capital' : /\p{Ll}/u.test(ch) ? 'small' : 'letter'}`;
};

/** The long straight edges of an outline that stand nearly upright. */
const edgesOf = (contours, upm, slant) => contours.flatMap((c) => c.flatMap((a, i) => {
  const b = c[(i + 1) % c.length]; if (!a.on || !b.on) return []; const dy = b.y - a.y; if (Math.abs(dy) < upm * 0.2) return [];
  const off = Math.atan2((b.x - a.x) * Math.sign(dy), Math.abs(dy)) * DEG - slant; return Math.abs(off) < 5 ? [{ off, up: dy > 0, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, lo: Math.min(a.y, b.y), hi: Math.max(a.y, b.y) }] : [];
}));
/** Its stems with two straight sides: [{ w, lean, x, y }]. */
const stemsOf = (contours, upm, slant) => {
  const all = edgesOf(contours, upm, slant); const out = [];
  all.filter(q => q.up).forEach((a) => {
    const b = all.filter(q => !q.up && Math.abs(q.off - a.off) < 0.4 && Math.min(q.hi, a.hi) - Math.max(q.lo, a.lo) > upm * 0.15 && Math.abs(q.x - a.x) < upm * 0.3).sort((p, q) => Math.abs(p.x - a.x) - Math.abs(q.x - a.x))[0]; if (!b) return;
    const lean = (a.off + b.off) / 2; out.push({ w: Math.abs(b.x - a.x - (b.y - a.y) * Math.tan((slant + lean) / DEG)) * Math.cos((slant + lean) / DEG), lean, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  });
  return out;
};
/** How it ends at the top and at the foot: { y, round, x }. */
const endOf = (contours, top, upm) => {
  let best = null; contours.forEach(c => c.forEach((q, i) => { if (!best || (top ? q.y > best.q.y : q.y < best.q.y)) best = { q, i, c }; })); if (!best) return null;
  const { q, i, c } = best; const beside = [c[(i + 1) % c.length], c[(i - 1 + c.length) % c.length]];
  if (q.on && beside.some(n => n.on && Math.abs(n.y - q.y) < 0.6 && Math.abs(n.x - q.x) > upm * 0.02)) return { y: q.y, x: q.x, round: false };
  return !q.on || beside.some(n => !n.on && Math.abs(n.y - q.y) < 2) ? { y: q.y, x: q.x, round: true } : null; // (a point is neither)
};
const kept = new WeakMap(); // by the outline: a letter that was not touched is not measured again
const factsOf = (contours, upm, slant) => {
  const was = kept.get(contours); if (was && was.key === `${upm}|${slant}`) return was;
  const f = { key: `${upm}|${slant}`, stems: stemsOf(contours, upm, slant), top: endOf(contours, true, upm), foot: endOf(contours, false, upm) }; kept.set(contours, f); return f;
};

/** Beside which value most of the others lie, when this one is a little off it and nobody else is where it is; null when all is well. `all`: one value for each other letter (or a list). */
const alone = (v, all, { least, most }) => {
  const lists = all.filter(l => l.length); if (lists.length < 4) return null; const like = (l, x) => l.some(q => Math.abs(q - x) <= least);
  if (lists.some(l => like(l, v))) return null;
  const at = lists.flat().map(x => ({ x, n: lists.filter(l => like(l, x)).length })).filter(q => Math.abs(q.x - v) <= most).sort((a, b) => b.n - a.n)[0];
  return at && at.n >= 4 && at.n >= lists.length * 0.4 ? at.x : null;
};

const nibOf = (it) => (it?.kind === 'stroke' && it.brush?.nib && it.brush.nib.thinness < 0.75 && !(it.brush.moves || []).some(m => m.to === 'angle') && (it.brush.follow ?? 1) > 0.5 ? ((r(it.brush.nib.angle || 0) % 180) + 180) % 180 : null);
/** A flat pen held at another angle than in the rest of the font: { deg, usual }. */
export const oddPen = (p, gid) => {
  const mine = (metaOf(p.glyphs[gid]).live || []).map(nibOf).filter(v => v !== null); if (!mine.length) return null; const last = mine[mine.length - 1];
  const count = new Map(); let n = 0; p.glyphs.forEach((g, i) => { if (i === gid || g.removed) return; new Set((metaOf(g).live || []).map(nibOf).filter(v => v !== null)).forEach((v) => { n++; count.set(v, (count.get(v) || 0) + 1); }); });
  const [usual, k] = [...count].sort((a, b) => b[1] - a[1])[0] || []; if (n < 3 || k < n * 0.7) return null; // (no one way of holding it)
  const d = Math.abs(last - usual); return Math.min(d, 180 - d) >= 8 ? { deg: last, usual } : null;
};

/** @returns {{ kind, label, vars, at? } | null} */
export const quietWord = (p, gid) => {
  const g = p.glyphs[gid]; const kind = kindOf(g); if (!kind || !g.contours?.length || g.components?.length) return null;
  const slant = -(p.post?.italicAngle || 0); const { upm } = p; const me = factsOf(g.contours, upm, slant); const list = [];
  for (let i = 0; i < p.glyphs.length && list.length < 200; i++) { const q = p.glyphs[i]; if (i !== gid && !q.removed && q.contours?.length && kindOf(q) === kind) list.push(factsOf(q.contours, upm, slant)); }
  const least = Math.max(1.5, upm * 0.003);
  for (const s of me.stems) { const to = alone(s.w, list.map(f => f.stems.map(q => q.w)), { least, most: s.w * 0.2 }); if (to !== null) { const d = r(s.w - to); if (Math.abs(d) > 1) return { kind: 'stem', label: d > 0 ? 'Stem {n} thicker than the others' : 'Stem {n} thinner than the others', vars: { n: Math.abs(d) }, at: { x: r(s.x), y: r(s.y) } }; } }
  for (const key of ['top', 'foot']) {
    const e = me[key]; if (!e) continue; const to = alone(e.y, list.map(f => (f[key]?.round === e.round ? [f[key].y] : [])), { least, most: upm * 0.012 }); if (to === null) continue; const d = r(key === 'top' ? e.y - to : to - e.y); if (Math.abs(d) < 2) continue;
    return { kind: e.round ? 'round' : 'height', label: `${e.round ? 'Round' : 'Flat'} ${key} {n} ${d > 0 ? 'beyond' : 'short of'} the others`, vars: { n: Math.abs(d) }, at: { x: r(e.x), y: r(e.y) } };
  }
  for (const s of me.stems) if (Math.abs(s.lean) >= 0.8 && list.filter(f => f.stems.length).length >= 4 && !list.some(f => f.stems.some(q => Math.abs(q.lean - s.lean) < 0.6))) return { kind: 'lean', label: 'A stem leans {n}° to the {side}', vars: { n: Math.abs(r(s.lean * 10) / 10), side: s.lean > 0 ? 'right' : 'left' }, at: { x: r(s.x), y: r(s.y) } };
  const pen = oddPen(p, gid); return pen ? { kind: 'pen', label: 'The pen is held at {n}°, in the other letters at {m}°', vars: { n: pen.deg, m: pen.usual } } : null;
};
