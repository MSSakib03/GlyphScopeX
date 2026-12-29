// Whether the hand is drawing. Work that takes the page for a moment (building the preview font,
// saving, the checks) waits until a stroke is over and a short while has passed: a hand that writes
// fast begins the next stroke within that while.

import { breath } from './engine/pieces';

export const CALM_MS = 400;
const clock = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
let active = false; let endedAt = -Infinity;
const waiting = new Set(); // { run, timer }
let timer = null;

const look = () => {
  timer = null;
  if (active || !waiting.size) return;
  const left = CALM_MS - (clock() - endedAt);
  if (left > 0) { timer = setTimeout(look, left); return; }
  const all = [...waiting]; waiting.clear();
  all.forEach((w) => { clearTimeout(w.timer); w.run(); });
};
const lookLater = () => { if (timer === null && waiting.size && !active) timer = setTimeout(look, Math.max(0, CALM_MS - (clock() - endedAt))); };

/** A drag on the canvas began. */
export const gestureBegan = () => { active = true; };
/** It ended (or was dropped). Said twice it counts once. */
export const gestureEnded = () => { if (!active) return; active = false; endedAt = clock(); lookLater(); };
/** Something short that is a gesture as a whole: one step of the wheel. */
export const gesturePulse = () => { if (active) return; endedAt = clock(); };
/** Whether one is under way this moment. */
export const gestureOn = () => active;
/** Whether a gesture is under way, or one ended less than CALM_MS ago. */
export const gestureBusy = () => active || clock() - endedAt < CALM_MS;

/**
 * Run `fn` once no gesture is under way and the last one is CALM_MS over: at once when that is so now.
 * @param most  ms after which it runs whatever the hand does (a stroke can last, and work must not wait for ever)
 * @returns a function that calls it off
 */
export const afterGesture = (fn, most = 5000) => {
  if (!gestureBusy()) { fn(); return () => {}; }
  const w = { run: fn, timer: null };
  w.timer = setTimeout(() => { if (waiting.delete(w)) fn(); }, most);
  waiting.add(w); lookLater();
  return () => { clearTimeout(w.timer); waiting.delete(w); };
};

/** Between two pieces of work (engine/pieces.js): the page draws and answers, and while the hand draws the work waits. */
export const calmBreath = async () => { await breath(); if (gestureBusy()) await new Promise((ok) => { afterGesture(ok); }); };

/** For tests: as if nothing had been drawn yet. */
export const resetGestures = () => { active = false; endedAt = -Infinity; waiting.forEach(w => clearTimeout(w.timer)); waiting.clear(); if (timer !== null) clearTimeout(timer); timer = null; };
