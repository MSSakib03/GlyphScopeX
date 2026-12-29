// A new font in two screens: what it writes, then the type of design, each a card to press; the first type is chosen already, so
// the shortest way is three presses. Beside the types stands what follows from the one that is chosen. "More settings" leads to
// the full steps with the same choices filled in.

import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, PenTool, Images, LayoutGrid, Copy, FileUp, SlidersHorizontal, Plus, Shapes, X } from 'lucide-react';
import { Button, OpenFontsButton } from '../components/UIComponents';
import { cn, plural } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { modelOfType, regionOf, typeById, typeScriptOf, typesFor, typesOf } from '../fontlab/engine/fontTypes';
import { SCRIPT_BY_ID } from '../fontlab/engine/scripts';
import { fetchAhead, modelInfo, modelList, sparing, useModels } from '../fontlab/models';
import { controlLetters } from '../fontlab/engine/scriptProfiles';
import { languageName, targetSet } from './glyphSets';
import { STEPS, firstStep } from './stepSets';
import { languageNote } from '../fontlab/engine/scriptTexts';
import { useBackCloses } from './trail';
import { fieldCls, labelCls } from './styles';
import { FIRST_SCRIPTS, LANGUAGE_CHOICES, MORE_SCRIPTS } from './typePictures';
import TypeCards from './TypeCards';
import { LICENCE_LINE, lacksText, typeFacts } from './typeFacts';

const same = (a, b) => a.length === b.length && a.every(x => b.includes(x));
const finger = '[@media(pointer:coarse)]:min-h-10 max-sm:min-h-10';
/** The set of a choice of language: a language of several steps begins with its first. */
const setOf = (code) => (/^latin-|:/.test(code) ? code : firstStep(code) || `lang:${code}`);
const langIn = (picks, script) => picks.map(id => targetSet(id)).find(s => s?.lang && typeScriptOf(s) === script)?.lang || null;

