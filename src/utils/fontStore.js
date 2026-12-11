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
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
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
  try { return JSON.parse(localStorage.getItem(META_KEY)) || { order: [], active: null }; } catch { return { order: [], active: null }; }
};

/** Stable key of a font entry (a collection gives one entry per face). */
export const fontKey = (f) => `${f.fileName}|${f.fileSize}|${f.sourceFormat || ''}`;

/** Make the store hold exactly these fonts. */
export const syncStoredFonts = async (fontList, activeKey) => {
  const keys = fontList.map(fontKey);
  const existing = await tx('readonly', s => s.getAllKeys());
  const keep = new Set(keys);
  const missing = fontList.filter(f => !existing.includes(fontKey(f)));
  if (missing.length || existing.some(k => !keep.has(k))) {
    await tx('readwrite', s => {
      existing.forEach(k => { if (!keep.has(k)) s.delete(k); });
      missing.forEach(f => s.put({ key: fontKey(f), fileName: f.fileName, fileSize: f.fileSize, sourceFormat: f.sourceFormat, buffer: f.buffer }));
    });
  }
  try { localStorage.setItem(META_KEY, JSON.stringify({ order: keys, active: activeKey })); } catch { /* storage full */ }
};

/** Stored fonts in their saved order, plus the key of the font that was active. */
export const loadStoredFonts = async () => {
  const meta = readMeta();
  const all = (await tx('readonly', s => s.getAll())) || [];
  const rank = (k) => { const i = meta.order.indexOf(k); return i < 0 ? Infinity : i; };
  return { fonts: all.sort((a, b) => rank(a.key) - rank(b.key)), activeKey: meta.active };
};

export const clearStoredFonts = async () => {
  try { localStorage.removeItem(META_KEY); } catch { /* ignore */ }
  await tx('readwrite', s => s.clear());
};
