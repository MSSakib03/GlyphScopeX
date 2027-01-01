// Where one is on a short way of a few steps; a step that is done can be gone back to.
import React from 'react';
import { Check } from 'lucide-react';
import { cn } from '../utils/utils';
import { useT } from '../fontlab/i18n';

const Steps = ({ at, names, onGo }) => {
  const t = useT();
  return (
    <ol aria-label={t('Steps')} className="ml-auto flex items-center gap-2 text-sm">
      {names.map((name, i) => { const done = i < at; const now = i === at; const mark = <span aria-hidden="true" className={cn('w-6 h-6 rounded-full flex items-center justify-center text-xs font-semibold', now ? 'bg-brand-600 text-white' : done ? 'bg-brand-100 text-brand-800 dark:bg-brand-900 dark:text-brand-200' : 'bg-gray-200 text-gray-600 dark:bg-gray-800 dark:text-gray-300')}>{done ? <Check size={13} /> : i + 1}</span>; const word = <span className={cn(now ? 'font-semibold text-gray-900 dark:text-white' : 'text-gray-600 dark:text-gray-300', !now && 'max-sm:sr-only')}>{name}</span>; return (
        <li key={name} aria-current={now ? 'step' : undefined} className="flex items-center gap-2">
          {i > 0 && <span aria-hidden="true" className="w-6 sm:w-10 h-px bg-gray-300 dark:bg-gray-700" />}
          {done ? <button type="button" onClick={() => onGo(i)} aria-label={t('Back to: {n}', { n: name })} className="flex items-center gap-2 min-h-8 [@media(pointer:coarse)]:min-h-10 rounded hover:underline">{mark}{word}</button> : <span className="flex items-center gap-2">{mark}{word}</span>}
        </li>
      ); })}
    </ol>
  );
};
export default Steps;
