// Files in a folder the person chose. Like fileWriter.js, everything goes through one narrow interface that another writer can take over:
//   can(), choose(), nameOf(place), allow(place)   as there
//   read(place, path)          the file's bytes, or null when it is not there
//   write(place, path, bytes)  the whole file, all of it or nothing; folders on the way are made
//   remove(place, path)        one file. What is not there is no fault
// A path has / between its parts and stays inside the folder (`safePath`).

/** Whether a path stays in the folder it is meant for, and out of what Git keeps for itself. */
export const safePath = (path) => typeof path === 'string' && path.length > 0 && !/[\\:*?"<>|]/.test(path) && ![...path].some(c => c < ' ') && path.split('/').every(p => p && p !== '.' && p !== '..' && !/^\.git$/i.test(p));

const folderOf = async (place, path, create) => { let at = place; for (const part of path.split('/').slice(0, -1)) at = await at.getDirectoryHandle(part, { create }); return at; };
const nameIn = (path) => path.slice(path.lastIndexOf('/') + 1);
const checked = (path) => { if (!safePath(path)) throw new Error(`“${path}” can’t be the name of a file here`); return path; };

const browserFolder = {
  // (the desktop app's window refuses this way of writing: main.js)
  can: () => typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function' && !/Electron/i.test(navigator.userAgent || ''),
  choose: async () => { try { return await window.showDirectoryPicker({ id: 'ufo', mode: 'readwrite' }); } catch (err) { if (err?.name === 'AbortError') return null; throw err; } },
  nameOf: (place) => place.name,
  allow: async (place) => { const how = { mode: 'readwrite' }; return (await place.queryPermission?.(how) ?? 'granted') === 'granted' || await place.requestPermission(how) === 'granted'; },
  read: async (place, path) => {
    checked(path);
    try { return new Uint8Array(await (await (await (await folderOf(place, path, false)).getFileHandle(nameIn(path))).getFile()).arrayBuffer()); } catch (err) { if (err?.name === 'NotFoundError') return null; throw err; }
  },
  write: async (place, path, bytes) => {
    const out = await (await (await folderOf(place, checked(path), true)).getFileHandle(nameIn(path), { create: true })).createWritable();
    try { await out.write(bytes); } catch (err) { try { await out.abort(); } catch { /* it is given up either way */ } throw err; }
    await out.close();
  },
  remove: async (place, path) => { checked(path); try { await (await folderOf(place, path, false)).removeEntry(nameIn(path)); } catch (err) { if (err?.name !== 'NotFoundError') throw err; } },
};
let writer = browserFolder;
export const folderWriter = () => writer;
/** Put another writer in its place; without one the browser's is back. */
export const setFolderWriter = (w) => { writer = w || browserFolder; };
