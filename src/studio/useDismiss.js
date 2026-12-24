import { useEffect, useState } from 'react';

/** Whether the window is narrower than `px` (a small screen, or a page zoomed in). */
export const useNarrow = (px) => {
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && window.innerWidth < px);
  useEffect(() => { const on = () => setNarrow(window.innerWidth < px); window.addEventListener('resize', on); return () => window.removeEventListener('resize', on); }, [px]);
  return narrow;
};

/**
 * Whether the window is lower than `px`: a phone on its side. The keyboard of a phone takes height too,
 * which says nothing: while something is being typed only a turn of the phone (another width) counts.
 */
export const useLow = (px) => {
  const [low, setLow] = useState(() => typeof window !== 'undefined' && window.innerHeight < px);
  useEffect(() => {
    let width = window.innerWidth;
    const on = () => { const turned = window.innerWidth !== width; width = window.innerWidth; if (turned || !document.activeElement?.matches('input:not([type=range]):not([type=checkbox]), textarea')) setLow(window.innerHeight < px); };
    window.addEventListener('resize', on); return () => window.removeEventListener('resize', on);
  }, [px]);
  return low;
};

/** Give the keys to what the Studio's page is about, the drawing or the table of glyphs: where they belong when nothing else has them. */
export const focusStage = () => document.querySelector('#studio-view [data-stage]')?.focus({ preventScroll: true });

/** After a menu closes: the focus goes back to its button when the keyboard was in it, and to the page's own work after a mouse. */
export const backToButton = (root, always = false) => {
  const at = document.activeElement;
  if (!root?.contains(at)) return;
  if (!(always || at.matches(':focus-visible'))) { focusStage(); return; }
  (root.querySelector('[aria-expanded="true"]') || root.querySelector('button'))?.focus({ preventScroll: true });
};

/** Close a pop-over when the pointer goes down outside it, the focus leaves it or Esc is pressed. */
export const useDismiss = (open, close, ref) => {
  useEffect(() => {
    if (!open) return undefined;
    const down = (e) => { if (ref.current && !ref.current.contains(e.target)) close(); };
    // (a question asked from it keeps it open)
    const left = (e) => { const d = e.target.closest?.('[role="dialog"]'); if (!d || d.contains(ref.current)) down(e); };
    const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); 
      const at = document.activeElement; const field = /^(INPUT|TEXTAREA)$/.test(at?.tagName);
      if (!field) backToButton(ref.current, true);
      close();
      if (field) setTimeout(() => { if (!at.isConnected) ref.current?.querySelector('button')?.focus({ preventScroll: true }); }); // a search box that stays keeps the keyboard
    } };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('keydown', key, true);
    document.addEventListener('focusin', left);
    return () => { window.removeEventListener('pointerdown', down, true); document.removeEventListener('focusin', left); window.removeEventListener('keydown', key, true); };
  }, [open, close, ref]);
};

/** Up, Down, Home and End move through a menu (they must not reach the canvas behind it). */
export const menuKeys = (e) => {
  const items = [...e.currentTarget.querySelectorAll('[role^="menuitem"]:not([disabled])')]; const at = items.indexOf(document.activeElement);
  const to = { ArrowDown: at + 1, ArrowUp: at < 0 ? -1 : at - 1, Home: 0, End: -1 }[e.key];
  if (to === undefined || !items.length) return;
  e.preventDefault(); e.stopPropagation(); items[(to + items.length) % items.length].focus();
};
/** Put the focus on the first item of a menu that opens. */
export const useMenuFocus = (ref, open = true) => useEffect(() => { if (open) ref.current?.querySelector('[role^="menuitem"]:not([disabled])')?.focus({ preventScroll: true }); }, [ref, open]);
