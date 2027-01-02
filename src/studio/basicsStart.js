import { runCommand } from './commands';

// Asks for the Basics font from anywhere: the Studio (Studio.jsx) hears it and opens it.
export const START_BASICS = 'gsx:basics';
export const startBasics = () => window.dispatchEvent(new CustomEvent(START_BASICS));
/** Asks the editor (StudioEditor.jsx) for the tool the style is drawn with, where that is not the brush. */
export const BEGIN_DRAWING = 'gsx:begin-drawing';
/** The brush in hand as soon as the drawing is there, or the tool the style is drawn with. */
export const brushInHand = () => { let left = 40; const wait = () => { if (document.querySelector('svg[data-stage]')) { runCommand('tool-brush'); window.dispatchEvent(new CustomEvent(BEGIN_DRAWING)); return; } if (left--) setTimeout(wait, 80); }; setTimeout(wait, 120); };
