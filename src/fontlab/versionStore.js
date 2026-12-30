// Kept versions of whole fonts, on this device: a database of its own beside the projects, so that a project opens and saves
// as fast as before however many versions it has. What the list shows (`about`) lies apart from the fonts themselves.
// about: { id, project (the project's id), name, at, auto?, glyphs, size };  fonts: { id, bytes } (as projectStore.js keeps a project)

import { noteChange } from './changeNote';
import { sameBytes } from './engine/binary';

const DB_NAME = 'glyphscopex-versions'; const ABOUT = 'about'; const FONTS = 'fonts';
/** So many versions of one font are kept. The oldest of those kept by the Studio itself give way first. */
export const MAX_FONT_VERSIONS = 40;

let dbPromise = null;
const openDb = () => {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') { reject(new Error('IndexedDB is not available')); return; }
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => { req.result.createObjectStore(ABOUT, { keyPath: 'id' }).createIndex('project', 'project'); req.result.createObjectStore(FONTS, { keyPath: 'id' }); };
      req.onsuccess = () => { const db = req.result; db.onclose = () => { dbPromise = null; }; db.onversionchange = () => { db.close(); dbPromise = null; }; resolve(db); };
      req.onerror = () => reject(req.error); req.onblocked = () => reject(new Error('The versions are in use by another tab'));
    });
    dbPromise.catch(() => { dbPromise = null; });
  }
  return dbPromise;
};
/** One transaction over both stores: `fn(about, fonts)` gives a request whose result is wanted, or nothing. */
const tx = async (mode, fn) => {
  const db = await openDb();
  return new Promise((resolve, reject) => { const t = db.transaction([ABOUT, FONTS], mode); const req = fn(t.objectStore(ABOUT), t.objectStore(FONTS)); t.oncomplete = () => { if (mode === 'readwrite') noteChange(); resolve(req ? req.result : undefined); }; t.onerror = (e) => reject(e.target?.error || t.error); t.onabort = () => reject(t.error); });
};
const newId = () => `v${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/** The versions of a project, the newest first, without their fonts. */
export const listVersions = async (project) => ((await tx('readonly', a => a.index('project').getAll(project))) || []).sort((x, y) => y.at - x.at);
/** The font of one: its bytes, or undefined. */
export const loadVersion = async (id) => (await tx('readonly', (a, f) => f.get(id)))?.bytes;
/** Keep some: [{ name, at, auto, glyphs, bytes }], all or none. @returns their records as the list shows them */
export const addVersions = async (project, list) => {
  if (!list.length) return []; const made = list.map(({ bytes, name, at, auto, glyphs }) => ({ about: { id: newId(), project, name, at, ...(auto && { auto: true }), glyphs: glyphs || 0, size: bytes.byteLength }, bytes }));
  await tx('readwrite', (a, f) => { made.forEach((m) => { a.put(m.about); f.put({ id: m.about.id, bytes: m.bytes }); }); });
  return made.map(m => m.about);
};
export const renameVersionOf = (id, name) => tx('readwrite', (a) => { const get = a.get(id); get.onsuccess = () => { if (get.result) a.put({ ...get.result, name }); }; });
export const dropVersions = (ids) => tx('readwrite', (a, f) => { ids.forEach((id) => { a.delete(id); f.delete(id); }); });
/** A project was deleted: its versions go with it. */
export const dropVersionsOf = async (project) => { const ids = (await listVersions(project)).map(v => v.id); if (ids.length) await dropVersions(ids); };
/** The versions with their fonts, the oldest first: for a file that holds the whole project. */
export const wholeVersions = async (project) => { const out = []; for (const v of (await listVersions(project)).reverse()) { const bytes = await loadVersion(v.id); if (bytes) out.push({ name: v.name, at: v.at, auto: v.auto, glyphs: v.glyphs, bytes }); } return out; };
/** A copy of the project has the same versions. */
export const copyVersions = async (from, to) => addVersions(to, await wholeVersions(from));
/** Those of a file that the project does not have yet. One with the same font is the same version, whatever it is called by now. */
export const addMissing = async (project, list) => {
  const here = await listVersions(project); const has = new Set(here.map(v => `${v.at}|${v.name}`)); const missing = [];
  for (const v of list) {
    if (has.has(`${v.at}|${v.name}`)) continue; let same = false;
    for (const h of here) if (h.size === v.bytes.byteLength && sameBytes(await loadVersion(h.id), v.bytes)) { same = true; break; }
    if (!same) missing.push(v);
  }
  return addVersions(project, missing);
};
/** Which ones give way before one more is kept: only those the Studio kept itself. Null when there is no room without deleting one of the person's. */
export const roomFor = (list, most = MAX_FONT_VERSIONS) => { const over = list.length + 1 - most; if (over <= 0) return []; const own = list.filter(v => v.auto).sort((x, y) => x.at - y.at); return own.length < over ? null : own.slice(0, over).map(v => v.id); };
