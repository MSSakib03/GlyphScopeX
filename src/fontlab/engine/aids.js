// The drawing aids put together: which line is painted for what the hand drew, and how it goes into
// the glyph. The parts are in assist.js (tidy shapes), rulers.js and mirror.js.

import { setOutline } from './edits';
import { metaOf, setMeta } from './source';
import { drawPiece, formOf, livePieces, newId, placedPiece } from './live';
import { stepAngle, tidyLine } from './assist';
import { pullOnto } from './rulers';

/** What is switched on when nobody has chosen yet: nothing that changes a line by itself. */
export const AIDS = { tidy: 'off', hold: true, steps: false, side: 'middle', rulers: true, grip: 'firm', pause: true, follow: true, even: false, neat: false, square: 'off', gridSnap: false, gridCell: 0 }; // square: strokes that are nearly upright, nearly level, or both are made so (`squared`); // even, neat: what follows a change of the outline by hand (pointEdits.js `settled`); // pause: a rest of the hand is a corner; follow: the Brush steadies a finger, a mouse and a slow hand more; // grip: how firmly a ruler holds the pen (studio/rulerGrip.js)
// what is done to a line after the hand drew it, as one switch: { aids, tab } with all of it off
const RAW = { aids: { tidy: 'off', hold: false, pause: false, follow: false, square: 'off', steps: false }, tab: { brushSteady: 0, brushStraight: false } };
/** Whether nothing at all is done to a line: it stays as the hand drew it. */
export const isRaw = (aids, tab) => Object.entries(RAW.aids).every(([k, v]) => (aids[k] ?? AIDS[k]) === v) && (tab.brushSteady ?? 3) === 0 && tab.brushStraight === false;
/** The switch thrown: what was set is kept in `tab.beforeRaw` and comes back with it. @returns {{ aids: object, tab: object }} patches */
export const setRaw = (on, aids, tab) => {
  if (on) return { aids: RAW.aids, tab: { ...RAW.tab, beforeRaw: { aids: Object.fromEntries(Object.keys(RAW.aids).map(k => [k, aids[k] ?? AIDS[k]])), tab: { brushSteady: tab.brushSteady ?? 3, brushStraight: tab.brushStraight !== false } } } };
  const was = tab.beforeRaw || { aids: Object.fromEntries(Object.keys(RAW.aids).map(k => [k, AIDS[k]])), tab: { brushSteady: 3, brushStraight: true } };
  return { aids: was.aids, tab: { ...was.tab, beforeRaw: undefined } };
};
export const TIDY = ['off', 'gentle', 'exact'];
export const SQUARE = ['off', 'stems', 'level', 'both'];
/**
 * A nearly straight line that is meant as a stem or as a headline, made exactly upright or level; a level one goes onto a line of
 * the font (`ys`) that is near. Null for every other line: only these are touched. @param way 'stems' | 'level' | 'both'
 */
export const squared = (pts, way, { width = 0, ys = [], tol = 0, lean = 0 } = {}) => {
  if (way === 'off' || !way || pts.length < 2) return null; const a = pts[0]; const b = pts[pts.length - 1]; const dx = b.x - a.x; const dy = b.y - a.y; const L = Math.hypot(dx, dy); if (L < Math.max(width * 1.2, 1)) return null;
  if (pts.some(p => Math.abs((p.x - a.x) * dy - (p.y - a.y) * dx) / L > L * 0.07)) return null;
  const near = Math.sin((9 * Math.PI) / 180); const k = Math.tan((lean * Math.PI) / 180); // (lean: how far an upright stem leans, in an italic)
  if (way !== 'level' && Math.abs(dx - dy * k) / L < near) { const x = (a.x + b.x) / 2; const half = (dy * k) / 2; return [{ ...a, x: x - half }, { ...b, x: x + half }]; }
  if (way !== 'stems' && Math.abs(dy) / L < near) { const m = (a.y + b.y) / 2; const y = ys.filter(v => Math.abs(v - m) <= Math.max(tol, 1)).sort((p, q) => Math.abs(p - m) - Math.abs(q - m))[0] ?? m; return [{ ...a, y }, { ...b, y }]; }
  return null;
};
/** The choices kept on this device, read back; what is not known is as it begins. */
export const readAids = (v) => {
  const o = v && typeof v === 'object' ? v : {}; const flag = (k) => (typeof o[k] === 'boolean' ? o[k] : AIDS[k]);
  return { tidy: TIDY.includes(o.tidy) ? o.tidy : AIDS.tidy, hold: flag('hold'), steps: flag('steps'), side: o.side === 'outside' ? 'outside' : 'middle', rulers: flag('rulers'), grip: ['light', 'firm', 'locked'].includes(o.grip) ? o.grip : AIDS.grip, pause: flag('pause'), follow: flag('follow'), even: flag('even'), neat: flag('neat'), square: SQUARE.includes(o.square) ? o.square : AIDS.square, gridSnap: flag('gridSnap'), gridCell: Number.isFinite(o.gridCell) && o.gridCell >= 1 ? Math.min(2000, Math.round(o.gridCell)) : AIDS.gridCell };
};
export const nextTidy = (now) => TIDY[(TIDY.indexOf(now) + 1) % TIDY.length];

