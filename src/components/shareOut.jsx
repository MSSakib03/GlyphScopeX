// A file that was just made goes to the share sheet, with what has to be said on the way (utils/shareFile.js).

import React from 'react';
import toast from 'react-hot-toast';
import { saveAs } from 'file-saver';
import { shareFile } from '../utils/shareFile';

const ID = 'share-file';
/**
 * What can't be handed on is downloaded, so the person has the file either way.
 * @param onDone  the file left the app, now or after one more press
 * @returns {Promise<string>}  as shareFile gives it
 */
export const shareOut = async ({ blob, fileName }, { again = false, onDone = null } = {}) => {
  const how = await shareFile(blob, fileName, { again });
  if (how === 'press') toast((tt) => <span className="flex items-center gap-3 min-w-0"><span className="min-w-0 [overflow-wrap:anywhere]">{fileName} is ready.</span><button type="button" className="shrink-0 min-h-10 px-2 font-semibold text-brand-600 dark:text-brand-400 hover:underline" onClick={() => { toast.dismiss(tt.id); shareOut({ blob, fileName }, { again: true, onDone }); }}>Share it now</button></span>, { id: ID, duration: 60000 });
  else if (how === 'refused') { saveAs(blob, fileName); toast('This browser does not share files of this kind, so it was downloaded instead.', { id: ID, duration: 7000 }); }
  if (how === 'shared' || how === 'refused') await onDone?.();
  return how;
};
