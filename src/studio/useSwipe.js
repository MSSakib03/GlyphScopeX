// A row of a list drawn to the left with a finger: what can be done with it stands open until another row, or this one, is
// drawn back. A mouse and a pen have the buttons and the menu; a list still scrolls up and down.

import { useRef } from 'react';

const FAR = 32; // px to the side before it counts, and twice as far to the side as up or down
/** What a finger's way means: 'open', 'close' or null. */
export const swipeOf = (dx, dy) => (Math.abs(dx) < FAR || Math.abs(dx) < 2 * Math.abs(dy) ? null : dx < 0 ? 'open' : 'close');

/** @returns (id) => props of the row; `id` null: a row without it. */
const useSwipe = (open, setOpen) => {
  const from = useRef(null);
  return (id) => (id === null ? {} : {
    style: { touchAction: 'pan-y' },
    onPointerDown: (e) => { from.current = e.pointerType === 'touch' ? { id, x: e.clientX, y: e.clientY } : null; },
    onPointerMove: (e) => { const f = from.current; if (!f || f.id !== id || e.pointerType !== 'touch') return; const way = swipeOf(e.clientX - f.x, e.clientY - f.y); if (!way) return; from.current = null; if (way === 'open') setOpen(id); else if (open === id) setOpen(null); },
    onPointerUp: () => { from.current = null; },
    onPointerCancel: () => { from.current = null; },
  });
};
export default useSwipe;
