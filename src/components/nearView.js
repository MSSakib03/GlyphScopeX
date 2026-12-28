// Which cards of a long grid are near what is on screen. Only those are filled in; the others keep their place, at the
// height of a filled one (`.card-place`), so that a font of thousands of glyphs opens and scrolls as easily as a small one.
import { startTransition, useEffect, useState } from 'react';

const REACH = 450; // px above and below what is on screen
const watched = new WeakMap(); // card → what to tell it
const byScroller = new Map(); // scrolling box → its observer
const can = () => typeof IntersectionObserver === 'function' && typeof ResizeObserver === 'function';

const scrollerOf = (el) => { for (let n = el.parentElement; n; n = n.parentElement) if (/auto|scroll/.test(getComputedStyle(n).overflowY)) return n; return null; };
const observerFor = (box) => {
  for (const [k, io] of byScroller) if (k && !k.isConnected) { io.disconnect(); byScroller.delete(k); }
  if (!byScroller.has(box)) byScroller.set(box, new IntersectionObserver((list) => startTransition(() => list.forEach(e => watched.get(e.target)?.(e.isIntersecting))), { root: box, rootMargin: `${REACH}px 0px` }));
  return byScroller.get(box);
};
const homes = new WeakMap(); // grid → its scrolling box (asked once, not for each card)
const homeOf = (el) => { const grid = el.parentElement; if (!homes.has(grid)) homes.set(grid, scrollerOf(grid)); return homes.get(grid); };

// One filled card tells how high they are. It is said in a rule of its own, so that only the empty ones are laid out again.
let rule = null;
const sayHeight = (h) => {
  const v = `${Math.round(h * 100) / 100}px`; if (rule?.v === v) return;
  try { if (!rule) { const sheet = new CSSStyleSheet(); sheet.insertRule('.card-place{height:9.5rem}'); document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]; rule = { css: sheet.cssRules[0] }; } rule.css.style.height = v; rule.v = v; } catch { /* the usual height (index.css) */ }
};
let gauge = null;
const measure = (el) => {
  if (gauge?.el.isConnected) return () => {};
  const ro = new ResizeObserver(([e]) => { const h = e.borderBoxSize?.[0]?.blockSize || el.offsetHeight; if (h > 0) sayHeight(h); });
  gauge = { el, ro }; ro.observe(el); return () => { ro.disconnect(); if (gauge?.el === el) gauge = null; };
};

/** Whether the card in `ref` is near what is on screen. `early`: filled in from the start (the first ones of a page). */
export const useNear = (ref, early = false) => {
  const [near, setNear] = useState(() => early || !can());
  useEffect(() => {
    const el = ref.current; if (!el || !can()) return undefined;
    watched.set(el, setNear); const io = observerFor(homeOf(el)); io.observe(el);
    return () => { io.unobserve(el); watched.delete(el); };
  }, [ref]);
  useEffect(() => (near && ref.current && can() ? measure(ref.current) : undefined), [near, ref]);
  return near;
};
