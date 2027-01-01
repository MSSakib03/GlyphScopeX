import { modelOfType, regionOf, typeById } from '../fontlab/engine/fontTypes';
import { modelInfo, useModels } from '../fontlab/models';

/** A long name of a font to its last word that fits. */
const short = (name) => { let l = name; while (l.length > 16 && l.includes(' ')) l = l.slice(0, l.lastIndexOf(' ')); return l; };
/** The lines of the third column: [page, name, what is settled]. */
export const useLines = (f, script) => {
  useModels(); const type = typeById(script, f.types[script]); const info = type ? modelInfo(modelOfType(type, script === 'Kana' ? 'ja' : regionOf(f.picks))) : null;
  return [['characters', 'Characters', f.cps.length.toLocaleString('en')], ...(f.kind === 'icons' ? [] : [['trace', 'Letters to trace', info ? short(info.family) : 'Your device’s']]), ['heights', 'Heights', f.touched ? 'Your own' : 'Standard'], ['details', 'Style name', f.style.trim() || 'Regular']];
};
