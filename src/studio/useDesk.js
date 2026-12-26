import { useEffect, useState } from 'react';
import { DESK } from './glyphStatus';

const ask = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(DESK).matches;
/** Whether this is a desk: an exact pointer and a window of 1024 px or more (glyphStatus.js). */
export const useDesk = () => {
  const [desk, setDesk] = useState(ask);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const m = window.matchMedia(DESK); const on = () => setDesk(m.matches);
    m.addEventListener?.('change', on); window.addEventListener('resize', on);
    return () => { m.removeEventListener?.('change', on); window.removeEventListener('resize', on); };
  }, []);
  return desk;
};
