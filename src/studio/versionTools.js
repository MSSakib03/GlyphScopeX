// Keeping the open font as a version, what it was before it goes back to one, and a version opened to be looked at.

import toast from 'react-hot-toast';
import { compiling, openProject } from '../fontlab/engine/project';
import { breather, inPieces } from '../fontlab/engine/pieces';
import { MAX_FONT_VERSIONS, addVersions, dropVersions, listVersions, loadVersion, roomFor } from '../fontlab/versionStore';
import { parseCff, saveFault } from './useProjectDoc';

/** Keep the project as a version. Null when there is no room for one more. */
export const keepNow = async (doc, project, name, { auto = false } = {}) => {
  const room = roomFor(await listVersions(doc.id)); if (!room) return null;
  const bytes = await inPieces(compiling(project, { forStorage: true })); const [made] = await addVersions(doc.id, [{ name, at: Date.now(), auto, glyphs: project.glyphs.filter(g => !g.removed).length, bytes }]);
  if (room.length) await dropVersions(room); return made;
};

/** Keep what the font was before it goes back to the version `name`. It never fails: a full device keeps nobody from going back, as Undo has it too. @returns null, or why it is in Undo only */
export const keepBefore = async (doc, project, name) => {
  try { return await keepNow(doc, project, `Before “${name}” was put back`, { auto: true }) ? null : `${MAX_FONT_VERSIONS} versions are kept already`; } catch (err) { console.error(err); return saveFault(err); }
};

/** A kept version as a project. What of it is damaged is said, as going back would leave it out. */
export const openVersion = async (id, opened) => {
  const bytes = await loadVersion(id); if (!bytes) throw new Error('this version is no longer on this device');
  const { damaged, ...p } = await openProject(bytes, { parseCff, pause: breather() });
  if (damaged?.length) toast.error(`This version is damaged on this device. Lost: ${damaged.join(', ')}. The rest can be looked at and put back.`, { id: 'font-versions', duration: 12000 });
  return opened ? { ...p, opened: true } : p;
};
