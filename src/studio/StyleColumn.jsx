// New font, second column: how the script one is at shall look. Its varieties stand here only where languages need other letters or shapes, the sizes of
// a large set beside them, and every style with a word written in it.

import React, { useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { cn, plural } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { Letter } from '../components/Letter';
import { useLetters } from '../components/scriptLetters';
import { langOfSet, regionOf, typesFor, typesOf } from '../fontlab/engine/fontTypes';
import { languageNote } from '../fontlab/engine/scriptTexts';
import { targetSet } from './glyphSets';
import { STEPS } from './stepSets';
import { SHAPES, useTypeCards } from './typePictures';
import { entryOf, howWritten, lettersOf, presetsOf, setOfLanguage, shortName, toggleAll, underMore, waysText, withShape } from './scriptList';
import { typeWords } from './typeWords';
import TypePicture from './TypePicture';
import Preset from './PresetChip';
import MoreLetters from './MoreLetters';
import NumberField from './NumberField';
import { chip, fieldBox, ring } from './frontUi';

const KINDS = [['text', 'Text', 'Books, screens, everyday reading'], ['display', 'Display', 'Titles and posters'], ['handwriting', 'Handwriting', 'Your own hand'], ['mono', 'Monospace', 'One width, for code']];
const arrows = (e) => { const l = [...e.currentTarget.querySelectorAll('[role=radio]')]; const i = l.indexOf(document.activeElement); const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (i < 0 || !by) return; e.preventDefault(); const to = l[(i + by + l.length) % l.length]; to.focus(); to.click(); };

const row = 'flex flex-wrap items-center gap-1.5'; const lead = 'mr-1.5 text-note text-quiet';
const cardCls = (on) => cn('relative text-left rounded-xl border bg-paper transition-shadow', ring, 'focus-visible:ring-offset-2 focus-visible:ring-offset-paper', on ? 'border-press  shadow-[0_0_0_1.5px_rgb(var(--press))]' : 'border-line hover:border-quiet');

const Styles = ({ f, script, lang }) => {
  const t = useT(); const letters = useLetters(); const cards = useTypeCards(script); const region = regionOf(f.picks); const list = typesFor(script, lang); const all = [...list.filter(x => x.common), ...list.filter(x => !x.common)]; const now = f.types[script];
  return (
    <div role="radiogroup" aria-label={t('Style of {n}', { n: shortName(script) })} data-types={script} onKeyDown={arrows} className="grid grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(126px,1fr))] 2xl:grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-2.5">
      {all.map((x) => { const on = x.id === now; const [name, use] = typeWords(script, x); const pic = cards?.[script === 'Hani' ? `${x.id}:${region}` : x.id]; return (
        <button key={x.id} type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1} data-type={x.id} title={t(x.about)} onClick={() => f.chooseType(script, x.id)} className={cn(cardCls(on), 'flex flex-col h-[132px] 2xl:h-[150px] px-2.5 pb-2.5')}>
          <span className="flex-1 min-h-0 w-full flex items-center justify-center text-ink">{pic ? <TypePicture picture={pic} side={script === 'Mong'} middle className={cn('w-full', script === 'Mong' ? 'h-[68px]' : 'h-[50px] 2xl:h-[62px]')} /> : cards && <Letter of={letters[script]} className="h-9 w-12 text-edge" />}</span>
          <span className="block text-sm leading-[18px] font-semibold text-ink truncate">{t(name)}</span><span className="block text-xs leading-4 text-quiet truncate">{t(use)}</span>
        </button>
      ); })}
    </div>
  );
};

/** What the chosen languages write their own way, said in a line, and a tick to have those forms made. */
const Ways = ({ f, at }) => {
  const t = useT(); const ways = f.waysOf(at); const now = ways.filter(x => !x.later); const later = ways.filter(x => x.later); const on = !!f.waysOn[at]; if (!ways.length) return null;
  const line = (list) => { const { who, letters } = waysText(list); const names = who.length > 1 ? `${who.slice(0, -1).join(', ')} ${t('and')} ${who[who.length - 1]}` : who[0]; return <>{names} {t(who.length > 1 ? 'write' : 'writes')} <bdi className="text-ink">{letters}</bdi> {t(who.length > 1 ? 'their own way' : 'its own way')}</>; };
  return <div data-ways className="text-note text-quiet space-y-1">{now.length > 0 && <p className="flex flex-wrap items-center gap-x-3"><span>{line(now)}.</span><button type="button" role="checkbox" aria-checked={on} onClick={() => f.toggleWays(at)} className={cn('inline-flex items-center gap-2 rounded text-ink [@media(pointer:coarse)]:min-h-10', ring)} title={t('Each begins as the usual letter, ready to be redrawn. Only text in that language shows it.')}><span aria-hidden="true" className={cn('h-4 w-4 shrink-0 flex items-center justify-center rounded border', on ? 'bg-press border-press text-onpress' : 'border-quiet/60')}>{on && <Check size={12} strokeWidth={3} />}</span>{t('Make these forms')}</button></p>}{later.length > 0 && <p data-ways-later>{line(later)}. {t('Designs puts that together once the letters are drawn.')}</p>}</div>;
};

