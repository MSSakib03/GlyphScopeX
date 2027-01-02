// A new font on one page of three columns: 1 its script, 2 the style of each script, 3 its name and what to begin from. Everything has a sound
// choice already, so the shortest way is one press on "Create and draw". What is settled already opens in its place in the third column. On a small screen the columns are three steps.

import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { AppLogo } from '../components/UIComponents';
import { cn } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { modelOfType, regionOf, typeById, typesOf } from '../fontlab/engine/fontTypes';
import { controlLetters } from '../fontlab/engine/scriptProfiles';
import { fetchAhead, modelList, sparing } from '../fontlab/models';
import { useBackCloses } from './trail';
import { useNarrow } from './useDismiss';
import { entryOf, shortName } from './scriptList';
import useNewFont from './useNewFont';
import ScriptColumn from './ScriptColumn';
import StyleColumn from './StyleColumn';
import SetUpColumn, { Foot } from './SetUpColumn';
import { useLines } from './newFontLines';
import { chip, darkBtn, lightBtn, ring } from './frontUi';

const STEPS = ['Script', 'Style', 'Set up'];

const Mark = ({ n, name }) => <><span aria-hidden="true" className="mr-2 font-semibold">{n + 1}</span>{name}</>;

const NewFontWizard = ({ fontList = [], onOpenFonts, openSource, onBack, onCreated, first = null }) => {
  const t = useT(); const f = useNewFont({ fontList, openSource, onCreated }); const small = useNarrow(1024); const [step, setStep] = useState(0); const [page, setPage] = useState(first); // the line of the third column that is open
  const [look, setLook] = useState(null); const icons = f.kind === 'icons'; const at = f.entries.includes(look) ? look : f.entries.find(s => s !== 'Latn') || f.entries[0] || 'Latn'; const middle = useRef(null);
  useBackCloses(small && step > 0, () => setStep(0)); useBackCloses(small && step > 1, () => setStep(1));
  // the models of what is chosen are fetched while the person looks, the style taken first; on a line paid by the byte only that one
  const region = regionOf(f.picks); const wanted = f.entries.flatMap((s) => { const r = s === 'Kana' ? 'ja' : region; const own = typeById(s, f.types[s]); return [own, ...(sparing() || s !== at ? [] : typesOf(s))].map(x => modelOfType(x, r)).filter(Boolean); }).join(' ');
  useEffect(() => { modelList().catch(() => { /* offline: the cards need nothing */ }); if (!wanted) return undefined; const wait = setTimeout(() => fetchAhead([...new Set(wanted.split(' '))], f.entries.flatMap(s => controlLetters(s, f.types[s])).join('')), 400); return () => clearTimeout(wait); }, [wanted]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { middle.current?.scrollTo?.({ top: 0 }); }, [at, step]);

  const without = (s) => f.picks.filter(p => entryOf(p) !== s); const view = (s) => { setLook(s); if (small) setStep(1); };
  const take = (s, set) => { if (icons) f.setPicks([set]); else if (f.picks.includes(set)) { /* it is here: look at it */ } else if (f.entries.includes(s) && s !== at) f.setPicks([...without(s), set]); else { let put = false; const next = f.picks.flatMap((p) => { if (entryOf(p) !== at) return [p]; if (put) return []; put = true; return [set]; }); f.setPicks(put ? next : [...next, set]); } view(s); };
  const add = (s, set) => { f.setPicks(icons ? [set] : [...new Set([...f.picks, set])]); setLook(s); };
  const leave = (s) => { f.setPicks(without(s)); if (s === at) setLook(null); };
  const lines = useLines(f, at);
  // once there are two, the scripts of the font stand as tabs over the styles
  const tabs = f.entries.length > 1 && <div role="group" aria-label={t('Scripts of this font')} className="flex flex-wrap gap-1.5">{f.entries.map(s => <span key={s} className={cn(chip(s === at), 'px-0 font-medium')}><button type="button" aria-pressed={s === at} onClick={() => setLook(s)} className={cn('h-full pl-2.5 pr-1 rounded-lg', ring, 'focus-visible:ring-inset')}>{shortName(s)}</button><button type="button" aria-label={t('Leave {n} out', { n: shortName(s) })} onClick={() => leave(s)} className={cn('h-full pl-1 pr-2 rounded-lg opacity-75 hover:opacity-100', ring, 'focus-visible:ring-inset')}><X size={13} /></button></span>)}</div>;
  const columns = [
    <ScriptColumn key="script" entries={f.entries} at={at} icons={icons} onTake={take} onAdd={add} onLeave={leave} onIcons={() => { f.chooseIcons(); view(null); }} />,
    <StyleColumn key={`style-${at}`} f={f} at={at} />, <SetUpColumn key="setup" f={f} at={at} lines={lines} page={page} onPage={setPage} onOpenFonts={onOpenFonts} foot={!small} />,
  ];
  const cancel = <button type="button" onClick={onBack} className={cn('ml-auto -mr-2.5 h-10 px-2.5 rounded-lg text-row text-quiet hover:text-ink', ring)}>{t('Cancel')}</button>;
  if (small) return (
    <div data-wizard className="one-ink h-full flex flex-col bg-paper text-ink">
      <header className="shrink-0 h-14 flex items-center gap-3 px-4 sm:px-8 border-b border-line">
        <span className="max-sm:hidden"><AppLogo compact ink /></span><h1 className="text-row font-semibold text-ink max-sm:sr-only">{t('New font')}</h1>
        <ol aria-label={t('Steps')} className="flex items-center gap-1 sm:gap-2 sm:ml-6 max-sm:-ml-2.5">{STEPS.map((name, n) => <li key={name}><button type="button" data-step={n} aria-current={step === n ? 'step' : undefined} onClick={() => setStep(n)} className={cn('h-10 px-2.5 rounded-lg text-row hover:bg-wash', ring, step === n ? 'font-semibold text-ink' : 'text-quiet')}><Mark n={n} name={t(name)} /></button></li>)}</ol>
        {cancel}
      </header>
      <div ref={middle} data-column={step} className={cn('flex-1 min-h-0', step === 0 ? 'overflow-hidden' : 'overflow-y-auto quiet-scrollbar px-4 sm:px-8 py-4')}>{step === 1 && tabs && <div className="mb-3">{tabs}</div>}{step === 2 ? <div className="max-w-xl sm:mx-auto">{columns[2]}</div> : columns[step]}</div>
      <footer className="shrink-0 flex items-end gap-3 px-4 sm:px-8 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-line">
        {step > 0 && <button type="button" onClick={() => setStep(step - 1)} className={cn(lightBtn, 'h-12')}>{t('Back')}</button>}
        {step < 2 ? <button type="button" onClick={() => setStep(step + 1)} className={cn(darkBtn, 'h-12 flex-1')}>{t('Next: {n}', { n: STEPS[step + 1] })}</button> : <Foot f={f} className="flex-1 min-w-0" />}
      </footer>
    </div>
  );
  const title = (n, more = '') => <h2 className={cn('shrink-0 h-11 flex items-center text-row font-semibold text-ink', more)}><Mark n={n} name={t(STEPS[n])} /></h2>;
  return (
    <div data-wizard className="one-ink h-full flex flex-col bg-paper text-ink">
      <header className="shrink-0 h-[46px] flex items-center gap-2.5 px-5 border-b border-line"><AppLogo compact ink /><h1 className="text-row font-semibold text-ink">{t('New font')}</h1>{cancel}</header>
      <div className="flex-1 min-h-0 grid grid-cols-[248px_minmax(0,1fr)_292px] 2xl:grid-cols-[280px_minmax(0,1fr)_340px]">
        <section data-column="0" aria-label={t('Script')} className="min-h-0 flex flex-col border-r border-line">{title(0, 'px-5')}<div className="flex-1 min-h-0">{columns[0]}</div></section>
        <section data-column="1" aria-label={t('Style')} className="min-h-0 flex flex-col"><div className="shrink-0 min-h-11 flex flex-wrap items-center gap-x-5 px-6">{title(1)}{tabs}</div><div ref={middle} className="flex-1 min-h-0 overflow-y-auto quiet-scrollbar pl-6 pr-4 pt-0.5 pb-5">{columns[1]}</div></section>
        <section data-column="2" aria-label={t('Set up')} className="min-h-0 flex flex-col border-l border-line">{title(2, 'px-5')}<div className="flex-1 min-h-0">{columns[2]}</div></section>
      </div>
    </div>
  );
};

export default NewFontWizard;
