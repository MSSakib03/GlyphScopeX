// Pressing by resting (A3): for a hand that shakes when it presses. With it on, a pointer that rests on a button, a tab or a
// tick for a moment presses it; a ring round the pointer fills meanwhile, and moving away stops it. It never presses on the
// drawing itself, nor twice without leaving. Kept on this device; the switch is in "Pen, fingers and hands".

const KEY = 'gsx.studio.dwell';
/** How long to rest: [ms, name]. 0: off. */
export const DWELLS = [[0, 'Off'], [700, 'Short'], [1100, 'Usual'], [1700, 'Long']];
export const dwellTime = () => { try { const v = Number(localStorage.getItem(KEY)); return DWELLS.some(d => d[0] === v) ? v : 0; } catch { return 0; } };
export const setDwell = (ms) => { try { localStorage.setItem(KEY, String(ms)); } catch { /* private mode */ } start(); };
const STILL = 9; // px a shaking hand may move and still rest
const PRESS = 'button,[role="tab"],[role="radio"],[role="checkbox"],[role="menuitem"],[role="menuitemcheckbox"],[role="menuitemradio"],[role="option"],a[href],summary,label,input[type="checkbox"],input[type="radio"]';
/** What a rest at this element would press, or null: nothing on the canvas, nothing that is switched off. */
export const pressable = (el) => { const b = el?.closest?.(PRESS); return !b || b.disabled || b.getAttribute('aria-disabled') === 'true' || el.closest('svg[role="application"],svg[data-stage]') ? null : b; };

let stop = null;
/** Begin to listen, or stop, as the choice says. */
export const start = () => {
  stop?.(); stop = null; const ms = dwellTime(); if (!ms || typeof window === 'undefined') return;
  let at = null; let timer = 0; let done = null; let ring = null; const off = () => { clearTimeout(timer); timer = 0; ring?.remove(); ring = null; };
  const show = (x, y) => { ring = document.createElement('div'); ring.setAttribute('aria-hidden', 'true'); ring.dataset.dwell = ''; ring.className = 'dwell-ring'; ring.style.cssText = `left:${x}px;top:${y}px;animation-duration:${ms - 200}ms`; document.body.appendChild(ring); };
  const move = (e) => {
    if (e.pointerType === 'touch' || e.buttons) { off(); at = null; return; } const b = pressable(e.target); if (b !== done) done = b && done === b ? done : null;
    if (!b || b === done) { off(); at = null; return; } if (at && at.b === b && Math.hypot(e.clientX - at.x, e.clientY - at.y) <= STILL) return;
    off(); at = { b, x: e.clientX, y: e.clientY }; const here = at; timer = setTimeout(() => { if (at !== here) return; show(here.x, here.y); timer = setTimeout(() => { off(); if (at !== here || !here.b.isConnected || pressable(here.b) !== here.b) return; done = here.b; at = null; here.b.focus?.({ preventScroll: true }); here.b.click(); }, ms - 200); }, 200);
  };
  const press = (e) => { if (e.isTrusted) { off(); at = null; done = pressable(e.target); } };
  window.addEventListener('pointermove', move, true); window.addEventListener('pointerdown', press, true); window.addEventListener('blur', off); stop = () => { off(); window.removeEventListener('pointermove', move, true); window.removeEventListener('pointerdown', press, true); window.removeEventListener('blur', off); };
};
