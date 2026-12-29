// Asks for the Basics font from anywhere: the Studio (Studio.jsx) hears it and opens it.
import { pressKeyOf } from './keySet';

export const START_BASICS = 'gsx:basics';
export const startBasics = () => window.dispatchEvent(new CustomEvent(START_BASICS));
/** The brush in hand as soon as the drawing is there, by the Studio's own key for it (the one it has now), or its button when it has none. */
export const brushInHand = () => { let left = 40; const wait = () => { if (document.querySelector('svg[data-stage]')) { if (!pressKeyOf('tool-brush', 'B')) document.querySelector('[data-tool="brush"]')?.click(); return; } if (left--) setTimeout(wait, 80); }; setTimeout(wait, 120); };
