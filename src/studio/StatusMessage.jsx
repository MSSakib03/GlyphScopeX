// Messages on a desk while letters are drawn: one at a time, in the status line, never over the drawing. The window's own corner
// is empty then (messagePlace 'line', App.jsx); with a dialog open the corner has them again, since the line lies under it.
// A button in a message always stands in view: where there is no room it stays at the right edge, over the end of the words.

import React, { useEffect } from 'react';
import { resolveValue } from 'react-hot-toast';
import { AlertTriangle, Check, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { useT } from '../fontlab/i18n';
import { messagePlace, oneOf } from './messagePlace';
import { useToasts } from '../toasts';

// a tip has its words above its buttons: here they stand side by side, or the line grows and the canvas moves under the hand
const TWO = '[&>span.block]:!flex [&>span.block]:items-center [&>span.block]:gap-3 [&>span.block>span:first-child]:min-w-0 [&>span.block>span:first-child]:truncate [&>span.block>span+span]:!flex-nowrap [&>span.block>span+span]:shrink-0';
const StatusMessage = ({ on }) => {
  const t = useT(); const toasts = useToasts(); const it = on ? oneOf(toasts) : null; const bad = it?.type === 'error';
  useEffect(() => { messagePlace.set(on ? 'line' : 'corner'); return () => messagePlace.set('corner'); }, [on]);
  return (
    <span role="status" aria-live={bad ? 'assertive' : 'polite'} data-message={it ? it.type : undefined} className="min-w-0 flex items-center gap-1.5 overflow-hidden whitespace-nowrap [&_button]:!py-0 [@media(pointer:fine)]:[&_button]:!min-h-0 [&_p]:truncate">
      {it && <>
        {bad ? <AlertTriangle size={13} aria-hidden="true" className="shrink-0 text-red-600 dark:text-red-400" /> : it.type === 'success' && <Check size={13} aria-hidden="true" className="shrink-0 text-brand-600 dark:text-brand-300" />}
        <span onPointerEnter={(e) => { e.currentTarget.title = e.currentTarget.textContent; }} className={`min-w-0 truncate text-xs ${TWO} [&_button]:sticky [&_button]:right-0 [&_button]:shrink-0 [&_button]:pl-2 [&_button]:bg-white dark:[&_button]:bg-gray-900 ${bad ? 'font-medium text-red-700 dark:text-red-300' : 'text-gray-800 dark:text-gray-100'}`}>{resolveValue(it.message, it)}</span>
        {it.type !== 'loading' && <button type="button" aria-label={t('Close this message')} title={t('Close this message')} onClick={() => toast.dismiss(it.id)} className="shrink-0 w-5 h-5 flex items-center justify-center rounded text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800"><X size={12} /></button>}
      </>}
    </span>
  );
};
export default StatusMessage;
