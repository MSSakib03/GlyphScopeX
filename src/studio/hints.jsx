// Tips while one works (H7): each at the moment it helps, one at a time, once on this device, and none at all for whoever
// switched them off. Help has the switch, and a way to see them again.

import React from 'react';
import toast from 'react-hot-toast';

const KEY = 'gsx.studio.tips';
const store = () => { try { return window.localStorage; } catch { return null; } };
const read = () => { try { return JSON.parse(store()?.getItem(KEY) || '{}') || {}; } catch { return {}; } };
const write = (v) => { try { store()?.setItem(KEY, JSON.stringify(v)); } catch { /* a closed store: they come again next time */ } };
export const tipsOn = () => read().off !== true;
export const setTips = (on) => { const v = read(); write({ ...v, off: !on }); if (!on) toast.dismiss('tip'); };
/** The tips that were seen come again. */
export const tipsAgain = () => { const v = read(); write({ off: false, seen: [], ...(v.keep && { keep: v.keep }) }); };
/** Whether a tip may be shown now: tips are on and this one was not seen here. */
export const tipWaits = (id) => { const v = read(); return v.off !== true && !(v.seen || []).includes(id); };
/** A phone that is touched: a card in the middle of it would lie on the letter and take the fingers meant for the canvas. */
export const smallTouch = () => typeof window !== 'undefined' && window.innerWidth < 640 && !!window.matchMedia?.('(pointer: coarse)').matches;
/** A line that only says something: touches go through it to what lies under it. */
export const PASSING = { pointerEvents: 'none' };
/**
 * Show a tip, when it was not seen yet. Every tip has the same place, so a new one takes the place of the last.
 * @param {string} id  @param {string} text  @param {{ label: string, run: () => void }} [act]  something to do about it
 * @returns {boolean} whether it was shown
 */
export const tip = (id, text, act = null) => {
  if (!tipWaits(id)) return false; const v = read(); write({ ...v, seen: [...(v.seen || []), id].slice(-60) });
  toast.dismiss('like'); // (never two at once: an offer about a stroke makes room)
  if (!act && smallTouch()) { toast(text, { id: 'tip', duration: 5000, style: PASSING }); return true; } // (Help has the switch for all of them)
  const btn = 'min-h-10 font-semibold text-brand-600 dark:text-brand-300 hover:underline';
  toast(t => <span className="block text-sm"><span className="block">{text}</span><span className="flex flex-wrap gap-x-4">{act && <button type="button" className={btn} onClick={() => { toast.dismiss(t.id); act.run(); }}>{act.label}</button>}<button type="button" className={btn} onClick={() => toast.dismiss(t.id)}>Got it</button><button type="button" className="min-h-10 text-gray-500 dark:text-gray-400 hover:underline" onClick={() => { setTips(false); toast('No more tips. Help has the switch.', { id: 'tip-off' }); }}>No more tips</button></span></span>, { id: 'tip', duration: 12000 });
  return true;
};
