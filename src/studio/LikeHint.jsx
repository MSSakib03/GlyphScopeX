// Says once that the stroke just drawn looks like one of another letter, with a button that sets that one in its place. It draws
// nothing itself, waits until the hand rests, and is silent when tips are switched off (Help) or the offer was left three times.

import React, { useEffect, useRef } from 'react';
import toast from 'react-hot-toast';
import { useT } from '../fontlab/i18n';
import { lookAlike, useStrokeOf as strokeOf } from '../fontlab/engine/likeStroke';
import { smallTouch, tipsOn } from './hints';
import { glyphWord } from './glyphWords';

const LikeHint = ({ project, apply, current, wait = 900 }) => {
  const t = useT(); const last = useRef({ gid: null, ids: new Set() }); const left = useRef(0);
  const g = current === null || current === undefined ? null : project.glyphs[current]; const live = g?.meta?.live;
  useEffect(() => {
    const ids = new Set((live || []).filter(it => it.kind === 'stroke').map(it => it.id)); const was = last.current; last.current = { gid: current, ids };
    if (was.gid !== current) { toast.dismiss('like'); return undefined; } const fresh = [...ids].filter(id => !was.ids.has(id)); if (fresh.length !== 1 || !tipsOn() || smallTouch() || left.current >= 3) return undefined; // (one stroke more: Undo or a paste brings several, or none)
    const id = setTimeout(() => {
      const like = lookAlike(project, current, fresh[0]); if (!like) return; const word = glyphWord(project, project.glyphs[like.gid]); left.current += 1; toast.dismiss('tip'); // (one thing said at a time)
      toast(tt => <span className="block text-sm"><span className="block">{t('This looks like a stroke of {n}.', { n: word })}</span><span className="flex gap-x-4"><button type="button" className="min-h-10 font-semibold text-brand-600 dark:text-brand-300 hover:underline" onClick={() => { toast.dismiss(tt.id); left.current = 0; apply(p => strokeOf(p, current, fresh[0], like), `Used the stroke of ${word}`); }}>{t('Use that one')}</button><button type="button" className="min-h-10 text-gray-600 dark:text-gray-300 hover:underline" onClick={() => toast.dismiss(tt.id)}>{t('Keep mine')}</button></span></span>, { id: 'like', duration: 8000 });
    }, wait);
    return () => clearTimeout(id);
  }, [live, current, project, apply, t, wait]);
  return null;
};

export default LikeHint;
