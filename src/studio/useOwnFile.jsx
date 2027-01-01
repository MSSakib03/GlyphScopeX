// The project's own file (ownFile.js) for the editor: its name for the menu, and saving with what has to be said.

import React, { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { fileWriter } from '../utils/fileWriter';
import { ask } from './ask';
import { hearTied } from './lastWritten';
import { ownFileOf, saveToOwnFile } from './ownFile';

const ID = 'own-file';
const SAFE = 'The project itself is still on this device.';
/** Save, and say how it went. `onSaved({ id, name, at })`. */
const saveTold = async (doc, { other = false, made = null, onSaved }) => {
  toast.loading('Saving to the file…', { id: ID });
  const sure = (name) => { toast.dismiss(ID); return ask({ title: `Write over “${name}”?`, text: 'It was changed by another app, in another tab or on another device since it was last saved from here. What it holds now would be lost.', yes: 'Write over it', no: 'Leave it', danger: true }); };
  const res = await saveToOwnFile(doc, { other, sure, made }); const q = `“${res.name}”`;
  if (res.state === 'saved') { onSaved({ id: doc.id, name: res.name, at: res.at }); toast.success(`Saved to ${q}.`, { id: ID }); return; }
  if (res.state === 'none' || res.state === 'kept') { toast.dismiss(ID); return; }
  if (res.state === 'busy') return;
  if (res.state === 'press') { toast((tt) => <span className="flex items-center gap-3">The project is ready to be saved.<button type="button" className="min-h-10 px-2 font-semibold text-brand-600 dark:text-brand-400 hover:underline" onClick={() => { toast.dismiss(tt.id); saveTold(doc, { other, made: res.made, onSaved }); }}>Save it now</button></span>, { id: ID, duration: 60000 }); return; }
  toast.error({
    refused: `${q} was not saved: the browser was not given leave to write in it. ${SAFE}`,
    gone: `${q} is no longer where it was. ${SAFE} File › Save to another file writes a new one.`,
    failed: `${res.name ? `${q} was not saved` : 'The file was not saved'}: ${res.why}. ${SAFE}`,
  }[res.state], { id: ID, duration: 10000 });
};

/** @returns {{ can: boolean, file: { name, at }|null, save: (docRef's doc, other?: boolean) => Promise<void> }} */
export const useOwnFile = (id) => {
  const can = fileWriter().can(); const [file, setFile] = useState(null); // { id, name, at }
  useEffect(() => { let off = false; const look = () => ownFileOf(id).then((f) => { if (!off) setFile(f && { id, ...f }); }); if (can) look(); const deaf = hearTied(`file:${id}`, look); return () => { off = true; deaf(); }; }, [id, can]);
  const save = useCallback((doc, other = false) => saveTold(doc, { other, onSaved: setFile }), []);
  return { can, file: file?.id === id ? file : null, save };
};
