// How the hands work on the canvas: what a tap of two fingers does, whether fingers draw once a pen is there, what the pen's
// side button is for, which hand holds the pen, and the tools a phone has at its foot. Kept on this device with the look of the window.

import { PHONE_STRIP } from './toolbarFit';

export const HANDS = { taps: true, second: true, finger: 'auto', barrel: 'menu', left: false, strip: PHONE_STRIP };
/** What one finger does: [id, name, what that means]. */
export const FINGERS = [
  ['auto', 'Draws, until a pen is used', 'After the first touch of a pen a finger moves the page and two zoom it. This device remembers the pen for a month.'],
  ['draw', 'Always draws', 'Also beside a pen. While the pen writes, the hand that rests on the screen is still ignored.'],
  ['move', 'Always moves the page', 'Only a pen or a mouse draws.'],
];
/** What the button on the side of a pen does. */
export const BARRELS = [
  ['menu', 'Opens the menu', 'What can be done with what lies under the pen'],
  ['erase', 'Rubs out', 'As long as it is held'],
  ['move', 'Moves the page', 'As long as it is held'],
  ['undo', 'Takes back a step', 'Each press one step'],
];
const has = (list, v) => list.some(x => x[0] === v);
/** The choices kept on this device, read back; what is not known is as it begins. */
export const readHands = (v) => {
  const o = v && typeof v === 'object' ? v : {}; const strip = Array.isArray(o.strip) ? [...new Set(o.strip.filter(x => typeof x === 'string'))].slice(0, 6) : [];
  return { taps: o.taps !== false, second: o.second !== false, finger: has(FINGERS, o.finger) ? o.finger : 'auto', barrel: has(BARRELS, o.barrel) ? o.barrel : 'menu', left: o.left === true, strip: strip.length ? strip : PHONE_STRIP };
};
/** A tool put into the strip of a phone, or taken out of it; six at most, one at least. The same list when nothing changes. */
export const toggleStrip = (strip, id) => (strip.includes(id) ? (strip.length > 1 ? strip.filter(x => x !== id) : strip) : strip.length < 6 ? [...strip, id] : strip);

/** Whether the small buttons stand beside a selection: by themselves only where a finger works; on a desk they are asked for (View). */
export const pillOn = (display = {}) => display.pill ?? (typeof window !== 'undefined' && !!window.matchMedia?.('(hover: none) and (pointer: coarse)').matches);

// whether a pen is used on this device: kept for a month after its last touch, so that the first palm of the next day draws nothing
const SEEN = 'gsx-pen-seen'; const MONTH = 30 * 864e5; let pen = null; let kept = 0;
const store0 = () => { try { return globalThis.localStorage || null; } catch { return null; } };
export const penSeen = (now = Date.now(), store = store0()) => { if (pen === null) { let at = 0; try { at = Number(store?.getItem(SEEN)) || 0; } catch { /* private mode */ } pen = at > 0 && now - at < MONTH; } return pen; };
/** A pen touched the canvas; `false`: forget it. Written at most once an hour. `null`: ask the device again. */
export const sawPen = (seen = true, now = Date.now(), store = store0()) => { pen = seen; if (seen === null) { kept = 0; return; } if (seen && now - kept < 36e5) return; kept = seen ? now : 0; try { if (seen) store?.setItem(SEEN, String(now)); else store?.removeItem(SEEN); } catch { /* private mode */ } };
/** Whether one finger moves the page. */
export const fingerMoves = (hands, seen = penSeen()) => hands.finger === 'move' || (hands.finger === 'auto' && seen);
