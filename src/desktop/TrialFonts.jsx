// The fonts that are on trial in the other programs of this computer, each with the way to take it away again.
import React, { useState } from 'react';
import toast from 'react-hot-toast';
import { Button } from '../components/UIComponents';
import { cn, plural } from '../utils/utils';
import { takeAway, useTrials } from './trialFont';

const label = (f) => (f.style && f.style !== 'Regular' ? `${f.family} ${f.style}` : f.family);
const day = (at) => (at ? new Date(at).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '');

/** `quiet`: one line with "Take all away" only, and nothing at all when there are none. */
const TrialFonts = ({ quiet = false, className }) => {
  const now = useTrials(!quiet); const [busy, setBusy] = useState(null); // the number of a font, or 'all'
  const fonts = now?.fonts || [];
  const go = async (ids, what) => {
    setBusy(ids ? ids[0] : 'all');
    try { const held = await takeAway(ids); toast.success(`${what} taken away.${held ? ' A program still uses it: close that program, and the file goes the next time GlyphScopeX looks.' : ''}`, { id: 'trial-font', duration: held ? 9000 : 4000 }); }
    catch (err) { toast.error(`It could not be taken away: ${err.message}`, { id: 'trial-font', duration: 9000 }); } finally { setBusy(null); }
  };
  if (!fonts.length) return null;
  const all = () => go(null, fonts.length === 1 ? `“${label(fonts[0])}” is` : `All ${fonts.length} trial fonts are`);
  if (quiet) return <p data-trial-fonts={fonts.length} className={cn('flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-gray-600 dark:text-gray-400', className)}><span>{plural(fonts.length, 'font')} on trial in the other programs of this computer: {fonts.slice(0, 3).map(label).join(', ')}{fonts.length > 3 ? '…' : ''}.</span><button type="button" disabled={!!busy} onClick={all} className="min-h-8 font-medium text-brand-700 dark:text-brand-300 underline disabled:opacity-50">Take {fonts.length === 1 ? 'it' : 'them all'} away</button></p>;
  return (
    <section data-trial-fonts={fonts.length} aria-label="Fonts on trial" className={cn('rounded-lg border border-gray-200 dark:border-gray-800 p-3 text-xs', className)}>
      <div className="flex items-center gap-2"><h3 className="flex-1 font-semibold text-gray-800 dark:text-gray-100">On this computer now</h3>{fonts.length > 1 && <Button size="xs" variant="secondary" disabled={!!busy} onClick={all}>Take all away</Button>}</div>
      <ul className="mt-1 max-h-48 overflow-y-auto custom-scrollbar">
        {fonts.map(f => (
          <li key={f.id} className="flex items-center gap-2 py-1">
            <span className="flex-1 min-w-0 truncate text-gray-800 dark:text-gray-200">{label(f)} <span className="text-gray-500 dark:text-gray-400">{day(f.at)}</span></span>
            <Button size="xs" variant="secondary" disabled={!!busy} aria-label={`Take ${label(f)} away`} onClick={() => go([f.id], `“${label(f)}” is`)}>{busy === f.id ? 'Taking away…' : 'Take away'}</Button>
          </li>
        ))}
      </ul>
    </section>
  );
};

export default TrialFonts;
