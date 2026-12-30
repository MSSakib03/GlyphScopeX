// What changed in the font since a file was last made of it (engine/sinceExport.js): in the Export window, and by itself from the File menu.

import React, { useState } from 'react';
import { FilePenLine, History, X } from 'lucide-react';
import { Button, DialogPanel } from '../components/UIComponents';
import { cn } from '../utils/utils';
import { lastExport, sinceExport } from '../fontlab/engine/sinceExport';
import { changeGroups, changeLine, logEntry, some, withLogEntry } from './exportWords';
import { useWorked } from './useWorked';
import { useEscape } from './toolHelpers';
import { dialogBody, dialogFit } from './styles';

const when = (at) => { try { return new Date(at).toLocaleString([], { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch { return ''; } };
const link = 'underline font-medium text-brand-700 dark:text-brand-300 [@media(pointer:coarse)]:min-h-10';

const wordsSince = function* (p, note) { return changeGroups(p, yield* sinceExport(p, note)); };

/** `apply` writes the words in the font log; `whole`: every kind of change is listed at once. Nothing is shown of a font that was never exported. */
export const SinceExport = ({ project, apply, whole = false }) => {
  const note = lastExport(project); const [open, setOpen] = useState(whole); const [logged, setLogged] = useState(null);
  const [groups, ready] = useWorked(() => (note ? wordsSince(project, note) : null), [project, note]);
  if (!note) return null;
  const from = `${note.file || 'the last export'} (${when(note.at)})`;
  if (!groups) return <div data-since="busy" className="text-gray-600 dark:text-gray-400">Looking for what changed since {from}…</div>;
  if (!groups.length) return <div data-since="same" className="text-gray-600 dark:text-gray-400">Nothing has changed since {from}.</div>;
  const entry = logEntry(project, groups); const written = logged === entry;
  return (
    <div data-since="changed" className="text-gray-700 dark:text-gray-300 min-w-0">
      <p className="[overflow-wrap:anywhere]">Since {from}: {changeLine(groups)}.{!whole && <>{' '}<button type="button" aria-expanded={open} className={link} onClick={() => setOpen(o => !o)}>{open ? 'Show less' : 'Show which'}</button></>}</p>
      {open && <dl aria-label="What changed" className="mt-1.5 max-h-60 overflow-y-auto custom-scrollbar space-y-1 rounded-md bg-gray-50 dark:bg-gray-950 px-2.5 py-2">
        {groups.map(g => <div key={g.id} data-group={g.id}><dt className="inline font-medium text-gray-900 dark:text-white">{g.label}{g.list.length ? ': ' : ''}</dt><dd className="inline [overflow-wrap:anywhere]">{some(g.list, 200)}</dd></div>)}
      </dl>}
      {(open || written) && <button type="button" disabled={!ready || written} className={cn(!written && link, 'mt-1.5 inline-flex items-center gap-1.5')} onClick={() => { if (apply(p => withLogEntry(p, entry), 'Wrote the changes in the font log')) setLogged(entry); }}><FilePenLine size={13} /> {written ? 'Written in the font log (Info › Notes)' : 'Write this in the font log'}</button>}
    </div>
  );
};

/** The same in a window of its own. */
const SinceExportDialog = ({ project, apply, onClose }) => {
  useEscape(onClose);
  return (
    <div className="fixed inset-0 z-[70] bg-gray-950/40 flex items-start justify-center pt-[9vh] px-3" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <DialogPanel role="dialog" aria-modal="true" aria-label="Changed since the last export" className={cn(dialogFit, 'touch-40 w-full max-w-lg rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 shadow-2xl overflow-hidden')}>
        <div className="shrink-0 flex items-center gap-2 pl-4 pr-2 h-12 border-b border-gray-100 dark:border-gray-800"><History size={16} className="text-brand-600 dark:text-brand-400" /><h2 className="flex-1 text-sm font-semibold text-gray-900 dark:text-white">Changed since the last export</h2><button type="button" onClick={onClose} aria-label="Close" className="p-1 rounded text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"><X size={16} /></button></div>
        <div className={cn(dialogBody, 'p-4 text-sm')}><SinceExport project={project} apply={apply} whole /></div>
        <div className="shrink-0 flex justify-end px-4 py-3 border-t border-gray-100 dark:border-gray-800"><Button onClick={onClose}>Close</Button></div>
      </DialogPanel>
    </div>
  );
};
export default SinceExportDialog;
