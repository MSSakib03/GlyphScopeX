// Points, handles and choices dragged in a heavy letter (V8p, P45, D203). The marks of such a letter are a handful of paths,
// one for each look, instead of some thousand elements. From the drag's second move on nothing goes through React: the ink of
// the letter (inkDraft.js) and those paths are written where they stand; the contours that stay keep their marks as they
// are, and those that all go the same way are moved, not made again. When the hand lifts, the canvas is drawn once.

import { keyOf, parseKey } from '../fontlab/editorOps';
import { inkDraft } from './inkDraft';
import { liveStore } from './liveStore';

/** A letter with more points than this is drawn and dragged the light way. */
export const HEAVY = 160;
export const pointsOf = (contours) => contours.reduce((n, c) => n + c.length, 0);

const rests = new WeakMap();
/** The points on the outline that are not in hand (`keys`, or null): all of them, and the x of those in the contours of the ones in hand. A drag asks with the same two at every move. */
export const restOf = (contours, keys) => {
  const was = rests.get(contours); if (was && was.keys === keys && was.n === (keys?.size || 0)) return was;
  const own = new Set(); keys?.forEach(k => own.add(parseKey(k)[0])); const pts = []; const edges = new Set();
  contours.forEach((c, ci) => { const some = own.has(ci); c.forEach((p, pi) => { if (!p.on || (some && keys.has(keyOf(ci, pi)))) return; pts.push(p); if (some) edges.add(p.x); }); });
  const now = { keys, n: keys?.size || 0, pts, edges }; rests.set(contours, now); return now;
};

/** What is worked out for each contour, kept until the contour or `of` (a text of all else it depends on) changes. */
export const contourMarks = () => {
  let kept = [];
  return (contours, of, make) => { kept = contours.map((c, ci) => { const was = kept[ci]; return was && was.c === c && was.of === of(ci, c) ? was : { c, of: of(ci, c), made: make(ci, c) }; }); return kept.map(k => k.made); };
};

// the looks of the marks, as TextTab.jsx draws them (stroke, width, and the fill of one that is chosen)
const LOOKS = {
  hand: ['stroke-gray-400 dark:stroke-gray-500', 1], line: ['stroke-pink-500', 2], first: ['stroke-sky-500', 1.6, 'fill-sky-500'], way: ['', 0, 'fill-sky-500'], off: ['stroke-amber-500', 1.3, 'fill-amber-400'],
  turn: ['stroke-purple-600 dark:stroke-purple-400', 1.5, 'fill-purple-600 dark:fill-purple-400'], level: ['stroke-green-700 dark:stroke-green-500', 1.6, 'fill-green-700 dark:fill-green-500'], bar: ['stroke-green-800 dark:stroke-green-300', 1.4],
  round: ['stroke-lime-500', 1.6, 'fill-lime-500'], corner: ['stroke-red-600 dark:stroke-red-500', 1.6, 'fill-red-600 dark:fill-red-500'],
};
const ring = (x, y, r) => `M${x - r},${y}a${r},${r} 0 1 0 ${2 * r},0a${r},${r} 0 1 0 ${-2 * r},0Z`; const square = (x, y, z) => `M${x - z},${y - z}h${2 * z}v${2 * z}h${-2 * z}Z`;
/** The marks of contours as a few paths: a Map from a look (`corner`, or `corner+` for the chosen ones) to its path. `list`: [[number, contour], …]; `chosen(ci, pi)`; X, Y: units → px; `s`: px in one unit; `onLine(y)`: whether a line of the font runs there; `shows(ci, pi, n)`: whether this handle is drawn. */
export const markPaths = (list, { chosen, X, Y, s, onLine = () => false, shows = () => true }) => {
  const out = new Map(); const add = (k, d) => out.set(k, (out.get(k) || '') + d); const far = s < 0.16; const f = (v) => Math.round(v * 10) / 10;
  list.forEach(([ci, c]) => {
    const n = c.length; const first = c.findIndex(q => q.on);
    c.forEach((p, pi) => {
      const x = f(X(p.x)); const y = f(Y(p.y)); const on = chosen(ci, pi); const as = (k) => (on ? `${k}+` : k); const a = c[(pi - 1 + n) % n]; const b = c[(pi + 1) % n];
      if (!p.on) { if (far && !on || !shows(ci, pi, n)) return; if (!far) [a, b].forEach((q) => { if (q.on) add('hand', `M${x},${y}L${f(X(q.x))},${f(Y(q.y))}`); }); const d = on ? 5 : 4; add(as('off'), `M${x - d},${y}L${x},${y - d}L${x + d},${y}L${x},${y + d}Z`); return; }
      if (!far && onLine(p.y)) add('line', `M${x - 11},${y}h22`); const z = far ? (on ? 3 : 2) : on ? 5 : 4;
      if (pi === first) { if (n > 1) { const w = Math.atan2(-(b.y - p.y), b.x - p.x); const at = (u, v) => `${f(x + u * Math.cos(w) - v * Math.sin(w))},${f(y + u * Math.sin(w) + v * Math.cos(w))}`; add('way+', `M${at(8, -4.5)}L${at(15, 0)}L${at(8, 4.5)}Z`); } add(as('first'), p.smooth ? ring(x, y, z) : square(x, y, z)); return; }
      if (p.smooth && a.on !== b.on) { add(as('turn'), `M${x},${y - z - 1}L${x + z + 1},${y + z}L${x - z - 1},${y + z}Z`); return; }
      if (!p.smooth) { add(as('corner'), square(x, y, z)); return; }
      const up = Math.abs(a.x - b.x) < 1; const level = up || Math.abs(a.y - b.y) < 1; add(as(level ? 'level' : 'round'), ring(x, y, z + 0.4)); if (level) add('bar', up ? `M${x},${y - z - 3}v${2 * z + 6}` : `M${x - z - 3},${y}h${2 * z + 6}`);
    });
  });
  return out;
};

