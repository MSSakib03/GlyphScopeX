// A panel that belongs to the tool in hand, laid over the panel at the right for as long as it is open: the letter stays in sight.
// Where there is no panel at the right (Full canvas, a phone) it stands where it is written, `beside` false.

import React, { useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';

const side = () => (typeof document === 'undefined' ? null : document.querySelector('aside[data-side-panel="side"]'));
/** @param children  (beside: boolean) → what to show */
const SideDock = ({ children }) => {
  const [box, setBox] = useState(null);
  useLayoutEffect(() => {
    const el = side(); if (!el) return undefined; const read = () => { if (!el.isConnected) { setBox(null); return; } /* (the panel was closed under it) */ const r = el.getBoundingClientRect(); setBox(o => (o && o.left === r.left && o.top === r.top && o.width === r.width && o.height === r.height ? o : { left: r.left, top: r.top, width: r.width, height: r.height })); };
    read(); if (typeof ResizeObserver === 'undefined') return undefined; const ro = new ResizeObserver(read); ro.observe(el); window.addEventListener('resize', read); return () => { ro.disconnect(); window.removeEventListener('resize', read); };
  }, []);
  if (!box) return children(false);
  return createPortal(<div data-side-dock style={{ left: box.left, top: box.top, width: box.width, height: box.height }} className="fixed z-40 flex flex-col bg-white dark:bg-gray-900 border-l border-gray-200 dark:border-gray-800">{children(true)}</div>, document.body);
};
export default SideDock;
