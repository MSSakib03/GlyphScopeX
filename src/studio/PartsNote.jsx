// What "Add accented letters from parts" did, as a line that stays under the view until it is closed: the letters that were
// built and those that were not, with what each of these waits for. Every letter opens when it is pressed.

import React, { useMemo, useState } from 'react';
import { ChevronDown, X } from 'lucide-react';
import { cn } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { hasInk } from '../fontlab/engine/project';
import { byReason } from './partsReasons';

const MOST = 60; // letters shown of a long list
const shown = (cp) => { const c = String.fromCodePoint(cp); return /\p{M}/u.test(c) ? `◌${c}` : c; };

const Letters = ({ list, onOpen }) => {
  const t = useT(); const [all, setAll] = useState(false); const some = all ? list : list.slice(0, MOST);
  const cls = 'min-w-6 min-h-6 px-1 rounded text-sm text-brand-700 dark:text-brand-300 hover:bg-gray-100 dark:hover:bg-gray-800';
  return <>{some.map(x => (x.gid === undefined ? <span key={x.cp} className="px-1 text-sm">{shown(x.cp)}</span> : <button key={x.cp} type="button" aria-label={t('Open {letter}', { letter: shown(x.cp) })} onClick={() => onOpen(x.gid)} className={cls}>{shown(x.cp)}</button>))}{list.length > some.length && <button type="button" onClick={() => setAll(true)} className="px-1 min-h-6 text-xs text-brand-700 dark:text-brand-300 hover:underline">{t('{n} more', { n: list.length - some.length })}</button>}</>;
};

/** note: { made: [{ cp, gid }], waits: [{ cp, gid, lacks, why }] }; small: a phone with a letter open (the line starts folded there). */
const PartsNote = ({ note, project, small = false, onOpen, onClose }) => {
  const t = useT(); const [open, setOpen] = useState(null); const on = open ?? !small;
  const waits = useMemo(() => note.waits.filter(w => w.gid === undefined || (project.glyphs[w.gid] && !hasInk(project, project.glyphs[w.gid]))), [note, project]); const groups = useMemo(() => byReason(waits), [waits]);
  const made = note.made.filter(x => project.glyphs[x.gid] && !project.glyphs[x.gid].removed);
  return (
    <section data-parts-note aria-label={t('Accented letters from parts')} className="touch-40 shrink-0 border-t border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-xs text-gray-700 dark:text-gray-200">
      <div className="flex items-center gap-2 px-3 py-1">
        <button type="button" aria-expanded={on} onClick={() => setOpen(!on)} className="flex-1 min-w-0 min-h-7 flex items-center gap-1.5 text-left"><ChevronDown size={14} className={cn('shrink-0 transition-transform', !on && '-rotate-90')} /><span role="status" className="truncate">{t('Accented letters: {n} built', { n: made.length })}{waits.length > 0 && t(', {n} not built', { n: waits.length })}</span></button>
        <button type="button" aria-label={t('Close')} onClick={onClose} className="w-8 h-8 shrink-0 flex items-center justify-center rounded text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800"><X size={14} /></button>
      </div>
      {on && (
        <div className="px-3 pb-2 max-h-32 overflow-y-auto custom-scrollbar space-y-1">
          {made.length > 0 && <div className="flex flex-wrap items-center gap-x-0.5"><span className="mr-1 font-medium">{t('Built')}</span><Letters list={made} onOpen={onOpen} /></div>}
          {groups.map(g => (
            <div key={g.why || g.lacks.map(l => l.cp).join()} className="flex flex-wrap items-center gap-x-0.5"><span className="mr-1 font-medium">{t('Not built')}</span><Letters list={g.letters} onOpen={onOpen} />
              <span className="ml-1 text-gray-600 dark:text-gray-300">{g.why ? t(g.why) : g.lacks.map((l, i) => <React.Fragment key={l.cp}>{i > 0 && ', '}{l.gid === undefined ? t('{part} is not in the font', { part: shown(l.cp) }) : <button type="button" onClick={() => onOpen(l.gid)} className="min-h-6 text-brand-700 dark:text-brand-300 hover:underline">{t('draw {part} first', { part: shown(l.cp) })}</button>}</React.Fragment>)}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};

export default PartsNote;
