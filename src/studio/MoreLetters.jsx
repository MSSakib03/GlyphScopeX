// New font: more letters for a script than its presets have, opened in place under them: languages by name, Unicode blocks, an alphabet of one's own.
// All three are joined with the presets; what those bring in already is ticked here too.

import React, { useMemo, useState } from 'react';
import { Check, Search } from 'lucide-react';
import { cn } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { UNICODE_BLOCKS, assignedIn, blockRangeLabel, scriptOfBlock } from '../fontlab/engine/unicodeBlocks';
import { LANGUAGES, languageName, targetSet } from './glyphSets';
import { entryOf, toggleSets } from './scriptList';
import { ring } from './frontUi';
import { noCodeLetters } from '../fontlab/engine/sequenceLetters';
import { NO_CODE } from './noCode';
import Preset from './PresetChip';

const SHOWN = 40;
const Tick = ({ on, held, name, note, title, onPress }) => (
  <button type="button" role="checkbox" aria-checked={on || held} aria-disabled={(held && !on) || undefined} title={title} onClick={() => { if (on || !held) onPress(); }} className={cn('w-full flex items-center gap-2.5 min-h-8 [@media(pointer:coarse)]:min-h-10 px-1.5 rounded-lg text-left text-note', ring, 'focus-visible:ring-inset', held && !on ? 'cursor-default' : 'hover:bg-wash')}>
    <span aria-hidden="true" className={cn('h-4 w-4 shrink-0 flex items-center justify-center rounded border', on ? 'bg-press border-press text-onpress' : held ? 'border-edge text-ink' : 'border-quiet/60')}>{(on || held) && <Check size={12} strokeWidth={3} />}</span><span className="min-w-0 flex-1 truncate text-ink">{name}</span><span className="shrink-0 text-fine text-quiet tabular-nums">{note}</span>
  </button>
);
const head = 'mb-1.5 text-note font-semibold text-ink'; const scroller = 'h-[152px] max-lg:h-44 overflow-y-auto custom-scrollbar pr-1';

const MoreLetters = ({ f, script, presets = [] }) => {
  const t = useT(); const [words, setWords] = useState(''); const q = words.trim().toLowerCase(); const press = (set) => f.setPicks(toggleSets(f.picks, script, [set]));
  const has = useMemo(() => new Set([...f.picks.flatMap(p => targetSet(p)?.cps || []), ...[...f.extra].map(c => c.codePointAt(0))]), [f.picks, f.extra]); const lacks = (cps) => cps.reduce((n, cp) => n + !has.has(cp), 0);
  const all = useMemo(() => LANGUAGES.filter(l => l.script === script).filter(l => entryOf(`lang:${l.code}`) === script), [script]); const blocks = useMemo(() => UNICODE_BLOCKS.filter(b => scriptOfBlock(b) === script && assignedIn(b).length), [script]);
  const found = useMemo(() => all.filter(l => !q || l.name.toLowerCase().includes(q) || l.code.toLowerCase() === q || languageName(l.code, l.code).toLowerCase().includes(q)).sort((a, b) => (q ? b.name.toLowerCase().startsWith(q) - a.name.toLowerCase().startsWith(q) : 0)), [all, q]);
  const noCode = useMemo(() => noCodeLetters(f.extra).map(x => x.text), [f.extra]);
  return (
    <div data-more-letters className="rounded-xl border border-line p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)_minmax(0,.85fr)] gap-x-6 gap-y-5">
      {presets.length > 0 && <div role="group" aria-label={t('More presets')} className="col-span-full flex flex-wrap gap-1.5">{presets.map(r => <Preset key={r.name} f={f} at={script} r={r} />)}</div>}
      <section aria-label={t('Languages')}><h3 className={head}>{t('Languages')}</h3>
        {all.length ? <><label className="mb-1 flex items-center gap-2 h-8 [@media(pointer:coarse)]:h-10 px-2.5 rounded-lg border border-edge focus-within:border-ink"><Search size={13} aria-hidden="true" className="text-quiet" /><input value={words} onChange={e => setWords(e.target.value)} aria-label={t('Find a language')} placeholder={t('Find among {n}', { n: all.length })} className="min-w-0 flex-1 bg-transparent text-note text-ink focus:outline-none" /></label>
          <div className={cn(scroller, 'h-[118px]')}>{found.slice(0, SHOWN).map((l) => { const id = `lang:${l.code}`; const n = lacks(targetSet(id)?.cps || []); const on = f.picks.includes(id); return <Tick key={id} on={on} held={!n} name={l.name} note={on || !n ? '' : `+${n}`} title={on ? undefined : n ? t('Adds {n} characters', { n }) : t('Its letters are in already')} onPress={() => press(id)} />; })}{found.length > SHOWN && <p className="px-1.5 py-1 text-fine text-quiet">{t('{n} more: write a name.', { n: found.length - SHOWN })}</p>}{!found.length && <p role="status" className="px-1.5 py-1 text-note text-quiet">{t('No language has this name.')}</p>}</div></>
          : <p className="text-note text-quiet">{t('No language of its own is listed. Take its block, or write your alphabet.')}</p>}
      </section>
      <section aria-label={t('By Unicode block')}><h3 className={head}>{t('By Unicode block')}</h3><div className={scroller}>{blocks.map((b) => { const id = `block:${b.name}`; const cps = assignedIn(b); const n = lacks(cps); const on = f.picks.includes(id); return <Tick key={id} on={on} held={!n} name={b.name} note={on || n === cps.length || !n ? cps.length : `${cps.length - n} of ${cps.length}`} title={`${blockRangeLabel(b)}${!on && n && n < cps.length ? `, ${t('{n} in already', { n: cps.length - n })}` : ''}`} onPress={() => press(id)} />; })}</div></section>
      <section aria-label={t('Your own alphabet')}><h3 className={head}>{t('Your own alphabet')}</h3><textarea value={f.extra} onChange={e => f.setExtra(e.target.value)} aria-label={t('Letters of your own alphabet')} placeholder={t('Paste its letters here')} className={cn('block w-full px-2.5 py-2 rounded-lg border border-edge bg-paper text-row text-ink resize-none focus:outline-none focus:border-ink', noCode.length ? 'h-[82px]' : 'h-[118px]')} />
        {noCode.length > 0 && <p role="status" data-no-code className="mt-1.5 text-fine text-quiet"><bdi className="text-note text-ink">{noCode.slice(0, 12).join(' ')}{noCode.length > 12 ? ' …' : ''}</bdi> {t(noCode.length === 1 ? NO_CODE[0] : NO_CODE[1])}</p>}</section>
    </div>
  );
};
export default MoreLetters;
