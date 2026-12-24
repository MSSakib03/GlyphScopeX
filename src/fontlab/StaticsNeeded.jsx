import React, { useState } from 'react';
import toast from 'react-hot-toast';
import { Button, OpenFontsButton } from '../components/UIComponents';
import { cn, isVariableFont, getFontFamilyName, getNamedInstances, getDefaultCoords, isDefaultCoords } from '../utils/utils';
import { makeStaticFont } from './labExport';
import { fieldCls } from './labUtils';

/** An open variable font: one of its styles made into a font of its own, which joins the open fonts. */
const VariableRow = ({ entry, onOpenFonts }) => {
  const styles = getNamedInstances(entry.fontObj);
  if (!styles.length) styles.push({ index: 0, name: 'Regular', coordinates: getDefaultCoords(entry.fontObj) });
  const [at, setAt] = useState(() => Math.max(0, styles.findIndex(s => isDefaultCoords(entry.fontObj, s.coordinates))));
  const [busy, setBusy] = useState(false);
  const make = async () => {
    setBusy(true);
    try {
      const { name, coordinates } = styles[at] || styles[0];
      const made = await makeStaticFont(entry.buffer, { name, location: coordinates, family: getFontFamilyName(entry.fontObj, entry.name) });
      await onOpenFonts([new File([made.buffer], made.fileName)]);
    } catch (err) { console.error(err); toast.error(`Could not make the font: ${err?.message || err}`); }
    finally { setBusy(false); }
  };
  return (
    <div className="space-y-1.5">
      <p className="text-xs text-amber-700 dark:text-amber-400">{entry.name} is a variable font: it holds all its styles in one file. Make a font of one style from it to use it here.</p>
      <div className="flex flex-wrap items-center gap-2">
        <select value={at} onChange={(e) => setAt(Number(e.target.value))} aria-label={`Style of ${entry.name}`} className={cn(fieldCls, 'w-auto max-w-[14rem]')}>
          {styles.map((s, i) => <option key={i} value={i}>{s.name}</option>)}
        </select>
        <Button variant="outline" size="sm" disabled={busy} onClick={make}>{busy ? 'Making…' : 'Make a static font'}</Button>
      </div>
    </div>
  );
};

/** For a page that works on static fonts: which are open, what is missing, and a way on for the variable ones. */
const StaticsNeeded = ({ fontList, onOpenFonts, first }) => {
  const statics = fontList.filter(f => !isVariableFont(f.fontObj));
  const variable = fontList.filter(f => isVariableFont(f.fontObj));
  return (
    <div className="space-y-2">
      {statics.length === 1 && <p className="text-xs text-gray-600 dark:text-gray-300">{statics[0].name} is open. Open one more.</p>}
      {fontList.length === 0 && <p className="text-xs text-gray-500 dark:text-gray-400">{first}</p>}
      {onOpenFonts && variable.map(f => <VariableRow key={`${f.id}:${f.rev || 0}`} entry={f} onOpenFonts={onOpenFonts} />)}
      {onOpenFonts && <OpenFontsButton onFiles={onOpenFonts} label={statics.length >= 2 ? 'Open more fonts' : 'Open fonts'} />}
    </div>
  );
};

export default StaticsNeeded;
