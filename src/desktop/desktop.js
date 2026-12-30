// The Windows app (main.js): whether this page runs in it, and what it can then do beyond a browser. The calls are those of desktop/preload.js; each gives
// its value or throws an Error with the name a browser would give it.

const NAMES = { trial: ['list', 'name', 'put', 'take'], files: ['choose', 'stamp', 'begin'], folder: ['choose', 'read', 'write', 'remove'], backup: ['state', 'choose', 'set', 'off', 'show', 'begin'], write: ['piece', 'end', 'drop'], fonts: ['list', 'read'] };
const plain = (fn) => async (...given) => { const { value, error } = await fn(...given); if (error) throw Object.assign(new Error(error.message), { name: error.name }); return value; };
const wrap = (raw) => ({ ...Object.fromEntries(Object.entries(NAMES).map(([part, calls]) => [part, Object.fromEntries(calls.map(c => [c, plain(raw[part][c])]))])), about: plain(raw.about), opened: { take: plain(raw.opened.take), on: raw.opened.on } });

let own; // undefined: not looked yet
/** The desktop app's calls, or null in a browser. */
export const desktop = () => { if (own === undefined) own = typeof window !== 'undefined' && window.desktop?.about ? wrap(window.desktop) : null; return own; };
/** A stand-in for tests: the calls as `desktop()` gives them, null for a browser, undefined to look again. */
export const setDesktop = (stand) => { own = stand; };

export const inElectron = () => typeof navigator !== 'undefined' && /Electron/i.test(navigator.userAgent || '');
export const onWindows = () => typeof navigator !== 'undefined' && /Windows NT/.test(navigator.userAgent || '');

const PIECE = 4 * 1024 * 1024;
/** A Blob into a file that `begin()` has begun, a piece at a time. `about`: { whole }. */
export const sendBlob = async (begin, blob, about = { whole: true }) => {
  const { write } = desktop(); const token = await begin();
  try {
    for (let at = 0; at < blob.size; at += PIECE) await write.piece(token, new Uint8Array(await blob.slice(at, at + PIECE).arrayBuffer()));
    return await write.end(token, blob.size, about);
  } catch (err) { await write.drop(token).catch(() => {}); throw err; }
};
