// The parts of the app that are fetched when they are first needed. One that doesn't come (the connection dropped, the site
// was updated meanwhile) is asked for again by itself, and later as often as wanted: React's own `lazy` keeps a failure for good.
import { lazy } from 'react';

const WAITS = [400, 1500]; // ms before the second and the third try
let under = 0;
/** Whether a part is on its way, which says itself when it doesn't come: a single failed try is no news. */
export const partsLoading = () => under > 0;

/** What `load` gives, tried three times. The error of the last try has `notLoaded`. */
export const tried = async (load, waits = WAITS) => {
  under++;
  try {
    for (let i = 0; ; i++) {
      try { return await load(); } catch (cause) { if (i >= waits.length) throw Object.assign(new Error(`A part of the app could not load: ${cause?.message || cause}`, { cause }), { notLoaded: true }); }
      await new Promise((go) => { setTimeout(go, waits[i]); });
    }
  } finally { under--; }
};

const failed = new Set();
/** A part that can be asked for again: `now()` is its component, a new one after each `renew`. */
export const partOf = (load, waits) => {
  const heard = new Set(); let n = 0; let made = null;
  const part = {
    now: () => (made ||= lazy(() => tried(load, waits).catch((err) => { failed.add(part); throw err; }))),
    count: () => n,
    hear: (fn) => { heard.add(fn); return () => heard.delete(fn); },
    renew: () => { failed.delete(part); made = null; n++; heard.forEach(fn => fn()); },
    /** The place it failed in is left: opened again, it is asked for anew. */
    leave: () => { if (failed.delete(part)) made = null; },
  };
  return part;
};
/** Ask again for every part that did not come: where one is shown, it comes in its place. */
export const retryParts = () => [...failed].forEach(p => p.renew());
if (typeof window !== 'undefined') window.addEventListener?.('online', retryParts);
