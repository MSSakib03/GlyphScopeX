// The offer of the tour, once, on the start page of the Studio: it begins when a font is open.

import React, { useEffect, useState } from 'react';
import { Compass, X } from 'lucide-react';
import { Button } from '../components/UIComponents';
import { useT } from '../fontlab/i18n';
import { noteDone, noteOffer, tourLater, tourOffered, tourWaits } from './tour';

const TourOffer = () => {
  const t = useT(); const [state, setState] = useState(() => (typeof window === 'undefined' ? 'off' : tourWaits(window.localStorage) ? 'later' : tourOffered(window.localStorage) ? 'offer' : 'off')); const shown = state !== 'off';
  useEffect(() => { if (shown) noteOffer(window.localStorage); }, [shown]);
  if (!shown) return null;
  return (
    <div data-tour="offer" role="region" aria-label={t('Tour of the Studio')} className="flex items-center gap-2 sm:gap-3 p-2 sm:p-3 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900">
      <Compass size={18} aria-hidden="true" className="shrink-0 ml-1 text-brand-600 dark:text-brand-300" />
      <p role="status" className="flex-1 min-w-0 text-sm text-gray-700 dark:text-gray-200">{state === 'later' ? t('The tour begins as soon as a font is open.') : <><b className="font-semibold text-gray-900 dark:text-white">{t('New here?')}</b> <span className="max-sm:hidden">{t('A short tour shows where things are, once a font is open.')}</span><span className="sm:hidden">{t('A short tour.')}</span></>}</p>
      {state === 'offer' && <Button size="sm" variant="secondary" onClick={() => { tourLater(window.localStorage); setState('later'); }} className="[@media(pointer:coarse)]:h-10">{t('Show me')}</Button>}
      {state === 'offer' && <button type="button" aria-label={t('No tour: Help has it whenever you want')} title={t('No tour: Help has it whenever you want')} onClick={() => { noteDone(window.localStorage, 'declined'); setState('off'); }} className="w-8 h-8 [@media(pointer:coarse)]:w-10 [@media(pointer:coarse)]:h-10 shrink-0 flex items-center justify-center rounded-lg text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800"><X size={15} /></button>}
    </div>
  );
};
export default TourOffer;