/** `at`: the script looked at. */
const StyleColumn = ({ f, at }) => {
  const t = useT(); const [more, setMore] = useState(false);
  const inMore = underMore(f.picks, at, f.extra);
  const moreBtn = <button type="button" data-more aria-expanded={more} title={t('More languages, Unicode blocks, an alphabet of your own')} onClick={() => setMore(o => !o)} className={cn(chip(false), 'px-2 gap-1 text-quiet', more && 'text-ink border-ink')}>{t('More')}{inMore > 0 && <span data-in-more className="tabular-nums">({inMore})</span>} <ChevronDown size={13} aria-hidden="true" className={cn('transition-transform', more && 'rotate-180')} /></button>;
  if (f.kind === 'icons') return (
    <div className="space-y-5"><header><h2 className="text-title font-semibold text-ink">{t('Icons')}</h2><p className="mt-1 max-w-lg text-sm text-quiet">{t('Each icon has a place of its own, outside the letters, so a web page or a program can call it.')}</p></header><div className="w-44"><NumberField label="How many to begin with" value={f.iconCount} min={1} max={2000} onChange={f.setIconCount} /></div><label className="block max-w-sm"><span className="block mb-1.5 text-note text-quiet">{t('Characters besides')}</span><input value={f.extra} onChange={e => f.setExtra(e.target.value)} placeholder="★ → ✓" className={fieldBox} /></label></div>
  );
  const own = f.picks.filter(p => entryOf(p) === at); const shapes = SHAPES[at]?.map(([code, name]) => [setOfLanguage(code), name]); const presets = presetsOf(f.picks, at);
  const lang = own.map(p => targetSet(p)?.lang).find(Boolean); const steps = STEPS[lang]; const step = own.find(p => p.startsWith('step:')); const note = own.map(p => languageNote(targetSet(p)?.lang)).find(Boolean); const how = howWritten(at);
  const isShape = (set) => langOfSet(step) === langOfSet(set); const count = presets && lettersOf(f.picks, at, f.extra); const many = (n) => plural(n, 'letter');
  return (
    <div className="space-y-3.5">
      <header className="flex flex-wrap items-baseline gap-x-4 gap-y-0.5"><h2 tabIndex={-1} className="text-title font-semibold text-ink focus:outline-none">{shortName(at)}</h2>{how && <p className="text-sm text-quiet">{t(how)}</p>}{!presets && !steps && <span className="self-center">{moreBtn}</span>}</header>
      {shapes && <div role="radiogroup" aria-label={t('Shapes')} data-shapes={at} onKeyDown={arrows} className={row}><span className={lead}>{t('Shapes')}</span>{shapes.map(([set, name]) => <button key={set} type="button" role="radio" data-set={set} aria-checked={isShape(set)} tabIndex={isShape(set) ? 0 : -1} onClick={() => { if (!isShape(set)) f.setPicks(withShape(f.picks, at, set)); }} className={chip(isShape(set))}>{t(name)}</button>)}</div>}
      {presets && <div>
        <div role="group" aria-label={t('Letters of {n}', { n: shortName(at) })} data-presets={at} className={row}>
          {presets.rows.length > 2 && <button type="button" role="checkbox" data-all aria-checked={presets.all} title={t('Every language of this script')} onClick={() => f.setPicks(toggleAll(f.picks, at))} className={cn(chip(presets.all === true), 'px-2', presets.all === 'mixed' && 'gap-1.5')}>{presets.all === 'mixed' && <span aria-hidden="true" className="h-0.5 w-2 rounded bg-press" />}{t('All')}</button>}
          {presets.rows.filter(r => !r.more).map(r => <Preset key={r.name} f={f} at={at} r={r} />)}
          {moreBtn}
        </div>
        {count && <p role="status" data-letters className="mt-2 text-note text-quiet">{count.more ? t(count.built ? '{all}: +{more} beyond {basic}, {built} of them put together from letters and marks' : '{all}: +{more} beyond {basic}', { all: many(count.all), more: count.more, basic: t(presets.rows[0].name), built: count.built }) : many(count.all)}</p>}
      </div>}
      {steps && <div role="radiogroup" aria-label={t('How many characters to begin with')} data-steps={at} onKeyDown={arrows} className={row}><span className={lead}>{t('Begin with')}</span>{steps.map((x) => { const id = `step:${langOfSet(step) || lang}:${x.id}`; const on = own.includes(id); return <button key={x.id} type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1} title={t(x.about)} onClick={() => f.setPicks(f.picks.map(p => (p === step ? id : p)))} className={chip(on)}>{t(x.name)}</button>; })}{moreBtn}<span className="sm:ml-1 text-note text-quiet max-sm:basis-full">{t(steps.find(x => step?.endsWith(`:${x.id}`))?.about || '')}</span></div>}
      {more && <MoreLetters f={f} script={at} presets={presets?.rows.filter(r => r.more)} />}
      <Ways f={f} at={at} />
      {note && <p className="text-note text-ink/75" data-language-note>{t(note.text)}</p>}
      {typesOf(at).length ? <Styles f={f} script={at} lang={lang} /> : <div role="radiogroup" aria-label={t('Kind of font')} onKeyDown={arrows} className="grid grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2.5 pt-1">{KINDS.map(([id, name, use]) => { const on = f.kind === id; return <button key={id} type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1} data-kind={id} onClick={() => f.setKind(id)} className={cn(cardCls(on), 'px-3.5 py-3')}><span className="block text-sm font-semibold text-ink">{t(name)}</span><span className="block mt-0.5 text-fine text-quiet">{t(use)}</span></button>; })}</div>}
    </div>
  );
};
export default StyleColumn;
