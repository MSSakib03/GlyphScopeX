// The messages that stand, for what shows them beside the Toaster (the status line of the Studio, the one message on a phone).
// Only ToastRoom, which is always there, asks react-hot-toast: a part that asks it and goes away again (version 2.6) takes another
// one's place on its list with it, and in time the Toaster's own. No message was then shown or put away any more, until a reload.

import { liveStore, useLive } from './studio/liveStore';

const SAID = ['id', 'visible', 'type', 'message', 'createdAt', 'dismissed'];
/** Whether two lists hold the same messages: the library makes its list anew at every drawing. */
export const sameToasts = (a, b) => a.length === b.length && a.every((x, i) => SAID.every(k => Object.is(x[k], b[i][k])));
/** The messages now, newest first; written by ToastRoom. */
export const standing = liveStore([], sameToasts);
export const useToasts = () => useLive(standing);
