// The ink of the letter as it will be, shown while a slider of a panel moves or a heavy letter is dragged: only the paths
// on the canvas change ([data-ink-now], TextTab.jsx), nothing of the letter and nothing of React's state. When the slider
// is let go the letter is changed once, and the canvas draws itself.

import { contoursToPath } from '../fontlab/engine/outline';

const made = new WeakMap(); // a contour is never changed in place: its text is made once
/** `contoursToPath(contours, 1)`, with the text of a contour that is the same one as before kept. */
export const inkPath = (contours) => { let d = ''; contours.forEach((c) => { let t = made.get(c); if (t === undefined) { t = contoursToPath([c], 1); made.set(c, t); } d += t; }); return d; };

const paths = () => [...document.querySelectorAll('svg[data-stage] [data-ink-now]')];
/** @returns {{ show: (contours) => void, shift: (dx, dy) => void, back: () => void }}  `shift`: the letter as React drew it, moved by so many units; `back`: just before the letter is changed, or to give the change up */
export const inkDraft = () => {
  let held = null; let last = null; let moved = false;
  const hold = () => { if (!held) held = new Map(paths().map(e => [e, { d: e.getAttribute('d'), at: e.getAttribute('transform') }])); };
  const place = (add) => { held.forEach((was, e) => { if (!e.isConnected) return; const at = `${was.at || ''}${add}`; if (at) e.setAttribute('transform', at); else e.removeAttribute('transform'); }); moved = !!add; };
  const write = (d) => { if (d === last) return; last = d; held.forEach((was, e) => { if (e.isConnected) e.setAttribute('d', d ?? was.d); }); };
  return {
    show: (contours) => { hold(); if (moved) place(''); write(inkPath(contours)); },
    shift: (dx, dy) => { hold(); write(null); place(` translate(${dx} ${dy})`); },
    // (React sets a path only where it differs from what React itself drew last: so that must be there again)
    back: () => { if (!held) return; if (moved) place(''); write(null); held = null; last = null; },
  };
};
