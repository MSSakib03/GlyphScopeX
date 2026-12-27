// Messages while a letter is drawn on a phone: one at a time, over the tabs and not over the letter, short, and none while the
// first strokes are made or a finger is drawing.

import { useEffect, useRef } from 'react';
import toast, { useToasterStore } from 'react-hot-toast';
import { firstStrokes, messagePlace } from './messagePlace';

/** @param on  whether a letter is on a phone's screen */
const OneMessage = ({ on }) => {
  const { toasts } = useToasterStore(); const seen = useRef(new Map());
  useEffect(() => { messagePlace.set(on ? 'top' : 'corner'); return () => messagePlace.set('corner'); }, [on]);
  useEffect(() => {
    if (!on) return undefined; const now = toasts.filter(t => t.visible); if (!now.length) return undefined;
    // the newest stays; a fault goes before anything that only tells something
    const keep = now.find(t => t.type === 'error') || now.reduce((a, b) => (b.createdAt > a.createdAt ? b : a)); now.forEach((t) => { if (t.id !== keep.id) toast.dismiss(t.id); });
    if (keep.type === 'blank' && firstStrokes()) { toast.dismiss(keep.id); return undefined; }
    if (keep.type === 'loading' || seen.current.get(keep.id) === keep.createdAt) return undefined; seen.current.set(keep.id, keep.createdAt); if (seen.current.size > 30) seen.current.delete(seen.current.keys().next().value);
    // (one with something to press stays longer)
    const id = setTimeout(() => toast.dismiss(keep.id), typeof keep.message === 'string' ? 2600 : 5000); void id; return undefined;
  }, [on, toasts]);
  return null;
};
export default OneMessage;
