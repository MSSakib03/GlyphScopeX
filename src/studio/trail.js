// Where one has been in the Studio, step by step. Every place (a page, a letter, a tab's section)
// is an entry of the browser's own history, so its Back and Forward, a mouse's side buttons and a
// phone's back gesture move through the Studio one step at a time instead of leaving it. What is
// open over the page (a dialog, the problems) closes first.
//
// A place: { key, label, … } — `key` tells places apart, the rest is what is needed to return.

import { useEffect, useRef, useState } from 'react';

const STORE = 'gsx-trail';
const win = () => (typeof window === 'undefined' ? null : window);
const load = () => { try { const v = JSON.parse(win()?.sessionStorage.getItem(STORE) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };

export const createTrail = (w = win()) => {
  let entries = load(); let at = -1; let onGo = null; let landing = false; let last = 0; let onWay = null;
  const stops = []; const subs = new Set();
  const save = () => { try { w.sessionStorage.setItem(STORE, JSON.stringify(entries.map((e, i) => (i < entries.length - 150 ? null : e)))); } catch { /* private window: only labels are lost after a reload */ } };
  const tell = () => { save(); subs.forEach(f => f()); };
  const write = (how) => { try { w.history[how]({ ...(how === 'replaceState' ? w.history.state : null), gsx: at }, ''); } catch { /* the address can't change here */ } };
  const here = () => (at >= 0 && w.history.state?.gsx === at ? entries[at] : null);
  const push = (e) => { entries = entries.slice(0, at + 1); entries.push(e); at = entries.length - 1; write('pushState'); };
  const skipped = (e) => !e || e.skip;

  /** Say where one is now. A new place becomes a step; `soft` ones in quick succession become one, and what a `blank` page picks to show by itself is the same step. */
  const record = (place) => {
    onWay = null;
    const cur = here(); const now = Date.now();
    if (!cur) { entries.push({ ...place, base: true }); at = entries.length - 1; write('replaceState'); last = now; tell(); return; }
    if (cur.key === place.key && !cur.skip) { entries[at] = { ...place, base: cur.base }; landing = false; save(); return; }
    if (landing || cur.skip || (place.soft && cur.soft && now - last < 700) || (cur.blank && cur.tab?.id === place.tab?.id)) entries[at] = { ...place, base: cur.base };
    else push({ ...place });
    landing = false; last = now; tell();
  };
  const covered = () => stops.length > 0 && !!entries[at]?.skip; // something is open and nothing was visited since: Back closes it
  const standing = () => { let i = at; while (i > 0 && skipped(entries[i])) i--; return i; }; const placeOn = () => entries[standing()]; // the place on screen: where one is, or what lies under what is open
  const step = (dir, now = placeOn()?.key) => { // the nearest place that way other than `now`, over what was closed since (two things open at once, closed one after the other, leave the place under them twice)
    const passed = (e) => skipped(e) || (!stops.length && now !== undefined && e.key === now);
    let i = at + dir; while (i >= 0 && i < entries.length && passed(entries[i])) i += dir;
    if (dir < 0) for (let k = at; k > i; k--) if (entries[k]?.base) return null;
    if (dir > 0) for (let k = at + 1; k <= i; k++) if (entries[k]?.base) return null;
    return entries[i] && !skipped(entries[i]) ? i : null;
  };
  // closed by a button, and nothing else is open: this step now stands for the page under it, so Back leads further
  const rest = () => { if (stops.length || !entries[at]?.skip) return; const i = standing(); if (!skipped(entries[i])) { entries[at] = { ...entries[i], base: false }; entries[i] = { ...entries[i], skip: true }; } };
  const go = (dir) => { const i = step(dir); if (i === null) return false; w.history.go(dir < 0 && covered() ? -1 : i - at); return true; };
  const jump = (i) => { if (i !== at && entries[i]) w.history.go(i - at); };

  const onPop = (e) => {
    const to = e.state?.gsx; if (to === undefined || to === null) return;
    const dir = to < at ? -1 : 1;
    const from = onWay || placeOn(); onWay = null; // the place on screen (also while an empty step is passed over)
    at = to; const place = entries[to];
    if (stops.length && dir < 0) {
      // what was opened after the place one goes back to closes; places visited while it was open are steps of their own
      const over = stops.filter(s => (s.at ?? Infinity) > to).reverse();
      over.forEach((s) => { stops.splice(stops.indexOf(s), 1); s.popped = true; s.close(); });
      if (over.length) { rest(); if (!skipped(place) && from && place.key !== from.key) { landing = true; onGo?.(place); } tell(); return; }
    }
    if (skipped(place) || (from && place.key === from.key)) { const i = step(dir, from?.key); if (i !== null) { onWay = from || null; w.history.go(dir < 0 && stops.length ? -1 : i - at); return; } } // (with something open still, one step at a time: only the last of them closes)
    if (!skipped(place)) { landing = true; onGo?.(place); }
    tell();
  };
  /** Begin listening. Returning from another page of the app, or after a reload, the place is still known. */
  const start = (fn) => {
    onGo = fn; w.addEventListener('popstate', onPop);
    const i = w.history.state?.gsx; let place = null;
    if (Number.isInteger(i) && entries[i]) { at = i; place = skipped(placeOn()) ? null : placeOn(); if (place) landing = true; }
    return { place, stop: () => { onGo = null; w.removeEventListener('popstate', onPop); } };
  };
  /** Something opened over the page: Back closes it. Returns what to call when it closes otherwise. */
  const open = (close) => {
    const s = { close }; stops.push(s); if (here()) { push({ skip: true }); s.at = at; tell(); }
    return () => {
      const k = stops.indexOf(s); if (k >= 0) stops.splice(k, 1);
      if (!s.popped) rest();
      tell();
    };
  };
  const list = () => { const out = []; let i = at; while (i > 0 && !entries[i]?.base && entries[i - 1]) i--; for (; i < entries.length && !(i > at && entries[i]?.base); i++) if (!skipped(entries[i])) { const had = out[out.length - 1]; const one = { i, label: entries[i].label, now: i === standing() }; if (had && entries[had.i].key === entries[i].key) out[out.length - 1] = { ...one, now: one.now || had.now }; else out.push(one); } return out; };
  return { record, back: () => go(-1), forward: () => go(1), jump, start, open, list, labelAt: (dir) => { if (dir < 0 && covered()) return ''; const i = step(dir); return i === null ? null : entries[i].label; }, subscribe: (f) => { subs.add(f); return () => subs.delete(f); } };
};

export const trail = win() ? createTrail() : null;

/** Names of the steps behind and ahead (null: none), kept up to date. */
export const useTrail = () => {
  const [, again] = useState(0);
  useEffect(() => trail.subscribe(() => again(n => n + 1)), []);
  return { behind: trail.labelAt(-1), ahead: trail.labelAt(1) };
};

/** While `open`, Back calls `close` and stays where one is. */
export const useBackCloses = (open, close) => {
  const now = useRef(close); useEffect(() => { now.current = close; });
  useEffect(() => (open && trail ? trail.open(() => now.current()) : undefined), [open]);
};
