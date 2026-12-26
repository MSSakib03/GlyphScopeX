// Asks for the Basics font from anywhere: the Studio (Studio.jsx) hears it and opens it.
export const START_BASICS = 'gsx:basics';
export const startBasics = () => window.dispatchEvent(new CustomEvent(START_BASICS));
/** The brush in hand as soon as the drawing is there, by the Studio's own key for it. */
export const brushInHand = () => { let left = 40; const wait = () => { if (document.querySelector('svg[data-stage]')) { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', code: 'KeyB', bubbles: true })); return; } if (left--) setTimeout(wait, 80); }; setTimeout(wait, 120); };
