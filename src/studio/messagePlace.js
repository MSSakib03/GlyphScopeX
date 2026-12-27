import { liveStore } from './liveStore';

/** Where messages stand: 'corner', or 'top' over the tabs (a letter on a phone). Read by the window (App.jsx). */
export const messagePlace = liveStore('corner', Object.is);
const QUIET = 2; let made = 0; let brush = false;
/** A stroke was made; until there were two of them nothing is said on a phone. */
export const strokeMade = () => { made++; };
/** The hand has taken up a drawing tool, or laid it down. */
export const drawingNow = (on) => { brush = on; };
export const firstStrokes = () => brush && made < QUIET;
