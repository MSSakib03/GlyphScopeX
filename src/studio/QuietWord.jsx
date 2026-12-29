// The one thing about the letter in hand that agrees least with the rest of the font, in plain words (quietWord.js). On a
// desk it stands in the status line, on a phone behind a mark in the line of words; never on the canvas. Looked for once
// the hand rests, and only this small part of the window is drawn again for it.

import React, { useEffect, useRef, useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { useT } from '../fontlab/i18n';
import { afterGesture } from '../fontlab/gesture';
import { quietWord } from '../fontlab/engine/quietWord';

/** The word for a letter as it stands, or null. */
const useQuietWord = (project, gid, on) => {
  const [got, setGot] = useState({ g: null, word: null }); const latest = useRef(project); useEffect(() => { latest.current = project; });
  const g = on && gid !== null && gid !== undefined ? project.glyphs[gid] : null;
  useEffect(() => {
    if (!g?.contours?.length) return undefined; let stop = null;
    const timer = setTimeout(() => { stop = afterGesture(() => { let word = null; try { word = quietWord(latest.current, gid); } catch { /* an outline that cannot be measured: nothing to say */ } setGot({ g, word }); }); }, 600);
    return () => { clearTimeout(timer); if (typeof stop === 'function') stop(); };
  }, [g, gid]);
  return got.g === g ? got.word : null; // (gone as soon as the letter is another one)
};

const QuietWord = ({ project, gid, on, onShow }) => {
  const t = useT(); const word = useQuietWord(project, gid, on); if (!word) return null;
  const says = t(word.label, word.vars); const mends = word.kind === 'stem' || word.kind === 'height'; const how = t('To hear no more of this, switch off “Advice while drawing” at the right edge of the canvas');
  return <span data-quiet-word={word.kind} className="flex items-center gap-1.5 min-w-0 text-gray-700 dark:text-gray-200"><MessageCircle size={12} aria-hidden="true" className="shrink-0 text-amber-600 dark:text-amber-400" />
    {mends && onShow ? <button type="button" onClick={onShow} title={`${t('Show the place, with a button that mends it')}. ${how}`} className="min-w-0 truncate hover:underline">{says}</button> : <span className="min-w-0 truncate" title={how}>{says}</span>}
  </span>;
};
/** The same on a phone: a mark that says it when tapped, and once more takes it away. `onSay`: the words, or null. */
export const QuietMark = ({ project, gid, on, said, onSay }) => {
  const t = useT(); const word = useQuietWord(project, gid, on); if (!word) return null; const says = t(word.label, word.vars);
  return <button type="button" data-quiet-mark={word.kind} aria-pressed={!!said} aria-label={t('Something about this letter')} onClick={() => onSay(said ? null : says)} className="w-11 shrink-0 flex items-center justify-center text-amber-600 dark:text-amber-400"><MessageCircle size={17} /></button>;
};
export default QuietWord;
