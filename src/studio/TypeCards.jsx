// The types of a script as cards that show a word in each (W1): the common ones first, the rest under "More types", in groups.

import React, { useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { TYPE_GROUPS, typesFor } from '../fontlab/engine/fontTypes';
import { useTypeCards } from './typePictures';
import TypePicture from './TypePicture';

const Card = ({ type, script, picture, on, onPick, onSeen }) => {
  const t = useT(); const side = script === 'Mong'; // (Mongolian runs downwards: the word is turned upright)
  return (
    <button type="button" role="radio" aria-checked={on} data-type={type.id} onClick={() => onPick(type.id)} onPointerEnter={onSeen} onFocus={onSeen} className={cn('relative flex flex-col rounded-2xl border-2 p-3 text-left min-h-[7.5rem] transition-colors', on ? 'border-brand-500 bg-brand-50/70 dark:bg-brand-950/50' : 'border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 hover:border-brand-300')}>
      {on && <Check size={14} className="absolute top-2 right-2 text-brand-600 dark:text-brand-400" aria-hidden="true" />}
      <span className="flex h-12 items-center text-gray-950 dark:text-gray-50">{picture ? <TypePicture picture={picture} side={side} className="h-full w-full" /> : <span className="truncate text-xl">{type.own}</span>}</span>
      <span className="mt-1.5 block text-sm font-medium leading-tight text-gray-900 dark:text-white">{t(type.en)}</span>{script !== 'Latn' && type.own !== type.en && !type.unsure && <span className="block text-xs text-gray-600 dark:text-gray-300">{type.own}</span>}
      <span className="mt-0.5 block text-xs leading-snug text-gray-600 dark:text-gray-400 line-clamp-2">{t(type.about)}</span>
    </button>
  );
};

/** `onSeen(type)`: a card is looked at (its model can be fetched ahead). */
const TypeCards = ({ script, region = 'zh-Hans', lang = null, value, onPick, onSeen = null, name = '' }) => {
  const t = useT(); const cards = useTypeCards(script); const all = typesFor(script, lang); const common = all.filter(x => x.common); const more = all.filter(x => !x.common); const [open, setOpen] = useState(false); const shown = open || more.some(x => x.id === value);
  const grid = 'grid grid-cols-2 sm:grid-cols-3 gap-3'; const pic = (x) => cards?.[script === 'Hani' ? `${x.id}:${region}` : x.id];
  const card = (x) => <Card key={x.id} type={x} script={script} picture={pic(x)} on={x.id === value} onPick={onPick} onSeen={onSeen ? () => onSeen(x) : undefined} />;
  return (
    <div role="radiogroup" aria-label={name ? t('Type of {n}', { n: name }) : t('Type of design')} data-types={script} className="space-y-3">
      <div className={grid}>{common.map(card)}</div>
      {more.length > 0 && !shown && <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1 min-h-10 text-sm font-medium text-brand-700 dark:text-brand-300 hover:underline"><ChevronDown size={14} /> {t('{n} more styles', { n: more.length })}</button>}
      {shown && TYPE_GROUPS.filter(([g]) => more.some(x => x.group === g)).map(([g, label]) => <div key={g} className="space-y-1.5"><h4 className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">{t(label)}</h4><div className={grid}>{more.filter(x => x.group === g).map(card)}</div></div>)}
      {script === 'Latn' && <p className="text-[11px] text-gray-600 dark:text-gray-400">{t('“Gothic” means two things: a sans serif in many font names, blackletter elsewhere. Both are here.')}</p>}
    </div>
  );
};

export default TypeCards;
