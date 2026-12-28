// The ink of the letter as it will be, shown while a slider of a panel moves: only the paths on the canvas change
// ([data-ink-now], TextTab.jsx), nothing of the letter and nothing of React's state. When the slider is let go the
// letter is changed once, and the canvas draws itself.

import { contoursToPath } from '../fontlab/engine/outline';

const paths = () => [...document.querySelectorAll('svg[data-stage] [data-ink-now]')];
/** @returns {{ show: (contours) => void, back: () => void }}  `back`: just before the letter is changed, or to give the change up */
export const inkDraft = () => {
  let held = null;
  return {
    show: (contours) => { const d = contoursToPath(contours, 1); if (!held) held = new Map(paths().map(e => [e, e.getAttribute('d')])); held.forEach((_, e) => { if (e.isConnected) e.setAttribute('d', d); }); },
    // (React sets a path only where it differs from what React itself drew last: so that must be there again)
    back: () => { if (!held) return; held.forEach((was, e) => { if (e.isConnected) e.setAttribute('d', was); }); held = null; },
  };
};
