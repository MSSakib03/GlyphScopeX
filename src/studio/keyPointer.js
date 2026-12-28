// A pointer moved by the keys, for every tool of the canvas: the arrows move a cross, Space puts the tool down and lifts it,
// Enter is a click. The arrows go by the screen, however the page is turned. It speaks to the canvas as a mouse does, so whatever a tool can do with a mouse it does with the keys.

import { arrowOn } from './viewTurn';

/** How far one press goes, in units of the font: 10, with Shift 50, with Alt 1. */
export const stepOf = (e) => (e.altKey ? 1 : e.shiftKey ? 50 : 10);
const WAYS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
export const KEYED = 9001; // the number of this pointer
/**
 * What a key means to it: { x, y } a new place, { down } the tool down or up, { click: 1 }, { off: 1 }, or null when the key is
 * not its own. `at`: { x, y, down } in units of the letter.
 */
export const keyPointerDoes = (e, at, turned = 0) => {
  if (e.ctrlKey || e.metaKey) return null; const way = WAYS[e.key] && arrowOn(WAYS[e.key], turned);
  if (way) { const k = stepOf(e); return { x: at.x + way[0] * k, y: at.y + way[1] * k }; }
  if (e.key === ' ') return e.repeat ? {} : { down: !at.down };
  if (e.key === 'Enter') return e.repeat ? {} : at.down ? { down: false } : { click: 1 };
  return e.key === 'Escape' && !at.down ? { off: 1 } : null;
};
/** Tell the canvas of it. `type`: 'move' | 'down' | 'up' | 'cancel'; `client`: its place in the window. */
export const sayPointer = (el, type, client, down) => {
  // (the browser knows no such pointer: it cannot be held to an element, and need not be)
  const own = { setPointerCapture: () => {}, releasePointerCapture: () => {}, hasPointerCapture: () => false }; Object.assign(el, own);
  try { el.dispatchEvent(new PointerEvent(`pointer${type}`, { bubbles: true, cancelable: true, composed: true, pointerId: KEYED, pointerType: 'mouse', isPrimary: true, clientX: client.x, clientY: client.y, button: type === 'move' ? -1 : 0, buttons: type === 'up' || type === 'cancel' ? 0 : type === 'down' || down ? 1 : 0, pressure: down || type === 'down' ? 0.5 : 0 })); } finally { Object.keys(own).forEach((k) => { delete el[k]; }); }
};
