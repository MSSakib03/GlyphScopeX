// Generate glyphs (FontLab Generate glyphs, FontForge Element › Style): small capitals from the
// capitals and superior/inferior figures from the digits, scaled with their stems kept heavy
// enough, with the OpenType rules (smcp, c2sc, sups, subs) that use them. One undo step.

import React, { useEffect, useMemo, useState } from 'react';
import { X, Sparkles } from 'lucide-react';
import toast from 'react-hot-toast';
import { Button } from '../components/UIComponents';
import { cn } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { makeSmallCaps, makeFigures } from '../fontlab/engine/generators';
import { loadPathOps } from '../fontlab/engine/pathops';
import { plannedSmallCaps, plannedFigures, smallCapHeights } from './toolHelpers';
import NumberField from './NumberField';

const Names = ({ list, t }) => (
  <p className="text-[11px] text-gray-500 dark:text-gray-400 min-h-[1rem]">
    {list.length ? `${t('{n} new glyphs', { n: list.length })}: ${list.slice(0, 12).join(' ')}${list.length > 12 ? '…' : ''}` : t('Nothing to make: they are there already, or the font has none of the glyphs they come from.')}
  </p>
);

const GenerateDialog = ({ project, apply, onClose }) => {
  const t = useT();
  const heights = useMemo(() => smallCapHeights(project), [project]);
  const [doSc, setDoSc] = useState(true);
  const [scHeight, setScHeight] = useState(heights.height);
  const [scComp, setScComp] = useState(85);
  const [doFig, setDoFig] = useState(true);
  const [figScale, setFigScale] = useState(60);
  const [figComp, setFigComp] = useState(85);
  const [busy, setBusy] = useState(false);

  const sc = useMemo(() => plannedSmallCaps(project), [project]);
  const fig = useMemo(() => plannedFigures(project), [project]);
  const figAll = [...fig.sups, ...fig.subs];
  const total = (doSc ? sc.length : 0) + (doFig ? figAll.length : 0);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const make = (p) => {
    let q = p; const made = [];
    if (doSc && sc.length) { const r = makeSmallCaps(q, { height: Math.max(1, scHeight), compensate: scComp / 100 }); q = r.project; made.push(...r.made); }
    if (doFig && figAll.length) { const r = makeFigures(q, { scale: Math.max(0.05, figScale / 100), compensate: figComp / 100 }); q = r.project; made.push(...r.made); }
    return { project: q, made };
  };

  const run = async () => {
    if (!total || busy) return;
    setBusy(true);
    try {
      await loadPathOps();
      const res = make(project);
      if (!res.made.length) { toast(t('Nothing changed.')); return; }
      apply((p) => (p === project ? res.project : make(p).project), 'Generated glyphs');
      toast.success(t('Made {n} glyphs and their rules. Undo takes them away.', { n: res.made.length }));
      onClose();
    } catch (err) {
      toast.error(t('That didn’t work: {e}', { e: err?.message || err }));
    } finally { setBusy(false); }
  };

  return (
    <div className="fixed inset-0 z-[70] bg-gray-950/40 flex items-start justify-center pt-[8vh] px-3" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label={t('Generate glyphs')} className="w-full max-w-lg rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 shadow-2xl">
        <div className="flex items-center gap-2 px-4 h-11 border-b border-gray-100 dark:border-gray-800">
          <Sparkles size={16} className="text-brand-600 dark:text-brand-400" />
          <h2 className="flex-1 text-sm font-semibold text-gray-900 dark:text-white">{t('Generate glyphs')}</h2>
          <button type="button" onClick={onClose} aria-label={t('Close')} className="p-1 rounded text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"><X size={16} /></button>
        </div>
        <div className="p-4 space-y-4">
          <p className="text-[11px] text-gray-500 dark:text-gray-400">{t('Scaled copies whose strokes are made heavier again, so they keep the weight of the font. Each comes with the rule that uses it.')}</p>

          <section className={cn('rounded-lg border border-gray-200 dark:border-gray-700 p-3 space-y-2', !doSc && 'opacity-60')}>
            <label className="flex items-center gap-2 text-[13px] font-medium text-gray-800 dark:text-gray-100">
              <input type="checkbox" checked={doSc} onChange={(e) => setDoSc(e.target.checked)} />
              {t('Small capitals')} <span className="font-normal text-[11px] text-gray-400">a.sc … z.sc · smcp, c2sc</span>
            </label>
            <div className="grid grid-cols-2 gap-2">
              <NumberField label={t('Height (units)')} value={scHeight} onChange={setScHeight} min={1} disabled={!doSc} title={t('Capitals are {c}, the x-height is {x}.', { c: heights.cap, x: heights.xh })} />
              <NumberField label={t('Stem compensation (%)')} value={scComp} onChange={setScComp} min={0} max={150} disabled={!doSc} title={t('How much of the weight the scaling takes off is put back: 0 is plain scaling, 100 keeps the stems as thick as the capitals.')} />
            </div>
            <Names list={sc} t={t} />
          </section>

          <section className={cn('rounded-lg border border-gray-200 dark:border-gray-700 p-3 space-y-2', !doFig && 'opacity-60')}>
            <label className="flex items-center gap-2 text-[13px] font-medium text-gray-800 dark:text-gray-100">
              <input type="checkbox" checked={doFig} onChange={(e) => setDoFig(e.target.checked)} />
              {t('Superscript and subscript figures')} <span className="font-normal text-[11px] text-gray-400">one.sups, one.subs · sups, subs</span>
            </label>
            <div className="grid grid-cols-2 gap-2">
              <NumberField label={t('Size (% of the digits)')} value={figScale} onChange={setFigScale} min={5} max={100} disabled={!doFig} />
              <NumberField label={t('Stem compensation (%)')} value={figComp} onChange={setFigComp} min={0} max={150} disabled={!doFig} />
            </div>
            <p className="text-[11px] text-gray-500 dark:text-gray-400">{t('Superscripts stand with their tops at the cap height; subscripts hang below the baseline.')}</p>
            <Names list={figAll} t={t} />
          </section>
        </div>
        <div className="flex justify-end gap-2 px-4 py-3 border-t border-gray-100 dark:border-gray-800">
          <Button variant="secondary" onClick={onClose}>{t('Cancel')}</Button>
          <Button onClick={run} disabled={!total || busy}>{busy ? t('Loading…') : t('Make {n} glyphs', { n: total })}</Button>
        </div>
      </div>
    </div>
  );
};

export default GenerateDialog;
