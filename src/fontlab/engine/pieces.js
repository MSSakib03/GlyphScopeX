// Work that takes long, in pieces: a generator that yields after each letter (or whatever its step is). Between the pieces
// the page draws and answers. The same generator run in one go gives the same result.

const now = () => performance.now();
const callers = []; let port = null;
/** After what is waiting now: a press, a frame. (Not a timer: those wait 4 ms each once they follow one another.) */
export const breath = () => new Promise((go) => {
  if (typeof window === 'undefined' || typeof MessageChannel === 'undefined') { setTimeout(go, 0); return; }
  if (!port) { const { port1, port2 } = new MessageChannel(); port1.onmessage = () => callers.shift()?.(); port = port2; }
  callers.push(go); port.postMessage(0);
});

/** A generator's result, all at once. */
export const inOneGo = (gen) => { for (;;) { const r = gen.next(); if (r.done) return r.value; } };

/**
 * A generator's result, in pieces of about `piece` ms.
 * @param stop  () => true: it is not wanted any more; the promise then gives undefined
 * @param step  (what the generator yielded) => void, at the end of each piece
 */
export const inPieces = async (gen, { piece = 10, stop = () => false, step = null } = {}) => {
  for (;;) {
    const end = now() + piece; let r;
    do { r = gen.next(); if (r.done) return r.value; } while (now() < end);
    step?.(r.value); await breath(); if (stop()) { gen.return?.(); return undefined; }
  }
};

/** A list made one by one: what `make` gives for each of `items`. It yields the list as far as it is. */
export const growing = function* (items, make) { let out = []; for (let i = 0; i < items.length; i++) { out = [...out, make(items[i], i)]; yield out; } return out; };
