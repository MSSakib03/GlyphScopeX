// New font: what opens under each line of the third column: its characters, the letters to trace and the pen, its heights, its details.

import React from 'react';
import { X } from 'lucide-react';
import { cn } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { modelOfType, regionOf, typeById } from '../fontlab/engine/fontTypes';
import { startFor } from '../fontlab/engine/scriptProfiles';
import { modelInfo, useModels } from '../fontlab/models';
import { partsOf, useLetters } from '../components/scriptLetters';
import { languageName, targetSet } from './glyphSets';
import { LICENCE_LINE, lacksText, typeFacts } from './typeFacts';
import { usualPenText } from './brushList';
import BlockPicker from './BlockPicker';
import NumberField from './NumberField';
import { box, chip, fieldBox, lightBtn, ring } from './frontUi';

const LIMITS = { ascender: { min: 1 }, capHeight: { min: 0 }, headline: { min: 0 }, xHeight: { min: 0 }, descender: { max: 0 } };
const LINES = [['ascender', 'Ascender'], ['capHeight', 'Capitals'], ['headline', 'Headline'], ['xHeight', 'x-height'], ['descender', 'Descender']];
const KINDS = [['text', 'Text'], ['display', 'Display'], ['handwriting', 'Handwriting'], ['mono', 'Monospace']];
const Head = ({ children }) => <h3 className="mb-1.5 text-sm font-semibold text-ink">{children}</h3>;
const note = 'mt-1 text-note text-quiet';

/** What the font holds, set by set; what is added is chosen beside the styles. */
const Sets = ({ f }) => {
  const t = useT();
  return (
    <ul data-picked className="space-y-0.5">
      {f.picks.map((id) => { const more = f.moreOf(id); return <li key={id} className="flex items-center gap-2 min-h-9 text-sm"><span className="min-w-0 flex-1 text-ink">{f.pickLabel(id)}</span>{more && <button type="button" onClick={more.onClick} aria-pressed={more.on} title={more.title} className={cn(chip(more.on), 'h-7 px-2')}>{more.label}</button>}<span className="text-quiet tabular-nums">{(targetSet(id)?.cps.length || 0).toLocaleString('en')}</span>{f.picks.length > 1 && <button type="button" onClick={() => f.removePick(id)} aria-label={t('Remove {n}', { n: f.pickLabel(id) })} className={cn('h-8 w-7 [@media(pointer:coarse)]:h-10 [@media(pointer:coarse)]:w-10 flex items-center justify-center rounded-lg text-quiet hover:text-ink', ring)}><X size={14} /></button>}</li>; })}
      {!f.picks.length && <li className="text-sm text-quiet">{t('No set of letters: only what you add.')}</li>}
    </ul>
  );
};

const Characters = ({ f }) => {
  const t = useT();
  return (
    <div className="space-y-5">
        <Sets f={f} />
        {f.joiningScripts.length > 0 && <label className="flex items-start gap-3 text-sm text-ink cursor-pointer"><input type="checkbox" checked={f.joining} onChange={e => f.setJoining(e.target.checked)} className="mt-1" /><span><b className="font-semibold">{t('Make the joining forms')}</b><span className="block mt-0.5 text-note text-quiet">{t('Each letter gets its initial, medial and final form, ready to redraw, and the rules that pick them.')}</span></span></label>}
        {f.viramaScripts.length > 0 && <section><label className="block"><Head>{t('Conjuncts to begin with')}</Head><textarea rows={3} value={f.clusters} onChange={e => f.setClusters(e.target.value)} className={cn(fieldBox, 'h-auto py-2.5')} /></label><p className={note}>{t('Each gets a glyph and its rule. More can be added at any time.')}</p></section>}
      <section><Head>{t('Signs and other blocks')}</Head><p className="mb-2 text-note text-quiet">{t('Arrows, maths, currency and any block of Unicode.')}{f.blockPicks.length ? ` ${t('Chosen')}: ${f.blockPicks.length}.` : ''}</p><BlockPicker selected={f.blockPicks} onToggle={f.toggleBlock} listClassName="max-h-60" /></section>
      {f.cps.length > 3000 && <p className="text-sm text-ink/75">{t('{n} characters take longer to make, save and download. You can begin smaller and add more later.', { n: f.cps.length.toLocaleString('en') })}</p>}
    </div>
  );
};

