// "Save to a file": the project goes into one .gsx file of the person's own, the same one each time. The store of the browser stays the main place.

import { fileWriter } from '../utils/fileWriter';
import { keepPlace, placeOf } from '../fontlab/placeStore';
import { gsxName, gsxOf } from './gsxFile';

/** Why the file could not be written, in words. */
export const writeFault = (err) => ({
  QuotaExceededError: 'there is no room left on that disk', NotAllowedError: 'the computer does not allow writing there', SecurityError: 'the browser does not allow writing there',
  NoModificationAllowedError: 'another program or tab is using the file', InvalidStateError: 'another program or tab is using the file', NotFoundError: 'its folder is no longer there',
}[err?.name] || err?.message || String(err));
const late = (err) => err?.name === 'SecurityError' && /gesture|activation/i.test(err.message || '');

let running = false;
/**
 * Save the project into its file; the first time, or with `other`, the person chooses one.
 * @param sure  (name) => Promise<boolean>: the file was changed by something else since; write over it?
 * @returns {Promise<{ state: 'saved'|'none'|'refused'|'kept'|'gone'|'press'|'failed'|'busy', name?, at?, why?, made? }>}
 *   'none': no file was chosen; 'refused': the person did not allow it; 'kept': the changed file was left as it is; 'gone': the file is no longer there;
 *   'press': the browser wants one more press (`made` is the finished file, to give back then)
 */
export const saveToOwnFile = async (doc, { other = false, sure = async () => true, made = null } = {}) => {
  if (running) return { state: 'busy' }; running = true;
  const w = fileWriter(); const key = `file:${doc.id}`; let name = ''; let file = made;
  try {
    const had = other ? null : await placeOf(key).catch(() => null); let place = had?.place;
    if (place) {
      name = w.nameOf(place);
      if (!(await w.allow(place))) return { state: 'refused', name };
      const now = await w.stamp(place); if (!now) return { state: 'gone', name };
      if (had.stamp && (now.size !== had.stamp.size || now.modified !== had.stamp.modified) && !(await sure(name))) return { state: 'kept', name };
      file ||= await gsxOf(doc);
    } else {
      // (choosing a file that is there empties it at once in some browsers, so what goes in must be ready before)
      file ||= await gsxOf(doc); place = await w.choose(gsxName(doc)); if (!place) return { state: 'none' }; name = w.nameOf(place);
    }
    const stamp = await w.write(place, file.blob); const at = Date.now();
    await keepPlace({ key, place, name, stamp, at }).catch(err => console.error(err)); // (it is saved all the same; next time the file is asked for again)
    return { state: 'saved', name, at };
  } catch (err) {
    if (late(err)) return { state: 'press', name, made: file };
    console.error(err); return { state: 'failed', name, why: writeFault(err) };
  } finally { running = false; }
};
/** The file a project is saved to, or null: { name, at }. */
export const ownFileOf = async (id) => { const rec = fileWriter().can() ? await placeOf(`file:${id}`).catch(() => null) : null; return rec ? { name: rec.name, at: rec.at } : null; };
