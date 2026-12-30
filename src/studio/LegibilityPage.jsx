// The Proof page's test of legibility: the line as somebody sees it who has forgotten their glasses, from afar, or in pale print,
// and the letters that are easily taken for each other, side by side in the same way.

import React, { useMemo, useState } from 'react';
import { cn } from '../utils/utils';
import { labelCls } from './styles';
import ProofRange from './ProofRange';
import { greyFor, lookAlikes } from './lookAlikes';

const PAPER = 'rounded-md border border-gray-200 dark:border-gray-800 bg-white dark:bg-black';
const PALE = 'text-[var(--pale)] dark:text-[var(--pale-dark)]';

const LegibilityPage = ({ script, text, dir, style, lacking }) => {
  const [blur, setBlur] = useState(1.5); const [small, setSmall] = useState(10); const [contrast, setContrast] = useState(2); const [apart, setApart] = useState(false);
  const sets = useMemo(() => lookAlikes(script, lacking), [script, lacking]); const grey = (d) => `rgb(${Array(3).fill(greyFor(contrast, d)).join(' ')})`; const pale = { '--pale': grey(false), '--pale-dark': grey(true) };
  const ways = [
    { id: 'plain', label: 'As it is', cls: 'text-black dark:text-white', size: 24, style: {} },
    { id: 'blurred', label: `Blurred, ${blur} px`, cls: 'text-black dark:text-white', size: 24, style: { filter: `blur(${blur}px)` } },
    { id: 'small', label: `Small, ${small} px`, cls: 'text-black dark:text-white', size: small, style: {} },
    { id: 'pale', label: `Pale, ${contrast} to 1`, cls: PALE, size: 24, style: pale },
  ];
  return (
    <div className="space-y-4">
      <div className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
        <ProofRange label="Blur" value={blur} onChange={setBlur} min={0} max={6} step={0.5} suffix=" px" />
        <ProofRange label="Small size" value={small} onChange={setSmall} min={6} max={18} suffix=" px" />
        <ProofRange label="Contrast" value={contrast} onChange={setContrast} min={1.2} max={7} step={0.1} suffix=" to 1" />
      </div>
      <div className="grid gap-3 md:grid-cols-2" aria-label="The line under hard conditions">
        {ways.map(w => <figure key={w.id} className="min-w-0"><figcaption className={cn(labelCls, 'mb-1')}>{w.label}</figcaption><div className={cn(PAPER, 'px-4 py-3 min-h-20 overflow-hidden')}><p dir={dir} data-way={w.id} className={cn('break-words', w.cls)} style={{ ...style, ...w.style, fontSize: w.size, lineHeight: 1.5 }}>{text}</p></div></figure>)}
      </div>
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1"><h3 className={labelCls}>Letters easily taken for each other</h3>{sets.length > 0 && <label className="flex items-center gap-1.5 text-xs text-gray-600 dark:text-gray-300 max-md:min-h-10 [@media(pointer:coarse)]:min-h-10"><input type="checkbox" checked={apart} onChange={e => setApart(e.target.checked)} className="rounded text-brand-600 accent-brand-600" /> Large, without blur</label>}</div>
        {sets.length > 0 ? <>
          <p className="text-xs text-gray-600 dark:text-gray-400">What tells them apart has to survive: a dot that closes up or an opening that fills makes one letter of two.</p>
          <div className="grid gap-2 grid-cols-2 sm:grid-cols-3 lg:grid-cols-4" aria-label="Look-alikes">
            {sets.map(set => (
              <div key={set.join()} dir={dir === 'rtl' ? 'rtl' : 'ltr'} className={cn(PAPER, 'px-3 py-2 flex flex-col items-center gap-1 overflow-hidden')} style={style}>
                {(apart ? [{ id: 'large', cls: 'text-black dark:text-white', size: 56, style: {} }] : [ways[1], ways[2], ways[3]].map(w => ({ ...w, size: w.id === 'small' ? w.size : 30 }))).map(w => <span key={w.id} className={cn('flex gap-[0.6em] leading-normal', w.cls)} style={{ ...w.style, fontSize: w.size }}>{set.map(c => <span key={c}>{c}</span>)}</span>)}
              </div>
            ))}
          </div>
        </> : <p className="text-xs text-gray-600 dark:text-gray-400">The font has no two letters yet that are known to be taken for each other.</p>}
      </div>
    </div>
  );
};

export default LegibilityPage;
