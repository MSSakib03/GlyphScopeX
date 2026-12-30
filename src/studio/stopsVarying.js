// Which letters a design would keep from varying between the masters, told before it is put on. A design draws new outlines, and
// not every one of them can be given the same points in every master (designThere.js); in the variable font such a letter stays as the
// main master has it. The letters are made in the worker and looked at a few at a time, so that the page goes on.

import { useCallback, useEffect, useRef, useState } from 'react';
import { designMaker, designsOn, noteDesign, putBy, stopVarying } from '../fontlab/engine/designs';
import { drawnOf, dressing, headlineMaker } from '../fontlab/engine/headStyle';
import { followingConjuncts } from '../fontlab/engine/conjunctBuilder';
import { lockBroken } from '../fontlab/engine/lockedLayers';
import { mastersOf } from '../fontlab/engine/masters';
import { followPen } from '../fontlab/engine/penWeight';
import { shapes } from '../fontlab/engine/shapeWorker';
import { growing, inPieces } from '../fontlab/engine/pieces';

const drawnThere = (g) => Object.values(g.meta?.masters || {}).some(m => m?.contours?.length);
/** Whether designs can keep anything in this font from varying: it has other masters, with letters drawn in them. */
export const mayStop = (p) => mastersOf(p).masters.length > 0 && p.glyphs.some(g => !g.removed && drawnThere(g));
/** What the font takes of glyphs that were made: one with a locked layer stays as `project` shows it. `followed`: they follow others. */
const taken = (project, made, followed = false) => made.filter(([i, g]) => g && !lockBroken(project.glyphs[i], g, { followed }));
/**
 * The glyphs of `project` that vary between its masters and no longer do once the letters `made` (`putBy`) from its drawings are put in
 * it, with the conjuncts and the headline style that follow. `next`: the font with the designs noted. Null when it was stopped.
 * `all`: what follows is worked out in a font without other masters too (it is kept for when the step is made: lateDesigns.js).
 */
export const stopsWith = async (project, next, made, { stop = () => false, run = null, all = false } = {}) => {
  if (!all && !mayStop(project)) return []; const was = drawnOf(project); const d = drawnOf(next); const kept = new Map(taken(project, [...made])); const drawn = followPen(was, { ...d, glyphs: d.glyphs.map((g, i) => kept.get(i) || g) }); // (a master written with a thicker pen goes with the main one: follow.js)
  const whole = await inPieces(followingConjuncts(was, drawn), { stop, run }); if (!whole || stop()) return null;
  const shown = await inPieces(dressing(whole, project, was), { stop, run }); if (!shown || stop()) return null;
  const changed = shown.glyphs.flatMap((g, i) => (g !== project.glyphs[i] ? [i] : [])); const found = await inPieces(growing(changed, i => stopVarying(project, taken(project, [[i, shown.glyphs[i]]], true))), { stop }); return found && found.flat();
};

/**
 * The glyphs that would no longer vary with the designs of `next` (the same font with them noted, `noteDesign`): { gids }. Null when it was stopped.
 */
export const lookForStops = async (run, project, next, { signal = null, onStep = null } = {}) => {
  const d = drawnOf(next); const ids = d.glyphs.flatMap((g, i) => (i && !g.removed && g.contours?.length && drawnThere(g) ? [i] : [])); const stop = () => !!signal?.aborted;
  const made = await putBy(run, designMaker(d, designsOn(next)), ids, { signal, onStep }); if (!made || stop()) return null;
  const gids = await stopsWith(project, next, made, { stop, run }); return gids && { gids };
};
/** The same for a headline style, { style, amount }. */
export const lookForHeadlineStops = async (run, project, how, { signal = null, onStep = null } = {}) => {
  const ids = project.glyphs.flatMap((g, i) => (i && !g.removed && g.contours?.length && drawnThere(g) ? [i] : [])); const put = headlineMaker(project, how);
  const looking = function* () { const out = []; for (let i = 0; i < ids.length; i++) { yield* put.ahead(ids[i]); out.push(...stopVarying(project, taken(project, put([ids[i]])))); yield (i + 1) / ids.length; } return out; };
  const found = await inPieces(looking(), { run, step: part => part && onStep?.(part), stop: () => !!signal?.aborted }); return found && { gids: found };
};

const WAIT = 500;
/**
 * What looking (`look({ signal, onStep })`, a promise of { gids } or null) says of a font. `key`: what is looked at, '' for nothing.
 * @returns {(key) => { gids } | { part } | null}  the result, how far the looking is, or nothing
 */
const useLooked = (project, key, look, { ready = true, busy = false } = {}) => {
  const [known, setKnown] = useState({ project: null, of: {} }); const has = known.project === project && !!known.of[key]?.gids; const live = useRef(look); useEffect(() => { live.current = look; });
  useEffect(() => {
    if (!key || !ready || busy || has || !mayStop(project)) return undefined; const halt = new AbortController();
    const say = (x) => { if (!halt.signal.aborted) setKnown(k => ({ project, of: { ...(k.project === project ? k.of : {}), [key]: x } })); };
    let last = -1; const onStep = (part) => { const now = Math.round(part * 100); if (now !== last) { last = now; say({ part }); } };
    const wait = setTimeout(async () => { try { const got = await live.current({ signal: halt.signal, onStep }); if (got) say(got); } catch (err) { console.error(err); say({ gids: [] }); } }, WAIT);
    return () => { halt.abort(); clearTimeout(wait); };
  }, [project, key, ready, busy, has]);
  return useCallback(of => (known.project === project && of ? known.of[of] || null : null), [known, project]);
};
const keyOf = (list) => (list.length ? JSON.stringify(list.map(x => [x.id, x.settings])) : '');
/** For the Designs page. `list`: the designs that are being looked at, [{ id, settings }], over those that are on. Gives (list) → as `useLooked`. */
export const useStops = (project, list, opts) => {
  const of = useLooked(project, keyOf(list), how => lookForStops(shapes.run, project, list.reduce((q, x) => noteDesign(q, x.id, x.settings), project), how), opts); return useCallback(l => of(keyOf(l)), [of]);
};
/** For the Headline page. `how`: the style being looked at, { style, amount }, or null. */
export const useHeadlineStops = (project, how, opts) => { const key = how ? JSON.stringify([how.style, how.amount]) : ''; return useLooked(project, key, to => lookForHeadlineStops(shapes.run, project, how, to), opts)(key); };
