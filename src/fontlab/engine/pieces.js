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

/** For work that is not a generator (openProject): called often, lets the page breathe when it has worked for a while. */
export const breather = (piece = 12) => { let from = now(); return () => (now() - from < piece ? undefined : breath().then(() => { from = now(); })); };

/**
 * A generator may hand a job to the worker: it yields { ask: (run) => a promise of the answer } and is given the answer, or undefined
 * where nobody asked (all at once, or without a worker): then it does the job itself. `run`: shapes.run (shapeWorker.js).
 */
export const asks = (x) => typeof x?.ask === 'function';
export const answerTo = (x, run) => x.ask(run).catch(() => undefined);

/** A generator's result, all at once. */
export const inOneGo = (gen) => { for (;;) { const r = gen.next(); if (r.done) return r.value; } };

/**
 * A generator's result, in pieces of about `piece` ms.
 * @param stop  () => true: it is not wanted any more; the promise then gives undefined
 * @param step  (what the generator yielded) => void, at the end of each piece
 * @param between  what is waited for between two pieces: `breath`, or gesture.js `calmBreath` for work that must keep out of the hand's way
 * @param run  who does the jobs it asks for (`asks`); null: it does them itself
 * @param rush  an object that gets `finish`: calling it does the rest at once (the page is being closed)
 */
export const inPieces = async (gen, { piece = 10, stop = () => false, step = null, between = breath, rush = null, run = null } = {}) => {
  let whole = null; let early = null; let given;
  if (rush) early = new Promise((ok) => { rush.finish = () => { if (whole) return; try { whole = { value: inOneGo(gen) }; } catch (error) { whole = { error }; } ok(); }; });
  for (;;) {
    const end = now() + piece; let r;
    do { r = gen.next(given); given = undefined; if (r.done) { whole = { value: r.value }; return r.value; } } while (now() < end && !(run && asks(r.value)));
    const asked = asks(r.value); if (!asked) step?.(r.value); const wait = asked && run ? answerTo(r.value, run).then((got) => { given = got; }) : between(); await (early ? Promise.race([wait, early]) : wait);
    if (whole) { if (whole.error) throw whole.error; return whole.value; }
    if (stop()) { gen.return?.(); return undefined; }
  }
};

/** A list made one by one: what `make` gives for each of `items`. It yields the list as far as it is. */
export const growing = function* (items, make) { let out = []; for (let i = 0; i < items.length; i++) { out = [...out, make(items[i], i)]; yield out; } return out; };
