// Font Lab projects kept on this device (IndexedDB database "glyphscopex-lab").
// A record: { id, name, sourceName, sourceKey, createdAt, updatedAt, bytes (current TTF), original (source sfnt) }

const DB_NAME = 'glyphscopex-lab';
const STORE = 'projects';

let dbPromise = null;
const openDb = () => {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') { reject(new Error('IndexedDB is not available')); return; }
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
      req.onsuccess = () => {
        const db = req.result;
        db.onclose = () => { dbPromise = null; };
        db.onversionchange = () => { db.close(); dbPromise = null; };
        resolve(db);
      };
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('The project store is in use by another tab'));
    });
    dbPromise.catch(() => { dbPromise = null; });
  }
  return dbPromise;
};

const tx = async (mode, fn) => {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    t.oncomplete = () => resolve(req ? req.result : undefined);
    t.onerror = (e) => reject(e.target?.error || t.error);
    t.onabort = () => reject(t.error);
  });
};

/** Every project without its font data, newest first. */
export const listProjects = async () => {
  const all = (await tx('readonly', s => s.getAll())) || [];
  return all
    .map(({ bytes, original, ...meta }) => ({ ...meta, size: bytes?.byteLength || 0, hasOriginal: !!original }))
    .sort((a, b) => b.updatedAt - a.updatedAt);
};

export const loadProject = (id) => tx('readonly', s => s.get(id));

export const saveProject = (record) => tx('readwrite', s => s.put({ ...record, updatedAt: Date.now() }));

export const deleteProject = (id) => tx('readwrite', s => s.delete(id));

export const renameProject = async (id, name) => {
  const rec = await loadProject(id);
  if (rec) await saveProject({ ...rec, name });
};

// The project open in the Lab, kept while the page is open, so leaving the Lab for another part
// of the app and coming back finds it as it was, with its undo history.
let kept = null;
export const keepLabSession = (session) => { kept = session; };
export const takeLabSession = () => { const s = kept; kept = null; return s; };
