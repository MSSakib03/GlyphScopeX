// "Learn from my letters": what the hand did in the letters drawn so far (learnHand.js) as numbers for the font, each with
// a tick and to be changed; one press takes over the ticked ones, one Undo gives the old ones back.

import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cn } from '../utils/utils';
import { Button, DialogPanel } from '../components/UIComponents';
import { useT } from '../fontlab/i18n';
import { useEscape } from './toolHelpers';
import { dialogBody, dialogFit } from './styles';
import NumberField from './NumberField';
import { learnHand, takeHand } from '../fontlab/engine/learnHand';

const SAYS = {
  slant: ['Slant', 'Degrees to the right. New italic angle of the font; the headline and marks go by it.'], weight: ['Weight', 'The width your brush begins with from now on.'],
  xHeight: ['x-height', 'The top of the small letters.'], capHeight: ['Capital height', 'The top of the capitals.'], headline: ['Headline', 'Where the headline runs, and how thick it is.'],
};

const LearnHand = ({ project, apply, brush, onBrush, onClose }) => {
  const t = useT(); const found = useMemo(() => learnHand(project, brush), [project, brush]); const [own, setOwn] = useState({}); const [off, setOff] = useState({}); useEscape(onClose);
  const rows = found.map(f => ({ ...f, value: own[f.key] ?? f.value })); const taken = rows.filter(f => !off[f.key] && f.value !== f.now);
  const take = () => {
    const v = Object.fromEntries(taken.map(f => [f.key, f.value])); const head = taken.find(f => f.key === 'headline'); if (head) v.headThick = head.thick;
    if (v.weight) onBrush(v.weight); if (taken.some(f => f.key !== 'weight')) apply(p => takeHand(p, v), 'Took the numbers of your hand'); onClose();
  };
  return createPortal(
    <div className="fixed inset-0 z-[70] bg-gray-950/40 flex items-start justify-center pt-[8vh] max-sm:pt-0 max-sm:items-end px-3 max-sm:px-0" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <DialogPanel role="dialog" aria-modal="true" aria-label={t('Learn from my letters')} className={cn(dialogFit, 'w-full max-w-lg rounded-xl max-sm:rounded-b-none bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 shadow-2xl')}>
      <div className="px-4 h-12 flex items-center gap-2 border-b border-gray-200 dark:border-gray-800 shrink-0"><h2 className="flex-1 text-sm font-semibold text-gray-900 dark:text-white">{t('Learn from my letters')}</h2><button type="button" onClick={onClose} aria-label={t('Close')} className="w-8 h-8 max-md:w-10 max-md:h-10 flex items-center justify-center rounded-md text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800"><X size={16} /></button></div>
      <div className={cn(dialogBody, 'p-4')} data-learn>
        <p className="text-xs text-gray-600 dark:text-gray-300 mb-3">{t(rows.length ? 'What your drawings keep to. Tick what the font should go by; a number can be changed first. The letters themselves stay as they are.' : 'Nothing to learn from yet. Write a few letters with the Brush, best some with upright strokes, and come back.')}</p>
        {rows.map(f => (
          <div key={f.key} data-learnt={f.key} className="flex items-center gap-3 min-h-14 py-1.5 border-t border-gray-100 dark:border-gray-800">
            <label className="flex-1 min-w-0 flex items-start gap-2.5 cursor-pointer"><input type="checkbox" checked={!off[f.key] && f.value !== f.now} disabled={f.value === f.now} onChange={(e) => setOff(o => ({ ...o, [f.key]: !e.target.checked }))} className="mt-0.5 w-4 h-4 accent-brand-600" />
              <span className="min-w-0"><span className="block text-sm text-gray-800 dark:text-gray-100">{t(SAYS[f.key][0])}</span><span className="block text-xs text-gray-500 dark:text-gray-400">{t(SAYS[f.key][1])} {f.count ? t(f.of === 'stroke' ? 'Read from {n} strokes.' : f.count === 1 ? 'Read from one letter.' : 'Read from {n} letters.', { n: f.count }) : ''}</span></span></label>
            <span className="shrink-0 text-right"><NumberField ariaLabel={t(SAYS[f.key][0])} value={f.value} round={f.key !== 'slant'} step={f.key === 'slant' ? 0.5 : 1} min={f.key === 'slant' ? -45 : 1} max={f.key === 'slant' ? 45 : project.upm * 3} onChange={v => setOwn(o => ({ ...o, [f.key]: v }))} inputClassName="w-20" /><span className="block mt-0.5 text-[11px] text-gray-500 dark:text-gray-400">{f.value === f.now ? t('as it is') : f.now === null ? t('not set yet') : t('now {n}', { n: f.now })}</span></span>
          </div>
        ))}
      </div>
      <div className="px-4 py-3 flex justify-end gap-2 border-t border-gray-200 dark:border-gray-800 shrink-0"><Button variant="outline" onClick={onClose}>{t(rows.length ? 'Cancel' : 'Close')}</Button>{rows.length > 0 && <Button data-learn-take disabled={!taken.length} onClick={take}>{t('Use for this font')}</Button>}</div>
    </DialogPanel>
    </div>, document.body);
};
export default LearnHand;