/** Points of a shape with the pressure and time the hand had at the same part of its way. `timed`: also for a hand that gave its times and nothing more (a mouse). */
export const withHandOf = (pts, raw, timed = false) => {
  if (pts.length < 2 || raw.length < 2 || !raw.some(p => p.p != null || p.turn != null || (timed && p.t))) return pts;
  const way = (l) => { const s = [0]; for (let i = 1; i < l.length; i++) s.push(s[i - 1] + Math.hypot(l[i].x - l[i - 1].x, l[i].y - l[i - 1].y)); const all = s[s.length - 1] || 1; return s.map(v => v / all); };
  const at = way(pts); const from = way(raw); let k = 0;
  return pts.map((p, i) => { while (k < raw.length - 2 && from[k + 1] < at[i]) k++; const a = raw[k]; const b = raw[k + 1]; const t = Math.max(0, Math.min(1, (at[i] - from[k]) / (from[k + 1] - from[k] || 1))); const mix = (key) => (a[key] == null || b[key] == null ? {} : { [key]: a[key] + (b[key] - a[key]) * t }); return { ...p, ...mix('p'), ...mix('t'), ...(a.turn == null ? {} : { turn: a.turn }) }; });
};

/**
 * The line to paint for the points of a hand. The first that answers wins: a ruler that lies there, a
 * straight line asked for (Shift, or steps of 15°), a tidy shape once the hand is lifted, `plain` (the brush's own ways).
 * @param {{ aids: object, rulers?: object[], reach?: number, width?: number, caught?: object, angles?: number[], shift?: boolean, lifted?: boolean, plain: Function, hold?: object }} o
 * @returns {{ pts: object[], straight: boolean, on?: object, tidy?: object }}
 */
export const lineFor = (pts, { aids, rulers = [], reach = 14, width = 0, caught = {}, angles = [], shift = false, lifted = false, plain, hold = null, lean = 0 }) => {
  // (`hold`: a firmer hold of the ruler, as rulers.js `rulerHold` gives it; it brings a reach of its own)
  if (aids.rulers && rulers.length) { const got = pullOnto(rulers, pts, { reach, ...(hold || {}), side: aids.side, width }); if (got.touched) return { straight: true, pts: got.pts, on: got.on }; }
  if (aids.steps && !shift && pts.length > 1) return { straight: true, pts: [pts[0], { ...pts[pts.length - 1], ...stepAngle(pts[0], pts[pts.length - 1], { angles }) }] };
  if (!shift && lifted && aids.tidy !== 'off') { const tidy = tidyLine(pts, { mode: aids.tidy, width, ...caught }); if (tidy) return { straight: true, pts: withHandOf(tidy.pts, pts), tidy }; }
  if (!shift && lifted && aids.square && aids.square !== 'off') { const got = squared(pts, aids.square, { width, ys: caught.ys, tol: (caught.tol || 0) * 1.75, lean }); if (got) return { straight: true, pts: withHandOf(got, pts) }; }
  return plain(pts, shift, aids.tidy === 'off');
};

/** Put strokes in the place of what was painted a moment ago (`was`: its contours, `ids`: its live pieces). The same project when that is no longer there. `outlines`: the strokes' outlines where they were made already (away from the page). */
export const swapDrawn = (p, gid, was, ids, items, outlines = null) => {
  const g = p.glyphs[gid]; const forms = was.map(c => formOf(c).join()); const gone = new Set();
  g.contours.forEach((c, i) => { const k = c.length ? forms.indexOf(formOf(c).join()) : -1; if (k >= 0) { forms.splice(k, 1); gone.add(i); } });
  if (forms.length) return p; const made = outlines || items.map(it => drawPiece(p, it)); if (!made.length || made.some(m => !m.length)) return p;
  const kept = metaOf(g).live?.length ? livePieces(g).map(x => x.item).filter(it => !ids.includes(it.id)) : [];
  const q = setOutline(p, gid, { contours: [...g.contours.filter((_, i) => !gone.has(i)), ...made.flat()] });
  return setMeta(q, [gid], { live: [...kept, ...items.map((it, i) => placedPiece(it, made[i]))] });
};

const r = Math.round;
/** The length and angle of a line on a ruler, or of a straight one, as said beside the pointer. */
export const lineNote = ({ on, tidy, pts }) => {
  if (on) return on.whole ? `${r(on.length)} · whole` : `${r(on.length)}${on.angle === null ? '' : ` · ${r(on.angle * 10) / 10}°`}`;
  if (tidy && tidy.kind !== 'line') return tidy.label;
  if (pts?.length !== 2) return null; const [a, b] = pts; const len = Math.hypot(b.x - a.x, b.y - a.y); return len < 1 ? null : `${r(len)} · ${r(((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI) * 10) / 10}°`;
};
/** A live stroke laid somewhere else: its middle at (x, y). */
export const strokeAgain = (item, x, y) => {
  const { id: _id, at: _at, ...same } = item; const xs = item.line.map(p => p[0]); const ys = item.line.map(p => p[1]); const dx = x - (Math.min(...xs) + Math.max(...xs)) / 2; const dy = y - (Math.min(...ys) + Math.max(...ys)) / 2;
  const go = (l) => l.map(([a, b, ...more]) => [r((a + dx) * 10) / 10, r((b + dy) * 10) / 10, ...more]); return { ...same, id: newId(), line: go(item.line), ...(item.raw ? { raw: go(item.raw) } : {}) };
};
