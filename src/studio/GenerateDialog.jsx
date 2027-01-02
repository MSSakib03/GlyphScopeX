// Generate glyphs (FontLab Generate glyphs, FontForge Element › Style): small capitals from the
// capitals and superior/inferior figures from the digits, scaled with their stems kept heavy
// enough, with the OpenType rules (smcp, c2sc, sups, subs) that use them. One undo step.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, Sparkles } from 'lucide-react';
import toast from 'react-hot-toast';
import { Button, DialogPanel } from '../components/UIComponents';
import { cn, plural } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { makingSmallCaps, makingFigures } from '../fontlab/engine/generators';
import { inOneGo, inPieces } from '../fontlab/engine/pieces';
import { loadPathOps } from '../fontlab/engine/pathops';
import { plannedSmallCaps, plannedFigures, smallCapHeights, useEscape } from './toolHelpers';
import { dialogBody, dialogFit } from './styles';
import NumberField from './NumberField';

const Names = ({ list, t }) => (
  <p className="text-[11px] text-gray-500 dark:text-gray-400 min-h-[1rem]">
    {list.length ? `${plural(list.length, 'new glyph')}: ${list.slice(0, 12).join(' ')}${list.length > 12 ? '…' : ''}` : t('Nothing to make: they are there already, or the font has none of the glyphs they come from.')}
  </p>
);

/** The names a section makes, first to last, and the features that use them. */
const made = (list, tags) => [list.length > 1 ? `${list[0]} … ${list[list.length - 1]}` : list[0], tags].filter(Boolean).join(' · ');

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

  useEscape(onClose);

  const alive = useRef(true); useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const making = function* (p) {
    let q = p; const made = [];
    if (doSc && sc.length) { const r = yield* makingSmallCaps(q, { height: Math.max(1, scHeight), compensate: scComp / 100 }); q = r.project; made.push(...r.made); }
    if (doFig && figAll.length) { const r = yield* makingFigures(q, { scale: Math.max(0.05, figScale / 100), compensate: figComp / 100 }); q = r.project; made.push(...r.made); }
    return { project: q, made };
  };

  const run = async () => {
    if (!total || busy) return;
    setBusy(true);
    try {
      await loadPathOps();
      const res = await inPieces(making(project), { stop: () => !alive.current }); if (!res || !alive.current) return; // (closed meanwhile: nothing is made)
      if (!res.made.length) { toast(t('Nothing changed.')); return; }
      apply((p) => (p === project ? res.project : inOneGo(making(p)).project), 'Generated glyphs');
      toast.success(t('Made {n} and the rules that use them. Undo takes them away.', { n: plural(res.made.length, 'glyph') }));
      onClose();
    } catch (err) {
      toast.error(t('That didn’t work: {e}', { e: err?.message || err }));
    } finally { setBusy(false); }
  };

  return (
    <div className="fixed inset-0 z-[70] bg-gray-950/40 flex items-start justify-center pt-[8vh] px-3" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <DialogPanel role="dialog" aria-modal="true" aria-label={t('Generate glyphs')} className={cn(dialogFit, 'w-full max-w-lg rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 shadow-2xl')}>
        <div className="shrink-0 flex items-center gap-2 px-4 h-11 border-b border-gray-100 dark:border-gray-800">
          <Sparkles size={16} className="text-brand-600 dark:text-brand-400" />
          <h2 className="flex-1 text-sm font-semibold text-gray-900 dark:text-white">{t('Generate small caps and figures')}</h2>
          <button type="button" onClick={onClose} aria-label={t('Close')} className="p-1 rounded text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"><X size={16} /></button>
        </div>
        <div className={cn(dialogBody, 'p-4 space-y-4')}>
          <p className="text-[11px] text-gray-500 dark:text-gray-400">{t('Scaled copies whose strokes are made heavier again, so they keep the weight of the font. Each comes with the rule that uses it.')}</p>

          <section className={cn('rounded-lg border border-gray-200 dark:border-gray-700 p-3 space-y-2', !doSc && 'opacity-60')}>
            <label className="flex items-center gap-2 text-sm font-medium text-gray-800 dark:text-gray-100">
              <input type="checkbox" checked={doSc} onChange={(e) => setDoSc(e.target.checked)} />
              {t('Small capitals')} <span className="font-normal text-[11px] text-gray-500 dark:text-gray-400">{made(sc, 'smcp, c2sc')}</span>
            </label>
            <div className="grid grid-cols-2 gap-2">
              <NumberField label={t('Height (units)')} value={scHeight} onChange={setScHeight} min={1} disabled={!doSc} title={t('Capitals are {c}, the x-height is {x}.', { c: heights.cap, x: heights.xh })} />
              <NumberField label={t('Stem compensation (%)')} value={scComp} onChange={setScComp} min={0} max={150} disabled={!doSc} title={t('How much of the weight the scaling takes off is put back: 0 is plain scaling, 100 keeps the stems as thick as the capitals.')} />
            </div>
            <Names list={sc} t={t} />
          </section>

          <section className={cn('rounded-lg border border-gray-200 dark:border-gray-700 p-3 space-y-2', !doFig && 'opacity-60')}>
            <label className="flex items-center gap-2 text-sm font-medium text-gray-800 dark:text-gray-100">
              <input type="checkbox" checked={doFig} onChange={(e) => setDoFig(e.target.checked)} />
              {t('Superscript and subscript figures')} <span className="font-normal text-[11px] text-gray-500 dark:text-gray-400">{made(figAll, 'sups, subs')}</span>
            </label>
            <div className="grid grid-cols-2 gap-2">
              <NumberField label={t('Size (% of the digits)')} value={figScale} onChange={setFigScale} min={5} max={100} disabled={!doFig} />
              <NumberField label={t('Stem compensation (%)')} value={figComp} onChange={setFigComp} min={0} max={150} disabled={!doFig} />
            </div>
            <p className="text-[11px] text-gray-500 dark:text-gray-400">{t('Superscripts stand with their tops at the cap height; subscripts hang below the baseline.')}</p>
            <Names list={figAll} t={t} />
          </section>
        </div>
        <div className="shrink-0 flex justify-end gap-2 px-4 py-3 border-t border-gray-100 dark:border-gray-800">
          <Button variant="secondary" onClick={onClose}>{t('Cancel')}</Button>
          <Button onClick={run} disabled={!total || busy}>{busy ? t('Making…') : t('Make {n}', { n: plural(total, 'glyph') })}</Button>
        </div>
      </DialogPanel>
    </div>
  );
};

export default GenerateDialog;
