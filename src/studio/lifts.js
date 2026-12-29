// What is let go lands in the order it was let go. A brush stroke, a pencil shape or a rub of the Eraser asks for
// its outline away from the page (shapeWorker.js) and the hand is already drawing the next one: each lift takes
// its place in the line of its letter here, and its outline is put into the letter when it is there AND all
// that was let go before it has landed. Undo, Redo and a jump in the history wait until nothing is on its way,
// so they take back what was drawn last and not what was there before it.

const MOST = 30000; // a lift whose answer never comes gives its place up after this long (ms)

/**
 * @param most   ms after which a lift that has not landed is given up
 * @param later  (fn, ms) → id, and `sooner(id)`: timers (for tests)
 */
export const createLifts = ({ most = MOST, later = (fn, ms) => setTimeout(fn, ms), sooner = (id) => clearTimeout(id) } = {}) => {
  const lines = new Map(); // key → { list: [lift], busy }
  let open = 0; let waiting = []; let held = null;
  const tell = () => { if (open) return; const all = waiting; waiting = []; all.forEach((fn) => { try { fn(); } catch (err) { console.error(err); } }); };
  const over = (t) => { if (t.over) return; t.over = true; sooner(t.timer); open--; };
  const pump = (key) => {
    const q = lines.get(key); if (!q || q.busy) return;
    while (q.list.length && q.list[0].ready) {
      if (q.list[0].fn && held?.()) return; // (a drag that holds the whole outline is under way: after it)
      const t = q.list.shift(); let res = null;
      try { res = t.over ? null : t.fn?.(); } catch (err) { console.error(err); }
      if (res && typeof res.then === 'function') {
        q.busy = true;
        res.then(null, (err) => { console.error(err); }).then(() => { q.busy = false; over(t); pump(key); tell(); });
        return;
      }
      over(t);
    }
    if (!q.list.length) lines.delete(key);
  };
  return {
    /**
     * Something was let go in the letter `key`. Returns its place in the line:
     *   land(fn)  its outline is there: `fn` puts it into the letter, in its turn. A promise given back by `fn`
     *             is waited for (the Eraser asks again when the letter changed under it)
     *   drop()    nothing will come of it
     */
    begin: (key) => {
      const t = { ready: false, fn: null, over: false, timer: 0 };
      const q = lines.get(key) || lines.set(key, { list: [], busy: false }).get(key); q.list.push(t); open++;
      const done = (fn) => { if (t.ready) return; t.ready = true; t.fn = fn; pump(key); tell(); };
      // (one whose outline is there and only waits for a drag to end is never lost: the drag's end lets it land)
      const tooLate = () => { if (!t.ready) done(null); else if (t.over || !q.list.includes(t)) return; else if (t.fn && held?.()) t.timer = later(tooLate, most); else { q.list.splice(q.list.indexOf(t), 1); over(t); pump(key); tell(); } }; t.timer = later(tooLate, most);
      return { land: (fn) => done(fn), drop: () => done(null) };
    },
    /** How many lifts have not landed yet, in one letter or in all. */
    pending: (key) => (key === undefined ? open : (lines.get(key)?.list.length || 0) + (lines.get(key)?.busy ? 1 : 0)),
    /** Do `fn` once nothing is on its way: at once when nothing is. */
    after: (fn) => { if (!open) { fn(); return; } waiting.push(fn); },
    /** `fn()` true: nothing lands for now (a drag that will put back the whole outline it took). Call `go()` when it is over. */
    hold: (fn) => { held = fn; return () => { if (held === fn) held = null; }; },
    go: () => { [...lines.keys()].forEach(pump); tell(); },
  };
};

/** The one for the app. */
export const lifts = createLifts();
