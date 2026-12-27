// The window of a question (ask.js). It looks and behaves like the other
// windows: Esc, a press beside it and "No" all leave things as they are, the focus goes in and comes back, and it can be read by
// a screen reader. Where a change can be lost the first button is the one that keeps things.

import React, { useEffect } from 'react';
import { Button, DialogPanel } from '../components/UIComponents';

const tall = 'max-md:min-h-10 [@media(pointer:coarse)]:min-h-10';
const AskWindow = ({ title, text, yes = 'Yes', no = 'Cancel', danger = false, onAnswer }) => {
  useEffect(() => { const esc = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onAnswer(false); } }; window.addEventListener('keydown', esc, true); return () => window.removeEventListener('keydown', esc, true); }, [onAnswer]);
  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-gray-950/50 backdrop-blur-sm overflow-y-auto" onMouseDown={(e) => { if (e.target === e.currentTarget) onAnswer(false); }}>
      <DialogPanel role="alertdialog" aria-modal="true" aria-labelledby="ask-title" aria-describedby="ask-text" data-ask onKeyDown={e => e.stopPropagation()} className="w-full max-w-md my-auto p-5 sm:p-6 rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-2xl space-y-4">
        <h2 id="ask-title" className="text-base font-semibold text-gray-900 dark:text-white">{title}</h2>
        {text && <p id="ask-text" className="text-sm text-gray-600 dark:text-gray-300 break-words">{text}</p>}
        <div className="flex flex-wrap justify-end gap-2"><Button variant="secondary" autoFocus={danger} onClick={() => onAnswer(false)} className={tall}>{no}</Button><Button variant={danger ? 'danger' : 'primary'} autoFocus={!danger} onClick={() => onAnswer(true)} className={tall}>{yes}</Button></div>
      </DialogPanel>
    </div>
  );
};

export default AskWindow;
