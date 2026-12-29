// Long lists that never stop the page: a list of rows of one height draws only the rows in view
// (`useWindow`), a list of rows of any height fills in a few rows at a time (`useSlices`), and work
// on many things runs in slices with the page free between them (`inSlices`).

import { breath } from '../fontlab/engine/pieces';
import { useCallback, useDeferredValue, useEffect, useRef, useState } from 'react';

/** Which rows of a list are drawn: those in view and `over` more on each side, with the room the others take. */
export const windowOf = (count, rowHeight, top, height, over = 6) => {
  const from = Math.max(0, Math.min(count, Math.floor(top / rowHeight) - over));
  const to = Math.max(from, Math.min(count, Math.ceil((top + height) / rowHeight) + over));
  return { from, to, before: from * rowHeight, after: (count - to) * rowHeight };
};

/** How many places an arrow key goes in a table of `cols` columns; 0 for other keys, and with Alt, Ctrl or ⌘ (Alt and an arrow go back and forward in the Studio). */
export const arrowStep = (e, cols = 1) => (e.altKey || e.ctrlKey || e.metaKey ? 0 : { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols }[e.key] || 0);

/** Where a list must be scrolled to so that a row is in view (`head`: a heading that stays on top of the rows). */
export const scrollFor = (index, rowHeight, top, height, head = 0) => {
  const y0 = index * rowHeight; const y1 = y0 + rowHeight + head;
  return y0 < top ? y0 : y1 > top + height ? y1 - height : top;
};

/**
 * A list of `count` rows, each `rowHeight` high, in a box that scrolls: put `box` (as its ref) and `onScroll` on
 * the box, draw rows `from` to `to`, and leave `before` and `after` empty above and below them.
 */
export const useWindow = (count, rowHeight, { over = 6, head = 0 } = {}) => {
  const [el, box] = useState(null); const [view, setView] = useState({ top: 0, height: 640 });
  const read = useCallback(() => { if (!el) return; const top = el.scrollTop; const height = el.clientHeight || 640; setView(v => (Math.floor(v.top / rowHeight) === Math.floor(top / rowHeight) && v.height === height ? v : { top, height })); }, [el, rowHeight]);
  useEffect(() => { /* told once the page is laid out: asking sooner would lay it out twice */ if (!el) return undefined; const now = () => read(); if (typeof ResizeObserver === 'undefined') { const first = requestAnimationFrame(now); return () => cancelAnimationFrame(first); } const ro = new ResizeObserver(now); ro.observe(el); return () => ro.disconnect(); }, [el, read]);
  const show = useCallback((index) => { if (!el) return; const to = scrollFor(index, rowHeight, el.scrollTop, el.clientHeight, head); if (to !== el.scrollTop) { el.scrollTo(0, to); read(); } }, [el, rowHeight, head, read]);
  return { box, onScroll: read, show, ...windowOf(count, rowHeight, Math.max(0, view.top - head), view.height, over) };
};

/** How many things the next slice takes, from how long the last one took: more when it was quick, fewer when it was slow. */
export const nextStep = (step, took, { least = 4, most = 400 } = {}) => Math.max(least, Math.min(most, Math.round(took < 10 ? step * 2 : took > 32 ? step / 2 : step)));

/**
 * How many of `total` rows to draw now: `first` at once, the others a slice at a time while the page
 * stays free for the pointer and the keys. The rows must keep their props (memo), so that a slice
 * costs only its own rows.
 */
export const useSlices = (total, first = 24) => {
  const [n, setN] = useState(Math.min(total, first)); const step = useRef(first); const began = useRef(0);
  useEffect(() => {
    if (began.current) { step.current = nextStep(step.current, performance.now() - began.current); began.current = 0; }
    if (n >= total) return undefined;
    const id = setTimeout(() => { began.current = performance.now(); setN(k => Math.min(total, k + step.current)); }, 16);
    return () => clearTimeout(id);
  }, [n, total]);
  return Math.min(n, total);
};

/**
 * Do `one(item, index)` for every item, about `budget` ms at a time, with a breath between.
 * @param {{ budget?: number, onProgress?: (share: number) => void, alive?: () => boolean, now?: () => number, breathe?: () => Promise<void> }} opts
 * @returns {Promise<boolean>} false when `alive()` said to stop
 */
export const inSlices = async (items, one, { budget = 12, onProgress = null, alive = () => true, now = () => performance.now(), breathe = breath } = {}) => {
  let from = now();
  for (let i = 0; i < items.length; i++) {
    one(items[i], i);
    if (now() - from >= budget && i < items.length - 1) { onProgress?.((i + 1) / items.length); await breathe(); if (!alive()) return false; from = now(); }
  }
  onProgress?.(1); return true;
};

/**
 * False for the first drawing of a page, true right after: what waits for it is then drawn in
 * small pieces between which the page answers (React does that for anything that is not urgent).
 * Where there is no page to keep free (a page made into text), it is true from the start.
 */
export const useLater = () => useDeferredValue(true, typeof document === 'undefined');
