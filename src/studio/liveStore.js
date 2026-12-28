// What changes with every move of the pointer (where it is, what the status line says, the ink
// measured under it) is kept outside React's state: only the small part of the window that shows
// it is drawn again, not the editor around it. With it: work done once for each frame of the
// screen, and functions that stay the same from one drawing to the next.

import { useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';

/** Whether two plain objects hold the same values (one level deep). `but`: a key whose value may differ. */
export const sameFlat = (a, b, but = null) => {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const ka = Object.keys(a); const kb = Object.keys(b);
  return ka.length === kb.length && ka.every(k => k in b && (k === but || Object.is(a[k], b[k])));
};

/**
 * A value that only those who show it hear about.
 * @param first  the value to begin with
 * @param same   (a, b) → whether a new value changes nothing: then nobody is told
 * @returns {{ get: () => any, set: (next: any) => void, subscribe: (heard: () => void) => () => void }}
 */
export const liveStore = (first = null, same = (a, b) => sameFlat(a, b)) => {
  let value = first; const heard = new Set();
  return {
    get: () => value,
    set: (next) => { const to = typeof next === 'function' ? next(value) : next; if (same(value, to)) return; value = to; [...heard].forEach(tell => tell()); },
    subscribe: (tell) => { heard.add(tell); return () => { heard.delete(tell); }; },
  };
};

const nothing = () => null;
/** The value of a store, kept up to date. `wanted` false: null, and what asks is not drawn again when the value changes. */
export const useLive = (store, wanted = true) => useSyncExternalStore(store.subscribe, wanted ? store.get : nothing, wanted ? store.get : nothing);

/**
 * A store told of at most once in `ms`: for numbers that are only read, which nobody can at sixty a second.
 * The last value always arrives.
 */
export const slowly = (store, ms = 100, { now = () => performance.now(), later = (fn, wait) => setTimeout(fn, wait), sooner = (id) => clearTimeout(id) } = {}) => {
  let value = store.get();
  return {
    get: () => value,
    subscribe: (tell) => {
      let timer = null; let told = -Infinity;
      const show = () => { timer = null; told = now(); value = store.get(); tell(); };
      if (value !== store.get()) show();
      const off = store.subscribe(() => { if (timer === null) timer = later(show, Math.max(0, told + ms - now())); });
      return () => { off(); if (timer !== null) sooner(timer); };
    },
  };
};
/** The value of a store, brought up to date at most once in `ms`. */
export const useLiveSlow = (store, ms = 100) => useLive(useMemo(() => slowly(store, ms), [store, ms]));

const win = typeof window !== 'undefined' ? window : null;
/**
 * Work for the next frame of the screen. `ask(x)` wants it done with `x`: of several asked for in
 * one frame only the last is done. `flush()` does what waits at once (before anything that must
 * come after it), `drop()` forgets it.
 * @param late  ms after which it is done without a frame (a hidden page draws none)
 */
export const perFrame = (work, { frame = win?.requestAnimationFrame?.bind(win), unframe = win?.cancelAnimationFrame?.bind(win), late = 100 } = {}) => {
  let waits = false; let last; let id = null; let timer = null;
  const stop = () => { if (id !== null) unframe?.(id); if (timer !== null) clearTimeout(timer); id = null; timer = null; };
  const flush = () => { if (!waits) return false; const x = last; waits = false; last = undefined; stop(); work(x); return true; };
  return {
    ask: (x) => { last = x; if (waits) return; waits = true; if (frame) id = frame(flush); timer = setTimeout(flush, late); },
    flush,
    drop: () => { waits = false; last = undefined; stop(); },
    waiting: () => waits,
  };
};

/** Waits until the screen has been drawn once more (or a moment, on a hidden page): large changes one after the other, each in a frame of its own. */
export const nextFrame = (o) => new Promise(done => { perFrame(() => done(), o).ask(true); });

/**
 * Functions that stay the same for the life of a component and call the newest of their name:
 * for parts of the window that are only drawn again when what they are given changes.
 * @param fns  { name: function }, made anew at every drawing; the names must stay the same. They are for
 *             what happens later (a click, a key), not for use while the window is being drawn
 */
export const useSteady = (fns) => {
  const now = useRef(fns); useLayoutEffect(() => { now.current = fns; }); // (before anything can call them)
  const [steady] = useState(() => Object.fromEntries(Object.keys(fns).map(k => [k, (...given) => now.current[k]?.(...given)])));
  return steady;
};
