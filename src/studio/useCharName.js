// The plain name of a character ("Bengali letter ka"), from the Unicode names, which load on first use.

import { useEffect, useState } from 'react';
import { inPieces } from '../fontlab/engine/pieces';

let lookup = null;
const load = async () => { if (!lookup) lookup = import('../unicodeNames').then(m => inPieces(m.readNames())).catch((err) => { lookup = null; throw err; }); return lookup; }; // a failed try is made again next time

/** "Bengali Letter Ka" → "Bengali letter ka"; the script's name keeps its capital. */
export const plainName = (name) => (name ? name[0] + name.slice(1).toLowerCase() : '');

export const useCharName = (cp) => {
  const [names, setNames] = useState(null);
  useEffect(() => { let live = true; load().then(f => live && setNames(() => f)).catch(() => {}); return () => { live = false; }; }, []);
  return names && cp !== undefined ? plainName(names(cp.toString(16).toUpperCase().padStart(4, '0'))) : '';
};