/** Several such Maps as one. */
export const joinPaths = (maps) => { const out = new Map(); maps.forEach(m => m?.forEach((d, k) => out.set(k, (out.get(k) || '') + d))); return out; };

// the chosen ones last, over their neighbours
const PLAIN = ['way+', 'off', 'turn', 'level', 'bar', 'round', 'corner', 'first'];
export const MARK_LOOKS = ['hand', 'line', ...PLAIN, ...PLAIN.slice(1).filter(k => k !== 'bar').map(k => `${k}+`), 'bar+'].map((k) => {
  const name = k.replace('+', ''); const [stroke, width, full] = LOOKS[name]; const open = ['hand', 'line', 'bar'].includes(name);
  return { k, width, look: `${stroke} ${open ? 'fill-none' : k.endsWith('+') ? full : 'fill-white dark:fill-gray-950'}` };
});

/** Only the marks of points that stand on a line of the font (these come and go while the rest of the marks moves along). */
export const linePaths = (list, { X, Y, s, onLine }) => { let d = ''; const f = (v) => Math.round(v * 10) / 10; if (s >= 0.16) list.forEach(([, c]) => c.forEach((p) => { if (p.on && onLine(p.y)) d += `M${f(X(p.x)) - 11},${f(Y(p.y))}h22`; })); return d ? new Map([['line', d]]) : new Map(); };

/** How far contours have gone when all their points went the same way, or null. `which`: their numbers. */
export const wentTogether = (from, to, which) => {
  let by = null;
  for (const ci of which) {
    const a = from[ci]; const b = to[ci]; if (a.length !== b.length) return null;
    for (let i = 0; i < a.length; i++) { const dx = b[i].x - a[i].x; const dy = b[i].y - a[i].y; if (!by) by = { dx, dy }; else if (by.dx !== dx || by.dy !== dy) return null; }
  }
  return by;
};

const HIDDEN = '[data-sel-box], [data-tension], [data-react-tag]';
const put = (e, d) => { if (e.shown === d) return; e.shown = d; e.at.setAttribute('d', d); };
/** A light drag of one letter. `show`: the letter as it is now; `back`: just before the canvas is drawn by React again. */
export const lightDrag = () => {
  const ink = inkDraft(); const tag = liveStore(null); let held = null;
  const begin = () => {
    const all = (sel) => [...document.querySelectorAll(`svg[data-stage] :is(${sel})`)]; const own = all('[data-heavy]'); const g = own.length ? document.createElementNS('http://www.w3.org/2000/svg', 'g') : null;
    held = { still: own.map(at => ({ at, k: at.dataset.heavy, was: at.getAttribute('d'), shown: at.getAttribute('d') })), away: all(HIDDEN), g, going: [], moved: null, together: null };
    if (g) { g.setAttribute('data-going', ''); held.going = own.map((e) => { const at = e.cloneNode(false); at.removeAttribute('data-heavy'); at.setAttribute('d', ''); if (e.dataset.heavy !== 'line') g.append(at); return { at, k: e.dataset.heavy, shown: '' }; }); own[own.length - 1].after(held.going.find(e => e.k === 'line').at, g); }
    held.away.forEach((e) => { e.style.visibility = 'hidden'; });
  };
  return {
    tag,
    /**
     * @param o  contours: all of the letter; from: as React drew it (a contour that has not changed is the same one in both);
     *   marks: (contours, chosen numbers (a Set), only those on lines?) => the marks as a Map, or null; s: px in a unit; tag: { x, y, text } or null
     */
    show: ({ contours, from, marks, s, tag: says }) => {
      if (!held) begin();
      const moved = new Set(); contours.forEach((c, ci) => { if (c !== from[ci]) moved.add(ci); }); const by = moved.size ? wentTogether(from, contours, moved) : null;
      if (by && moved.size === contours.length) ink.shift(by.dx, by.dy); else ink.show(contours);
      if (marks && held.g) {
        const key = [...moved].join(); const other = key !== held.moved;
        if (other) { held.moved = key; const rest = marks(from, new Set([...from.keys()].filter(ci => !moved.has(ci)))); held.still.forEach(e => put(e, rest.get(e.k) || '')); }
        if (by) {
          if (other || !held.together) { const m = marks(from, moved); held.going.forEach(e => put(e, m.get(e.k) || '')); held.together = true; }
          put(held.going.find(e => e.k === 'line'), marks(contours, moved, true).get('line') || '');
          held.g.setAttribute('transform', `translate(${by.dx * s} ${-by.dy * s})`);
        } else {
          if (held.together) held.g.removeAttribute('transform'); held.together = false;
          const m = marks(contours, moved); held.going.forEach(e => put(e, m.get(e.k) || ''));
        }
      }
      tag.set(says);
    },
    // (React sets a path only where it differs from what React itself drew last: so that must be there again)
    back: () => { if (!held) return; ink.back(); held.still.forEach(e => put(e, e.was)); held.going.forEach(e => e.at.remove()); held.g?.remove(); held.away.forEach((e) => { e.style.visibility = ''; }); held = null; tag.set(null); },
  };
};
