// A project that came from a file of one's own by a double click (the desktop app) is saved back into that file (ownFile.js), but only when all of the file
// came in. What could not be read of it stands in the file still, and nowhere else: then the first saving asks where to.
import { dropPlaces, keepPlace } from '../fontlab/placeStore';
import { addMissing } from '../fontlab/versionStore';
import { tiedPlace } from './lastWritten';

const isWhole = ({ project, lostVersions, lostOriginal }) => !lostVersions && !lostOriginal && !project.damaged?.length && !project.unreadable?.length;
/**
 * @param f    the file, with `place` and `stamp` from the desktop app
 * @param got  what readGsxFile (gsxFile.js) read of it; versions among it that the project here does not have are kept with it first
 * @returns {Promise<{ tied: boolean, versions: boolean }>}  `versions`: all kept versions of the file are here
 */
export const tieToFile = async (id, f, got) => {
  let versions = true; if (got.versions.length) try { await addMissing(id, got.versions); } catch (err) { console.error(err); versions = false; }
  if (!f.place || !versions || !isWhole(got)) return { tied: false, versions };
  try { await keepPlace({ key: `file:${id}`, place: f.place, name: f.name, stamp: f.stamp, at: f.lastModified }); tiedPlace(`file:${id}`, f.stamp); return { tied: true, versions }; } catch (err) { console.error(err); return { tied: false, versions }; }
};
/** The file is no longer the one the project is saved to. */
export const untie = async (id) => { await dropPlaces(id).catch(err => console.error(err)); tiedPlace(`file:${id}`, null); };
