// "Save to a file" in the desktop app: the same file again and again, through the app instead of the browser's own way (which the window refuses).
//   can() · choose(name) → a place or null · nameOf(place) · allow(place) · stamp(place) → { size, modified } or null · write(place, blob) → its new stamp
// A place is { id, name }: the number the app knows the chosen file by, also after a new start.
import { desktop, sendBlob } from './desktop';

export const ownFileWriter = {
  can: () => !!desktop(),
  choose: (name) => desktop().files.choose(name),
  nameOf: (place) => place.name,
  allow: async () => true, // (it was chosen in a dialog, or opened by a double click)
  stamp: async (place) => { try { return await desktop().files.stamp(place.id); } catch (err) { if (err?.name === 'NotFoundError') return null; throw err; } },
  write: (place, blob) => sendBlob(() => desktop().files.begin(place.id), blob),
};
