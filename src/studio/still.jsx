// Parts of the window that stay as they are while a letter is drawn. A slider or a group of settings
// is given new functions and new lists at every stroke, though nothing in it has changed: without this
// it is drawn anew each time, and the browser is told the same names and values again.

import { createContext, memo, useLayoutEffect, useState } from 'react';
import { sameFlat } from './liveStore';

/** The font as it is now, for the few that show something of it inside a part that is kept still. */
export const FontNow = createContext(null);

const element = (x) => !!x?.$$typeof;
const alike = (a, b) => {
  if (Object.is(a, b)) return true;
  if (element(a) || element(b)) return false;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => (Array.isArray(x) ? sameFlat(x, b[i]) : Object.is(x, b[i])));
  return sameFlat(a, b);
};
/** Whether what a part is given says the same: plain objects are compared one level deep, lists of choices two. */
export const saysSame = (a, b) => { const ka = Object.keys(a); return ka.length === Object.keys(b).length && ka.every(k => k in b && alike(a[k], b[k])); };

/** Functions by name that stay the same and call the newest of their name. */
const steadyFns = () => { let now = {}; const kept = new Map(); return { take: (props) => { now = props; }, of: (k) => { if (!kept.has(k)) kept.set(k, (...given) => now[k]?.(...given)); return kept.get(k); } }; };
/**
 * A part that is drawn again only when something it shows has changed. Functions it is given are for what
 * happens later (a click, a key): they stay the same for it, and call the newest one.
 * @param Part
 * @param fresh  (name, props) → whether a function is needed while the part is drawn, and so must be passed as it is
 */
export const still = (Part, fresh = null) => {
  const Quiet = memo(Part, saysSame);
  const Still = (props) => {
    const [fns] = useState(steadyFns); useLayoutEffect(() => fns.take(props)); // (before anything can call them)
    const given = Object.fromEntries(Object.entries(props).map(([k, v]) => [k, typeof v === 'function' && !fresh?.(k, props) ? fns.of(k) : v]));
    return <Quiet {...given} />;
  };
  Still.displayName = `Still(${Part.displayName || Part.name || ''})`;
  return Still;
};
