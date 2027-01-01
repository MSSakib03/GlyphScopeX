// The desktop app's ways to write into a file (utils/fileWriter.js) and a folder (utils/folderWriter.js) of the person's own, in the place of the browser's,
// which its window refuses. A place is { id, name }: the number the app knows it by, also after a new start.
import { setFileWriter } from '../utils/fileWriter';
import { safePath, setFolderWriter } from '../utils/folderWriter';
import { desktop, sendBlob } from './desktop';

const shared = { can: () => !!desktop(), nameOf: (place) => place.name, allow: async () => true }; // (it was chosen in a dialog, or opened by a double click)
const checked = (path) => { if (!safePath(path)) throw new Error(`“${path}” can’t be the name of a file here`); return path; };

export const ownFileWriter = {
  ...shared,
  choose: (name) => desktop().files.choose(name),
  stamp: async (place) => { try { return await desktop().files.stamp(place.id); } catch (err) { if (err?.name === 'NotFoundError') return null; throw err; } },
  write: (place, blob) => sendBlob(() => desktop().files.begin(place.id), blob),
};
export const ownFolderWriter = {
  ...shared,
  choose: () => desktop().folder.choose(),
  read: async (place, path) => desktop().folder.read(place.id, checked(path)),
  write: async (place, path, bytes) => { await desktop().folder.write(place.id, checked(path), bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)); },
  remove: async (place, path) => { await desktop().folder.remove(place.id, checked(path)); },
};
/** In the desktop app both stand from the start (main.jsx). */
export const startWriters = () => { if (!desktop()) return; setFileWriter(ownFileWriter); setFolderWriter(ownFolderWriter); };
