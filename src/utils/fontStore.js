// Keeps the loaded fonts on this device (IndexedDB), so they come back after a reload.
// The font data lives in IndexedDB; their order and the active font in localStorage.

const DB_NAME = 'glyphscopex';
const STORE = 'fonts';
const META_KEY = 'glyphscopex-fonts-v1';

let dbPromise = null;
let openedDb = null; // the open database, for the save while the page closes
const openDb = () => {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') { reject(new Error('IndexedDB is not available')); return; }
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'key' });
      req.onsuccess = () => {
        const db = req.result;
        openedDb = db;
        // If the browser closes the database, or a newer version of the app needs it, open it afresh next time
        db.onclose = () => { dbPromise = null; openedDb = null; };
        db.onversionchange = () => { db.close(); dbPromise = null; openedDb = null; };
        resolve(db);
      };
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('The font store is in use by another tab'));
    });
    dbPromise.catch(() => { dbPromise = null; });
  }
  return dbPromise;
};

/** Runs fn(store) in one transaction; resolves with the value of the request fn returns. */
const tx = async (mode, fn) => {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    t.oncomplete = () => resolve(req ? req.result : undefined);
    // While a request's error is handled, t.error is still null; the request holds the error
    t.onerror = (e) => reject(e.target?.error || t.error);
    t.onabort = () => reject(t.error);
  });
};

const readMeta = () => {
  try {
    const meta = JSON.parse(localStorage.getItem(META_KEY));
    return { order: Array.isArray(meta?.order) ? meta.order : [], active: typeof meta?.active === 'string' ? meta.active : null };
  } catch { return { order: [], active: null }; }
};

/** Stable key of a font entry (a collection gives one entry per face; a Studio font belongs to its project). */
export const fontKey = (f) => `${f.fileName}|${f.fileSize}|${f.sourceFormat || ''}${f.projectId ? `|${f.projectId}` : ''}`;

const recordOf = (f) => ({ key: fontKey(f), fileName: f.fileName, fileSize: f.fileSize, sourceFormat: f.sourceFormat, buffer: f.buffer, ...(f.projectId ? { projectId: f.projectId } : {}) });

/** Raised when some fonts could not be kept because the device's storage is full (or its disk doesn't take them). */
export class StoreFullError extends Error {
  constructor(names) {
    super(`Not enough storage to keep ${names.join(', ')} on this device`);
    this.name = 'StoreFullError';
    this.fontNames = names;
  }
}

// Fonts that did not fit (key → bytes): not tried again on every save (only when closed and reopened, or changed)
const didNotFit = new Map();
// Fonts this tab has read or written (key → the bytes in the store). Only these are removed when they
// leave the list, so a second tab doesn't delete the fonts the first one added. A new version of a
// font can have the same name and size, so the bytes decide whether it still has to be written.
const known = new Map();
const isStored = (f) => known.get(fontKey(f)) === f.buffer;
const isTooBig = (f) => didNotFit.get(fontKey(f)) === f.buffer;
// Fonts being written right now (not in `known` until the write is done)
const writing = new Set();

const writeStore = async (fontList, activeKey) => {
  const keys = fontList.map(fontKey);
  const existing = await tx('readonly', s => s.getAllKeys());
  const keep = new Set(keys);
  [...didNotFit.keys()].forEach(k => { if (!keep.has(k)) didNotFit.delete(k); });
  // Removals first, in their own transaction, so a full disk can't bring removed fonts back
  const gone = existing.filter(k => known.has(k) && !keep.has(k));
  if (gone.length) await tx('readwrite', s => { gone.forEach(k => s.delete(k)); });
  gone.forEach(k => known.delete(k));
  existing.forEach(k => { if (keep.has(k) && !known.has(k)) known.set(k, null); });
  [...known.keys()].forEach(k => { if (!existing.includes(k)) known.delete(k); }); // removed by another tab
  // One transaction per font: one that doesn't fit doesn't stop the others
  const failed = []; let reason = null;
  for (const f of fontList.filter(x => !isStored(x) && !isTooBig(x))) {
    writing.add(fontKey(f));
    try {
      await tx('readwrite', s => s.put(recordOf(f)));
      known.set(fontKey(f), f.buffer); // only once it is really stored
    } catch (err) {
      // Chrome says DataError when the disk itself is full; that and the like can pass, so those fonts are tried again next time
      if (err?.name === 'QuotaExceededError') didNotFit.set(fontKey(f), f.buffer);
      failed.push(f.fileName); reason ||= err;
    } finally {
      writing.delete(fontKey(f));
    }
  }
  try { localStorage.setItem(META_KEY, JSON.stringify({ order: keys, active: activeKey })); } catch { /* storage full */ }
  if (failed.length) throw Object.assign(new StoreFullError(failed), { cause: reason });
};

// Saves run one after another, so an older save can't put back a font removed since
let queue = Promise.resolve();

/** Save these fonts, and remove the ones this tab closed. */
export const syncStoredFonts = (fontList, activeKey) => {
  const run = queue.then(() => writeStore(fontList, activeKey));
  queue = run.catch(() => {});
  return run;
};

/** Stored fonts in their saved order, plus the key of the font that was active. */
export const loadStoredFonts = async () => {
  const meta = readMeta();
  const all = (await tx('readonly', s => s.getAll())) || [];
  all.forEach(rec => known.set(rec.key, rec.buffer));
  const rank = (k) => { const i = meta.order.indexOf(k); return i < 0 ? Infinity : i; };
  return { fonts: all.sort((a, b) => rank(a.key) - rank(b.key)), activeKey: meta.active };
};

export const clearStoredFonts = () => {
  const run = queue.then(async () => {
    didNotFit.clear();
    known.clear();
    try { localStorage.removeItem(META_KEY); } catch { /* ignore */ }
    await tx('readwrite', s => s.clear());
  });
  queue = run.catch(() => {});
  return run;
};

/**
 * Save while the page is closing: no waiting is possible then, so the changes go into one
 * transaction started right away (fonts not stored yet, and the ones this tab closed).
 */
export const saveStoredFontsNow = (fontList, activeKey) => {
  const keys = fontList.map(fontKey);
  try { localStorage.setItem(META_KEY, JSON.stringify({ order: keys, active: activeKey })); } catch { /* storage full */ }
  if (!openedDb) return;
  const keep = new Set(keys);
  // A font still being written counts too: closed meanwhile, it must not stay behind
  const gone = [...new Set([...known.keys(), ...writing])].filter(k => !keep.has(k));
  const added = fontList.filter(f => !isStored(f) && !isTooBig(f));
  if (!gone.length && !added.length) return;
  try {
    // Removals in their own transaction: a font too large for the disk can't bring closed ones back
    if (gone.length) {
      const s = openedDb.transaction(STORE, 'readwrite').objectStore(STORE);
      gone.forEach(k => { s.delete(k); known.delete(k); });
    }
    added.forEach(f => {
      openedDb.transaction(STORE, 'readwrite').objectStore(STORE).put(recordOf(f));
    });
  } catch { /* the database is closing: the next visit keeps what was saved before */ }
};

/** "Keep fonts" was turned off just before the page closed: start removing them at once. */
export const clearStoredFontsNow = () => {
  didNotFit.clear();
  known.clear();
  try { localStorage.removeItem(META_KEY); } catch { /* ignore */ }
  try { openedDb?.transaction(STORE, 'readwrite').objectStore(STORE).clear(); } catch { /* closing */ }
};
