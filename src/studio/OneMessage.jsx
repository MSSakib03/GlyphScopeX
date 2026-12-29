// Messages while a letter is drawn on a phone: one at a time, over the tabs and not over the letter, short, and none while the
// first strokes are made or a finger is drawing.

import { useEffect, useRef } from 'react';
import toast from 'react-hot-toast';
import { firstStrokes, messagePlace, oneOf } from './messagePlace';
import { useToasts } from '../toasts';

/** @param on  whether a letter is on a phone's screen */
const OneMessage = ({ on }) => {
  const toasts = useToasts(); const seen = useRef(new Map());
  useEffect(() => { if (!on) return undefined; messagePlace.set('top'); return () => messagePlace.set('corner'); }, [on]);
  useEffect(() => {
    if (!on) return undefined; const now = toasts.filter(t => t.visible); if (!now.length) return undefined;
    // the newest stays; a fault goes before anything that only tells something
    const keep = oneOf(now); now.forEach((t) => { if (t.id !== keep.id) toast.dismiss(t.id); });
    if (keep.type === 'blank' && firstStrokes()) { toast.dismiss(keep.id); return undefined; }
    if (keep.type === 'loading' || seen.current.get(keep.id) === keep.createdAt) return undefined; seen.current.set(keep.id, keep.createdAt); if (seen.current.size > 30) seen.current.delete(seen.current.keys().next().value);
    // (one with something to press stays longer)
    const id = setTimeout(() => toast.dismiss(keep.id), typeof keep.message === 'string' ? 2600 : 5000); void id; return undefined;
  }, [on, toasts]);
  return null;
};
export default OneMessage;