/** The lines of the font drawn to scale, with a letter of its script standing on them. */
const Lines = ({ f, script }) => {
  const letter = useLetters()[script]; const m = f.metrics; const k = f.upm / 1000; const top = Math.max(m.ascender, 300) + 90; const low = Math.min(m.descender, 0) - 70; const h = top - low; const w = h * 1.35; const y = (v) => top - v; const b = letter && partsOf(letter).box; const shown = LINES.filter(([key], i) => m[key] && !LINES.slice(0, i).some(([other]) => m[other] === m[key]));
  // the letter stands as high as its own line does in this font
  const own = b && (m.headline ? m.headline / -b[1] : letter.lines?.[0][0] === 'x-height' ? m.xHeight / letter.lines[0][1] : letter.lines?.[0][0] === 'Cap height' ? m.capHeight / letter.lines[0][1] : 1);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label="The font’s heights, drawn to scale" className={cn(box, 'w-full p-2.5')}>
      {[...shown.map(([key, name]) => [name, m[key]]), ['Baseline', 0]].map(([name, v]) => <g key={name}><line x1="0" x2={w} y1={y(v)} y2={y(v)} className={v ? 'stroke-edge' : 'stroke-quiet'} strokeWidth={h / 420} strokeDasharray={v ? `${h / 90} ${h / 110}` : undefined} /><text x={w} y={y(v) - h / 110} textAnchor="end" fontSize={h / 20} className="fill-quiet">{name} {Math.round(v * k)}</text></g>)}
      {letter && <path d={letter.d} transform={`translate(${w * 0.38 - (own * (b[0] + b[2])) / 2} ${y(0)}) scale(${own})`} className="fill-ink" />}
    </svg>
  );
};
const Heights = ({ f, script }) => {
  const t = useT();
  return (
    <div className="space-y-4">
      <Lines f={f} script={script} />
      <div>
        <div className="grid grid-cols-2 gap-x-4 gap-y-3">{LINES.filter(([key]) => key !== 'headline' || f.metrics.headline).map(([key, name]) => <NumberField key={key} label={name} value={f.metrics[key]} {...LIMITS[key]} onChange={v => f.editMetric(key, v)} />)}<NumberField label="Line gap" value={f.metrics.lineGap} min={0} onChange={v => f.editMetric('lineGap', v)} /></div>
        <p className={cn(note, 'mt-3')}>{t('In units of 1000, worked out from the script and its style.')}</p>
        <div className="mt-4 flex flex-wrap gap-3">{f.touched && <button type="button" onClick={f.resetMetrics} className={cn(lightBtn, 'h-10 px-4 text-sm')}>{t('Back to standard')}</button>}{f.fontList.length > 0 && <select value="" onChange={e => e.target.value && f.copyFrom(e.target.value)} aria-label={t('Copy proportions from an open font')} className={cn(fieldBox, 'h-10 w-auto max-w-full text-sm')}><option value="">{t('Copy from an open font…')}</option>{f.fontList.map(x => <option key={x.id} value={String(x.id)}>{x.name}</option>)}</select>}</div>
      </div>
    </div>
  );
};

const Trace = ({ f, script }) => {
  const t = useT(); useModels(); const type = typeById(script, f.types[script]); const region = script === 'Kana' ? 'ja' : regionOf(f.picks); const info = type ? modelInfo(modelOfType(type, region)) : null; const langs = f.picks.map(id => targetSet(id)?.lang).filter(Boolean); const missing = lacksText(info, langs, languageName);
  const facts = type ? typeFacts(script, type.id, { region, info, metrics: f.entries.length === 1 ? f.metrics : null }) : startFor([script], f.types).flatMap(b => [['Pen', usualPenText(b.pen)], ['Guides', b.lines.map(l => l.name).join(', ')], ['Draw first', b.first.slice(0, 6).join(' ')]]);
  return (
    <div data-follows={type?.id}>
      {type && <p className="mb-3 text-sm text-ink">{t(type.about)}</p>}
      <dl className="space-y-2.5">{facts.map(([k, v]) => <div key={k} className="text-sm"><dt className="text-fine text-quiet">{t(k)}</dt><dd className="text-ink">{v}</dd></div>)}</dl>
      <div className="mt-4 space-y-2 text-note text-quiet">{type?.note && <p>{t(type.note)}</p>}{missing && <p>{t('{n} lacks {what}; those come from your device’s font.', { n: info.family, what: missing })}</p>}{info && <p>{t(LICENCE_LINE)}</p>}{script === 'Latn' && <p>{t('“Gothic” means two things: a sans serif in many font names, blackletter elsewhere. Both are here.')}</p>}</div>
    </div>
  );
};

const Details = ({ f }) => {
  const t = useT(); const label = 'block mb-1.5 text-note text-quiet';
  return (
    <div className="space-y-4">
      <div className="space-y-4"><label className="block"><span className={label}>{t('Style')}</span><input value={f.style} onChange={e => f.setStyle(e.target.value)} placeholder="Regular" className={fieldBox} /></label><label className="block"><span className={label}>{t('Designer')}</span><input value={f.designer} onChange={e => f.setDesigner(e.target.value)} className={fieldBox} /></label></div>
      <div role="group" aria-label={t('Units per em')}><span className={label}>{t('Units per em')}</span><div className="flex flex-wrap gap-2">{[[1000, '1000, usual'], [2048, '2048, TrueType habit']].map(([v, name]) => <button key={v} type="button" aria-pressed={f.upm === v} onClick={() => f.setUpm(v)} className={chip(f.upm === v)}>{name}</button>)}</div></div>
      {f.kind !== 'icons' && <div role="group" aria-label={t('Kind of font')}><span className={label}>{t('Kind of font')}</span><div className="flex flex-wrap gap-2">{KINDS.map(([id, name]) => <button key={id} type="button" data-kind={id} aria-pressed={f.kind === id} onClick={() => f.setKind(id)} className={chip(f.kind === id)}>{t(name)}</button>)}</div><p className={cn(note, 'mt-2')}>{t('It follows the style. Monospace gives every glyph one width.')}</p></div>}
    </div>
  );
};

const PARTS = { characters: Characters, trace: Trace, heights: Heights, details: Details };
/** What opens under the line `id`. */
const Settled = ({ id, f, script }) => { const Part = PARTS[id]; return <Part f={f} script={script} />; };
export default Settled;
