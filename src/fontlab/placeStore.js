// The files and folders of the person's own that a project is written to, on this device: a small database of its own, as only that can keep
// a browser's hold on a file. { key: 'file:<project id>' | 'folder:<project id>', place, name, … }

const DB_NAME = 'glyphscopex-places'; const STORE = 'places';
let dbPromise = null;
const openDb = () => {
  dbPromise ||= new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('IndexedDB is not available')); return; }
    const req = indexedDB.open(DB_NAME, 1); req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'key' });
    req.onsuccess = () => { const db = req.result; db.onclose = () => { dbPromise = null; }; db.onversionchange = () => { db.close(); dbPromise = null; }; resolve(db); };
    req.onerror = () => reject(req.error); req.onblocked = () => reject(new Error('it is in use by another tab'));
  }).catch((err) => { dbPromise = null; throw err; });
  return dbPromise;
};
const tx = async (mode, fn) => { const db = await openDb(); return new Promise((resolve, reject) => { const t = db.transaction(STORE, mode); const req = fn(t.objectStore(STORE)); t.oncomplete = () => resolve(req?.result); t.onerror = (e) => reject(e.target?.error || t.error); t.onabort = () => reject(t.error); }); };

export const placeOf = (key) => tx('readonly', s => s.get(key));
export const keepPlace = (rec) => tx('readwrite', s => s.put(rec));
/** A project was deleted: where it was written is forgotten. The files themselves stay. */
export const dropPlaces = (project) => tx('readwrite', (s) => { s.delete(`file:${project}`); s.delete(`folder:${project}`); });
