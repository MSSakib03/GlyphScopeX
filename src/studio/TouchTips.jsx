// The name of a button under a resting finger: what a mouse is told by the tooltip. The press that asks for it does nothing else.

import React, { useEffect, useState } from 'react';
import { tipOf } from './tipOf';

const HOLD = 480; // ms: a tap is shorter

/** Mounted once; listens in the whole window while it is there. */
const TouchTips = () => {
  const [tip, setTip] = useState(null);
  useEffect(() => {
    let timer = 0; let shown = false; let from = null; let away = 0;
    const stop = () => { clearTimeout(timer); timer = 0; };
    const down = (e) => {
      stop(); shown = false; if (e.pointerType !== 'touch') return; const el = e.target.closest?.('button,[role="tab"],[role="radio"],select,label[title]'); const says = tipOf(el); if (!el || !says) return; from = { x: e.clientX, y: e.clientY };
      timer = setTimeout(() => { shown = true; const r = el.getBoundingClientRect(); clearTimeout(away); setTip({ says, x: r.left + r.width / 2, y: r.top, low: r.bottom }); navigator.vibrate?.(6); }, HOLD);
    };
    const move = (e) => { if (timer && from && Math.hypot(e.clientX - from.x, e.clientY - from.y) > 10) stop(); };
    const up = () => { stop(); if (shown) away = setTimeout(() => setTip(null), 1400); };
    // the lift of a finger that asked for the name presses nothing
    const click = (e) => { if (!shown) return; shown = false; e.preventDefault(); e.stopImmediatePropagation(); };
    const menu = (e) => { if (shown || (timer && !e.target.closest?.('[data-stage]'))) e.preventDefault(); };
    const on = [['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', up], ['click', click], ['contextmenu', menu]]; on.forEach(([k, f]) => window.addEventListener(k, f, true));
    return () => { stop(); clearTimeout(away); on.forEach(([k, f]) => window.removeEventListener(k, f, true)); };
  }, []);
  if (!tip) return null; const over = tip.y > 56; const w = typeof window === 'undefined' ? 400 : window.innerWidth;
  return <div data-touch-tip role="tooltip" style={{ left: Math.max(90, Math.min(w - 90, tip.x)), top: over ? tip.y - 8 : tip.low + 8 }} className={`fixed z-[130] -translate-x-1/2 ${over ? '-translate-y-full' : ''} max-w-[11rem] px-2.5 py-1.5 rounded-md bg-gray-900 dark:bg-gray-100 text-white dark:text-gray-900 text-xs font-medium text-center pointer-events-none shadow-lg`}>{tip.says}</div>;
};
export default TouchTips;
