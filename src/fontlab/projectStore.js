// Font Lab projects kept on this device (IndexedDB database "glyphscopex-lab").
// A record: { id, name, sourceName, sourceKey, createdAt, updatedAt, bytes (current TTF), original (source sfnt) }

import { noteChange } from './changeNote';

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
    t.oncomplete = () => { if (mode === 'readwrite') noteChange(); resolve(req ? req.result : undefined); };
    t.onerror = (e) => reject(e.target?.error || t.error);
    t.onabort = () => reject(t.error);
  });
};

/** A record without its font data, as the project list shows it. */
export const projectMeta = ({ bytes, original, ...rest }) => { const meta = { ...rest }; delete meta.steps; return { ...meta, size: bytes?.byteLength || 0, hasOriginal: !!original }; };

/** Every project without its font data, newest first. This reads every font: call it seldom. */
export const listProjects = async () => ((await tx('readonly', s => s.getAll())) || []).map(projectMeta).sort((a, b) => b.updatedAt - a.updatedAt);

/** The ids of all projects, without reading their fonts. */
export const projectIds = async () => (await tx('readonly', s => s.getAllKeys())) || [];

// the name this tab knows each project by, to tell a new name given here from one given in another tab
const knownNames = new Map();
/** This tab goes by the name another tab gave a project (`renamedTo` of saveProject): what differs from it later is a new name given here. */
export const tookName = (id, name) => { knownNames.set(id, name); };
export const loadProject = async (id) => { const rec = await tx('readonly', s => s.get(id)); if (rec) knownNames.set(id, rec.name); return rec; };

// which tab of the browser wrote a record, so one tab does not write over the work of another
const TAB = `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/** Whether a kept record was changed by another tab since this one read it (`base`: its date then). */
export const changedElsewhere = (was, base, tab = TAB) => !!was && !!was.savedBy && was.savedBy !== tab && was.updatedAt !== base;

/**
 * Keep a project. With `base` (the date of the record this tab opened) nothing is written when
 * another tab has saved the project since: the error's code is then 'clash'.
 * A name another tab gave the project since stays, unless it was renamed here too: `renamedTo` then tells it.
 * `at` is the date it gets in the place of now (a project brought back from a backup keeps its own).
 * @returns the record as the list shows it
 */
export const saveProject = async (record, { base, at = Date.now() } = {}) => {
  let rec = { ...record, updatedAt: at, savedBy: TAB };
  if (base === undefined) { await tx('readwrite', s => s.put(rec)); knownNames.set(rec.id, rec.name); return projectMeta(rec); }
  let clash = false;
  await tx('readwrite', (s) => {
    const get = s.get(rec.id);
    get.onsuccess = () => { if (changedElsewhere(get.result, base)) clash = true; else { if (get.result && knownNames.get(rec.id) === rec.name) rec = { ...rec, name: get.result.name }; s.put(rec); } };
    return get;
  });
  if (clash) throw Object.assign(new Error('it was changed in another tab'), { code: 'clash' });
  knownNames.set(rec.id, record.name);
  return { ...projectMeta(rec), name: record.name, ...(rec.name !== record.name && { renamedTo: rec.name }) };
};

export const deleteProject = (id) => tx('readwrite', s => s.delete(id));

export const renameProject = (id, name) => tx('readwrite', (s) => {
  const get = s.get(id);
  get.onsuccess = () => { if (get.result) s.put({ ...get.result, name }); }; // a new name is not a change to the font: its date stays
});

// The project open in the Lab, kept while the page is open, so leaving the Lab for another part
// of the app and coming back finds it as it was, with its undo history.
let kept = null;
export const keepLabSession = (session) => { kept = session; };
export const takeLabSession = () => { const s = kept; kept = null; return s; };
