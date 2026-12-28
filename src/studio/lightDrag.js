// Points, handles and choices dragged in a heavy letter (V8p, P45, D203). The canvas is drawn by React as it was at the
// drag's first move; from then on only what the hand changes is drawn, past React: the ink of the letter (inkDraft.js) and
// the marks of the contours that move, a handful of paths instead of some thousand elements. When the hand lifts, the
// canvas is drawn once as it is then.
//
// `contourMarks` keeps the marks of a contour from one drawing of the canvas to the next as long as nothing of them
// changed: React passes over what it is given again. That is for the drags that stay with React (the pen's).

import { inkDraft } from './inkDraft';
import { liveStore } from './liveStore';

/** A letter with more points than this is dragged the light way. */
export const HEAVY = 160;
export const pointsOf = (contours) => contours.reduce((n, c) => n + c.length, 0);

export const contourMarks = () => {
  let kept = new Map(); let next = new Map();
  return {
    begin: () => { next = new Map(); },
    /** The marks of contour `ci` as they were, or made anew. `of`: everything they are drawn from, besides the contour. */
    get: (ci, c, of, make) => { const was = kept.get(ci); const now = was && was.c === c && was.of === of ? was : { c, of, made: make() }; next.set(ci, now); return now.made; },
    end: () => { kept = next; },
  };
};

// the looks of the marks, as TextTab.jsx draws them (stroke, width, and the fill of one that is chosen)
const LOOKS = {
  hand: ['stroke-gray-400 dark:stroke-gray-500', 1], line: ['stroke-pink-500', 2], first: ['stroke-sky-500', 1.6, 'fill-sky-500'], way: ['', 0, 'fill-sky-500'], off: ['stroke-amber-500', 1.3, 'fill-amber-400'],
  turn: ['stroke-purple-600 dark:stroke-purple-400', 1.5, 'fill-purple-600 dark:fill-purple-400'], level: ['stroke-green-700 dark:stroke-green-500', 1.6, 'fill-green-700 dark:fill-green-500'], bar: ['stroke-green-800 dark:stroke-green-300', 1.4],
  round: ['stroke-lime-500', 1.6, 'fill-lime-500'], corner: ['stroke-red-600 dark:stroke-red-500', 1.6, 'fill-red-600 dark:fill-red-500'],
};
const ring = (x, y, r) => `M${x - r},${y}a${r},${r} 0 1 0 ${2 * r},0a${r},${r} 0 1 0 ${-2 * r},0Z`; const square = (x, y, z) => `M${x - z},${y - z}h${2 * z}v${2 * z}h${-2 * z}Z`;
/** The marks of contours as a few paths: a Map from a look (`corner`, or `corner+` for the chosen ones) to its path. `list`: [[number, contour], …]; `chosen(ci, pi)`; X, Y: units → px; `s`: px in one unit; `onLine(y)`: whether a line of the font runs there. */
export const markPaths = (list, { chosen, X, Y, s, onLine = () => false }) => {
  const out = new Map(); const add = (k, d) => out.set(k, (out.get(k) || '') + d); const far = s < 0.16; const f = (v) => Math.round(v * 10) / 10;
  list.forEach(([ci, c]) => {
    const n = c.length; const first = c.findIndex(q => q.on);
    c.forEach((p, pi) => {
      const x = f(X(p.x)); const y = f(Y(p.y)); const on = chosen(ci, pi); const as = (k) => (on ? `${k}+` : k); const a = c[(pi - 1 + n) % n]; const b = c[(pi + 1) % n];
      if (!p.on) { if (far && !on) return; if (!far) [a, b].forEach((q) => { if (q.on) add('hand', `M${x},${y}L${f(X(q.x))},${f(Y(q.y))}`); }); const d = on ? 5 : 4; add(as('off'), `M${x - d},${y}L${x},${y - d}L${x + d},${y}L${x},${y + d}Z`); return; }
      if (!far && onLine(p.y)) add('line', `M${x - 11},${y}h22`); const z = far ? (on ? 3 : 2) : on ? 5 : 4;
      if (pi === first) { if (n > 1) { const w = Math.atan2(-(b.y - p.y), b.x - p.x); const at = (u, v) => `${f(x + u * Math.cos(w) - v * Math.sin(w))},${f(y + u * Math.sin(w) + v * Math.cos(w))}`; add('way+', `M${at(8, -4.5)}L${at(15, 0)}L${at(8, 4.5)}Z`); } add(as('first'), p.smooth ? ring(x, y, z) : square(x, y, z)); return; }
      if (p.smooth && a.on !== b.on) { add(as('turn'), `M${x},${y - z - 1}L${x + z + 1},${y + z}L${x - z - 1},${y + z}Z`); return; }
      if (!p.smooth) { add(as('corner'), square(x, y, z)); return; }
      const up = Math.abs(a.x - b.x) < 1; const level = up || Math.abs(a.y - b.y) < 1; add(as(level ? 'level' : 'round'), ring(x, y, z + 0.4)); if (level) add('bar', up ? `M${x},${y - z - 3}v${2 * z + 6}` : `M${x - z - 3},${y}h${2 * z + 6}`);
    });
  });
  return out;
};

const ORDER = ['hand', 'line', ...['way', 'off', 'turn', 'level', 'bar', 'round', 'corner', 'first'].flatMap(k => [k, `${k}+`])];
const HIDDEN = '[data-sel-box], [data-tension], [data-react-tag]';
/** A light drag of one letter. `show`: the letter as it is now; `back`: just before the canvas is drawn by React again. */
export const lightDrag = () => {
  const ink = inkDraft(); const tag = liveStore(null); let away = null; let made = null;
  const root = () => document.querySelector('svg[data-stage] [data-light-marks]');
  return {
    tag, on: () => !!away,
    /** @param o  { contours: all of the letter, moved: [[number, contour], …], tag: { x, y, text }|null, and what `markPaths` takes } */
    show: ({ contours, moved, tag: says, ...how }) => {
      ink.show(contours); const g = root(); const stage = g?.closest('svg'); if (!g) return; if (!away) away = new Set();
      const hide = (e) => { if (!away.has(e)) { away.add(e); e.style.visibility = 'hidden'; } }; moved.forEach(([ci]) => stage.querySelectorAll(`[data-marks="${ci}"]`).forEach(hide)); stage.querySelectorAll(HIDDEN).forEach(hide);
      const paths = markPaths(moved, how); if (!made || made.g !== g) { made = { g, by: new Map() }; ORDER.forEach((k) => { const [stroke, w, full] = LOOKS[k.replace('+', '')]; const e = document.createElementNS('http://www.w3.org/2000/svg', 'path'); e.setAttribute('class', `${stroke} ${k.endsWith('+') ? full || '' : ['hand', 'line', 'bar'].includes(k) ? 'fill-none' : 'fill-white dark:fill-gray-950'}`); e.setAttribute('stroke-width', w); g.appendChild(e); made.by.set(k, e); }); }
      made.by.forEach((e, k) => { const d = paths.get(k) || ''; if (e.getAttribute('d') !== d) e.setAttribute('d', d); }); tag.set(says);
    },
    back: () => { if (!away) return; ink.back(); away.forEach((e) => { e.style.visibility = ''; }); away = null; made?.by.forEach(e => e.remove()); made = null; tag.set(null); },
  };
};
