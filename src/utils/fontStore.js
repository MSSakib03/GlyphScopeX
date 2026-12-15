// Keeps the loaded fonts on this device (IndexedDB), so they come back after a reload.
// The font data lives in IndexedDB; their order and the active font in localStorage.

const DB_NAME = 'glyphscopex';
const STORE = 'fonts';
const META_KEY = 'glyphscopex-fonts-v1';

let dbPromise = null;
const openDb = () => {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') { reject(new Error('IndexedDB is not available')); return; }
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'key' });
      req.onsuccess = () => {
        const db = req.result;
        // If the browser closes the database, or a newer version of the app needs it, open it afresh next time
        db.onclose = () => { dbPromise = null; };
        db.onversionchange = () => { db.close(); dbPromise = null; };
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
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
};

const readMeta = () => {
  try {
    const meta = JSON.parse(localStorage.getItem(META_KEY));
    return { order: Array.isArray(meta?.order) ? meta.order : [], active: typeof meta?.active === 'string' ? meta.active : null };
  } catch { return { order: [], active: null }; }
};

/** Stable key of a font entry (a collection gives one entry per face). */
export const fontKey = (f) => `${f.fileName}|${f.fileSize}|${f.sourceFormat || ''}`;

/** Raised when some fonts could not be kept because the device's storage is full. */
export class StoreFullError extends Error {
  constructor(names) {
    super(`Not enough storage to keep ${names.join(', ')} on this device`);
    this.name = 'StoreFullError';
    this.fontNames = names;
  }
}

const writeStore = async (fontList, activeKey) => {
  const keys = fontList.map(fontKey);
  const existing = await tx('readonly', s => s.getAllKeys());
  const keep = new Set(keys);
  // Removals first, in their own transaction, so a full disk can't bring removed fonts back
  const gone = existing.filter(k => !keep.has(k));
  if (gone.length) await tx('readwrite', s => { gone.forEach(k => s.delete(k)); });
  // One transaction per font: one that doesn't fit doesn't stop the others
  const failed = [];
  for (const f of fontList.filter(x => !existing.includes(fontKey(x)))) {
    try {
      await tx('readwrite', s => s.put({ key: fontKey(f), fileName: f.fileName, fileSize: f.fileSize, sourceFormat: f.sourceFormat, buffer: f.buffer }));
    } catch (err) {
      if (err?.name !== 'QuotaExceededError') throw err;
      failed.push(f.fileName);
    }
  }
  try { localStorage.setItem(META_KEY, JSON.stringify({ order: keys, active: activeKey })); } catch { /* storage full */ }
  if (failed.length) throw new StoreFullError(failed);
};

// Saves run one after another, so an older save can't put back a font removed since
let queue = Promise.resolve();

/** Make the store hold exactly these fonts. */
export const syncStoredFonts = (fontList, activeKey) => {
  const run = queue.then(() => writeStore(fontList, activeKey));
  queue = run.catch(() => {});
  return run;
};

/** Stored fonts in their saved order, plus the key of the font that was active. */
export const loadStoredFonts = async () => {
  const meta = readMeta();
  const all = (await tx('readonly', s => s.getAll())) || [];
  const rank = (k) => { const i = meta.order.indexOf(k); return i < 0 ? Infinity : i; };
  return { fonts: all.sort((a, b) => rank(a.key) - rank(b.key)), activeKey: meta.active };
};

export const clearStoredFonts = () => {
  const run = queue.then(async () => {
    try { localStorage.removeItem(META_KEY); } catch { /* ignore */ }
    await tx('readwrite', s => s.clear());
  });
  queue = run.catch(() => {});
  return run;
};
