// The question when a side that follows another letter is dragged on the canvas (S10): every letter like it, or this one alone?
// (The Sides page asks the same in its own place.) Nothing is changed until it is answered.

import React from 'react';
import toast from 'react-hot-toast';
import { linkedTo, setSideOfAll, setSideValue } from './sideLinks';
import { wordOf } from './glyphWords';

/**
 * @param {'l'|'r'} field  @param {number} value  what the side was dragged to
 * @returns {boolean} true when the side is linked and the question stands on the screen; false: go on as usual
 */
export const askLinked = (project, gid, field, value, apply) => {
  const to = linkedTo(project, gid, field); if (!to) return false; const me = wordOf(project, gid); const from = wordOf(project, to.gid); const side = field === 'l' ? 'Left' : 'Right'; const btn = 'min-h-10 font-semibold text-brand-600 dark:text-brand-300 hover:underline';
  toast(t => <span className="block text-sm"><span className="block">{`The ${side.toLowerCase()} side of ${me} follows ${from}${to.also ? `, as ${to.also} more ${to.also === 1 ? 'does' : 'do'}` : ''}. Set it to ${value} for`}</span><span className="flex flex-wrap gap-x-4">
    <button type="button" className={btn} onClick={() => { toast.dismiss(t.id); apply(p => setSideOfAll(p, gid, field, value), `${side} side of ${from}`); }}>{from} and all like it</button><button type="button" className={btn} onClick={() => { toast.dismiss(t.id); apply(p => setSideValue(p, gid, field, value), `${side} side of ${me}`); }}>Only {me}</button><button type="button" className="min-h-10 text-gray-500 dark:text-gray-400 hover:underline" onClick={() => toast.dismiss(t.id)}>Leave it</button></span></span>, { id: 'link-ask', duration: 15000 });
  return true;
};
