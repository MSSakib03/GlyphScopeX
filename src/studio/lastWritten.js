// What this tab knows of the files and folders a project is written to: a mark for each (a file's size and time, a print of the folder's list) as it was
// when the project was opened here or last written from here. Another tab that saves the same project keeps its own mark in the store; without this one,
// a tab that is behind would write its older state over that without a word.

const marks = new Map();
/** The project is open here and this is where it was last written to (`mark` undefined: nowhere yet). What this tab knows already stands. */
export const sawPlace = (key, mark) => { if (!marks.has(key)) marks.set(key, mark ?? null); };
export const wrotePlace = (key, mark) => { marks.set(key, mark); };
const ears = new Map(); // key → those who show where it is written to
/** The project was tied to this file as it stands now, or to none (`mark` null), from outside the editor: a file opened by a double click (tieToFile.js). */
export const tiedPlace = (key, mark) => { marks.set(key, mark); ears.get(key)?.forEach(fn => fn()); };
export const hearTied = (key, fn) => { if (!ears.has(key)) ears.set(key, new Set()); ears.get(key).add(fn); return () => { ears.get(key)?.delete(fn); }; };
/** The mark to go by: this tab's own, or else the one that was kept. */
export const markOf = (key, kept) => (marks.has(key) ? marks.get(key) : kept ?? null);
