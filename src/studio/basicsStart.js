import { runCommand } from './commands';

// Asks for the Basics font from anywhere: the Studio (Studio.jsx) hears it and opens it.
export const START_BASICS = 'gsx:basics';
export const startBasics = () => window.dispatchEvent(new CustomEvent(START_BASICS));
/** The brush in hand as soon as the drawing is there. */
export const brushInHand = () => { let left = 40; const wait = () => { if (document.querySelector('svg[data-stage]')) { runCommand('tool-brush'); return; } if (left--) setTimeout(wait, 80); }; setTimeout(wait, 120); };
