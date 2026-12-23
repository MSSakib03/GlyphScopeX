import { useEffect, useState } from 'react';

/** Whether the window is narrower than `px` (a small screen, or a page zoomed in). */
export const useNarrow = (px) => {
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && window.innerWidth < px);
  useEffect(() => { const on = () => setNarrow(window.innerWidth < px); window.addEventListener('resize', on); return () => window.removeEventListener('resize', on); }, [px]);
  return narrow;
};

/** Close a pop-over when the pointer goes down outside it or Esc is pressed. */
export const useDismiss = (open, close, ref) => {
  useEffect(() => {
    if (!open) return undefined;
    const down = (e) => { if (ref.current && !ref.current.contains(e.target)) close(); };
    const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('keydown', key, true);
    return () => { window.removeEventListener('pointerdown', down, true); window.removeEventListener('keydown', key, true); };
  }, [open, close, ref]);
};
