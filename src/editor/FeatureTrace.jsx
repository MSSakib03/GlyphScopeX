import React, { useEffect, useMemo, useState } from 'react';
import { Activity, AlertTriangle } from 'lucide-react';
import { cn } from '../utils/utils';
import { glyphPath, verticalFrame, fieldCls, panelCls, labelCls } from '../fontlab/labUtils';
import { traceShape } from '../fontlab/engine/trace';
import { hasBangla } from '../fontlab/engine/conjuncts';

/** One glyph drawn from the project's outline, small. */
const Chip = ({ project, gid, changed, onClick, frame }) => {
  const g = project.glyphs[gid];
  if (!g) return <span className="px-1 text-[10px] font-mono text-red-500">#{gid}</span>;
  const w = Math.max(g.advance, project.upm * 0.25);
  const h = frame.top - frame.bottom;
  return (
    <button type="button" onClick={onClick} title={`${g.name} · open it`}
      className={cn('flex flex-col items-center rounded-md border px-0.5 pt-0.5 hover:border-brand-400', changed ? 'border-amber-400 bg-amber-50 dark:bg-amber-950/30' : 'border-gray-200 dark:border-gray-700')}>
      <svg viewBox={`0 ${-frame.top} ${w} ${h}`} height={34} width={Math.max(14, (34 * w) / h)} aria-hidden="true">
        <path d={glyphPath(project, gid)} transform="scale(1 -1)" className={gid === 0 ? 'fill-red-500' : 'fill-gray-900 dark:fill-gray-100'} />
      </svg>
      <span className="max-w-[5.5rem] truncate text-[9px] font-mono text-gray-500 dark:text-gray-400">{g.name}</span>
    </button>
  );
};

/**
 * What HarfBuzz does to a piece of text, step by step: the glyphs after each lookup that
 * changed them, with the feature it belongs to. The quickest way to see why a conjunct breaks.
 */
const FeatureTrace = ({ project, buffer, onEditGlyph, initialText = null }) => {
  const [text, setText] = useState(() => initialText || (hasBangla(project) ? 'ক্ষ্ম র্ক ক্র শ্রী' : 'office fi'));
  const [features, setFeatures] = useState('');
  const [result, setResult] = useState(null); // { key, steps, final, error }
  const [onlyChanged, setOnlyChanged] = useState(true);
  const frame = useMemo(() => verticalFrame(project), [project]);
  const key = `${text}\u0000${features}`;

  useEffect(() => {
    let live = true;
    if (!buffer || !text.trim()) return undefined;
    const t = setTimeout(() => {
      import('../utils/hb').then(async ({ getHarfBuzz }) => {
        const hb = await getHarfBuzz();
        const r = traceShape(hb, buffer, text, { features });
        if (live) setResult({ key, buffer, ...r });
      }).catch((e) => live && setResult({ key, buffer, steps: [], final: [], error: e.message }));
    }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [buffer, text, features, key]);

  const current = result && result.key === key ? result : null;
  const dotted = project.glyphs.findIndex(g => g.unicodes.includes(0x25CC));
  const warnings = [];
  if (current?.final.some(x => x.g === 0)) warnings.push('Some characters have no glyph (.notdef, shown in red).');
  if (current && dotted >= 0 && !text.includes('\u25CC') && current.final.some(x => x.g === dotted)) warnings.push('A dotted circle (◌) appeared: HarfBuzz found a broken cluster, such as a vowel sign with no letter before it or a hasanta in the wrong place.');

  return (
    <div className="space-y-3">
      <div className={cn(panelCls, 'p-4 space-y-3')}>
        <div className="flex items-start gap-2">
          <Activity size={16} className="mt-0.5 text-brand-600 dark:text-brand-400" />
          <div>
            <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Shaping, step by step</h3>
            <p className="text-xs text-gray-500 dark:text-gray-400">Type some text to see the glyphs after every rule that changed them, as HarfBuzz (used by Chrome, Android and most apps) applies them. Changed glyphs are amber; click one to open it.</p>
          </div>
        </div>
        <div className="grid sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-2">
          <label className="block"><span className={labelCls}>Text</span><input value={text} onChange={(e) => setText(e.target.value)} className={cn(fieldCls, 'mt-0.5 text-base')} aria-label="Text to trace" /></label>
          <label className="block"><span className={labelCls}>Features on or off</span><input value={features} onChange={(e) => setFeatures(e.target.value)} placeholder="ss01 -liga" className={cn(fieldCls, 'mt-0.5 font-mono text-sm')} aria-label="Features to turn on or off" /></label>
        </div>
        <label className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-300 cursor-pointer w-fit"><input type="checkbox" className="rounded text-brand-600" checked={onlyChanged} onChange={(e) => setOnlyChanged(e.target.checked)} /> Only the steps that changed something</label>
        {warnings.map(w => <p key={w} className="flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-300"><AlertTriangle size={13} className="shrink-0 mt-px" /> {w}</p>)}
        {current?.error && <p className="text-xs text-red-600">The trace didn’t run: {current.error}</p>}
      </div>
      {current && (
        <ol className={cn(panelCls, 'divide-y divide-gray-100 dark:divide-gray-800')}>
          {current.steps.filter((s, i) => !onlyChanged || i === 0 || s.changed.length).map((s, i) => (
            <li key={i} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2">
              <span className="w-28 shrink-0 text-[11px] text-gray-500 dark:text-gray-400">
                {s.table === null ? 'Characters' : <><span className="font-mono font-semibold text-gray-800 dark:text-gray-200">{s.feature || '—'}</span> <span className="text-gray-400">{s.table} lookup {s.lookup}</span></>}
              </span>
              <span className="flex min-w-0 flex-1 flex-wrap gap-1">
                {s.glyphs.map((x, k) => <Chip key={k} project={project} gid={x.g} frame={frame} changed={s.changed.includes(k)} onClick={() => onEditGlyph?.(x.g)} />)}
              </span>
            </li>
          ))}
          {current.steps.length === 0 && <li className="px-3 py-2 text-xs text-gray-500">No rule changed this text.</li>}
        </ol>
      )}
    </div>
  );
};

export default FeatureTrace;
