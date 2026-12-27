import { liveStore } from './liveStore';

/** The one message to show of those that stand: a fault before anything that only tells something, else the newest. */
export const oneOf = (toasts) => { const now = toasts.filter(t => t.visible); if (!now.length) return null; const last = (a, b) => (b.createdAt > a.createdAt ? b : a); const bad = now.filter(t => t.type === 'error'); return (bad.length ? bad : now).reduce(last); };
/** Where messages stand: 'corner', 'line' (the status line of a desk), or 'top' over the tabs (a letter on a phone). Read by the window (App.jsx). */
export const messagePlace = liveStore('corner', Object.is);
const QUIET = 2; let made = 0; let brush = false;
/** A stroke was made; until there were two of them nothing is said on a phone. */
export const strokeMade = () => { made++; };
/** The hand has taken up a drawing tool, or laid it down. */
export const drawingNow = (on) => { brush = on; };
export const firstStrokes = () => brush && made < QUIET;
