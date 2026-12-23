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

/** A record without its font data, as the project list shows it. */
export const projectMeta = ({ bytes, original, ...meta }) => ({ ...meta, size: bytes?.byteLength || 0, hasOriginal: !!original });

/** Every project without its font data, newest first. This reads every font: call it seldom. */
export const listProjects = async () => ((await tx('readonly', s => s.getAll())) || []).map(projectMeta).sort((a, b) => b.updatedAt - a.updatedAt);

export const loadProject = (id) => tx('readonly', s => s.get(id));

// which tab of the browser wrote a record, so one tab does not write over the work of another
const TAB = `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/** Whether a kept record was changed by another tab since this one read it (`base`: its date then). */
export const changedElsewhere = (was, base, tab = TAB) => !!was && !!was.savedBy && was.savedBy !== tab && was.updatedAt !== base;

/**
 * Keep a project. With `base` (the date of the record this tab opened) nothing is written when
 * another tab has saved the project since: the error's code is then 'clash'.
 * @returns the record as the list shows it
 */
export const saveProject = async (record, { base } = {}) => {
  const rec = { ...record, updatedAt: Date.now(), savedBy: TAB };
  if (base === undefined) { await tx('readwrite', s => s.put(rec)); return projectMeta(rec); }
  let clash = false;
  await tx('readwrite', (s) => {
    const get = s.get(rec.id);
    get.onsuccess = () => { if (changedElsewhere(get.result, base)) clash = true; else s.put(rec); };
    return get;
  });
  if (clash) throw Object.assign(new Error('it was changed in another tab'), { code: 'clash' });
  return projectMeta(rec);
};

export const deleteProject = (id) => tx('readwrite', s => s.delete(id));

export const renameProject = async (id, name) => {
  const rec = await loadProject(id);
  if (rec) await tx('readwrite', s => s.put({ ...rec, name })); // a new name is not a change to the font: its date stays
};

// The project open in the Lab, kept while the page is open, so leaving the Lab for another part
// of the app and coming back finds it as it was, with its undo history.
let kept = null;
export const keepLabSession = (session) => { kept = session; };
export const takeLabSession = () => { const s = kept; kept = null; return s; };
