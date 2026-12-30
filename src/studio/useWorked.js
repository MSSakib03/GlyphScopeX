// A figure that takes long to work out, for a page that is open at once: the page is drawn, then the work goes on in pieces
// (pieces.js) and the figure is filled in. While a newer one is worked out the last one stands.
import { startTransition, useEffect, useRef, useState } from 'react';
import { breath, inOneGo, inPieces } from '../fontlab/engine/pieces';
import { shapes } from '../fontlab/engine/shapeWorker';

/** Once the page has been painted. */
export const afterPaint = () => new Promise((go) => { if (typeof requestAnimationFrame !== 'function' || document.hidden) { setTimeout(go, 0); return; } requestAnimationFrame(() => go()); }).then(breath);

/** 0, then 1 and so on up to `last`, each once the one before it is on screen: a window that opens in parts. All at once where nothing can follow (drawn as text). */
export const useStages = (last) => {
  const [at, setAt] = useState(typeof window === 'undefined' ? last : 0);
  useEffect(() => { if (at >= last) return undefined; let off = false; afterPaint().then(() => { if (!off) startTransition(() => setAt(at + 1)); }); return () => { off = true; }; }, [at, last]);
  return at;
};

/**
 * @param make   () => a generator (its yields are the places to stop at, or jobs for the worker: pieces.js `asks`), or null for nothing to do
 * @param about  the things the figure depends on, as for useMemo
 * @param part   show what the generator yields too, as it grows
 * @returns {[value, ready: boolean]}  value: undefined until there is one; ready: whether it is of the things as they are now
 */
export const useWorked = (make, about, { part = false } = {}) => {
  // (drawn as plain text, without a window, nothing can be filled in later: it is there at once)
  const [got, setGot] = useState(() => { if (typeof window !== 'undefined') return { value: undefined, about: null }; const gen = make(); return { value: gen ? inOneGo(gen) : undefined, about }; }); const makeRef = useRef(make); useEffect(() => { makeRef.current = make; });
  useEffect(() => {
    let off = false; const stop = () => off;
    (async () => {
      await afterPaint(); if (off) return;
      try {
        const gen = makeRef.current(); if (!gen) { setGot({ value: undefined, about }); return; }
        const value = await inPieces(gen, { stop, run: shapes.run, step: part ? (v) => { if (!off) setGot({ value: v, about: null }); } : null }); if (!off) setGot({ value, about });
      } catch (err) { if (!off) setGot({ err }); }
    })();
    return () => { off = true; };
  }, about); // eslint-disable-line react-hooks/exhaustive-deps -- (the caller names them)
  if (got.err) throw got.err; // (as if it had been worked out here)
  return [got.value, !!got.about && got.about.every((x, i) => Object.is(x, about[i]))];
};