/** The first screen: what the font writes. */
const Writes = ({ picks, onPick, onMore, onIcons, adding }) => {
  const t = useT(); const [q, setQ] = useState(''); const find = q.trim().toLowerCase(); const hit = ([, name, sample]) => !find || name.toLowerCase().includes(find) || sample.includes(q.trim());
  const card = ([ids, name, sample, rtl]) => { const on = same(ids, picks); return <button key={name} type="button" onClick={() => onPick(ids)} aria-pressed={on} data-writes={ids.join('+')} className={cn('rounded-xl border-2 px-2 py-3 text-center', on ? 'border-brand-500 bg-brand-50/70 dark:bg-brand-950/50' : 'border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 hover:border-brand-300')}><span className={cn('block text-gray-900 dark:text-white', ids[0] === 'mong-trad' ? 'text-lg' : 'text-xl')} dir={rtl ? 'rtl' : undefined} lang={targetSet(ids[0])?.lang || undefined}>{sample}</span><span className="block mt-1 text-xs text-gray-600 dark:text-gray-300">{t(name)}</span></button>; };
  const first = FIRST_SCRIPTS.filter(hit).filter(([ids]) => !adding || ids.length === 1); const more = MORE_SCRIPTS.filter(hit);
  return (
    <div className="space-y-5">
      <h2 className="text-base font-semibold text-gray-900 dark:text-white">{adding ? t('Which script goes beside it?') : t('What does it write?')}</h2>
      {first.length > 0 && <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">{first.map(card)}</div>}
      <label className="block"><span className="sr-only">{t('Find a script')}</span><input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={t('Find a script or a language')} className={cn(fieldCls, finger, 'px-3 text-sm')} /></label>
      {more.length > 0 && <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-2" data-more-scripts>{more.map(card)}</div>}
      {!first.length && !more.length && <p role="status" className="text-sm text-gray-600 dark:text-gray-300">{t('Not among the common ones. Every other language and script is one press further:')}</p>}
      <div className="flex flex-wrap gap-x-5 gap-y-1">{!adding && <button type="button" onClick={onIcons} className={cn('inline-flex items-center gap-1.5 text-sm text-brand-700 dark:text-brand-300 hover:underline', finger)}><Shapes size={15} /> {t('Icons, not letters')}</button>}<button type="button" onClick={onMore} className={cn('text-sm text-brand-700 dark:text-brand-300 hover:underline', finger)}>{t('Another language, several at once, or your own letters')}</button></div>
    </div>
  );
};

const QuickStart = ({ family, setFamily, picks, onPicks, types = {}, setTypes, metrics = null, begin, setBegin, start, setStart, fontList, onOpenFonts, baseId, setBaseId, svgCount, onSvgs, busy, count, lacks = null, onCreate, onMore, onIcons, onBack, page = 'writes' }) => {
  const t = useT(); useModels(); const [at, setAt] = useState(page); useBackCloses(at !== 'writes', () => setAt('writes')); useBackCloses(at === 'add', () => setAt('type')); const top = useRef(null);
  const scripts = [...new Set(picks.map(id => typeScriptOf(targetSet(id))).filter(s => typesOf(s).length))]; const main = scripts.find(s => s !== 'Latn') || scripts[0] || null; const region = regionOf(picks);
  const [look, setLook] = useState(null); const seen = scripts.includes(look) ? look : main; // whose consequences stand at the side
  const chosen = (s) => typeById(s, types[s]) || typesFor(s, langIn(picks, s))[0];
  // the models of what is chosen are fetched while the person looks: the first type first; on a line paid by the byte only the one that is taken
  const wanted = scripts.flatMap((s) => { const r = s === 'Kana' ? 'ja' : region; const own = modelOfType(chosen(s), r); return [own, ...(sparing() ? [] : typesOf(s).map(x => modelOfType(x, r)))].filter(Boolean); }).join(' ');
  useEffect(() => { modelList().catch(() => { /* offline: the cards need nothing */ }); if (wanted && at === 'type') fetchAhead([...new Set(wanted.split(' '))], scripts.flatMap(s => controlLetters(s, chosen(s)?.id)).join('')); }, [wanted, at]); // eslint-disable-line react-hooks/exhaustive-deps
  const go = (to) => { setAt(to); requestAnimationFrame(() => { top.current?.closest('.overflow-y-auto')?.scrollTo({ top: 0 }); top.current?.focus(); }); };
  const way = begin === 'empty' ? start || 'draw' : begin;
  const ways = [['draw', PenTool, 'Draw on screen'], ['pictures', Images, 'Photos of letters'], ['sheet', LayoutGrid, 'A page from a notebook'], ['svg', FileUp, 'SVG drawings'], ['copy', Copy, 'Start from a font']];
  const choose = (id) => { if (id === 'svg' || id === 'copy') { setBegin(id); setStart(null); } else { setBegin('empty'); setStart(id === 'draw' ? null : id); } };
  const typeNow = seen && chosen(seen); const info = typeNow ? modelInfo(modelOfType(typeNow, seen === 'Kana' ? 'ja' : region)) : null; const langs = picks.map(id => targetSet(id)?.lang).filter(Boolean); const missing = lacksText(info, langs, languageName); const note = seen ? languageNote(langIn(picks, seen)) : null;
  const swapSet = (s, to) => { let put = false; onPicks(picks.flatMap((id) => { if (typeScriptOf(targetSet(id)) !== s) return [id]; if (put) return []; put = true; return [to]; })); };
  const setIn = (s) => picks.find(id => typeScriptOf(targetSet(id)) === s);
  const make = <Button onClick={onCreate} disabled={busy || !count || !!lacks} className="min-h-11 px-6 max-sm:w-full">{t(busy ? 'Making the font…' : way === 'draw' ? 'Create the font and draw' : 'Create the font')}</Button>;
  return (
    <div data-wizard className={cn('mx-auto animate-fade-in space-y-5 py-2', at === 'type' ? 'max-w-5xl' : 'max-w-3xl')}>
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => (at === 'type' ? go('writes') : at === 'add' ? go('type') : onBack())} aria-label={at === 'writes' ? t('Back to the Studio') : at === 'add' ? t('Back to the type of design') : t('Back to what it writes')} className="p-2 [@media(pointer:coarse)]:p-3 rounded-md text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800"><ChevronLeft size={18} /></button>
        <h1 ref={top} tabIndex={-1} className="text-xl font-semibold text-gray-900 dark:text-white focus:outline-none">{t('New font')}</h1>
      </div>
      {at !== 'type' ? <Writes picks={at === 'add' ? [] : picks} adding={at === 'add'} onPick={(ids) => { if (at === 'add') onPicks([...new Set([...picks, ...ids])]); else onPicks(ids); go('type'); }} onMore={onMore} onIcons={onIcons} /> : (
        <div className="grid lg:grid-cols-[minmax(0,1fr)_18rem] gap-6">
          <div className="min-w-0 space-y-6">
            {scripts.map(s => (
              <section key={s} className="space-y-2" onFocus={() => setLook(s)} onPointerDown={() => setLook(s)}>
                <div className="flex flex-wrap items-center gap-2"><h2 className="text-base font-semibold text-gray-900 dark:text-white">{scripts.length > 1 ? t('Type of its {n}', { n: SCRIPT_BY_ID[s].name }) : t('Which type of design?')}</h2>{scripts.length > 1 && <button type="button" onClick={() => onPicks(picks.filter(id => typeScriptOf(targetSet(id)) !== s))} aria-label={t('Leave {n} out', { n: SCRIPT_BY_ID[s].name })} className={cn('inline-flex h-8 w-8 items-center justify-center rounded text-gray-500 hover:text-red-600', finger, '[@media(pointer:coarse)]:w-10')}><X size={15} /></button>}</div>
                {LANGUAGE_CHOICES[s] && <div role="radiogroup" aria-label={t('Language')} data-languages={s} className="flex flex-wrap gap-1.5">{LANGUAGE_CHOICES[s].map(([code, label]) => { const on = setIn(s) === code || (langIn(picks, s) === code && !LANGUAGE_CHOICES[s].some(c => c[0] === setIn(s))); return <button key={code} type="button" role="radio" aria-checked={on} onClick={() => swapSet(s, setOf(code))} className={cn('h-8 [@media(pointer:coarse)]:h-10 px-3 rounded-full border text-xs font-medium', on ? 'border-brand-600 bg-brand-600 text-white' : 'border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:border-brand-400')}>{t(label)}</button>; })}</div>}
                {STEPS[langIn(picks, s)] && <div role="radiogroup" aria-label={t('How many characters to begin with')} data-steps={s} className="flex flex-wrap items-center gap-1.5"><span className="text-xs text-gray-600 dark:text-gray-300">{t('Begin with')}</span>{STEPS[langIn(picks, s)].map((x) => { const id = `step:${langIn(picks, s)}:${x.id}`; const on = setIn(s) === id; return <button key={x.id} type="button" role="radio" aria-checked={on} title={t(x.about)} onClick={() => swapSet(s, id)} className={cn('h-8 [@media(pointer:coarse)]:h-10 px-3 rounded-full border text-xs font-medium', on ? 'border-brand-600 bg-brand-600 text-white' : 'border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:border-brand-400')}>{t(x.name)}</button>; })}<span className="text-[11px] text-gray-500 dark:text-gray-400">{t(STEPS[langIn(picks, s)].find(x => setIn(s) === `step:${langIn(picks, s)}:${x.id}`)?.about || '')}</span></div>}
                <TypeCards script={s} region={region} lang={langIn(picks, s)} value={chosen(s).id} name={SCRIPT_BY_ID[s].name} onPick={(id) => { setLook(s); setTypes(s, id); }} />
              </section>
            ))}
            {scripts.length < 3 && <button type="button" onClick={() => go('add')} className={cn('inline-flex items-center gap-1.5 text-sm font-medium text-brand-700 dark:text-brand-300 hover:underline', finger)}><Plus size={15} /> {t('Another script beside it')}</button>}
          </div>
          <aside className="space-y-4 lg:sticky lg:top-2 self-start" aria-label={t('What follows from it')}>
            <label className="block"><span className={labelCls}>{t('Name of the font')}</span><input value={family} onChange={e => setFamily(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && !busy && count && !lacks) onCreate(); }} placeholder={t('My Font')} className={cn(fieldCls, finger, 'mt-1 px-3 text-base')} /></label>
            <div className="max-sm:hidden">{make}</div>
            {typeNow && <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-3 space-y-2" data-follows={typeNow.id}><h3 className="text-xs font-semibold text-gray-900 dark:text-white">{scripts.length > 1 ? `${t(typeNow.en)} · ${SCRIPT_BY_ID[seen].name}` : t(typeNow.en)}</h3>
              <dl className="space-y-1.5">{typeFacts(seen, typeNow.id, { region: seen === 'Kana' ? 'ja' : region, info, metrics: scripts.length === 1 ? metrics : null }).map(([k, v]) => <div key={k}><dt className="text-[11px] text-gray-500 dark:text-gray-400">{t(k)}</dt><dd className="text-xs text-gray-800 dark:text-gray-100">{v}</dd></div>)}</dl>
              {note && <p className="text-xs text-gray-700 dark:text-gray-200" data-language-note><b className="font-medium">{languageName(langIn(picks, seen))}:</b> {t(note.text)}</p>}
              {typeNow.note && <p className="text-xs text-gray-700 dark:text-gray-200">{t(typeNow.note)}</p>}{missing && <p className="text-[11px] text-amber-700 dark:text-amber-300">{t('{n} lacks {what}; those come from your device’s font.', { n: info.family, what: missing })}</p>}
              {info && <p className="text-[11px] leading-snug text-gray-500 dark:text-gray-400">{t(LICENCE_LINE)}</p>}<p className="text-[11px] text-gray-500 dark:text-gray-400">{t('All of it can be changed later, without touching what is drawn.')}</p></div>}
            <details className="text-sm" open={way !== 'draw' || undefined}><summary className={cn('cursor-pointer text-brand-700 dark:text-brand-300 flex items-center', finger)}>{t('Or begin from photos, a page, a font')}</summary>
              <div role="radiogroup" aria-label={t('How to begin')} className="mt-1 space-y-0.5">{ways.map((row) => { const [id, , title] = row; const Pic = row[1]; return <label key={id} className={cn('flex items-center gap-2 text-xs text-gray-800 dark:text-gray-100 min-h-8', finger)}><input type="radio" name="begin" checked={way === id} disabled={id === 'copy' && !fontList.length && !onOpenFonts} onChange={() => choose(id)} className="accent-brand-600" /><Pic size={14} aria-hidden="true" /> {t(title)}</label>; })}</div>
              {begin === 'copy' && onOpenFonts && !fontList.length && <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-gray-500 dark:text-gray-400">{t('No font is open yet.')} <OpenFontsButton onFiles={onOpenFonts} label={t('Open fonts')} /></div>}
              {begin === 'copy' && fontList.length > 0 && <select value={baseId} onChange={(e) => setBaseId(e.target.value)} aria-label={t('Font to copy from')} className={cn(fieldCls, finger, 'mt-2')}><option value="">{t('Pick an open font…')}</option>{fontList.map(f => <option key={f.id} value={String(f.id)}>{f.name}</option>)}</select>}
              {begin === 'svg' && <label className={cn('relative mt-2 inline-flex items-center gap-2 rounded has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-500 text-xs text-brand-700 dark:text-brand-300 cursor-pointer', finger)}><FileUp size={15} /> {svgCount ? t('{n} chosen', { n: plural(svgCount, 'SVG file') }) : t('Choose SVG files…')}<input type="file" multiple accept=".svg" className="sr-only" onChange={(e) => { const files = [...(e.target.files || [])]; e.target.value = ''; onSvgs(files); }} /></label>}
            </details>
            {lacks && <p className="text-xs text-amber-700 dark:text-amber-300">{t(lacks)}</p>}
            <p className="text-[11px] text-gray-500 dark:text-gray-400 tabular-nums">{plural(count, 'character')}</p>
            <button type="button" onClick={onMore} className={cn('flex items-center gap-1.5 text-xs text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white', finger)}><SlidersHorizontal size={14} /> {t('More settings')}</button>
          </aside>
          <div className="sm:hidden sticky bottom-0 -mx-4 px-4 py-3 bg-white/95 dark:bg-gray-950/95 border-t border-gray-200 dark:border-gray-800">{make}</div>
        </div>
      )}
    </div>
  );
};

export default QuickStart;
