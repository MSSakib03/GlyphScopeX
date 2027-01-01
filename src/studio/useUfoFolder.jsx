// The project as a UFO in a folder of the person's own (folderSync.js), for Git: chosen once, brought up to date with a press.

import React, { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { folderWriter } from '../utils/folderWriter';
import { plural } from '../utils/utils';
import { keepPlace, placeOf } from '../fontlab/placeStore';
import { ask } from './ask';
import { writeFault } from './ownFile';
import { markOf, sawPlace, wrotePlace } from './lastWritten';

const ID = 'ufo-folder'; let running = false;
const some = (list) => `${list.slice(0, 3).join(', ')}${list.length > 3 ? ` and ${list.length - 3} more` : ''}`;
const sure = ({ changed, elsewhere, gone }) => { toast.dismiss(ID); return ask({
  title: 'Write over what is in the folder?',
  text: [changed.length && `${plural(changed.length, 'file')} ${changed.length === 1 ? 'was' : 'were'} changed by something else since: ${some(changed)}.`, elsewhere && 'The folder was last written from another project, tab or device, or came with Git.', gone && `${plural(gone.length, 'file')} that this project does not have would be taken away: ${some(gone)}.`, 'What the project here does not have would go from these files. To take it in first, open the .ufo as a project.'].filter(Boolean).join(' '),
  yes: 'Write over it', no: 'Leave it', danger: true,
}); };

/** @returns the kept record, or null when nothing was written */
const writeFolder = async (doc, other) => {
  if (running) return null; running = true; const w = folderWriter(); const key = `folder:${doc.id}`; let name = '';
  try {
    const had = other ? null : await placeOf(key).catch(() => null);
    const place = had?.place || await w.choose(); if (!place) return null; name = w.nameOf(place);
    if (!(await w.allow(place))) { toast.error(`Nothing was written: the browser was not given leave to write in “${name}”.`, { id: ID, duration: 8000 }); return null; }
    toast.loading('Making the UFO…', { id: ID });
    const [{ ufoFiles }, { syncFolder }, { masterFont }] = await Promise.all([import('../fontlab/labExport'), import('./folderSync'), import('./masterTools')]); const { files, notes } = await ufoFiles(doc.project, masterFont);
    let shown = 0; const onStep = (k, all) => { if (Date.now() - shown > 200) { shown = Date.now(); toast.loading(`“${name}”: ${k.toLocaleString()} of ${all.toLocaleString()} files`, { id: ID }); } };
    const res = await syncFolder(files, { w, place, last: other ? null : markOf(key, had?.list), sure, onStep, onList: list => { wrotePlace(key, list); return keepPlace({ key, place, name, list, at: Date.now() }).catch(err => console.error(err)); } });
    if (res.state === 'kept') { toast.dismiss(ID); return null; }
    if (res.state === 'taken') { toast.error(`Nothing was written: “${name}” has files of the same name that GlyphScopeX did not write (${some(res.files)}). Choose an empty folder, or move them away.`, { id: ID, duration: 12000 }); return null; }
    wrotePlace(key, res.list); const rec = { key, place, name, list: res.list, at: Date.now() }; await keepPlace(rec).catch(err => console.error(err)); // (the folder is written all the same)
    const words = res.written || res.removed ? [res.written && `${plural(res.written, 'file')} written`, res.removed && `${plural(res.removed, 'file')} taken away`, res.same && `${res.same.toLocaleString()} as they were`].filter(Boolean).join(', ') : 'everything was up to date';
    const more = [res.left.length && `${plural(res.left.length, 'old file')} changed by something else ${res.left.length === 1 ? 'was' : 'were'} left: ${some(res.left)}.`, ...notes].filter(Boolean).join(' ');
    toast.success(`“${name}”: ${words}.${more ? ` ${more}` : ''}`, { id: ID, duration: more ? 10000 : 5000 }); return rec;
  } catch (err) {
    console.error(err); if (err?.name === 'NotFoundError') toast.error(`“${name}” is no longer where it was. Choose the folder again: Export › For other font apps.`, { id: ID, duration: 10000 });
    else toast.error(`The folder could not be brought up to date: ${writeFault(err)}. Press again to go on.`, { id: ID, duration: 10000 }); return null;
  } finally { running = false; }
};

/** @returns {{ can: boolean, folder: { name, at }|null, write: (doc, other?: boolean) => Promise<boolean> }} */
export const useUfoFolder = (id) => {
  const can = folderWriter().can(); const [rec, setRec] = useState(null); const key = `folder:${id}`;
  useEffect(() => { let off = false; if (can) placeOf(key).then((r) => { if (off) return; sawPlace(key, r?.list); setRec(r || null); }).catch(() => {}); return () => { off = true; }; }, [key, can]);
  const write = useCallback(async (doc, other = false) => { const r = await writeFolder(doc, other); if (r) setRec(r); return !!r; }, []);
  return { can, folder: rec?.key === key ? rec : null, write };
};
