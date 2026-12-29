// The plain name of a character ("Bengali letter ka"), from the Unicode names, which load on first use.

import { useEffect, useState } from 'react';
import { inPieces } from '../fontlab/engine/pieces';
import { SCRIPTS } from '../fontlab/engine/scripts';

let lookup = null;
const load = async () => { if (!lookup) lookup = import('../unicodeNames').then(m => inPieces(m.readNames())).catch((err) => { lookup = null; throw err; }); return lookup; }; // a failed try is made again next time

const OF_WORDS = SCRIPTS.map(s => s.name.replace(/\s*\(.*\)$/, '')).filter(n => n.includes(' ')); // scripts whose name is several words
/** "Bengali Letter Ka" → "Bengali letter ka"; the script's name keeps its capitals ("Ol Chiki letter la"), and so does a code ("CJK unified ideograph-4E00"). */
export const plainName = (name) => {
  if (!name) return ''; const own = name.startsWith('CJK ') ? 'CJK' : OF_WORDS.find(n => name.startsWith(`${n} `)) || name[0]; const code = /-[0-9A-F]{4,6}$/.exec(name)?.[0] || '';
  return own + name.slice(own.length, name.length - code.length).toLowerCase() + code;
};

export const useCharName = (cp) => {
  const [names, setNames] = useState(null);
  useEffect(() => { let live = true; load().then(f => live && setNames(() => f)).catch(() => {}); return () => { live = false; }; }, []);
  return names && cp !== undefined ? plainName(names(cp.toString(16).toUpperCase().padStart(4, '0'))) : '';
};
