// Two fingers on the page of all glyphs: apart, the cells grow; further apart than the largest cell, the glyph under them opens.
// (In the drawing two fingers brought together, until the letter is as small as a cell, lead back to that page: `leavesLetter`.)

import { useEffect, useRef } from 'react';

const LEAST = 48; const MOST = 160;
/** `ratio`: how much further apart than at the start; `cell`: the size it began with. @returns {{ cell, open }} */
export const pinchDoes = (ratio, cell) => ({ cell: Math.max(LEAST, Math.min(MOST, Math.round((cell * ratio) / 8) * 8)), open: cell * ratio > MOST * 1.2 });
/** Did a pinch make the letter so small that all glyphs are meant? `before`, `after`: its height on the screen, px. */
export const leavesLetter = (before, after) => after < 110 && after < before * 0.55;

const far = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
/** @param ref  the list  @param cell  its size now  @param onCell, onOpen(gid) */
export const useGridPinch = (ref, cell, onCell, onOpen, on = true) => {
  const now = useRef(null); useEffect(() => { now.current = { cell, onCell, onOpen }; });
  useEffect(() => {
    const el = ref.current; if (!el || !on) return undefined; let p = null;
    const start = (e) => { if (e.touches.length !== 2) { p = null; return; } e.preventDefault(); const [a, b] = e.touches; const under = document.elementFromPoint((a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2)?.closest?.('[data-glyph]') || a.target.closest?.('[data-glyph]'); p = { d: Math.max(20, far(e.touches)), cell: now.current.cell, gid: under ? +under.dataset.glyph : null, open: false }; };
    const move = (e) => { if (!p || e.touches.length !== 2) return; e.preventDefault(); const got = pinchDoes(far(e.touches) / p.d, p.cell); p.open = got.open; if (got.cell !== now.current.cell) now.current.onCell(got.cell); };
    const end = (e) => { if (!p || e.touches.length > 1) return; const { open, gid, cell: was } = p; p = null; if (open && gid !== null) { now.current.onCell(was); now.current.onOpen(gid); } }; // (the page is found again as it was)
    el.addEventListener('touchstart', start, { passive: false }); el.addEventListener('touchmove', move, { passive: false }); el.addEventListener('touchend', end); el.addEventListener('touchcancel', end);
    return () => { el.removeEventListener('touchstart', start); el.removeEventListener('touchmove', move); el.removeEventListener('touchend', end); el.removeEventListener('touchcancel', end); };
  }, [ref, on]);
};
